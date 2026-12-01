// "0.5×" wide zoom: past PSV's widest zoom level the camera is pulled back
// inside the sphere (PSV's `fisheye` option), like a phone's ultra-wide lens.
// minFov/maxFov stay as they were, so zoom levels saved in journeys and
// spotlights keep meaning the same field of view. Kept free of PSV/three
// imports so it can be unit-tested.

/** Strongest pull-back (PSV fisheye units: 0 = normal, 2 = little planet). */
export const WIDE_MAX = 1.4
/** One press of the − button or the − / PageDown key. */
export const WIDE_STEP = 0.35
/** PSV zoom level at or below which further zoom-out goes into the wide range. */
const AT_WIDEST = 0.5

export function clampWide(v: number): number {
  return Math.min(WIDE_MAX, Math.max(0, Math.round(v * 1000) / 1000))
}

/** Wheel delta → wide amount; positive = zoom out. ~6 notches from normal to widest. */
export function wheelAmount(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 1 ? deltaY * 33 : deltaMode === 2 ? deltaY * 400 : deltaY
  return px / 420
}

/** Pinch: distance ratio between two moves → wide amount; fingers closing = zoom out. */
export function pinchAmount(prevDist: number, dist: number): number {
  if (!(prevDist > 0) || !(dist > 0)) return 0
  return (prevDist / dist - 1) * 2.2
}

/**
 * Who handles a zoom request: the wide range (camera pull-back) or PSV's own zoom.
 * Zooming out only enters the wide range once PSV is at its widest; zooming in
 * leaves the wide range before PSV zooms in again.
 */
export function routeZoom(level: number, wide: number, amount: number): { wide: number; consumed: boolean } {
  if (amount > 0 && level <= AT_WIDEST) return { wide: clampWide(wide + amount), consumed: true }
  if (amount < 0 && wide > 0) return { wide: clampWide(wide + amount), consumed: true }
  return { wide, consumed: false }
}
