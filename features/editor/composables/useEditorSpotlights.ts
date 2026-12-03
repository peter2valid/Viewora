// The tour's Object Spotlights in the editor: the list (for the settings
// panel) and each scene's published file (so the editor's viewer shows them).
// Made and published by Spotlight Studio (scripts/spotlight/); here they can
// be removed, or added from a .spotlight file.
import { onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import { useApiFetch } from '~/composables/useApiFetch'
import { SPOTLIGHT_RING_EVENT, setSpotlightUrls, type SpotlightRingMove } from '~/shared/spotlight'
import { BUNDLE_MAX_BYTES, parseBundle } from '~/shared/spotlight/bundle'
import type { SpotlightStyle } from '~/shared/spotlight/types'

export interface EditorSpotlight {
  id: string
  scene_id: string
  object_key: string
  data: { title: string; label?: string; lines?: string[]; zoom?: number; ring?: { yaw: number; pitch: number }; style?: SpotlightStyle }
  voice_url: string | null
  updated_at: string
}

/** rings: save rings dragged in the editor's preview (only the editor itself; one listener per page). */
export function useEditorSpotlights(spaceId: () => string | undefined | null, opts: { rings?: boolean } = {}) {
  const { apiFetch } = useApiFetch()
  const state = reactive({
    /** False until the backend's migration has run. */
    enabled: true,
    loaded: false,
    loading: false,
    busy: '' as string,
    rows: [] as EditorSpotlight[],
    sceneNames: {} as Record<string, string>,
    /** The last ring move that failed, shown in the panel. */
    moveError: '',
  })

  async function refresh() {
    const id = spaceId()
    if (!id) return
    state.loading = true
    try {
      const r = await apiFetch(`/spaces/${id}/spotlights`) as any
      state.enabled = r.enabled !== false
      state.rows = r.spotlights ?? []
      state.sceneNames = Object.fromEntries((r.scenes ?? []).map((s: any) => [s.id, s.name]))
      const files = new Map<string, string>((r.files ?? []).map((f: any) => [f.scene_id, f.url]))
      // Every scene of the tour: its file, or none (so a deleted one goes away).
      setSpotlightUrls((r.scenes ?? []).map((s: any) => [s.id, files.get(s.id) ?? null] as const))
      state.loaded = true
    } catch {
      // Not fatal: the editor works without them. The panel offers a retry.
    } finally {
      state.loading = false
    }
  }

  function forScene(sceneId: string | null | undefined): EditorSpotlight[] {
    return sceneId ? state.rows.filter(r => r.scene_id === sceneId) : []
  }

  async function remove(row: EditorSpotlight) {
    state.busy = row.id
    try {
      await apiFetch(`/scenes/${row.scene_id}/spotlights/${row.object_key}`, { method: 'DELETE' })
      await refresh()
    } finally {
      state.busy = ''
    }
  }

  /** Adds (or replaces) the object in a .spotlight file. Returns the scene it went to. */
  async function upload(file: File): Promise<{ sceneId: string; title: string }> {
    if (file.size > BUNDLE_MAX_BYTES) throw new Error('That file is too big to be a spotlight.')
    const b = parseBundle(await file.text())
    if (typeof b === 'string') throw new Error(b)
    if (!(b.scene in state.sceneNames)) throw new Error('That spotlight was made for a scene of another tour.')
    state.busy = 'upload'
    try {
      await apiFetch(`/scenes/${b.scene}/spotlights/${b.key}`, {
        method: 'PUT',
        body: { data: b.data, source: b.source ?? null, ...(b.voice !== undefined ? { voice: b.voice } : {}) },
      })
      await refresh()
      return { sceneId: b.scene, title: String(b.data.title) }
    } finally {
      state.busy = ''
    }
  }

  /** Puts a ring somewhere else (dragged in the preview), or back on its object (null). */
  async function moveRing(sceneId: string, key: string, ring: { yaw: number; pitch: number } | null) {
    state.moveError = ''
    try {
      await apiFetch(`/scenes/${sceneId}/spotlights/${key}`, { method: 'PATCH', body: { ring } })
      await refresh()
    } catch (e: any) {
      state.moveError = e?.data?.statusMessage || 'The ring could not be moved. Try again.'
      await refresh() // shows it where it really is
    }
  }

  /** One look for every spotlight in these scenes (null: the whole tour); null style: the default look. */
  async function setStyle(sceneIds: string[] | null, style: SpotlightStyle | null): Promise<number> {
    const id = spaceId()
    if (!id) return 0
    state.busy = 'style'
    try {
      const r = await apiFetch(`/spaces/${id}/spotlights/style`, { method: 'POST', body: { scene_ids: sceneIds, style } }) as any
      await refresh()
      return Number(r?.updated ?? 0)
    } finally {
      state.busy = ''
    }
  }

  // A ring dropped in the editor's preview (shared/spotlight announces it).
  const onRing = (e: Event) => {
    const d = (e as CustomEvent<SpotlightRingMove>).detail
    if (d && state.rows.some(r => r.scene_id === d.sceneId && r.object_key === d.key)) {
      void moveRing(d.sceneId, d.key, { yaw: d.yaw, pitch: d.pitch })
    }
  }
  if (opts.rings) {
    onMounted(() => window.addEventListener(SPOTLIGHT_RING_EVENT, onRing))
    onBeforeUnmount(() => window.removeEventListener(SPOTLIGHT_RING_EVENT, onRing))
  }

  watch(spaceId, () => { void refresh() }, { immediate: true })

  return { state, refresh, forScene, remove, upload, moveRing, setStyle }
}
