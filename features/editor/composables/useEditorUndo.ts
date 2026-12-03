import { nextTick, type Ref } from 'vue'
import { mapDbHotspot, type EditorHotspot } from '~/features/editor/mappers'
import { hotspotToPayload } from '~/features/editor/hotspotPayload'
import { isLocalSceneId } from '~/features/editor/composables/useEditorUpload'
import { changedFields, diffById, reversed, type Change } from '~/features/editor/history/editorDiff'
import type { EditorHistory } from '~/features/editor/history/editorHistory'
import type { SerialWrites, WriteTracker } from '~/shared/utils/editorWrites'

// Undo / Redo for what the editor changes on screen: hotspots (add, move, edit,
// delete, paste style, grid split, AI edits), scene names, start views and
// categories, the scene order, and the tour's viewer options (start scene,
// where each scene shows, dock). capture() wraps an action, compares the
// editor before and after it, and records the difference; undo / redo save
// that difference back to the server. Scene deletes and photo replaces are
// recorded by their own code (they need the server's help to go back).

type HRow = { id: string; sceneId: string; h: EditorHotspot; key: string }
type SceneRow = { id: string; name: string; initial_yaw: number; initial_pitch: number; group_name: string | null }
type Snap = { hs: HRow[]; scenes: SceneRow[]; order: string[]; vo: string }

const SCENE_FIELDS = ['name', 'initial_yaw', 'initial_pitch'] as const

