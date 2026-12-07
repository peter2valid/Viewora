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
// Street View's model. The arrows are real flat shapes on a small ring on the
// floor a little way in front of the visitor: at a normal view you see the
// arrow ahead (further, smaller) and the one behind (nearer, bigger, pointing
// back at you) side by side low in the middle. Turning spins the ring in
// place; looking up or down, it stays on the photographed floor. Looking
// steeply down, the ring eases in under the visitor's feet, so turning there
// spins it in place too instead of sweeping it across the floor.
//
// Frame: relative to the way the visitor faces. x right, y up, z ahead; the
// camera at the origin, the floor at y = −EYE. Only angles reach the screen,
// so everything is in eye heights (camera heights).

export const EYE = 1

export interface FloorPoint { x: number; y: number; z: number }

/** The ring: its centre `ahead` of the camera (at a level or near-level view), arrows `radius` from it, `width` wide. */
export interface FloorRing { ahead: number; radius: number; width: number }

/** Slab thickness as a share of the arrow width: just enough for a grey edge, never a second outline. */
export const THICKNESS_SHARE = 0.02
/** Hover growth. */
export const HOVER_GROW = 1.1
/** Where the ring centre may sit (eye heights ahead): nearer is at your feet, farther turns the arrows into slivers. */
export const AHEAD_MIN = 1.6
export const AHEAD_MAX = 4
/** Arrow width range on the floor (eye heights). */
export const WIDTH_MIN = 0.35
export const WIDTH_MAX = 1
/** The arrow behind you stays at least this far in front of the camera (eye heights). */
export const NEAREST = 0.45
/** Pitches (radians) over which the ring eases in under the feet when looking down: from −25° to −75°. */
const EASE_FROM = (-25 * Math.PI) / 180
const EASE_TO = (-75 * Math.PI) / 180

/** How far ahead the ring centre is for this camera pitch: `ahead` near level, easing to under the feet looking straight down. */
export function ringCentre(ring: FloorRing, pitch: number): number {
  const p = Number.isFinite(pitch) ? pitch : 0
  const t = Math.max(0, Math.min(1, (EASE_FROM - p) / (EASE_FROM - EASE_TO)))
  const ease = t * t * (3 - 2 * t)
  return ring.ahead * (1 - ease)
}

/**
 * One arrow on the ring, in direction `theta` (radians from where the visitor
 * faces, positive = right), pointing outwards along it. `centre` is the ring
 * centre's distance ahead (ringCentre). `raise` lifts it off the floor (the
 * slab's top face), `grow` scales it about its own centre (hover).
 */
export function arrowOnFloor(ring: FloorRing, centre: number, theta: number, raise = 0, grow = 1): FloorPoint[] {
  const sin = Math.sin(theta)
  const cos = Math.cos(theta)
  const cx = ring.radius * sin
  const cz = centre + ring.radius * cos
  const w = ring.width * grow
  const d = ring.width * CHEVRON_ASPECT * grow
  return CHEVRON_UV.map(([u, v]) => ({
    // across = (cos, −sin), along = (sin, cos)
    x: cx + u * w * cos + v * d * sin,
    y: -EYE + raise,
    z: cz - u * w * sin + v * d * cos,
  }))
}

/**
 * Fit the ring to the device, from the responsive screen layout in
 * groundArrowMetrics (arrow `icon` px wide, `radius` px apart, centre
 * `bottom` px up from the view's bottom edge) and the camera's field of view:
 * the arrows show at about that size and spacing on every screen.
 *
 * With a dock under the arrows (`clearance` px tall), the ring moves out along
 * the floor until, at a level view, the arrow behind you clears it by `gap`
 * px. It is kept within AHEAD_MIN…AHEAD_MAX: past that, the part of the ring
 * under the dock is covered by it (looking down a little brings it up).
 *
 * Depends only on the screen and dock, never on where the visitor looks, so
 * the arrows stay put on the floor while they look around.
 */
export function fitFloorRing(o: {
  height: number; vFovDeg: number; icon: number; radius: number; bottom: number; clearance?: number; gap?: number
}): FloorRing {
  const focal = focalPx(o.height, o.vFovDeg)
  const make = (ahead: number): FloorRing => {
    const scale = Math.hypot(ahead, EYE) / focal
    let width = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, o.icon * scale))
    // Spacing: the layout's, but at least enough that two arrows 60° apart
    // don't touch, and never so wide the arrow behind reaches the camera.
    const most = ahead - NEAREST - (width * CHEVRON_ASPECT) / 2
    let radius = Math.max(o.radius * scale, width * 1.05)
    if (radius > most) { radius = Math.max(0, most); width = Math.min(width, radius / 1.05) }
    return { ahead, radius, width }
  }
  // Natural spot: the ring centre where the layout puts it.
  const below = o.height / 2 - o.bottom
  let ahead = below > 1 ? (EYE * focal) / below : AHEAD_MAX
  ahead = Math.max(AHEAD_MIN, Math.min(AHEAD_MAX, ahead))
  const clearance = o.clearance ?? 0
  if (clearance > 0) {
    const limit = o.height / 2 - clearance - (o.gap ?? 10)
    // Lowest point of the arrow behind, grown by hover, at a level view.
    const lowest = (r: FloorRing) => Math.max(...arrowOnFloor(r, r.ahead, Math.PI, 0, HOVER_GROW).map(p => projectFloorPoint(p, 0, focal).y))
    while (ahead < AHEAD_MAX && lowest(make(ahead)) > limit) ahead = Math.min(AHEAD_MAX, ahead + 0.05)
  }
  return make(ahead)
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
 * ~70° off the view axis. Past that, perspective stretches it into a giant smear.
 */
export function inFrontOfCamera(p: FloorPoint, pitch: number): boolean {
  const depth = p.y * Math.sin(pitch) + p.z * Math.cos(pitch)
  return depth > 0.34 * Math.hypot(p.x, p.y, p.z)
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
