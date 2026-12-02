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

/**
 * Tilt of the arrow ring (degrees from facing the screen) for a camera pitch
 * (radians). Looking ahead you see the floor at a glancing angle; looking
 * down you see it from above, so the ring flattens toward the screen.
 */
export function ringTilt(pitch: number): number {
  const deg = (pitch * 180) / Math.PI
  // 50° when level (was 60°): steeper, the far arrows flattened to slivers and a
  // turned ring read as corner brackets instead of arrows.
  return Math.max(24, Math.min(68, 50 + deg * 0.5))
}

/** CSS perspective of the arrow ring and its origin above the ring's centre (px). */
// 1000 (was 520): a weaker perspective, so the arrow ahead isn't drawn much
// smaller than the one behind and every chevron keeps both arms the same length.
export const RING_PERSPECTIVE = 1000
export const RING_EYE_RAISE = 40
/** Chevron depth as a share of its width (the SVG is 100 × 64). */
export const CHEVRON_ASPECT = 0.64

/**
 * Where a point on the floor plane lands on screen, relative to the ring's
 * centre, for the CSS 3D setup in groundArrows.ts (y grows downward; the
 * plane's y is negative ahead of you).
 */
export function projectRingPoint(x: number, y: number, tiltDeg: number): { x: number; y: number; scale: number } {
  const t = (tiltDeg * Math.PI) / 180
  const yy = y * Math.cos(t)
  const z = y * Math.sin(t)
  const scale = RING_PERSPECTIVE / Math.max(1, RING_PERSPECTIVE - z)
  return { x: x * scale, y: -RING_EYE_RAISE + (yy + RING_EYE_RAISE) * scale, scale }
}

/**
 * How far below the ring's centre its lowest arrow can reach on screen: an
 * arrow straight behind you, grown 12% by hover. Whatever the arrows point,
 * nothing on the ring goes lower, so the ring can sit exactly this far above
 * the dock without moving as the visitor turns.
 */
export function ringReach(radius: number, icon: number, tiltDeg: number): number {
  return projectRingPoint(0, radius + (icon * CHEVRON_ASPECT * 1.12) / 2, tiltDeg).y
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

export interface GroundArrowPose {
  /** CSS rotateX angle that makes the chevrons read as lying on the floor. */
  tilt: number
  /** Ring origin measured up from the viewer's bottom edge. */
  bottom: number
}

/**
 * Keep the arrow plane attached to the photographed floor while the visitor
 * looks up or down. Looking up moves the floor away towards the lower edge;
 * looking down brings it up into view and opens the plane towards the camera.
 * The lower bound is the dock-safe position chosen by the caller.
 */
export function groundArrowPose(
  pitch: number,
  height: number,
  baseBottom: number,
  minBottom = 0,
): GroundArrowPose {
  const safePitch = clamp(Number.isFinite(pitch) ? pitch : 0, -Math.PI / 2, Math.PI / 2)
  const travel = clamp(height * 0.18, 48, 118)
  const lower = Math.max(0, Math.min(baseBottom, minBottom))
  const upper = Math.max(lower, Math.min(height * 0.58, baseBottom + travel))
  const bottom = Math.round(clamp(baseBottom - Math.sin(safePitch) * travel, lower, upper))
  return { tilt: ringTilt(safePitch), bottom }
}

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
  const safeBottom = clearance > 0 ? clearance + ringReach(radius, icon, ringTilt(0)) + RING_GAP : 0
  const topLimit = Math.max(88, height - radius - icon * 0.68 - 20)
  const bottom = Math.round(Math.min(Math.max(naturalBottom, safeBottom), topLimit))
  return { icon, radius, bottom }
}
