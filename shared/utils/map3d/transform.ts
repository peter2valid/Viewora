// 3D map transform math, kept free of three.js so it can be unit-tested and
// shared by the editor, the viewer and the renderer.
//
// world = T(-s·cx, -s·minY + offsetY, -s·cz) · S(s) · R(rotation) · local
//   s           = unit_scale × scale
//   (cx, minY, cz) = centre (x, z) and lowest point of the *rotated* model's
//                 bounding box at scale 1 (MapTransform.fit_center / fit_min_y)
// So the model always stands on the ground (y = offset_y) centred on the
// origin, whatever its export units, pivot or up-axis.

import type { MapTransform, Vec3 } from './doc'

export interface Box3 { min: Vec3; max: Vec3 }
/** Row-major 3×3. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]

const DEG = Math.PI / 180

/** Rotation matrix for Euler angles in degrees, three.js 'XYZ' order (R = Rx·Ry·Rz). */
export function rotationMatrix(rotDeg: Vec3): Mat3 {
  const [x, y, z] = rotDeg.map(d => d * DEG)
  const a = Math.cos(x), b = Math.sin(x)
  const c = Math.cos(y), d = Math.sin(y)
  const e = Math.cos(z), f = Math.sin(z)
  const ae = a * e, af = a * f, be = b * e, bf = b * f
  // Same element formulas as three.js Matrix4.makeRotationFromEuler, order XYZ.
  return [
    c * e, -c * f, d,
    af + be * d, ae - bf * d, -b * c,
    bf - ae * d, be + af * d, a * c,
  ]
}

export function mulMat3Vec(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ]
}

function transpose(m: Mat3): Mat3 {
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
}

export function boxCorners(b: Box3): Vec3[] {
  const out: Vec3[] = []
  for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) out.push([x, y, z])
  return out
}

export function isUsableBox(b: Box3 | null | undefined): b is Box3 {
  if (!b) return false
  const all = [...b.min, ...b.max]
  if (!all.every(Number.isFinite)) return false
  return b.max[0] >= b.min[0] && b.max[1] >= b.min[1] && b.max[2] >= b.min[2]
}

export function boxSize(b: Box3): Vec3 {
  return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]]
}

/** Bounding box of the local box after rotation (scale 1). */
export function rotatedBox(local: Box3, rotDeg: Vec3): Box3 {
  const r = rotationMatrix(rotDeg)
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (const c of boxCorners(local)) {
    const p = mulMat3Vec(r, c)
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]) }
  }
  return { min, max }
}

/**
 * Guess the factor that turns the model's units into metres from its size.
 * Buildings are 2 m – 500 m across; files exported in millimetres or
 * centimetres are far larger, and "unitless" toy-sized exports far smaller.
 * Returns 0 for a model with no size at all (unusable).
 */
export function detectUnitScale(local: Box3): number {
  const size = Math.max(...boxSize(local))
  if (!(size > 0) || !Number.isFinite(size)) return 0
  if (size > 5000) return 0.001 // millimetres
  if (size > 600) return 0.01 // centimetres
  if (size < 0.5) return 20 / size // toy-sized: show it about 20 m across
  return 1
}

/** Fresh auto-fit for a model's local box, keeping the user's rotation/scale/offset. */
export function autoFit(local: Box3, prev: MapTransform, opts: { detectUnits?: boolean } = {}): MapTransform {
  const rb = rotatedBox(local, prev.rotation)
  const unit = opts.detectUnits ? detectUnitScale(local) || 1 : prev.unit_scale
  return {
    ...prev,
    unit_scale: unit,
    fit_center: [(rb.min[0] + rb.max[0]) / 2, (rb.min[1] + rb.max[1]) / 2, (rb.min[2] + rb.max[2]) / 2],
    fit_min_y: rb.min[1],
  }
}

export function effectiveScale(t: MapTransform): number {
  return t.unit_scale * t.scale
}

