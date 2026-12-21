import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useApiFetch } from '~/composables/useApiFetch'
import type { MapDoc, MapModelRow } from '~/shared/utils/map3d/doc'
import { migrateMapDoc, serializeDoc } from '~/shared/utils/map3d/doc'
import { createDocHistory } from '~/shared/utils/map3d/history'
import { errMessage } from './useMap3dModel'

// The 3D map document being edited: undo/redo, debounced autosave with a
// visible state, retry with backoff, a local draft so a failed save or a
// closed tab loses nothing, and a revision check against other tabs.

export type SaveState = 'saved' | 'pending' | 'saving' | 'retrying' | 'offline' | 'conflict' | 'error'

const DEBOUNCE_MS = 900
const RETRY_MS = [2000, 5000, 15000, 30000]
const draftKey = (modelId: string) => `viewora:map3d-draft:${modelId}`

interface Draft { revision: number; doc: MapDoc; at: number }

function readDraft(modelId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(modelId))
    if (!raw) return null
    const d = JSON.parse(raw)
    const doc = migrateMapDoc(d?.doc)
    return doc ? { revision: Number(d.revision) || 0, doc, at: Number(d.at) || 0 } : null
  } catch { return null }
}
function writeDraft(modelId: string, d: Draft | null) {
  try {
    if (d) localStorage.setItem(draftKey(modelId), JSON.stringify(d))
    else localStorage.removeItem(draftKey(modelId))
  } catch { /* private mode / full storage: autosave still runs */ }
}

