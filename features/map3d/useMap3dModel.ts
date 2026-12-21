import { ref, shallowRef } from 'vue'
import { useApiFetch } from '~/composables/useApiFetch'
import type { MapModelRow } from '~/shared/utils/map3d/doc'
import { migrateMapDoc } from '~/shared/utils/map3d/doc'
import type { MapFileSet } from '~/shared/utils/map3d/files'

// 3D map versions for one space, and the upload flow:
//   start (server creates the version + presigned URLs) → PUT every file
//   straight to R2 with progress → finalize (server checks the files).
// cancel() stops the PUTs and removes the half-made version. A failed
// finalize can be retried without uploading again.

export type UploadPhase = 'idle' | 'starting' | 'uploading' | 'checking' | 'done' | 'failed' | 'cancelled'

export function errMessage(e: any, fallback: string): string {
  return e?.data?.statusMessage || e?.data?.message || (e?.name === 'FetchError' && !e?.status ? 'No connection. Check your internet and try again.' : '') || e?.message || fallback
}

function putWithProgress(url: string, body: Blob, contentType: string, onProgress: (loaded: number) => void, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = e => onProgress(e.loaded)
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}). Try again.`)))
    xhr.onerror = () => reject(new Error('The upload was interrupted. Check your connection and try again.'))
    xhr.ontimeout = () => reject(new Error('The upload timed out. Try again on a stronger connection.'))
    xhr.onabort = () => reject(Object.assign(new Error('Cancelled'), { cancelled: true }))
    signal.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(body)
  })
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export function useMap3dModel(spaceId: string) {
  const { apiFetch } = useApiFetch()
  const versions = ref<MapModelRow[]>([])
  const active = shallowRef<MapModelRow | null>(null)
  const loading = ref(false)
  const loadError = ref('')

  const phase = ref<UploadPhase>('idle')
  const uploadLoaded = ref(0)
  const uploadTotal = ref(0)
  const uploadError = ref('')
  let abort: AbortController | null = null
  let pendingModelId: string | null = null

  function normalize(row: any): MapModelRow {
    return { ...row, doc: row?.doc ? migrateMapDoc(row.doc) : null }
  }

  async function load() {
    loading.value = true
    loadError.value = ''
    try {
      const res: any = await apiFetch(`/spaces/${spaceId}/map-models`)
      versions.value = (res?.versions ?? []).map(normalize)
      active.value = res?.active ? normalize(res.active) : null
    } catch (e: any) {
      loadError.value = errMessage(e, 'Could not load the 3D map.')
    } finally {
      loading.value = false
    }
  }

  async function fetchVersion(id: string): Promise<MapModelRow> {
    const res: any = await apiFetch(`/map-models/${id}`)
    return normalize(res.model)
  }

  /** Throws with a user-facing message; resolves with the ready version. */
  async function upload(set: MapFileSet, opts: { copyFrom?: string | null; preview?: Blob | null } = {}): Promise<MapModelRow> {
    abort?.abort()
    abort = new AbortController()
    const signal = abort.signal
    uploadError.value = ''
    uploadLoaded.value = 0
    phase.value = 'starting'
    const files = [
      { file: set.main, name: set.main.name.replace(/[^\w.-]/g, '_'), role: 'main' as const },
      ...[...set.assets].map(([name, file]) => ({ file, name, role: 'asset' as const })),
    ]
    const preview = opts.preview && opts.preview.size <= 2 * 1048576 ? opts.preview : null
    uploadTotal.value = files.reduce((s, f) => s + f.file.size, 0) + (preview?.size ?? 0)
    try {
      const start: any = await apiFetch(`/spaces/${spaceId}/map-models/uploads`, {
        method: 'POST',
        body: {
          format: set.format,
          files: files.map(f => ({ name: f.name, size: f.file.size, role: f.role })),
          preview: preview ? { size: preview.size, content_type: preview.type || 'image/webp' } : undefined,
          copy_from: opts.copyFrom ?? undefined,
        },
      })
      pendingModelId = start.model_id
      if (signal.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true })

      phase.value = 'uploading'
      const loadedBy = new Map<string, number>()
      const report = (name: string, n: number) => {
        loadedBy.set(name, n)
        uploadLoaded.value = [...loadedBy.values()].reduce((a, b) => a + b, 0)
      }
      const byName = new Map(files.map(f => [f.name, f.file]))
      const jobs: Array<{ name: string; url: string; type: string; blob: Blob }> = start.uploads.map((u: any) => ({ name: u.name, url: u.url, type: u.content_type, blob: byName.get(u.name)! }))
      if (start.preview && preview) jobs.push({ name: start.preview.name, url: start.preview.url, type: start.preview.content_type, blob: preview })
      // Two at a time: steady on mobile, still quick for a texture folder.
      const queue = [...jobs]
      async function worker() {
        for (let job = queue.shift(); job; job = queue.shift()) {
          let attempt = 0
          for (;;) {
            try {
              await putWithProgress(job.url, job.blob, job.type, n => report(job!.name, n), signal)
              break
            } catch (e: any) {
              if (e?.cancelled || ++attempt >= 3) throw e
              report(job.name, 0)
              await sleep(1500 * attempt)
            }
          }
        }
      }
      await Promise.all([worker(), worker()])

      return await finalize(start.model_id)
    } catch (e: any) {
      if (e?.cancelled || signal.aborted) {
        phase.value = 'cancelled'
        throw e
      }
      // Validation refusals (422) remove the version server-side; other
      // failures leave it, and Retry calls finalize again.
      phase.value = 'failed'
      uploadError.value = errMessage(e, 'The upload failed. Try again.')
      if (e?.status === 422 || e?.statusCode === 422) pendingModelId = null
      throw new Error(uploadError.value)
    }
  }

  async function finalize(modelId: string): Promise<MapModelRow> {
    phase.value = 'checking'
    let attempt = 0
    for (;;) {
      try {
        const res: any = await apiFetch(`/map-models/${modelId}/finalize`, { method: 'POST' })
        const row = normalize(res.model)
        pendingModelId = null
        phase.value = 'done'
        await load()
        return row
      } catch (e: any) {
        const status = e?.status ?? e?.statusCode
        if ((status === 503 || !status) && ++attempt < 3) { await sleep(2000 * attempt); continue }
        throw e
      }
    }
  }

  /** Retry after a failed check (files already uploaded). */
  async function retryFinalize(): Promise<MapModelRow | null> {
    if (!pendingModelId) return null
    uploadError.value = ''
    try {
      return await finalize(pendingModelId)
    } catch (e: any) {
      phase.value = 'failed'
      uploadError.value = errMessage(e, 'The check failed. Try again.')
      throw new Error(uploadError.value)
    }
  }

  async function cancel() {
    abort?.abort()
    const id = pendingModelId
    pendingModelId = null
    phase.value = 'cancelled'
    if (id) {
      try { await apiFetch(`/map-models/${id}/abort`, { method: 'POST' }) } catch { /* stale rows are swept after a day */ }
    }
  }

  function resetUpload() {
    phase.value = 'idle'
    uploadError.value = ''
    uploadLoaded.value = 0
  }

  async function activate(id: string) {
    const res: any = await apiFetch(`/map-models/${id}/activate`, { method: 'POST' })
    await load()
    return normalize(res.model)
  }

  async function deactivate() {
    await apiFetch(`/spaces/${spaceId}/map-models/deactivate`, { method: 'POST' })
    await load()
  }

  async function removeVersion(id: string) {
    await apiFetch(`/map-models/${id}`, { method: 'DELETE' })
    await load()
  }

  return {
    versions, active, loading, loadError,
    phase, uploadLoaded, uploadTotal, uploadError, hasPendingUpload: () => !!pendingModelId,
    load, fetchVersion, upload, retryFinalize, cancel, resetUpload, activate, deactivate, removeVersion,
  }
}
