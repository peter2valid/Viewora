// Undo / redo for the 3D map editor. The editor's own history
// (features/editor/history) replays server writes one by one; the map is a
// single document saved as a whole, so here each entry is simply the
// document before and after a change, and undo/redo hand back a snapshot
// that the autosave then writes.

export interface DocHistory<T> {
  /** Record a change from `before` to `after` (no-op when they're equal). */
  record(label: string, before: T, after: T): void
  undo(): { label: string; doc: T } | null
  redo(): { label: string; doc: T } | null
  canUndo(): boolean
  canRedo(): boolean
  undoLabel(): string
  redoLabel(): string
  clear(): void
}

export function createDocHistory<T>(opts: { limit?: number; equals?: (a: T, b: T) => boolean } = {}): DocHistory<T> {
  const limit = opts.limit ?? 100
  const equals = opts.equals ?? ((a: T, b: T) => JSON.stringify(a) === JSON.stringify(b))
  let undoStack: { label: string; before: T; after: T }[] = []
  let redoStack: { label: string; before: T; after: T }[] = []
  return {
    record(label, before, after) {
      if (equals(before, after)) return
      undoStack = [...undoStack.slice(-(limit - 1)), { label, before, after }]
      redoStack = []
    },
    undo() {
      const e = undoStack.pop()
      if (!e) return null
      redoStack.push(e)
      return { label: e.label, doc: e.before }
    },
    redo() {
      const e = redoStack.pop()
      if (!e) return null
      undoStack.push(e)
      return { label: e.label, doc: e.after }
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    undoLabel: () => undoStack[undoStack.length - 1]?.label ?? '',
    redoLabel: () => redoStack[redoStack.length - 1]?.label ?? '',
    clear() { undoStack = []; redoStack = [] },
  }
}
