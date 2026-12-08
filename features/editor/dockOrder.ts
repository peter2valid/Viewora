/**
 * Scene order as the dock shows it. With categories, each category is one
 * section placed where its first scene is; inside a section scenes keep tour
 * order. Moving a scene "to the start" therefore means the start of its own
 * section (moving it to the very front of the tour would drag its whole
 * category along with it).
 */
export type OrderItem = { id: string; group?: string | null }
export type OrderSection<T extends OrderItem> = { key: string; group: string | null; items: T[] }

/** Sections in dock order: one bare section when no scene has a category. */
export function dockSections<T extends OrderItem>(items: T[]): OrderSection<T>[] {
  if (!items.some(i => i.group)) return [{ key: '__all', group: null, items: items.slice() }]
  const byKey = new Map<string, OrderSection<T>>()
  for (const item of items) {
    const key = item.group || '__none'
    let sec = byKey.get(key)
    if (!sec) byKey.set(key, sec = { key, group: item.group || null, items: [] })
    sec.items.push(item)
  }
  return [...byKey.values()]
}

/** Where `id` sits in its section, or null when it isn't in the list. */
export function edgeState(items: OrderItem[], id: string): { first: boolean; last: boolean; group: string | null; size: number } | null {
  const sec = dockSections(items).find(s => s.items.some(i => i.id === id))
  if (!sec) return null
  const at = sec.items.findIndex(i => i.id === id)
  return { first: at === 0, last: at === sec.items.length - 1, group: sec.group, size: sec.items.length }
}

/** The whole tour order with `id` moved to the start or end of its section; null if nothing changes. */
export function orderWithEdge(items: OrderItem[], id: string, edge: 'start' | 'end'): string[] | null {
  const sections = dockSections(items)
  const sec = sections.find(s => s.items.some(i => i.id === id))
  if (!sec) return null
  const at = sec.items.findIndex(i => i.id === id)
  if (edge === 'start' ? at === 0 : at === sec.items.length - 1) return null
  const [moved] = sec.items.splice(at, 1)
  if (edge === 'start') sec.items.unshift(moved)
  else sec.items.push(moved)
  return sections.flatMap(s => s.items.map(i => i.id))
}
