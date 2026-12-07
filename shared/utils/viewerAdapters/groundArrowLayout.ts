// Which ground arrows to draw, and where (pure maths, unit-tested).
//
// One arrow per room you can walk to. Two rooms that lie in nearly the same
// direction used to share one arrow (only the nearer was kept), which left the
// other one impossible to reach from the ring. Now both are drawn: arrows
// closer than SPREAD_ANGLE are fanned apart around their middle (spreadYaws),
// the ring grows (or the arrows shrink) until neighbours can't overlap
// (groundArrowMetrics). Tapping still walks to the real direction, and the
// room's name shows on hover (desktop) and in the button's label.

export interface ArrowLink { hotspotId: string; targetSceneId: string; name: string; yaw: number; pitch: number }

/** Arrows closer than this (radians, 60°) are fanned apart to it. */
export const SPREAD_ANGLE = Math.PI / 3

/** The floor cursor lights the arrow within this of where it points (radians, 28°). */
export const MERGE_ANGLE = (28 * Math.PI) / 180

const TAU = Math.PI * 2

/** Smallest signed difference a − b, in (−π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % TAU
  if (d > Math.PI) d -= TAU
  if (d <= -Math.PI) d += TAU
  return d
}

/** One arrow per room: two links to the same room keep the nearer (lower in the photo). */
export function groundArrows<T extends ArrowLink>(links: T[]): T[] {
  const byNear = [...links].sort((a, b) => a.pitch - b.pitch)
  const kept: T[] = []
  const seenTargets = new Set<string>()
  for (const l of byNear) {
    if (seenTargets.has(l.targetSceneId)) continue
    kept.push(l)
    seenTargets.add(l.targetSceneId)
  }
  return kept.sort((a, b) => a.yaw - b.yaw)
}

/**
 * Where to draw each arrow: its own yaw, unless a neighbour is closer than
 * `minSep`. Then the group is spread evenly, `minSep` apart, around the
 * middle of their real directions, keeping their order round the ring.
 * Returned in the input order.
 */
export function spreadYaws(yaws: number[], minSep = SPREAD_ANGLE): number[] {
  const n = yaws.length
  if (n < 2) return [...yaws]
  const sep = Math.min(minSep, TAU / n)
  const norm = yaws.map(y => ((y % TAU) + TAU) % TAU)
  const order = norm.map((_, i) => i).sort((a, b) => norm[a] - norm[b])
  // Cut the circle at its widest gap, so groups never straddle the cut.
  let cut = 0
  let widest = -1
  for (let k = 0; k < n; k++) {
    const gap = k === 0 ? norm[order[0]] + TAU - norm[order[n - 1]] : norm[order[k]] - norm[order[k - 1]]
    if (gap > widest) { widest = gap; cut = k }
  }
  const seq = [...order.slice(cut), ...order.slice(0, cut)]
  const line = seq.map((i, k) => norm[i] + (k > 0 && norm[i] < norm[seq[0]] ? TAU : 0))

  // Groups of neighbours, each laid out `sep` apart around its mean; merge
  // groups that then touch, until none do.
  type Group = { from: number; to: number; mean: number }
  const place = (g: Group, k: number) => g.mean + (k - g.from - (g.to - g.from) / 2) * sep
  let groups: Group[] = line.map((y, k) => ({ from: k, to: k, mean: y }))
  for (let changed = true; changed;) {
    changed = false
    const next: Group[] = []
    for (const g of groups) {
      const prev = next[next.length - 1]
      if (prev && place(prev, prev.to) + sep > place(g, g.from) + 1e-9) {
        const count = g.to - prev.from + 1
        const sum = line.slice(prev.from, g.to + 1).reduce((a, b) => a + b, 0)
        next[next.length - 1] = { from: prev.from, to: g.to, mean: sum / count }
        changed = true
      } else next.push(g)
    }
    groups = next
  }
  // Spread out so far that the ends meet round the back: one even ring.
  const first = groups[0]
  const last = groups[groups.length - 1]
  if (groups.length > 1 && place(last, n - 1) - place(first, 0) > TAU - sep + 1e-9) {
    groups = [{ from: 0, to: n - 1, mean: line.reduce((a, b) => a + b, 0) / n }]
  }
  const out = new Array<number>(n)
  for (const g of groups) for (let k = g.from; k <= g.to; k++) out[seq[k]] = place(g, k)
  // Back to the original range: unchanged arrows keep their exact yaw.
  return out.map((y, i) => Math.abs(angleDiff(y, yaws[i])) < 1e-9 ? yaws[i] : yaws[i] + angleDiff(y, yaws[i]))
}

