// Focus mode geometry: pure maths, no DOM (tests/focusGeometry.test.ts).
//
// - Where a shape falls on the equirectangular dim mask (densified along
//   great circles so long edges follow the sphere, unwrapped across the ±180°
//   seam so a shape crossing it stays one piece).
// - The angular box round a set of shapes, centred on their own yaw.
// - The hold: the nearest camera position whose visible area stays inside
//   that box (the same rule as PSV's visible-range plugin, applied to the
//   visitor's own moves only).
//
// Angles are radians, PSV's convention: yaw 0 = centre of the photo.

export interface SpherePoint { yaw: number; pitch: number }

const TAU = Math.PI * 2

export const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

function toVec(p: SpherePoint): [number, number, number] {
  const c = Math.cos(p.pitch)
  return [c * Math.sin(p.yaw), Math.sin(p.pitch), c * Math.cos(p.yaw)]
}
function fromVec([x, y, z]: [number, number, number]): SpherePoint {
  return { yaw: Math.atan2(x, z), pitch: Math.atan2(y, Math.hypot(x, z)) }
}

/**
 * The closed outline with extra points so no edge spans more than `maxStep`
 * radians (great-circle interpolation). Straight lines in yaw/pitch would bow
 * away from the real edge on long sides.
 */
export function densify(points: SpherePoint[], maxStep = (1.5 * Math.PI) / 180, closed = true): SpherePoint[] {
  const out: SpherePoint[] = []
  const n = points.length
  const last = closed ? n : n - 1
  for (let i = 0; i < last; i++) {
    const a = points[i]!, b = points[(i + 1) % n]!
    out.push({ yaw: a.yaw, pitch: a.pitch })
    const va = toVec(a), vb = toVec(b)
    const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]))
    const ang = Math.acos(dot)
    const steps = Math.ceil(ang / maxStep)
    if (steps < 2 || ang < 1e-9) continue
    const s = Math.sin(ang)
    for (let k = 1; k < steps; k++) {
      const t = k / steps
      const wa = Math.sin((1 - t) * ang) / s, wb = Math.sin(t * ang) / s
      out.push(fromVec([va[0] * wa + vb[0] * wb, va[1] * wa + vb[1] * wb, va[2] * wa + vb[2] * wb]))
    }
  }
  if (!closed && n) out.push({ ...points[n - 1]! })
  return out
}

/**
 * Pixel positions on a W×H equirectangular image, unwrapped so consecutive
 * points never jump across the seam (x may run past 0 or W; the caller also
 * draws the shape shifted by ±W).
 */
export function toMaskXY(points: SpherePoint[], W: number, H: number): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = []
  let prevX: number | null = null
  for (const p of points) {
    let x = (wrapAngle(p.yaw) / TAU + 0.5) * W
    if (prevX !== null) {
      while (x - prevX > W / 2) x -= W
      while (prevX - x > W / 2) x += W
    }
    prevX = x
    out.push({ x, y: (0.5 - p.pitch / Math.PI) * H })
  }
  return out
}

export interface FocusBox {
  /** Yaw the box is measured round (radians, wrapped). */
  centerYaw: number
  /** Left / right edges relative to centerYaw (radians, minYaw ≤ 0 ≤ maxYaw not guaranteed). */
  minYaw: number
  maxYaw: number
  minPitch: number
  maxPitch: number
}

/** The angular box round every shape, measured from the shapes' mean direction. */
export function focusBox(shapes: SpherePoint[][]): FocusBox | null {
  const pts = shapes.flat()
  if (!pts.length) return null
  let x = 0, z = 0
  for (const p of pts) { x += Math.cos(p.pitch) * Math.sin(p.yaw); z += Math.cos(p.pitch) * Math.cos(p.yaw) }
  const centerYaw = Math.atan2(x, z)
  let minYaw = Infinity, maxYaw = -Infinity, minPitch = Infinity, maxPitch = -Infinity
  for (const p of pts) {
    const d = wrapAngle(p.yaw - centerYaw)
    minYaw = Math.min(minYaw, d); maxYaw = Math.max(maxYaw, d)
    minPitch = Math.min(minPitch, p.pitch); maxPitch = Math.max(maxPitch, p.pitch)
  }
  return { centerYaw, minYaw, maxYaw, minPitch, maxPitch }
}

/** The box grown by `margin` radians on every side (pitch kept within ±90°). */
export function growBox(b: FocusBox, margin: number): FocusBox {
  return {
    centerYaw: b.centerYaw,
    minYaw: b.minYaw - margin,
    maxYaw: b.maxYaw + margin,
    minPitch: Math.max(-Math.PI / 2, b.minPitch - margin),
    maxPitch: Math.min(Math.PI / 2, b.maxPitch + margin),
  }
}

/**
 * The camera position nearest `pos` whose view (hFov × vFov, radians) stays
 * inside the box. A box narrower than the view locks the camera on its middle
 * on that axis. Same rule as PSV's visible-range plugin.
 */
export function clampToBox(pos: SpherePoint, box: FocusBox, hFov: number, vFov: number): SpherePoint {
  let lo = box.minYaw, hi = box.maxYaw
  if (hi - lo <= hFov) lo = hi = (lo + hi) / 2
  else { lo += hFov / 2; hi -= hFov / 2 }
  const dy = wrapAngle(pos.yaw - box.centerYaw)
  const yaw = wrapAngle(box.centerYaw + Math.min(hi, Math.max(lo, dy)))

  let plo = box.minPitch, phi = box.maxPitch
  if (phi - plo <= vFov) plo = phi = (plo + phi) / 2
  else { plo += vFov / 2; phi -= vFov / 2 }
  const pitch = Math.min(phi, Math.max(plo, pos.pitch))
  return { yaw, pitch }
}

/** True when the box is wider (or taller) than the view: the visitor has to pan to see all of it. */
export function needsPanning(box: FocusBox, hFov: number, vFov: number): boolean {
  return box.maxYaw - box.minYaw > hFov * 0.92 || box.maxPitch - box.minPitch > vFov * 0.92
}