export function localToWorld(t: MapTransform, p: Vec3): Vec3 {
  const s = effectiveScale(t)
  const r = mulMat3Vec(rotationMatrix(t.rotation), p)
  return [s * (r[0] - t.fit_center[0]), s * (r[1] - t.fit_min_y) + t.offset_y, s * (r[2] - t.fit_center[2])]
}

export function worldToLocal(t: MapTransform, w: Vec3): Vec3 {
  const s = effectiveScale(t)
  const r: Vec3 = [w[0] / s + t.fit_center[0], (w[1] - t.offset_y) / s + t.fit_min_y, w[2] / s + t.fit_center[2]]
  return mulMat3Vec(transpose(rotationMatrix(t.rotation)), r)
}

/** Height of a local point above the model's ground, in metres (floor bands use this). */
export function heightAboveGround(t: MapTransform, p: Vec3): number {
  return localToWorld(t, p)[1] - t.offset_y
}

/** Equal floor bands for a model of `heightM` metres split into `n` floors. */
export function splitFloors(heightM: number, n: number): Array<{ y_min: number | null; y_max: number | null }> {
  const count = Math.max(1, Math.min(20, Math.round(n)))
  const step = heightM / count
  return Array.from({ length: count }, (_, i) => ({
    y_min: i === 0 ? null : Math.round(step * i * 100) / 100,
    y_max: i === count - 1 ? null : Math.round(step * (i + 1) * 100) / 100,
  }))
}

/**
 * Column-major 4×4 (three.js Matrix4.elements / fromArray order) for the
 * model root, so the renderer applies exactly the math above.
 */
export function transformMatrix4(t: MapTransform): number[] {
  const s = effectiveScale(t)
  const r = rotationMatrix(t.rotation)
  const tx = -s * t.fit_center[0], ty = -s * t.fit_min_y + t.offset_y, tz = -s * t.fit_center[2]
  return [
    s * r[0], s * r[3], s * r[6], 0,
    s * r[1], s * r[4], s * r[7], 0,
    s * r[2], s * r[5], s * r[8], 0,
    tx, ty, tz, 1,
  ]
}

/** World-space box of the placed model. */
export function worldBox(local: Box3, t: MapTransform): Box3 {
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (const c of boxCorners(local)) {
    const p = localToWorld(t, c)
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], p[i]); max[i] = Math.max(max[i], p[i]) }
  }
  return { min, max }
}

/**
 * Camera that frames `box` for a mode. Distance from the bounding sphere so
 * the whole model fits a `fovDeg` vertical field of view at any aspect.
 */
export function frameBox(box: Box3, mode: 'perspective' | 'top' | 'iso', opts: { fovDeg?: number; aspect?: number; northDeg?: number } = {}): { position: Vec3; target: Vec3; radius: number } {
  const size = boxSize(box)
  const center: Vec3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2]
  const radius = Math.max(0.5, Math.hypot(size[0], size[1], size[2]) / 2)
  const fov = (opts.fovDeg ?? 45) * DEG
  const aspect = Math.max(0.3, opts.aspect ?? 1)
  const hFov = 2 * Math.atan(Math.tan(fov / 2) * aspect)
  const dist = (radius / Math.sin(Math.min(fov, hFov) / 2)) * 1.05
  const north = (opts.northDeg ?? 0) * DEG
  if (mode === 'top') {
    // Straight down, a hair off vertical so OrbitControls keeps a stable "up".
    return { position: [center[0] - Math.sin(north) * 1e-3, center[1] + dist, center[2] + Math.cos(north) * 1e-3], target: center, radius }
  }
  const el = mode === 'iso' ? Math.atan(1 / Math.SQRT2) : 32 * DEG
  const az = north + (mode === 'iso' ? 45 * DEG : 25 * DEG)
  return {
    position: [
      center[0] + dist * Math.cos(el) * Math.sin(az),
      center[1] + dist * Math.sin(el),
      center[2] + dist * Math.cos(el) * Math.cos(az),
    ],
    target: center,
    radius,
  }
}

/** Ease for camera moves: smooth start and stop. */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

export function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}