/** Smallest angle between any two directions (radians); a full turn for one or none. */
export function smallestGap(yaws: number[]): number {
  let g = TAU
  for (let i = 0; i < yaws.length; i++)
    for (let j = i + 1; j < yaws.length; j++) g = Math.min(g, Math.abs(angleDiff(yaws[i], yaws[j])))
  return g
}

/** Chevron depth as a share of its width (the SVG is 100 × 64). */
export const CHEVRON_ASPECT = 0.64

// One permanent Street View-style silhouette, 100 × 64, tip at the top:
// two identical arms mitred on the centre line, ends cut upright, arms open
// ~100° so a diagonal arrow still reads as an arrow.
export const GROUND_ARROW_CHEVRON = 'M50 4 L92 40 L92 62 L50 26 L8 62 L8 40 Z'

/** The chevron's corners in its own floor frame: u across (−½…½ of its width), v along it (+ toward the tip, −½…½ of its depth). */
export const CHEVRON_UV: ReadonlyArray<readonly [number, number]> = (() => {
  const n = GROUND_ARROW_CHEVRON.replace(/[MLZ]/g, ' ').trim().split(/\s+/).map(Number)
  const out: [number, number][] = []
  for (let i = 0; i < n.length; i += 2) out.push([(n[i] - 50) / 100, (32 - n[i + 1]) / 64])
  return out
})()

// ── The floor ────────────────────────────────────────────────────────────
// The arrows are real flat shapes on the floor plane, projected through the
// same camera as the photo, like a street-level map viewer: look up and they
// slide down out of view; look down and you see them from above; turn and
// they turn with the floor. Nothing is "tilted to look like" a floor.
//
// Frame: relative to the way the visitor faces. x right, y up, z ahead; the
// camera at the origin, the floor at y = −EYE. Only angles reach the screen,
// so the unit is arbitrary: a ring on a floor 1 below at distance d looks
// exactly like one on a floor 1.6 below at 1.6 d, and so it sits on the
// photographed floor whatever the tripod height (for a level panorama).

export const EYE = 1

export interface FloorPoint { x: number; y: number; z: number }

/** The ring on the floor: its centre `ahead` of the camera, arrows `radius` from it, each `width` × `depth`. */
export interface FloorRing { ahead: number; radius: number; width: number; depth: number; lift: number }

/**
 * One arrow lying on the floor, pointing `theta` from straight ahead
 * (radians, positive = to the right), placed on the ring in that direction.
 * `raise` lifts it off the floor (the arrow's top face), `grow` scales it
 * about its own centre (hover).
 */
export function arrowOnFloor(ring: FloorRing, theta: number, raise = 0, grow = 1): FloorPoint[] {
  const sin = Math.sin(theta)
  const cos = Math.cos(theta)
  const cx = ring.radius * sin
  const cz = ring.ahead + ring.radius * cos
  const w = ring.width * grow
  const d = ring.depth * grow
  return CHEVRON_UV.map(([u, v]) => ({
    // across = (cos, −sin), along = (sin, cos)
    x: cx + u * w * cos + v * d * sin,
    y: -EYE + raise,
    z: cz - u * w * sin + v * d * cos,
  }))
}

