// Which ground arrows to draw, and where (pure maths, unit-tested).
//
// One arrow per direction you can walk. Two scene links less than MERGE_ANGLE
// apart would draw overlapping arrows, so only the nearer one is kept (the
// lower one in the photo: further below the horizon = closer to your feet).

export interface ArrowLink { hotspotId: string; targetSceneId: string; name: string; yaw: number; pitch: number }

/** Links closer than this (radians, 28°) share one arrow. */
export const MERGE_ANGLE = (28 * Math.PI) / 180

/** Smallest signed difference a − b, in (−π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d <= -Math.PI) d += 2 * Math.PI
  return d
}

export function groundArrows<T extends ArrowLink>(links: T[]): T[] {
  // Nearest first, so it claims its direction before farther links.
  const byNear = [...links].sort((a, b) => a.pitch - b.pitch)
  const kept: T[] = []
  const seenTargets = new Set<string>()
  for (const l of byNear) {
    if (seenTargets.has(l.targetSceneId)) continue
    if (kept.some(k => Math.abs(angleDiff(k.yaw, l.yaw)) < MERGE_ANGLE)) continue
    kept.push(l)
    seenTargets.add(l.targetSceneId)
  }
  return kept.sort((a, b) => a.yaw - b.yaw)
}

/**
 * Tilt of the arrow ring (degrees from facing the screen) for a camera pitch
 * (radians). Looking ahead you see the floor at a glancing angle; looking
 * down you see it from above, so the ring flattens toward the screen.
 */
export function ringTilt(pitch: number): number {
  const deg = (pitch * 180) / Math.PI
  return Math.max(28, Math.min(66, 62 + deg * 0.45))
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

/**
 * Responsive size and safe vertical position. The dock clearance is measured
 * from its real bounding box, so a taller dock or browser bar cannot cover an
 * arrow. Crowded direction rings shrink instead of overlapping.
 */
export function groundArrowMetrics(
  width: number,
  height: number,
  count: number,
  dockClearance = 0,
): GroundArrowMetrics {
  const short = Math.max(1, Math.min(width, height))
  const wide = width >= 641
  const crowd = count >= 6 ? 0.72 : count >= 4 ? 0.84 : 1
  const shallow = height < 480 ? 0.86 : 1
  const maxIcon = wide ? 92 : 78
  const icon = Math.round(clamp(short * 0.17, 54, maxIcon) * crowd * shallow)
  const radius = Math.round(clamp(width * (count >= 4 ? 0.17 : 0.14), icon * 0.78, wide ? 112 : 82))
  const naturalBottom = clamp(height * 0.3, 126, wide ? 196 : 184)
  const safeBottom = dockClearance > 0 ? dockClearance + icon * 0.72 + 18 : 0
  const topLimit = Math.max(88, height - radius - icon * 0.68 - 20)
  const bottom = Math.round(Math.min(Math.max(naturalBottom, safeBottom), topLimit))
  return { icon, radius, bottom }
}
