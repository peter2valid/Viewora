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
// Street View's arrows are a heads-up layer: a small ring of chevrons lying
// on an imaginary floor, seen by its OWN fixed virtual camera, drawn at one
// spot low in the middle of the screen. Only the heading turns it (each
// arrow keeps pointing at its room); the photo's pitch, zoom and field of
// view never touch it, so it never moves, grows or stretches while the
// visitor looks around. (Tying the arrows to the photographed floor made
// them stretch with the panorama's wide lens and land on counters and walls
// in small rooms, because a single photo has no real floor depth.)
//
// The virtual camera looks down at the ring's centre at VIRTUAL_PITCH. Its
// distance sets the perspective (the arrow ahead a little smaller and
// flatter than the one behind, like Street View); its focal length is picked
// so the ring shows exactly the layout's radius in pixels.

export const EYE = 1

export interface FloorPoint { x: number; y: number; z: number }

/** How steeply the virtual camera looks down on the ring (radians, 32°). */
export const VIRTUAL_PITCH = (32 * Math.PI) / 180
/** Virtual camera distance from the ring centre, in ring radii: smaller = stronger perspective. */
export const VIRTUAL_DISTANCE = 3.4
/** Slab thickness as a share of the arrow width: a grey edge, never a second outline. */
export const THICKNESS_SHARE = 0.03
/** Hover growth. */
export const HOVER_GROW = 1.1

/** The ring in the virtual camera's world (floor at y = −EYE, camera at the origin). */
export interface ArrowRing { ahead: number; radius: number; width: number; focal: number }

/**
 * The ring for a responsive layout: arrows `icon` px wide, `radius` px from
 * the ring centre on screen. Depends on nothing else (not the photo's
 * camera), so it is the same every frame.
 */
export function arrowRing(icon: number, radiusPx: number): ArrowRing {
  const dist = EYE / Math.sin(VIRTUAL_PITCH) // camera → ring centre
  const ahead = EYE / Math.tan(VIRTUAL_PITCH)
  const radius = dist / VIRTUAL_DISTANCE
  // A point `radius` to the side of the centre shows `radiusPx` from it.
  const focal = (radiusPx * dist) / radius
  return { ahead, radius, width: (radius * icon) / radiusPx, focal }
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
    const s = projectFloorPoint(p, -VIRTUAL_PITCH, ring.focal)
    return { x: s.x, y: s.y }
  })
}

/** Looking up past FADE_FROM the arrows fade out, gone by FADE_TO (radians, 10° → 25°): they belong to the ground, not the sky. */
export const FADE_FROM = (10 * Math.PI) / 180
export const FADE_TO = (25 * Math.PI) / 180

/**
 * The ring's opacity for a camera pitch (up positive): 1 looking level or
 * down, easing to 0 as the visitor looks up at the ceiling or sky. Position
 * and size never change with pitch; only this.
 */
export function ringOpacity(pitch: number): number {
  if (!Number.isFinite(pitch) || pitch <= FADE_FROM) return 1
  if (pitch >= FADE_TO) return 0
  const t = (pitch - FADE_FROM) / (FADE_TO - FADE_FROM)
  return 1 - t * t * (3 - 2 * t)
}

/** How far below the ring centre any arrow can reach on screen (the one behind, grown by hover), px. */
export function ringReachPx(ring: ArrowRing): number {
  return Math.max(...arrowOnScreen(ring, Math.PI, 0, HOVER_GROW).map(p => p.y))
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