/** Focal length in pixels for a view `height` px tall showing `vFovDeg` vertically. */
export function focalPx(height: number, vFovDeg: number): number {
  const half = (Math.max(1, Math.min(179, vFovDeg)) * Math.PI) / 360
  return height / 2 / Math.tan(half)
}

/**
 * Where a floor point lands on screen for a camera pitched `pitch` (radians,
 * up positive): pixels from the view's centre (y down), and `depth` along
 * the view (≤ 0: behind the camera, not drawable).
 */
export function projectFloorPoint(p: FloorPoint, pitch: number, focal: number): { x: number; y: number; depth: number } {
  const sin = Math.sin(pitch)
  const cos = Math.cos(pitch)
  const up = p.y * cos - p.z * sin
  const depth = p.y * sin + p.z * cos
  return { x: (focal * p.x) / depth, y: (-focal * up) / depth, depth }
}

/** The direction of a floor point as panorama yaw/pitch, for a visitor facing `viewYaw`. */
export function floorPointDirection(p: FloorPoint, viewYaw: number): { yaw: number; pitch: number } {
  return { yaw: viewYaw + Math.atan2(p.x, p.z), pitch: Math.atan2(p.y, Math.hypot(p.x, p.z)) }
}

/**
 * A point is drawable when it is well in front of the camera: less than
 * ~78° off the view axis. Past that, perspective stretches it without limit.
 */
export function inFrontOfCamera(p: FloorPoint, pitch: number): boolean {
  const depth = p.y * Math.sin(pitch) + p.z * Math.cos(pitch)
  return depth > 0.2 * Math.hypot(p.x, p.y, p.z)
}

/**
 * Where the ring may sit on the floor, in eye heights ahead of the camera:
 * close enough that the arrows read as arrows (a farther ring is seen too
 * edge-on, as slivers on the horizon), not so close that they sit at your feet.
 * 3.2 eye heights ahead is about 17° below the horizon.
 */
export const AHEAD_MIN = 1.8
export const AHEAD_MAX = 3.2
/** Arrow width on the floor, in eye heights (about 0.8 of a camera's height: a wide floor arrow). */
export const ARROW_WIDTH_MIN = 0.7
export const ARROW_WIDTH_MAX = 1.0
/** An arrow is never further from the ring's centre than this share of the ring's distance (keeps the arrow behind you from looming). */
export const MAX_RADIUS_SHARE = 0.42
/** Hover growth. */
export const HOVER_GROW = 1.1
/** Camera pitch range a ring is fitted for (radians, −35°…0). */
const FIT_PITCH_MIN = (-35 * Math.PI) / 180

/**
 * Size and place the ring on the floor so that, seen from `pitch` (the
 * camera's pitch when the visitor arrived in the room), it shows like the
 * screen layout in `metrics`: centre `bottom` px up from the view's bottom
 * edge, arrows `icon` px wide, `radius` px from the centre.
 *
 * Kept to a real-world spot and size (AHEAD_*, ARROW_WIDTH_*): when the
 * dock leaves little floor in view, the ring is not pushed off towards the
 * horizon; the part under the dock is simply covered by it, as if the floor
 * ran on underneath, and looking down a little brings it into view.
 *
 * It does not depend on where the visitor looks afterwards: the arrows stay
 * on one patch of floor while they turn and look up and down.
 */
