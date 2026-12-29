// Door portals: a scene link drawn as the traced door itself (its 4 corners),
// quiet until hovered or focused, and walked through toward its centre, arriving
// facing the view the author chose in the next room (content.view).
// Kept apart from the viewer so the geometry can be tested on its own.

type Pt = { yaw: number; pitch: number }

export type LinkStyle = 'interior' | 'door' | 'versions'

/** link_style from the API, or nothing for an ordinary floor arrow. */
export function linkStyleOf(raw: unknown): LinkStyle | undefined {
  return raw === 'interior' || raw === 'door' || raw === 'versions' ? raw : undefined
}

/** A door portal needs its traced doorway; without one it stays an ordinary link. */
export function isDoorPortal(h: { type?: string; linkStyle?: string; corners?: Pt[] } | null | undefined): boolean {
  return !!h && h.type === 'scene_link' && h.linkStyle === 'door' && h.corners?.length === 4
}

/**
 * Door portals are off for visitors until signed off: ?doors=1 turns them on
 * (?doors=0 off). While off, a door link keeps today's traced-doorway look.
 */
export function doorPortalsOn(search?: string): boolean {
  try {
    const q = new URLSearchParams(search ?? (typeof location !== 'undefined' ? location.search : ''))
    return q.get('doors') === '1'
  } catch { return false }
}

/** Centre of the doorway (circular mean of yaw, so a door across ±180° stays in front). */
export function doorCentre(corners: Pt[]): Pt {
  let x = 0, y = 0, pitch = 0
  for (const c of corners) { x += Math.cos(c.yaw); y += Math.sin(c.yaw); pitch += c.pitch }
  return { yaw: Math.atan2(y, x), pitch: pitch / corners.length }
}

/** Angular height of the doorway: mean pitch of its two top corners minus its two bottom ones. */
export function doorHeight(corners: Pt[]): number {
  const sorted = [...corners].sort((a, b) => b.pitch - a.pitch)
  return (sorted[0]!.pitch + sorted[1]!.pitch) / 2 - (sorted[2]!.pitch + sorted[3]!.pitch) / 2
}

/** A door that fills this much of the height (radians, ~34°) gets a typical step. */
const TYPICAL_DOOR_HEIGHT = 0.6

/**
 * Step length relative to a typical one: a near door (tall in the photo) gets a
 * short step so the camera never passes through the wall, a far one a longer
 * step. Same bounds as vtWalkToNode applies.
 */
export function doorStepScale(corners: Pt[]): number {
  const h = doorHeight(corners)
  if (!(h > 0.01)) return 1
  return Math.min(1.35, Math.max(0.7, TYPICAL_DOOR_HEIGHT / h))
}

export type WalkPlan = {
  towardYaw: number | null
  arrive: { yaw: number; pitch: number } | null
  stepScale?: number
  step?: boolean
  previewUrl?: string | null
  arriveZoom?: number
}

/**
 * The walk through a door, from the walk the tour would otherwise use: turn to
 * the door's centre, step in proportion to how near it is, and arrive on the
 * author's view when there is one (else the worked-out arrival stands).
 */
export function doorWalk(base: WalkPlan, door: { corners: Pt[]; view?: { yaw: number; pitch: number; zoom?: number } | null }): WalkPlan {
  const view = door.view
  return {
    ...base,
    towardYaw: doorCentre(door.corners).yaw,
    stepScale: doorStepScale(door.corners),
    step: true,
    ...(view ? { arrive: { yaw: view.yaw, pitch: view.pitch } } : {}),
    ...(view && typeof view.zoom === 'number' ? { arriveZoom: view.zoom } : {}),
  }
}
