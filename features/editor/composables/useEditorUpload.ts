import { sceneNameFromFile } from '~/shared/utils/sceneName'
import { ref, watch, type Ref } from 'vue'
import { navigateTo } from '#imports'
import { toast } from 'vue-sonner'
import { withRetry } from '~/shared/utils/retry'
import { sortBySequenceNumber } from '~/shared/utils/sceneOrder'
import { useApiFetch } from '~/composables/useApiFetch'
import { mapDbHotspot, mapDbHotspots, type EditorHotspot } from '~/features/editor/mappers'
import { hotspotToPayload } from '~/features/editor/hotspotPayload'
import { convertPhotoToPanorama, isEquirectangular, readImageSize } from '~/shared/utils/photoToPanorama'
import { alreadyUploaded, fingerprintFile, type KnownScene } from '~/shared/utils/uploadDedupe'

export type SceneUploadState = 'queued' | 'signing' | 'uploading' | 'registering' | 'processing' | 'ready' | 'failed'

type PersistedLocalScene = {
  id: string
  name: string
  order_index: number
  status: 'processing'
  _local: true
}

type EditorRecoverySnapshot = {
  selectedSceneId: string
  localScenes: PersistedLocalScene[]
  sceneUploadStateById: Record<string, SceneUploadState>
  scenePreviewById: Record<string, string>
}

const VALID_UPLOAD_STATES = new Set<string>(['queued', 'signing', 'uploading', 'registering', 'processing', 'ready', 'failed'])

export function isLocalSceneId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith('local_scene_')
}

