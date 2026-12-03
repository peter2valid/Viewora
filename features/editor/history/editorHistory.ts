import { computed, ref } from 'vue'

// The editor's Undo / Redo stack. Each entry knows how to put its change back
// (undo) and do it again (redo); both save to the server. While an entry is
// being replayed, new entries are ignored, so the replay doesn't record itself.

export interface HistoryEntry {
  label: string
  undo: () => Promise<void>
  redo: () => Promise<void>
}

export function createEditorHistory(opts: { limit?: number } = {}) {
  const limit = opts.limit ?? 100
  const undoStack = ref<HistoryEntry[]>([])
  const redoStack = ref<HistoryEntry[]>([])
  const busy = ref(false)
  let replaying = 0
  // Undoing a delete makes the thing again under a new id; later entries still
  // name the old one. resolve() follows old -> new.
  const aliases = new Map<string, string>()

  function push(e: HistoryEntry) {
    if (replaying) return
    undoStack.value = [...undoStack.value.slice(-(limit - 1)), e]
    redoStack.value = []
  }

  async function step(from: typeof undoStack, to: typeof undoStack, run: (e: HistoryEntry) => Promise<void>) {
    const e = from.value[from.value.length - 1]
    if (!e || busy.value) return null
    busy.value = true
    replaying++
    try {
      await run(e)
      from.value = from.value.slice(0, -1)
      to.value = [...to.value, e]
      return e.label
    } catch (err) {
      // Its change can't be trusted any more: drop it, keep the rest.
      from.value = from.value.slice(0, -1)
      throw err
    } finally {
      replaying--
      busy.value = false
    }
  }

  return {
    push,
    undo: () => step(undoStack, redoStack, e => e.undo()),
    redo: () => step(redoStack, undoStack, e => e.redo()),
    canUndo: computed(() => undoStack.value.length > 0 && !busy.value),
    canRedo: computed(() => redoStack.value.length > 0 && !busy.value),
    undoLabel: computed(() => undoStack.value[undoStack.value.length - 1]?.label ?? ''),
    redoLabel: computed(() => redoStack.value[redoStack.value.length - 1]?.label ?? ''),
    busy,
    isReplaying: () => replaying > 0,
    alias(from: string, to: string) { if (from !== to) aliases.set(from, to) },
    resolve(id: string): string {
      let cur = id
      for (let i = 0; i < 50 && aliases.has(cur); i++) cur = aliases.get(cur)!
      return cur
    },
    clear() { undoStack.value = []; redoStack.value = [] },
  }
}

export type EditorHistory = ReturnType<typeof createEditorHistory>
