// What one editor action changed: compares a snapshot taken before it with one
// taken after. Used to build its Undo / Redo.

export interface Change<T> { before: T | null; after: T | null }

/** Rows added, removed or changed (by id); `key` says when two versions are the same. */
export function diffById<T extends { id: string }>(before: T[], after: T[], key: (t: T) => string): Change<T>[] {
  const a = new Map(before.map(t => [t.id, t]))
  const b = new Map(after.map(t => [t.id, t]))
  const out: Change<T>[] = []
  for (const [id, t] of a) {
    const n = b.get(id)
    if (!n) out.push({ before: t, after: null })
    else if (key(t) !== key(n)) out.push({ before: t, after: n })
  }
  for (const [id, t] of b) if (!a.has(id)) out.push({ before: null, after: t })
  return out
}

/** The fields of one object that differ from another (only `fields`). */
export function changedFields<T extends Record<string, any>>(from: T, to: T, fields: readonly string[]): Partial<T> {
  const out: Record<string, any> = {}
  for (const f of fields) if (JSON.stringify(from[f] ?? null) !== JSON.stringify(to[f] ?? null)) out[f] = to[f] ?? null
  return out as Partial<T>
}

/** Change list the other way round (what undo applies). */
export function reversed<T>(changes: Change<T>[]): Change<T>[] {
  return changes.map(c => ({ before: c.after, after: c.before })).reverse()
}
