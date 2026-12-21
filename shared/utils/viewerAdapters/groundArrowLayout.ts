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

// ── The arrow ring ───────────────────────────────────────────────────────
// Street View's arrows (measured from its screenshots): a ring of thick
// chevron slabs lying on the ground, drawn at ONE fixed spot low in the
// middle of the screen, never sliding about with the photo. What changes
// with where the visitor looks is only the angle the ring is seen from:
//   looking level → seen at a shallow slant, fairly flat;
//   looking down  → seen from above, opening up, the shapes in full;
//   looking up    → seen almost edge-on, thin slivers at the bottom.
// Turning spins the ring in place so each arrow keeps pointing at its room.
//
// Built as a tiny 3D scene with its own virtual camera, aimed at the ring's
// centre. Its angle below the horizontal is ringViewAngle(pitch); its
// distance (in ring radii) and focal length stay fixed, so the ring keeps
// its screen spot and the side arrows keep their spacing at every angle.
// The photo's lens never touches it (tying the arrows to the photographed
// floor stretched them and put them on counters and walls).

export const EYE = 1

export interface FloorPoint { x: number; y: number; z: number }

/** The angle the ring is seen from when the visitor looks level (radians, 22°), and its limits (5°…66°). */
export const VIEW_ANGLE_LEVEL = (22 * Math.PI) / 180
export const VIEW_ANGLE_MIN = (5 * Math.PI) / 180
export const VIEW_ANGLE_MAX = (66 * Math.PI) / 180
/** Virtual camera distance from the ring centre, in ring radii: smaller = stronger perspective. */
export const VIRTUAL_DISTANCE = 3.4
/** Slab thickness as a share of the arrow width: Street View's chunky edge, joined to the top (never a second outline). */
export const THICKNESS_SHARE = 0.1
/** Hover growth. */
export const HOVER_GROW = 1.1

/**
 * The angle the ring is seen from for a camera pitch (radians, up positive):
 * looking down by some angle shows the ground that much more from above,
 * looking up that much more edge-on, within VIEW_ANGLE_MIN…MAX.
 */
export function ringViewAngle(pitch: number): number {
  const p = Number.isFinite(pitch) ? pitch : 0
  return Math.max(VIEW_ANGLE_MIN, Math.min(VIEW_ANGLE_MAX, VIEW_ANGLE_LEVEL - p))
}

/** The ring in its virtual camera's world (floor at y = −EYE, camera at the origin), seen from `angle`. */
export interface ArrowRing { ahead: number; radius: number; width: number; focal: number; angle: number }

/**
 * The ring for a responsive layout (arrows `icon` px wide, side arrows
 * `radiusPx` from the centre) seen from `angle` (ringViewAngle). The centre
 * is always the screen origin and the side arrows always `radiusPx` out.
 */
export function arrowRing(icon: number, radiusPx: number, angle = VIEW_ANGLE_LEVEL): ArrowRing {
  const a = Math.max(VIEW_ANGLE_MIN, Math.min(VIEW_ANGLE_MAX, angle))
  const dist = EYE / Math.sin(a) // camera → ring centre
  const ahead = EYE / Math.tan(a)
  const radius = dist / VIRTUAL_DISTANCE
  return { ahead, radius, width: (radius * icon) / radiusPx, focal: radiusPx * VIRTUAL_DISTANCE, angle: a }
}

/**
 * One arrow on the ring, in direction `theta` (radians from where the visitor
 * faces, positive = right), pointing outwards. `raise` lifts it (the slab's
 * top face), `grow` scales it about its own centre (hover).
 */
export function arrowOnFloor(ring: ArrowRing, theta: number, raise = 0, grow = 1): FloorPoint[] {
  const sin = Math.sin(theta)
  const cos = Math.cos(theta)
  const cx = ring.radius * sin
  const cz = ring.ahead + ring.radius * cos
  const w = ring.width * grow
  const d = ring.width * CHEVRON_ASPECT * grow
  return CHEVRON_UV.map(([u, v]) => ({
    // across = (cos, −sin), along = (sin, cos)
    x: cx + u * w * cos + v * d * sin,
    y: -EYE + raise,
    z: cz - u * w * sin + v * d * cos,
  }))
}

/** An arrow's corners on screen, in px from the ring's centre (y down). */
export function arrowOnScreen(ring: ArrowRing, theta: number, raise = 0, grow = 1): { x: number; y: number }[] {
  return arrowOnFloor(ring, theta, raise, grow).map((p) => {
    const s = projectFloorPoint(p, -ring.angle, ring.focal)
    return { x: s.x, y: s.y }
  })
}

/**
 * Looking steeply up (past 40°, gone by 60°) the arrows fade: they are already
 * thin slivers on the ground by then, and the visitor is looking at a
 * ceiling or the sky. Level or down they are always fully there.
 */
export const FADE_FROM = (40 * Math.PI) / 180
export const FADE_TO = (60 * Math.PI) / 180

/** The ring's opacity for a camera pitch (up positive). */
export function ringOpacity(pitch: number): number {
  if (!Number.isFinite(pitch) || pitch <= FADE_FROM) return 1
  if (pitch >= FADE_TO) return 0
  const t = (pitch - FADE_FROM) / (FADE_TO - FADE_FROM)
  return 1 - t * t * (3 - 2 * t)
}

/**
 * How far below the ring centre any arrow can reach on screen, at any angle
 * the ring can be seen from (the arrow behind, grown by hover, its slab
 * included), px. Placing the ring this far above the dock keeps it clear for
 * every pitch, so the ring never has to move.
 */
export function ringReachPx(icon: number, radiusPx: number): number {
  let most = 0
  for (let k = 0; k <= 24; k++) {
    const ring = arrowRing(icon, radiusPx, VIEW_ANGLE_MIN + ((VIEW_ANGLE_MAX - VIEW_ANGLE_MIN) * k) / 24)
    for (const raise of [0, ring.width * THICKNESS_SHARE])
      for (const p of arrowOnScreen(ring, Math.PI, raise, HOVER_GROW)) most = Math.max(most, p.y)
  }
  return most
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
/** In a short view the ring's centre stays at most this share of the height up from the bottom. */
export const SHORT_VIEW_CENTRE = 0.42
const SHORT_VIEW_MIN_ICON = 40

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
  if (height < 480 && clearance > 0) {
    // A short view (a small embed): a ring sized for the width had to climb
    // to the middle of the picture to clear the dock's button, so the arrows
    // stood on the walls. Shrink it until its centre stays in the lower part.
    const room = height * SHORT_VIEW_CENTRE - clearance - RING_GAP
    const reach = ringReachPx(icon, radius)
    if (reach > room) {
      const s = Math.max(0.3, room / reach)
      icon = Math.max(SHORT_VIEW_MIN_ICON, Math.round(icon * s))
      radius = Math.max(Math.round(icon * 1.2), Math.round(radius * s))
      // The arrows can't shrink past tappable: tighten the ring instead.
      while (radius > icon * 1.2 && ringReachPx(icon, radius) > room) radius -= 2
    }
  }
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