export function fitFloorRing(o: {
  width: number; height: number; vFovDeg: number
  icon: number; radius: number; bottom: number; pitch?: number
}): FloorRing {
  const focal = focalPx(o.height, o.vFovDeg)
  const pitch = Math.max(FIT_PITCH_MIN, Math.min(0, Number.isFinite(o.pitch) ? o.pitch! : 0))
  // Direction of the ring's centre: `below` px under the view's middle, seen from `pitch`.
  const below = o.height / 2 - o.bottom
  const dip = Math.atan(below / focal) - pitch
  // Below the horizon: as far along the floor as that direction meets it; at or above it, as far as allowed.
  const fit = dip > 1e-6 ? EYE / Math.tan(dip) : AHEAD_MAX
  const ahead = Math.max(AHEAD_MIN, Math.min(AHEAD_MAX, fit))
  // Pixels → floor units at the ring's distance.
  const scale = Math.hypot(ahead, EYE) / focal
  let width = Math.max(ARROW_WIDTH_MIN, Math.min(ARROW_WIDTH_MAX, o.icon * scale)) * EYE
  // Room for the arrows not to touch (a width apart at 60°), but never far from the centre.
  const radius = Math.min(Math.max(o.radius * scale, width * 1.05), ahead * MAX_RADIUS_SHARE)
  width = Math.min(width, radius / 1.05)
  const depth = width * CHEVRON_ASPECT
  // The top face sits a little above the floor, so the grey edge shows like the side of a solid piece.
  return { ahead, radius, width, depth, lift: depth * 0.16 }
}

/** True when all of these screen points (y down, px) are below `limitY` (the top of the dock): the arrow is entirely covered. */
export function underDock(points: ReadonlyArray<{ y: number }>, limitY: number): boolean {
  return points.length > 0 && points.every(p => p.y > limitY)
}

export interface GroundArrowMetrics {
  /** Drawn route-arrow size in CSS pixels. */
  icon: number
  /** Radius of the direction ring in CSS pixels. */
  radius: number
  /** Ring origin measured up from the viewer's bottom edge. */
  bottom: number
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

/** Space between the lowest arrow and whatever sits under the ring (dock, badge). */
export const RING_GAP = 10

/**
 * Responsive size and a low, safe vertical position.
 *
 * Low like a street-level viewer: about a fifth of the way up the view, and
 * with something under the ring (the open dock, the folded dock's button, the
 * "Powered by" badge: `clearance`, measured from their real boxes) exactly
 * high enough that the lowest arrow clears it by RING_GAP.
 *
 * `gap` is the smallest angle between two drawn arrows (after spreadYaws).
 * Under 80° the ring widens until neighbours can't touch, even at their inner
 * ends; when it can't widen enough the arrows shrink. Crowded rings shrink too.
 */
export function groundArrowMetrics(
  width: number,
  height: number,
  count: number,
  clearance = 0,
  gap = Math.PI,
): GroundArrowMetrics {
  const short = Math.max(1, Math.min(width, height))
  const wide = width >= 641
  const crowd = count >= 6 ? 0.72 : count >= 4 ? 0.84 : 1
  const shallow = height < 480 ? 0.86 : 1
  const maxIcon = wide ? 92 : 78
  let icon = Math.round(clamp(short * 0.17, 54, maxIcon) * crowd * shallow)
  const maxRadius = wide ? 132 : Math.min(108, width * 0.32)
  // Phones: a roomier ring (was 14% of the width), so the arrows ahead and behind don't crowd.
  let radius = Math.round(clamp(width * (count >= 4 ? 0.22 : 0.2), icon * 0.85, wide ? 112 : 92))
  if (gap < (80 * Math.PI) / 180) {
    // Two neighbours `gap` apart don't touch when their inner ends (the
    // chevron's full width, half a depth in from the ring) are a width apart.
    const perIcon = 1 / (2 * Math.sin(gap / 2)) + CHEVRON_ASPECT / 2
    const need = icon * perIcon + 4
    if (need > radius) radius = Math.round(Math.min(maxRadius, need))
    if (need > radius) icon = Math.max(40, Math.floor((radius - 4) / perIcon))
  }
  const naturalBottom = clamp(height * 0.2, 104, wide ? 168 : 150)
  // Above whatever sits under the ring; fitFloorRing then clears it exactly, in perspective.
  const safeBottom = clearance > 0 ? clearance + icon * CHEVRON_ASPECT + RING_GAP : 0
  const topLimit = Math.max(88, height - radius - icon * 0.68 - 20)
  const bottom = Math.round(Math.min(Math.max(naturalBottom, safeBottom), topLimit))
  return { icon, radius, bottom }
}