export function useEditorUndo(deps: {
  history: EditorHistory
  apiFetch: (url: string, opts?: any) => Promise<any>
  spaceId: string
  hotspotsByScene: Ref<Record<string, EditorHotspot[]>>
  scenes: Ref<any[]>
  writes: WriteTracker
  serial: SerialWrites
  /** temp id -> real id once its create landed (from useHotspotEditor). */
  liveHotspotId: (id: string) => string
  /** Placed but not saved yet (its quick editor is open). */
  isDraftHotspot: (h: EditorHotspot) => boolean
  viewerOptions: () => Record<string, any>
  setViewerOptionsLocal: (o: Record<string, any>) => void
  reorderScenes: (ids: string[]) => unknown
}) {
  const { history, apiFetch } = deps

  function snap(): Snap {
    const hs: HRow[] = []
    for (const [sceneId, list] of Object.entries(deps.hotspotsByScene.value)) {
      if (isLocalSceneId(sceneId)) continue
      for (const h of list ?? []) {
        if (deps.isDraftHotspot(h)) continue
        hs.push({ id: deps.liveHotspotId(h.id), sceneId, h, key: sceneId + JSON.stringify(hotspotToPayload(h)) })
      }
    }
    const live = deps.scenes.value.filter(s => s?.id && !isLocalSceneId(s.id))
    return {
      hs,
      scenes: live.map(s => ({ id: s.id, name: s.name ?? '', initial_yaw: Number(s.initial_yaw ?? 0), initial_pitch: Number(s.initial_pitch ?? 0), group_name: s.group_name ?? null })),
      order: live.slice().sort((a, b) => Number(a.order_index || 0) - Number(b.order_index || 0)).map(s => s.id),
      vo: JSON.stringify(deps.viewerOptions() ?? {}),
    }
  }

  // ── Applying a change ──────────────────────────────────────
  const rid = (id: string) => deps.liveHotspotId(history.resolve(deps.liveHotspotId(id)))
  function findHotspot(id: string): { sceneId: string; h: EditorHotspot } | null {
    for (const [sceneId, list] of Object.entries(deps.hotspotsByScene.value)) {
      const h = (list ?? []).find(x => x.id === id)
      if (h) return { sceneId, h }
    }
    return null
  }
  function setLocal(sceneId: string, id: string, next: EditorHotspot | null) {
    const list = deps.hotspotsByScene.value[sceneId] ?? []
    const has = list.some(h => h.id === id)
    deps.hotspotsByScene.value = {
      ...deps.hotspotsByScene.value,
      [sceneId]: next ? (has ? list.map(h => h.id === id ? next : h) : [...list, next]) : list.filter(h => h.id !== id),
    }
  }
  const stillSaving = () => new Error('That change is still saving. Try again in a moment.')

  async function applyHotspot(c: Change<HRow>) {
    if (c.before && !c.after) {
      const id = rid(c.before.id)
      if (id.startsWith('temp_')) throw stillSaving()
      const found = findHotspot(id)
      if (found) setLocal(found.sceneId, id, null)
      try {
        await deps.writes.track(id, deps.serial.run(id, () => apiFetch(`/hotspots/${id}`, { method: 'DELETE' })))
      } catch (e: any) {
        if (e?.status !== 404 && e?.statusCode !== 404) throw e
      }
      return
    }
    const target = c.after!
    const id = rid(c.before?.id ?? target.id)
    if (id.startsWith('temp_')) throw stillSaving()
    const payload = hotspotToPayload(target.h)
    const found = findHotspot(id)
    if (found) {
      setLocal(found.sceneId, id, { ...target.h, id })
      const res = await deps.writes.track(id, deps.serial.patch(id, payload, b => apiFetch(`/hotspots/${id}`, { method: 'PATCH', body: b }))) as any
      if (res?.hotspot) setLocal(found.sceneId, id, mapDbHotspot(res.hotspot))
      return
    }
    // Gone (a delete being undone): make it again; later entries follow the new id.
    const res = await deps.writes.track(`create:${target.sceneId}`, apiFetch(`/scenes/${target.sceneId}/hotspots`, { method: 'POST', body: payload })) as any
    const row = res?.hotspot ?? res?.data?.hotspot
    if (!row) throw new Error('The hotspot could not be put back.')
    const mapped = mapDbHotspot(row)
    deps.writes.touch(mapped.id)
    history.alias(target.id, mapped.id)
    if (c.before) history.alias(c.before.id, mapped.id)
    setLocal(target.sceneId, mapped.id, mapped)
  }

  async function applyScene(c: Change<SceneRow>) {
    const from = c.before!, to = c.after!
    if (!deps.scenes.value.some(s => s.id === to.id)) return // deleted since
    const body = changedFields(from as any, to as any, SCENE_FIELDS)
    const groupChanged = (from.group_name ?? null) !== (to.group_name ?? null)
    deps.scenes.value = deps.scenes.value.map(s => s.id === to.id ? { ...s, ...body, ...(groupChanged ? { group_name: to.group_name } : {}) } : s)
    if (Object.keys(body).length) {
      await deps.writes.track(to.id, deps.serial.patch(`scene:${to.id}`, body, b => apiFetch(`/scenes/${to.id}`, { method: 'PATCH', body: b })))
    }
    if (groupChanged) {
      await apiFetch(`/spaces/${deps.spaceId}/scenes/category`, { method: 'PATCH', body: { scene_ids: [to.id], group_name: to.group_name } })
    }
  }

  async function apply(hs: Change<HRow>[], sc: Change<SceneRow>[], order: string[] | null, vo: string | null) {
    for (const c of sc) await applyScene(c)
    for (const c of hs) await applyHotspot(c)
    if (order) {
      const now = deps.scenes.value.map(s => s.id)
      const kept = order.filter(id => now.includes(id))
      await deps.reorderScenes([...kept, ...now.filter(id => !kept.includes(id) && !isLocalSceneId(id))])
    }
    if (vo !== null) {
      const o = JSON.parse(vo)
      deps.setViewerOptionsLocal(o)
      await apiFetch(`/spaces/${deps.spaceId}/settings`, { method: 'PATCH', body: { viewer_options: o } })
    }
  }

  function record(label: string, before: Snap, after: Snap) {
    const hs = diffById(before.hs, after.hs, r => r.key)
    const sc = diffById(before.scenes, after.scenes, r => JSON.stringify(r)).filter(c => c.before && c.after)
    const both = (o: string[], other: string[]) => o.filter(id => other.includes(id))
    const o1 = both(before.order, after.order), o2 = both(after.order, before.order)
    const orderChanged = o1.join() !== o2.join()
    const voChanged = before.vo !== after.vo
    if (!hs.length && !sc.length && !orderChanged && !voChanged) return
    history.push({
      label,
      undo: () => apply(reversed(hs), reversed(sc), orderChanged ? before.order : null, voChanged ? before.vo : null),
      redo: () => apply(hs, sc, orderChanged ? after.order : null, voChanged ? after.vo : null),
    })
  }

  // ── Recording an action ────────────────────────────────────
  let depth = 0
  /** Wraps an editor action so it can be undone. Actions inside actions count as one. */
  function capture<F extends (...args: any[]) => any>(label: string, fn: F): F {
    return ((...args: any[]) => {
      if (history.isReplaying() || depth > 0) return fn(...args)
      const before = snap()
      depth++
      let out: any
      try { out = fn(...args) } catch (e) { depth--; throw e }
      const finish = () => { depth--; void nextTick().then(() => record(label, before, snap())) }
      if (out && typeof out.then === 'function') return out.finally(finish)
      finish()
      return out
    }) as F
  }

  return { capture }
}