export function useEditorUpload(
  spaceId: string,
  uploadFile: (file: File, type: string, callbacks: { onRegister: (r: any) => Promise<void>; onError: (err: any, msg: string) => void }) => Promise<unknown>,
  scenes: Ref<any[]>,
  selectedSceneId: Ref<string>,
  hotspotsByScene: Ref<Record<string, EditorHotspot[]>>,
  showToast: (msg: string, type?: 'success' | 'error') => void,
  fetchScenes: () => Promise<void>,
  inlineEditMode: Ref<boolean>,
) {
  const { apiFetch } = useApiFetch()
  const { $posthog } = useNuxtApp() as any

  const pendingScenePreviewById = ref<Record<string, string>>({})
  const sceneUploadStateById = ref<Record<string, SceneUploadState>>({})
  const canvasFileInput = ref<HTMLInputElement | null>(null)
  const addSceneFileInput = ref<HTMLInputElement | null>(null)

  // Full-resolution blob: URLs held for the PSV viewer while a file is uploading.
  // Separate from pendingScenePreviewById (which holds small data: thumbnails for the dock).
  const localPanoramaUrlById = ref<Record<string, string>>({})

  function setLocalPanoramaUrl(sceneId: string, url: string) {
    localPanoramaUrlById.value = { ...localPanoramaUrlById.value, [sceneId]: url }
  }

  function moveLocalPanoramaUrl(fromId: string, toId: string) {
    const url = localPanoramaUrlById.value[fromId]
    if (!url) return
    const next = { ...localPanoramaUrlById.value, [toId]: url }
    delete next[fromId]
    localPanoramaUrlById.value = next
  }

  function deleteLocalPanoramaUrl(sceneId: string) {
    if (!(sceneId in localPanoramaUrlById.value)) return
    const url = localPanoramaUrlById.value[sceneId]
    try { if (url?.startsWith('blob:')) window.URL.revokeObjectURL(url) } catch { /* best-effort */ }
    const next = { ...localPanoramaUrlById.value }
    delete next[sceneId]
    localPanoramaUrlById.value = next
  }

  function revokeAllLocalPanoramaUrls() {
    for (const url of Object.values(localPanoramaUrlById.value)) {
      try { if (url?.startsWith('blob:')) window.URL.revokeObjectURL(url) } catch { /* best-effort */ }
    }
    localPanoramaUrlById.value = {}
  }

  // ── Preview URL helpers ───────────────────────────────────────

  function isBlobPreviewUrl(url: string | null | undefined): url is string {
    return typeof url === 'string' && url.startsWith('blob:')
  }

  function releasePreviewUrl(url: string | null | undefined) {
    if (typeof window === 'undefined') return
    if (!isBlobPreviewUrl(url)) return
    try { window.URL.revokeObjectURL(url) } catch { /* best-effort */ }
  }

  function replacePendingScenePreviewMap(next: Record<string, string>) {
    const nextUrls = new Set(Object.values(next))
    for (const url of Object.values(pendingScenePreviewById.value)) {
      if (!nextUrls.has(url)) releasePreviewUrl(url)
    }
    pendingScenePreviewById.value = next
  }

  function setPendingScenePreview(sceneId: string, url: string) {
    replacePendingScenePreviewMap({ ...pendingScenePreviewById.value, [sceneId]: url })
  }

  function deletePendingScenePreview(sceneId: string) {
    if (!(sceneId in pendingScenePreviewById.value)) return
    const next = { ...pendingScenePreviewById.value }
    delete next[sceneId]
    replacePendingScenePreviewMap(next)
  }

  function movePendingScenePreview(fromId: string, toId: string) {
    const preview = pendingScenePreviewById.value[fromId]
    if (!preview) return
    const next = { ...pendingScenePreviewById.value, [toId]: preview }
    delete next[fromId]
    replacePendingScenePreviewMap(next)
  }

  async function createPersistedScenePreview(file: File): Promise<string | null> {
    if (typeof window === 'undefined') return null
    const sourceUrl = window.URL.createObjectURL(file)
    let image: HTMLImageElement | null = null
    try {
      image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image()
        img.decoding = 'async'
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error('preview_load_failed'))
        img.src = sourceUrl
      })
      const maxWidth = 360
      const maxHeight = 220
      const width = image.naturalWidth || image.width || maxWidth
      const height = image.naturalHeight || image.height || maxHeight
      const scale = Math.min(1, maxWidth / width, maxHeight / height)
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return null
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      const url = canvas.toDataURL('image/jpeg', 0.78)
      canvas.width = 0
      return url
    } catch {
      return null
    } finally {
      // Drop the full-size decode now (an 8K panorama is ~130 MB once decoded), not at the next GC.
      if (image) image.src = ''
      window.URL.revokeObjectURL(sourceUrl)
    }
  }

  // ── Upload state helpers ──────────────────────────────────────

  function setSceneUploadState(sceneId: string, state: SceneUploadState) {
    sceneUploadStateById.value = { ...sceneUploadStateById.value, [sceneId]: state }
  }

  function removeSceneUploadState(sceneId: string) {
    if (!(sceneId in sceneUploadStateById.value)) return
    const next = { ...sceneUploadStateById.value }
    delete next[sceneId]
    sceneUploadStateById.value = next
  }

  // ── Optimistic scene helpers ──────────────────────────────────

  function createOptimisticLocalScene(file: File, previewUrl?: string, options?: { select?: boolean }): string {
    const id = `local_scene_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    // After the last scene, not at scenes.length: deletes leave gaps in
    // order_index, so the count can land in the middle of the tour.
    const orderIndex = scenes.value.reduce((max, s) => Math.max(max, Number(s.order_index ?? -1)), -1) + 1
    const name = deriveSceneName(file.name, orderIndex + 1)
    scenes.value = [...scenes.value, {
      id, name, status: 'processing', order_index: orderIndex,
      raw_image_url: null, thumbnail_url: null, tile_manifest_url: null, _local: true,
    }]
    setSceneUploadState(id, 'queued')
    if (options?.select) selectedSceneId.value = id
    hotspotsByScene.value = { ...hotspotsByScene.value, [id]: hotspotsByScene.value[id] ?? [] }
    if (previewUrl) setPendingScenePreview(id, previewUrl)
    return id
  }

  function removeOptimisticLocalScene(localSceneId: string) {
    scenes.value = scenes.value.filter((s) => s.id !== localSceneId)
    const next = { ...hotspotsByScene.value }
    delete next[localSceneId]
    hotspotsByScene.value = next
    deletePendingScenePreview(localSceneId)
    deleteLocalPanoramaUrl(localSceneId)
    removeSceneUploadState(localSceneId)
    if (selectedSceneId.value === localSceneId) {
      selectedSceneId.value = scenes.value[0]?.id || ''
    }
  }

  function mapSceneLinkTargets(fromSceneId: string, toSceneId: string) {
    const next: Record<string, EditorHotspot[]> = {}
    for (const [sceneId, list] of Object.entries(hotspotsByScene.value)) {
      next[sceneId] = (list ?? []).map((h) =>
        h.type === 'scene_link' && h.targetSceneId === fromSceneId
          ? { ...h, targetSceneId: toSceneId }
          : h
      )
    }
    hotspotsByScene.value = next
  }

  // ── Pending hotspot sync ──────────────────────────────────────

  async function syncPendingHotspotsForScene(sceneId: string) {
    const pending = (hotspotsByScene.value[sceneId] ?? []).filter((h) => h._pending)
    if (!pending.length) return
    for (const hs of pending) {
      // Same builder as the live editor, so icon/colours/land data survive.
      const payload = hotspotToPayload(hs)
      try {
        const response = await apiFetch<any>(`/scenes/${sceneId}/hotspots`, { method: 'POST', body: payload })
        const created = (response as any)?.hotspot
        if (!created) continue
        const mapped = mapDbHotspot(created)
        hotspotsByScene.value = {
          ...hotspotsByScene.value,
          [sceneId]: (hotspotsByScene.value[sceneId] ?? []).map((x) => x.id === hs.id ? mapped : x),
        }
      } catch {
        hotspotsByScene.value = {
          ...hotspotsByScene.value,
          [sceneId]: (hotspotsByScene.value[sceneId] ?? []).map((x) => {
            if (x.id !== hs.id) return x
            const { _pending, ...rest } = x
            return rest
          }),
        }
      }
    }
  }

  // ── Scene creation ────────────────────────────────────────────

  function deriveSceneName(fileName: string, sceneNumber: number): string {
    return sceneNameFromFile(fileName, sceneNumber)
  }

  async function createSceneWithPanorama(rawImageUrl: string, name?: string, localSceneId?: string, initialPitchDeg = 0, sourceHash?: string | null) {
    const sceneNumber = (scenes.value?.length || 0) + 1
    // The dock slot this upload was given (file-number order). Without it the
    // server numbers scenes in the order their uploads happen to finish, so
    // 038 could land before 037. A taken slot falls back to the end.
    const localOrder = localSceneId ? scenes.value.find((s) => s.id === localSceneId)?.order_index : undefined
    // Retried through short outages. A try that timed out may still have
    // created the scene, so each retry first looks for it by its photo.
    const createdScene = await withRetry(async (attempt) => {
      if (attempt > 0) {
        const existing = await apiFetch<any>(`/spaces/${spaceId}/scenes`, { timeout: 30_000 })
        const body = existing?.data ?? existing
        const list = Array.isArray(body) ? body : body?.scenes
        const found = Array.isArray(list) ? list.find((s: any) => s?.raw_image_url === rawImageUrl) : null
        if (found) return found
      }
      const response = await apiFetch<any>(`/spaces/${spaceId}/scenes`, {
        method: 'POST',
        body: {
          name: name || `Scene ${sceneNumber}`,
          ...(Number.isInteger(localOrder) && localOrder >= 0 ? { order_index: localOrder } : {}),
          raw_image_url: rawImageUrl,
          initial_yaw: 0,
          initial_pitch: Math.max(-90, Math.min(90, Math.round(initialPitchDeg))),
          ...(sourceHash ? { source_hash: sourceHash } : {}),
        },
        timeout: 45_000,
      })
      return (response as any)?.scene || response
    })
    if (createdScene?.id) {
      const shouldSelectCreatedScene = localSceneId
        ? selectedSceneId.value === localSceneId
        : (!selectedSceneId.value && scenes.value.length === 0)

      if (localSceneId && isLocalSceneId(localSceneId)) {
        scenes.value = scenes.value.map((s) => s.id === localSceneId ? createdScene : s)
        if (selectedSceneId.value === localSceneId) selectedSceneId.value = createdScene.id
        const currentState = sceneUploadStateById.value[localSceneId]
        if (currentState) {
          setSceneUploadState(createdScene.id, backendSceneStatusToUploadState(createdScene.status))
          removeSceneUploadState(localSceneId)
        }
        if (hotspotsByScene.value[localSceneId]) {
          hotspotsByScene.value = { ...hotspotsByScene.value, [createdScene.id]: hotspotsByScene.value[localSceneId] }
          const next = { ...hotspotsByScene.value }
          delete next[localSceneId]
          hotspotsByScene.value = next
        } else {
          hotspotsByScene.value = { ...hotspotsByScene.value, [createdScene.id]: [] }
        }
        mapSceneLinkTargets(localSceneId, createdScene.id)
        movePendingScenePreview(localSceneId, createdScene.id)
        savedSceneIdByLocal.set(localSceneId, createdScene.id)
        moveLocalPanoramaUrl(localSceneId, createdScene.id)
        await syncPendingHotspotsForScene(createdScene.id)
      } else {
        scenes.value = [...scenes.value, createdScene]
        hotspotsByScene.value = { ...hotspotsByScene.value, [createdScene.id]: [] }
        setSceneUploadState(createdScene.id, backendSceneStatusToUploadState(createdScene.status))
      }

      if (shouldSelectCreatedScene) selectedSceneId.value = createdScene.id
    }
    return createdScene?.id ? createdScene : null
  }

  // ── Enqueue upload flow ───────────────────────────────────────

  /**
   * Normal (non-360) photos are reprojected into a 2:1 panorama in the browser
   * before upload — previously they were uploaded as-is and the viewer
   * stretched a 4:3 photo around the whole sphere. See shared/utils/photoToPanorama.ts.
   * Returns the file to upload plus the pitch the scene should open at.
   */
  async function prepareForPanorama(file: File): Promise<{ file: File; initialPitchDeg: number }> {
    const size = await readImageSize(file)
    if (!size || isEquirectangular(size.width, size.height)) return { file, initialPitchDeg: 0 }
    const toastId = toast.loading(`Turning ${file.name} into a 360° view…`)
    try {
      const result = await convertPhotoToPanorama(file)
      toast.success(
        result.sourceKind === 'strip'
          ? `${file.name}: panorama wrapped into 360°`
          : `${file.name}: normal photo placed in 360° (≈${result.horizontalFovDeg}° wide${result.initialPitchDeg ? `, camera tilt ${result.initialPitchDeg}°` : ''})`,
        { id: toastId },
      )
      $posthog?.capture('photo_converted_to_360', { source_kind: result.sourceKind, fov: result.horizontalFovDeg, pitch: result.initialPitchDeg })
      return { file: result.file, initialPitchDeg: result.initialPitchDeg }
    } catch (err) {
      toast.error(`Couldn't convert ${file.name} — uploading it unchanged.`, { id: toastId })
      return { file, initialPitchDeg: 0 }
    }
  }

  /** Local scene id -> its id once saved, for a thumbnail that finishes after the save. */
  const savedSceneIdByLocal = new Map<string, string>()

  /** Dock thumbnails, one panorama decoded at a time, so memory stays at one image however many are uploaded. */
  async function makeThumbnailsOneByOne(items: Array<{ file: File; localSceneId: string }>) {
    for (const item of items) {
      const preview = await createPersistedScenePreview(item.file)
      if (!preview) continue
      // The scene may already be saved under its server id (its own thumbnail can take a while longer).
      const id = scenes.value.some(s => s.id === item.localSceneId) ? item.localSceneId : savedSceneIdByLocal.get(item.localSceneId)
      if (id) setPendingScenePreview(id, preview)
    }
  }

  /** Fingerprints of photos uploading right now, so dropping the folder twice doesn't send them twice. */
  const inFlightHashes = new Set<string>()

  /**
   * Leave out the photos already in this tour (re-uploading a folder after
   * some failed). Fingerprints are worked out here, one file at a time.
   * If the check itself fails, everything uploads as before.
   */
  async function skipAlreadyUploaded(files: File[]): Promise<{ files: File[]; hashes: (string | null)[]; skipped: number }> {
    const toastId = files.length > 1 ? toast.loading(`Checking which of ${files.length} photos are already in this tour…`) : undefined
    try {
      const res = await apiFetch<any>(`/spaces/${spaceId}/scenes/fingerprints`, { timeout: 30_000 })
      const known: KnownScene[] = Array.isArray(res?.scenes) ? res.scenes : []
      const hashes: (string | null)[] = []
      for (const f of files) hashes.push(await fingerprintFile(f))
      const known2 = [...known, ...[...inFlightHashes].map(h => ({ source_hash: h, file_size: null }))]
      const dup = alreadyUploaded(files.map((f, i) => ({ hash: hashes[i] ?? null, size: f.size })), known2)
      const keep = files.map((_, i) => i).filter(i => !dup[i])
      return { files: keep.map(i => files[i]!), hashes: keep.map(i => hashes[i] ?? null), skipped: files.length - keep.length }
    } catch {
      return { files, hashes: files.map(() => null), skipped: 0 }
    } finally {
      if (toastId !== undefined) toast.dismiss(toastId)
    }
  }

  async function enqueuePanoramaFiles(rawFiles: File[]) {
    if (!rawFiles.length) return
    const picked = await skipAlreadyUploaded(sortBySequenceNumber(rawFiles))
    if (picked.skipped) {
      showToast(picked.files.length
        ? `${picked.skipped} of ${rawFiles.length} photos are already in this tour. Uploading the other ${picked.files.length}.`
        : rawFiles.length === 1 ? 'This photo is already in this tour.' : `All ${rawFiles.length} photos are already in this tour.`)
    }
    if (!picked.files.length) return
    for (const h of picked.hashes) if (h) inFlightHashes.add(h)
    const sceneCountBeforeUpload = scenes.value.length
    const shouldSelectFirst = !selectedSceneId.value && scenes.value.length === 0

    // Sequential: conversion is CPU/memory heavy, and phones can't hold several at once.
    const prepared: Array<{ file: File; initialPitchDeg: number }> = []
    for (const f of picked.files) prepared.push(await prepareForPanorama(f))
    const files = prepared.map(p => p.file)
    // Photos that didn't make it, for one summary at the end with a retry.
    const failed: Array<{ file: File; reason: string }> = []
    const batch = files.length > 1
    let added = 0
    let overLimit = 0

    // Every scene shows in the dock at once; its small thumbnail follows. The dock used to show the
    // full-size file and decode every panorama at the same time to make thumbnails: 70 panoramas at
    // ~130 MB each decoded is gigabytes, and the browser was killed for running out of memory.
    const queued = files.map((file, idx) => {
      const psvBlobUrl = URL.createObjectURL(file) // a reference to the file, not a decoded copy
      const localSceneId = createOptimisticLocalScene(file, undefined, { select: shouldSelectFirst && idx === 0 })
      setLocalPanoramaUrl(localSceneId, psvBlobUrl)
      return { file, localSceneId }
    })
    void makeThumbnailsOneByOne(queued)

    // Max 3 concurrent uploads — each presign hits Redis + 3 Supabase queries.
    // Firing all N at once can OOM-kill the API pod (400-640 MB cap on Railway).
    // Sliding window: as soon as one slot frees up the next file starts immediately,
    // rather than waiting for an entire batch of 3 to finish before starting the next.
    const CONCURRENCY = 3
    let active = 0
    let next = 0
    await new Promise<void>((resolve) => {
      function pump() {
        while (active < CONCURRENCY && next < queued.length) {
          const item = queued[next]
          const idx = next
          next++
          active++
          setSceneUploadState(item.localSceneId, 'signing')
          uploadFile(item.file, 'panorama', {
            onRegister: async (record: any) => {
              setSceneUploadState(item.localSceneId, 'registering')
              const sceneName = deriveSceneName(item.file.name, sceneCountBeforeUpload + idx + 1)
              try {
                const createdScene = await createSceneWithPanorama(record.public_url, sceneName, item.localSceneId, prepared[idx]?.initialPitchDeg ?? 0, picked.hashes[idx])
                if (createdScene) {
                  added++
                  setSceneUploadState(createdScene.id, 'ready')
                  inlineEditMode.value = true
                  if (sceneCountBeforeUpload === 0 && idx === 0) {
                    showToast('Scene ready. Click anywhere in the viewer to add your first hotspot')
                  } else if (!batch) {
                    showToast(`${createdScene.name || 'Scene'} added`)
                  }
                  $posthog?.capture('scene_uploaded', { space_id: spaceId, scene_count: scenes.value.length })
                }
              } catch (err: any) {
                if (err?.data?.code === 'SCENE_LIMIT_REACHED') {
                  // No point leaving a "failed, retry?" scene chip — the upload
                  // itself succeeded, it's the scene record that will never be
                  // created until the user upgrades. Roll it back entirely.
                  removeOptimisticLocalScene(item.localSceneId)
                  // Once per upload, not once per photo over the limit.
                  if (overLimit++ === 0) toast.error(
                    err.data?.statusMessage || `Scene limit reached (${err.data?.limit ?? ''} per tour). Upgrade to add more.`,
                    { action: { label: 'Upgrade', onClick: () => navigateTo('/app/billing') } }
                  )
                } else {
                  setSceneUploadState(item.localSceneId, 'failed')
                  removeOptimisticLocalScene(item.localSceneId)
                  failed.push({ file: picked.files[idx]!, reason: "its scene couldn't be created" })
                  if (!batch) showToast(`${item.file.name} uploaded but its scene couldn't be created. Add the photo again.`, 'error')
                }
              }
            },
            onError: (err: any, humanError: string) => {
              setSceneUploadState(item.localSceneId, 'failed')
              removeOptimisticLocalScene(item.localSceneId)
              failed.push({ file: picked.files[idx]!, reason: humanError })
              if (!batch) showToast(humanError, 'error')
            },
          }).finally(() => {
            active--
            if (next < queued.length) {
              pump()
            } else if (active === 0) {
              resolve()
            }
          })
        }
        if (next >= queued.length && active === 0) resolve()
      }
      pump()
    })
    for (const h of picked.hashes) if (h) inFlightHashes.delete(h)
    if (batch) reportBatch(files.length, added, failed, overLimit)
  }

  /** One summary for a multi-photo upload: how many made it, which didn't, and a retry. */
  function reportBatch(total: number, added: number, failed: Array<{ file: File; reason: string }>, overLimit: number) {
    if (!failed.length) {
      if (added === total) showToast(`All ${total} photos added`)
      else if (overLimit) showToast(`${added} of ${total} photos added. The rest are over this tour's scene limit.`, 'error')
      return
    }
    const names = failed.map(f => f.file.name)
    const list = names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ')
    const reasons = [...new Set(failed.map(f => f.reason))]
    toast.error(`${added} of ${total} added. ${failed.length} didn't upload: ${list}`, {
      description: reasons.length === 1 ? reasons[0] : 'Uploading them again skips the ones already in the tour.',
      duration: Infinity,
      action: { label: 'Retry these', onClick: () => { void enqueuePanoramaFiles(failed.map(f => f.file)) } },
    })
    console.warn('[Viewora] Photos that did not upload:', names)
  }

  // ── Event handlers ────────────────────────────────────────────

  async function handlePanoramaUpload(e: Event) {
    const input = e.target as HTMLInputElement
    const files = Array.from(input.files || [])
    if (!files.length) return
    input.value = ''
    if (files.length > 1) showToast(`Uploading ${files.length} scenes in background...`)
    await enqueuePanoramaFiles(files)
  }

  async function handleViewerCanvasUpload(file?: File) {
    if (file) await enqueuePanoramaFiles([file])
    else canvasFileInput.value?.click()
  }

  async function handleAddSceneFileChange(e: Event) {
    const input = e.target as HTMLInputElement
    const files = Array.from(input.files || [])
    if (!files.length) return
    input.value = ''
    if (files.length > 1) showToast(`Adding ${files.length} scenes in background...`)
    await enqueuePanoramaFiles(files)
  }

  // ── Status helpers ────────────────────────────────────────────

  function backendSceneStatusToUploadState(status?: string | null): SceneUploadState {
    if (!status) return 'ready'
    if (status === 'ready' || status === 'complete') return 'ready'
    if (status === 'failed' || status === 'error') return 'failed'
    if (['queued', 'pending', 'processing', 'signing', 'uploading', 'registering'].includes(status)) return 'processing'
    return 'ready'
  }

  function sceneHasRenderableImage(scene: any): boolean {
    if (!scene) return false
    if (scene.id && pendingScenePreviewById.value[scene.id]) return true
    return Boolean(scene.raw_image_url || scene.thumbnail_url || scene.tile_manifest_url)
  }

  function scenePreviewUrl(scene: any): string | null {
    if (!scene) return null
    return pendingScenePreviewById.value[scene.id] || scene.thumbnail_url || scene.raw_image_url || scene.tile_manifest_url || null
  }

  // ── Session-storage recovery snapshot ────────────────────────

  function storageKey() { return `viewora:editor-recovery:${spaceId}` }

  function readRecoverySnapshot(): EditorRecoverySnapshot | null {
    if (typeof window === 'undefined') return null
    try {
      const raw = window.sessionStorage.getItem(storageKey())
      if (!raw) return null
      const parsed = JSON.parse(raw) as Partial<EditorRecoverySnapshot>

      const safePreviewById: Record<string, string> = {}
      if (parsed.scenePreviewById && typeof parsed.scenePreviewById === 'object') {
        for (const [id, preview] of Object.entries(parsed.scenePreviewById as Record<string, unknown>)) {
          if (!isLocalSceneId(id)) continue
          if (typeof preview !== 'string' || !preview.startsWith('data:image/') || preview.length > 600_000) continue
          safePreviewById[id] = preview
        }
      }

      const safeLocalScenes: PersistedLocalScene[] = []
      if (Array.isArray(parsed.localScenes)) {
        for (const item of parsed.localScenes) {
          if (!item || typeof item !== 'object') continue
          if (!isLocalSceneId(item.id) || item._local !== true || item.status !== 'processing' || typeof item.order_index !== 'number') continue
          safeLocalScenes.push(item as PersistedLocalScene)
        }
      }

      const safeUploadState: Record<string, SceneUploadState> = {}
      if (parsed.sceneUploadStateById && typeof parsed.sceneUploadStateById === 'object') {
        for (const [id, state] of Object.entries(parsed.sceneUploadStateById as Record<string, unknown>)) {
          if (!isLocalSceneId(id) || typeof state !== 'string' || !VALID_UPLOAD_STATES.has(state)) continue
          safeUploadState[id] = state as SceneUploadState
        }
      }

      return {
        selectedSceneId: typeof parsed.selectedSceneId === 'string' ? parsed.selectedSceneId : '',
        localScenes: safeLocalScenes,
        sceneUploadStateById: safeUploadState,
        scenePreviewById: safePreviewById,
      }
    } catch {
      return null
    }
  }

  function getLocalScenes(): PersistedLocalScene[] {
    return scenes.value.filter((s) => isLocalSceneId(s?.id)) as PersistedLocalScene[]
  }

  function writeRecoverySnapshot() {
    if (typeof window === 'undefined') return
    const localScenes = getLocalScenes()
    const activeLocalState: Record<string, SceneUploadState> = {}
    const activeLocalPreviews: Record<string, string> = {}
    for (const scene of localScenes) {
      const state = sceneUploadStateById.value[scene.id]
      if (state) activeLocalState[scene.id] = state
      const preview = pendingScenePreviewById.value[scene.id]
      if (preview && !isBlobPreviewUrl(preview)) activeLocalPreviews[scene.id] = preview
    }
    if (!localScenes.length && !Object.keys(activeLocalState).length && !Object.keys(activeLocalPreviews).length) {
      window.sessionStorage.removeItem(storageKey())
      return
    }
    const snapshot: EditorRecoverySnapshot = {
      selectedSceneId: isLocalSceneId(selectedSceneId.value) ? selectedSceneId.value : '',
      localScenes,
      sceneUploadStateById: activeLocalState,
      scenePreviewById: activeLocalPreviews,
    }
    try {
      window.sessionStorage.setItem(storageKey(), JSON.stringify(snapshot))
    } catch {
      try {
        window.sessionStorage.setItem(storageKey(), JSON.stringify({ ...snapshot, scenePreviewById: {} } satisfies EditorRecoverySnapshot))
      } catch {
        window.sessionStorage.removeItem(storageKey())
      }
    }
  }

  /**
   * Uploads that were still running when the page went away (reload, crash,
   * lost connection) can't continue: the photo only lived in that page. They
   * used to come back as scenes stuck "processing" forever, with the top-bar
   * spinner never stopping. Now they're dropped and the user is told which
   * photos to add again. Any that did finish on the server show up from the
   * normal scene load.
   */
  function hydrateRecoverySnapshot() {
    const snapshot = readRecoverySnapshot()
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(storageKey())
    if (!snapshot?.localScenes.length) return
    const names = snapshot.localScenes.map((s: any) => s.name).filter(Boolean) as string[]
    const n = snapshot.localScenes.length
    const listed = names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : '')
    toast.warning(`${n} upload${n === 1 ? ' was' : 's were'} interrupted. Add ${n === 1 ? 'that photo' : 'those photos'} again${listed ? `: ${listed}` : ''}.`, { duration: 15000 })
  }

  // Debounced snapshot write on relevant state changes
  let snapshotDebounce: ReturnType<typeof setTimeout> | null = null
  watch([scenes, sceneUploadStateById, selectedSceneId, pendingScenePreviewById], () => {
    if (snapshotDebounce) clearTimeout(snapshotDebounce)
    snapshotDebounce = setTimeout(() => {
      snapshotDebounce = null
      writeRecoverySnapshot()
    }, 300)
  }, { deep: true })

  return {
    // State
    pendingScenePreviewById,
    localPanoramaUrlById,
    sceneUploadStateById,
    canvasFileInput,
    addSceneFileInput,
    // Utilities
    isLocalSceneId,
    isBlobPreviewUrl,
    backendSceneStatusToUploadState,
    sceneHasRenderableImage,
    scenePreviewUrl,
    replacePendingScenePreviewMap,
    deleteLocalPanoramaUrl,
    revokeAllLocalPanoramaUrls,
    // Scene helpers
    createOptimisticLocalScene,
    removeOptimisticLocalScene,
    setSceneUploadState,
    removeSceneUploadState,
    mapSceneLinkTargets,
    createSceneWithPanorama,
    // Handlers
    handlePanoramaUpload,
    handleViewerCanvasUpload,
    handleAddSceneFileChange,
    enqueuePanoramaFiles,
    syncPendingHotspotsForScene,
    // Recovery
    hydrateRecoverySnapshot,
  }
}