export function useMap3dDoc() {
  const { apiFetch } = useApiFetch()
  const modelId = ref<string | null>(null)
  const doc = shallowRef<MapDoc | null>(null)
  const revision = ref(0)
  const state = ref<SaveState>('saved')
  const lastError = ref('')
  const lastSavedAt = ref<number | null>(null)
  const conflict = shallowRef<MapModelRow | null>(null)
  const recoverable = shallowRef<Draft | null>(null)
  const unlinkedNotice = ref<string[]>([])
  const history = createDocHistory<MapDoc>({ equals: (a, b) => serializeDoc(a) === serializeDoc(b) })
  const historyTick = ref(0) // bumps so canUndo/canRedo recompute

  let savedJson = ''
  let timer: ReturnType<typeof setTimeout> | null = null
  let retryIdx = 0
  let inFlight: Promise<void> | null = null
  let gestureStart: MapDoc | null = null

  const dirty = computed(() => state.value !== 'saved')
  const canUndo = computed(() => (historyTick.value, history.canUndo()))
  const canRedo = computed(() => (historyTick.value, history.canRedo()))
  const undoLabel = computed(() => (historyTick.value, history.undoLabel()))
  const redoLabel = computed(() => (historyTick.value, history.redoLabel()))

  function open(row: MapModelRow) {
    flushTimer()
    modelId.value = row.id
    doc.value = row.doc
    revision.value = row.revision ?? 0
    savedJson = row.doc ? serializeDoc(row.doc) : ''
    state.value = 'saved'
    lastError.value = ''
    conflict.value = null
    history.clear()
    historyTick.value++
    // An unsaved draft from a failed save or a closed tab.
    const draft = readDraft(row.id)
    recoverable.value = draft && row.doc && serializeDoc(draft.doc) !== savedJson ? draft : null
    if (!recoverable.value) writeDraft(row.id, null)
  }

  /** Open a version and immediately save `next` over it (not an undo step). */
  function openWith(row: MapModelRow, next: MapDoc) {
    open(row)
    recoverable.value = null
    doc.value = next
    schedule(0)
  }

  function close() {
    flushTimer()
    modelId.value = null
    doc.value = null
    history.clear()
    historyTick.value++
  }

  /** A finished change: recorded for undo and saved. */
  function commit(label: string, next: MapDoc) {
    const before = gestureStart ?? doc.value
    gestureStart = null
    if (!before) return
    doc.value = next
    history.record(label, before, next)
    historyTick.value++
    schedule()
  }

  /** A change in progress (dragging a marker, moving a slider): shown, not yet recorded. */
  function preview(next: MapDoc) {
    if (!gestureStart) gestureStart = doc.value
    doc.value = next
  }

  /** End a preview gesture as one undo step. */
  function endGesture(label: string) {
    if (!gestureStart || !doc.value) { gestureStart = null; return }
    commit(label, doc.value)
  }

  function undo() {
    const r = history.undo()
    historyTick.value++
    if (r) { doc.value = r.doc; schedule() }
    return r?.label ?? null
  }
  function redo() {
    const r = history.redo()
    historyTick.value++
    if (r) { doc.value = r.doc; schedule() }
    return r?.label ?? null
  }

  function flushTimer() {
    if (timer) { clearTimeout(timer); timer = null }
  }

  function schedule(delay = DEBOUNCE_MS) {
    if (!modelId.value || !doc.value) return
    const json = serializeDoc(doc.value)
    if (json === savedJson) { state.value = 'saved'; writeDraft(modelId.value, null); return }
    writeDraft(modelId.value, { revision: revision.value, doc: doc.value, at: Date.now() })
    if (state.value !== 'conflict') state.value = state.value === 'retrying' || state.value === 'offline' ? state.value : 'pending'
    flushTimer()
    timer = setTimeout(() => { void save() }, delay)
  }

  async function save(): Promise<void> {
    flushTimer()
    if (inFlight) { await inFlight; if (doc.value && serializeDoc(doc.value) !== savedJson) return save(); return }
    const id = modelId.value
    const current = doc.value
    if (!id || !current || state.value === 'conflict') return
    const json = serializeDoc(current)
    if (json === savedJson) { state.value = 'saved'; return }
    state.value = 'saving'
    inFlight = (async () => {
      try {
        const res: any = await apiFetch(`/map-models/${id}/doc`, { method: 'PUT', body: { revision: revision.value, doc: current } })
        if (modelId.value !== id) return
        revision.value = res.revision
        savedJson = json
        lastSavedAt.value = Date.now()
        retryIdx = 0
        lastError.value = ''
        if (Array.isArray(res.unlinked) && res.unlinked.length) {
          unlinkedNotice.value = res.unlinked
          const fixed = migrateMapDoc(res.doc)
          if (fixed) { doc.value = fixed; savedJson = serializeDoc(fixed) }
        }
        const latest = doc.value ? serializeDoc(doc.value) : json
        if (latest === savedJson) { state.value = 'saved'; writeDraft(id, null) } else schedule(250)
      } catch (e: any) {
        if (modelId.value !== id) return
        const status = e?.status ?? e?.statusCode
        if (status === 409 && e?.data?.model) {
          state.value = 'conflict'
          conflict.value = { ...e.data.model, doc: migrateMapDoc(e.data.model.doc) }
          lastError.value = e.data.statusMessage || 'This map was changed somewhere else.'
          return
        }
        if (status === 400) {
          state.value = 'error'
          lastError.value = errMessage(e, 'This change could not be saved.')
          return
        }
        // Network or server trouble: keep the draft, try again with backoff.
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false
        state.value = offline ? 'offline' : 'retrying'
        lastError.value = offline ? 'You are offline. Changes are kept on this device and will save when you reconnect.' : errMessage(e, 'Could not save. Retrying…')
        const wait = RETRY_MS[Math.min(retryIdx++, RETRY_MS.length - 1)]
        flushTimer()
        timer = setTimeout(() => { void save() }, wait)
      }
    })()
    try { await inFlight } finally { inFlight = null }
  }

  /** Conflict: keep this device's version (overwrites the other one). */
  function keepMine() {
    if (!conflict.value) return
    revision.value = conflict.value.revision ?? revision.value
    conflict.value = null
    state.value = 'pending'
    void save()
  }
  /** Conflict: take the other version and drop local changes. */
  function takeTheirs() {
    const c = conflict.value
    if (!c?.doc) return
    conflict.value = null
    doc.value = c.doc
    revision.value = c.revision ?? 0
    savedJson = serializeDoc(c.doc)
    history.clear()
    historyTick.value++
    state.value = 'saved'
    if (modelId.value) writeDraft(modelId.value, null)
  }

  function restoreDraft() {
    const d = recoverable.value
    if (!d || !doc.value) return
    recoverable.value = null
    commit('Restore unsaved changes', d.doc)
  }
  function discardDraft() {
    recoverable.value = null
    if (modelId.value) writeDraft(modelId.value, null)
  }

  // Leaving with unsaved changes: the browser asks first.
  function onBeforeUnload(e: BeforeUnloadEvent) {
    if (state.value === 'saved') return
    e.preventDefault()
    e.returnValue = ''
  }
  function onOnline() { if (state.value === 'offline' || state.value === 'retrying') void save() }
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', onBeforeUnload)
    window.addEventListener('online', onOnline)
  }
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onBeforeUnload)
    window.removeEventListener('online', onOnline)
    // Last chance: send what's pending (the local draft covers a failure).
    if (state.value === 'pending') void save()
    flushTimer()
  })

  return {
    modelId, doc, revision, state, dirty, lastError, lastSavedAt, conflict, recoverable, unlinkedNotice,
    canUndo, canRedo, undoLabel, redoLabel,
    open, openWith, close, commit, preview, endGesture, undo, redo, save, keepMine, takeTheirs, restoreDraft, discardDraft,
  }
}
