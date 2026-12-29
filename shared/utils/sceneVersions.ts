// Two versions of one spot: a scene link with linkStyle 'versions' says its
// target is the same place photographed differently (Day | Night, With people |
// Without people, Set up | Empty…). The owner names both. It is never drawn as
// a walking arrow; visitors get a two-sided switch in both scenes, and keep
// facing the same way. One link, placed in the first scene, makes the pair.

import type { Hotspot } from '~/domain/hotspot'

type LinkLike = Pick<Hotspot, 'type' | 'linkStyle' | 'targetSceneId'> & { yaw?: number; view?: { yaw: number } | null; versions?: VersionNames }

/** [name of the scene the link is in, name of the scene it opens] */
export type VersionNames = [string, string]

/** Must match the backend limit in routes/hotspots.ts. */
export const VERSION_NAME_MAX = 20

/** One tap fills both names in the editor; anything else can be typed. */
export const VERSION_EXAMPLES: VersionNames[] = [
  ['Day', 'Night'],
  ['With people', 'Without people'],
  ['Set up', 'Empty'],
  ['Before', 'After'],
]

export type VersionPair = {
  /** The scene the link is in, then the one it opens. */
  ids: [string, string]
  names: VersionNames
  /** Which of the two this scene is. */
  side: 0 | 1
  /** Add to a yaw in this scene to face the same thing in the other one. */
  turn: number
}

/** Two usable names from anything saved or typed, or null. */
export function versionNames(raw: unknown): VersionNames | null {
  if (!Array.isArray(raw) || raw.length !== 2) return null
  const [a, b] = raw.map(x => (typeof x === 'string' ? x.trim().slice(0, VERSION_NAME_MAX) : ''))
  return a && b && a.toLowerCase() !== b.toLowerCase() ? [a, b] : null
}

export function isVersionLink(h: { type?: string; linkStyle?: string | null } | null | undefined): boolean {
  return !!h && h.type === 'scene_link' && h.linkStyle === 'versions'
}

/** The links people walk along: everything but the version ones. */
export function withoutVersionLinks<T extends { type?: string; linkStyle?: string | null }>(byScene: Record<string, T[]>): Record<string, T[]> {
  const out: Record<string, T[]> = {}
  for (const [id, list] of Object.entries(byScene)) out[id] = list.some(isVersionLink) ? list.filter(h => !isVersionLink(h)) : list
  return out
}

/** Whether a tour (as the API sends it) uses versions at all; tours that don't skip all the rest. */
export function usesVersions(rawScenes: Array<{ hotspots?: any[] | null }>): boolean {
  return rawScenes.some(s => Array.isArray(s.hotspots) && s.hotspots.some(h => (h?.linkStyle ?? h?.content?.link_style) === 'versions'))
}

/**
 * The pair each scene belongs to. A scene is in one pair at most (the first
 * link wins), so the switch always has exactly two sides. `scenes`: ids that
 * can be shown; a pair with a missing half is no pair.
 * The link sits on something in the first photo and its `view` faces the same
 * thing in the second, which gives the turn between the two (none = the camera
 * wasn't turned).
 */
export function versionPairs(hotspotsByScene: Record<string, LinkLike[]>, scenes: Iterable<string>): Record<string, VersionPair> {
  const exists = new Set(scenes)
  const out: Record<string, VersionPair> = {}
  for (const [a, list] of Object.entries(hotspotsByScene)) {
    for (const h of list) {
      const b = h.targetSceneId
      const names = isVersionLink(h) ? versionNames(h.versions) : null
      if (!names || !b || b === a || !exists.has(a) || !exists.has(b) || out[a] || out[b]) continue
      const turn = h.view && Number.isFinite(h.view.yaw) && Number.isFinite(h.yaw) ? h.view.yaw - h.yaw! : 0
      out[a] = { ids: [a, b], names, side: 0, turn }
      out[b] = { ids: [a, b], names, side: 1, turn: -turn }
    }
  }
  return out
}

/** Pairs with the same two names switch together (Night at the pool is night at the bar too). */
const kind = (p: VersionPair) => p.names.map(n => n.toLowerCase()).sort().join('|')
const nameHere = (p: VersionPair) => p.names[p.side].toLowerCase()

/** What the visitor last looked at, per kind of pair. */
export type VersionChoice = Map<string, string>

export function rememberVersion(choice: VersionChoice, pair: VersionPair | null | undefined): void {
  if (pair) choice.set(kind(pair), nameHere(pair))
}

/** The scene an arrow leads into: the version the visitor last chose, else the one the arrow names. */
export function versionFor(pairs: Record<string, VersionPair>, sceneId: string, choice: VersionChoice): string {
  const pair = pairs[sceneId]
  if (!pair) return sceneId
  const i = pair.names.findIndex(n => n.toLowerCase() === choice.get(kind(pair)))
  return i < 0 ? sceneId : pair.ids[i]!
}

/** Sun and moon, only when the names really are day and night. */
export function versionIcons(names: VersionNames): ['sun', 'moon'] | ['moon', 'sun'] | null {
  const is = (n: string) => /^(day|daytime|daylight)$/i.test(n) ? 'sun' : /^(night|night-?time|evening)$/i.test(n) ? 'moon' : null
  const [a, b] = names.map(is)
  return a === 'sun' && b === 'moon' ? ['sun', 'moon'] : a === 'moon' && b === 'sun' ? ['moon', 'sun'] : null
}
