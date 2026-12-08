// Helpers for linking rooms with Move arrows in the editor:
//  - which rooms to suggest as the destination of a new arrow, and
//  - whether "add an arrow back" is switched on (remembered per browser).
import { ref, watch } from 'vue'

export type LinkLike = { id?: string; type?: string; targetSceneId?: string | null }
export type RoomLike = { id: string; group?: string | null }

export type SuggestReason = 'links-here' | 'next' | 'previous' | 'same-category'
export type RoomSuggestion = { id: string; reason: SuggestReason }

export const SUGGEST_LABEL: Record<SuggestReason, string> = {
  'links-here': 'Links here',
  next: 'Next in tour',
  previous: 'Previous in tour',
  'same-category': 'Same category',
}

export type RoomLinkInfo = {
  /** Rooms with an arrow into `currentId`. */
  linksHere: Set<string>
  /** Rooms `currentId` already has an arrow to (not counting `ignoreHotspotId`). */
  linkedFromHere: Set<string>
  /** Best first: rooms you are most likely to want an arrow to next. */
  suggestions: RoomSuggestion[]
}

const isLink = (h: LinkLike) => h.type === 'scene_link' && !!h.targetSceneId

/**
 * `rooms` are the rooms an arrow can lead to, in dock order, including
 * `currentId` itself (for its neighbours). `ignoreHotspotId` is the arrow
 * being edited: its own destination doesn't count as "already linked".
 */
export function roomLinkInfo(
  currentId: string,
  rooms: RoomLike[],
  linksByScene: Record<string, LinkLike[] | undefined>,
  ignoreHotspotId?: string | null,
  max = 4,
): RoomLinkInfo {
  const linksHere = new Set<string>()
  for (const [sceneId, list] of Object.entries(linksByScene)) {
    if (sceneId === currentId) continue
    if ((list ?? []).some(h => isLink(h) && h.targetSceneId === currentId)) linksHere.add(sceneId)
  }
  const linkedFromHere = new Set(
    (linksByScene[currentId] ?? []).filter(h => isLink(h) && h.id !== ignoreHotspotId).map(h => h.targetSceneId as string),
  )

  const at = rooms.findIndex(r => r.id === currentId)
  const valid = new Set(rooms.map(r => r.id))
  const out: RoomSuggestion[] = []
  const seen = new Set<string>([currentId])
  const add = (id: string | undefined, reason: SuggestReason) => {
    if (!id || seen.has(id) || !valid.has(id) || linkedFromHere.has(id)) return
    seen.add(id)
    out.push({ id, reason })
  }

  // 1. Rooms that already have an arrow here but get none back.
  for (const r of rooms) if (linksHere.has(r.id)) add(r.id, 'links-here')
  // 2. The rooms either side in the tour, which are usually next door.
  if (at >= 0) {
    add(rooms[at + 1]?.id, 'next')
    add(rooms[at - 1]?.id, 'previous')
  }
  // 3. Others in the same category, nearest in the tour first.
  const group = at >= 0 ? rooms[at].group : null
  if (group) {
    const same = rooms
      .map((r, i) => ({ r, d: Math.abs(i - at) }))
      .filter(x => x.r.group === group)
      .sort((x, y) => x.d - y.d)
    for (const x of same) add(x.r.id, 'same-category')
  }

  return { linksHere, linkedFromHere, suggestions: out.slice(0, max) }
}

// ── "Add an arrow back" switch ──────────────────────────────
const KEY = 'viewora_return_arrows'
function load(): boolean {
  try { return typeof window === 'undefined' || window.localStorage.getItem(KEY) !== '0' } catch { return true }
}
/** On by default; the editor's quick card and side panel share it. */
export const returnArrowsOn = ref(load())
watch(returnArrowsOn, (on) => {
  try { window.localStorage.setItem(KEY, on ? '1' : '0') } catch { /* private mode */ }
})
