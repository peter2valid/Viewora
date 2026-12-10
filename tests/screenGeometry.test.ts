// Run with: tsx --test tests/screenGeometry.test.ts
// Screens: corner order, the real-world shape, and the camera fit.
import test from 'node:test'
import assert from 'node:assert/strict'
import { apply3, dirOf, elementSize, orderCorners, pixelSurface, place, surfaceAspect, unitSurface, type Vec3 } from '../shared/screens/geometry.ts'

const R = (d: number) => (d * Math.PI) / 180
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`)
const toSph = (v: Vec3) => { const n = Math.hypot(...v); return { yaw: Math.atan2(v[0], v[2]), pitch: Math.asin(v[1] / n) } }

// A 2 m × 1 m TV on a wall 3 m ahead, seen from the middle of the room.
// x grows with yaw (to the right), y up, z ahead.
const tv: Vec3[] = [[-1, 1.5, 3], [1, 1.5, 3], [1, 0.5, 3], [-1, 0.5, 3]]

test('orderCorners puts any click order into TL, TR, BR, BL', () => {
  const want = tv.map(toSph)
  for (const order of [[0, 1, 2, 3], [2, 0, 3, 1], [3, 2, 1, 0], [1, 3, 0, 2]]) {
    const got = orderCorners(order.map(i => want[i]!))
    assert.ok(got, `order ${order}`)
    got!.forEach((p, i) => { near(p.yaw, want[i]!.yaw); near(p.pitch, want[i]!.pitch) })
  }
})

test('orderCorners rejects three in a line and outlines wider than half the view', () => {
  const line = [{ yaw: 0, pitch: 0 }, { yaw: R(10), pitch: 0 }, { yaw: R(20), pitch: 0 }, { yaw: R(10), pitch: R(10) }]
  assert.equal(orderCorners(line), null)
  const huge = [{ yaw: R(-100), pitch: R(10) }, { yaw: R(100), pitch: R(10) }, { yaw: R(100), pitch: R(-10) }, { yaw: R(-100), pitch: R(-10) }]
  assert.equal(orderCorners(huge), null)
})

test('the surface lands every element corner on its traced direction', () => {
  const dirs = tv.map(v => dirOf(toSph(v)))
  const G = unitSurface(dirs)!
  assert.ok(G)
  const unit: Vec3[] = [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]
  unit.forEach((c, i) => {
    const p = apply3(G, c)
    const n = Math.hypot(...p)
    const d = dirs[i]!
    near((p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / n, 1) // same direction, in front
  })
})

test('the surface recovers the real shape of a screen seen at an angle', () => {
  // A 16:9 screen on a side wall, turned 50° and off to the left.
  const w = 1.6, h = 0.9, ang = R(50)
  const cx = -2, cz = 2.5
  const ux: Vec3 = [Math.cos(ang) * w, 0, Math.sin(ang) * w]
  const c0: Vec3 = [cx - ux[0] / 2, 1.6, cz - ux[2] / 2]
  const corners: Vec3[] = [c0, [c0[0] + ux[0], 1.6, c0[2] + ux[2]], [c0[0] + ux[0], 1.6 - h, c0[2] + ux[2]], [c0[0], 1.6 - h, c0[2]]]
  const G = unitSurface(corners.map(v => dirOf(toSph(v))))!
  near(surfaceAspect(G), 16 / 9, 1e-6)
})

test('a crossed outline is refused', () => {
  const dirs = [tv[0]!, tv[2]!, tv[1]!, tv[3]!].map(v => dirOf(toSph(v)))
  assert.equal(unitSurface(dirs), null)
})

test('elementSize keeps the longer side and the shape', () => {
  assert.deepEqual(elementSize(2), { w: 1000, h: 500 })
  assert.deepEqual(elementSize(0.5), { w: 500, h: 1000 })
  assert.deepEqual(elementSize(100), { w: 1000, h: 200 })
})

// A camera at the centre looking straight ahead (+z here), 90° wide, on an
// 800×800 view: column-major Projection · View, with three's convention of
// looking down −z. View = rotate 180° about y (z → −z, x → −x).
function camera(fov = R(90)): number[] {
  const f = 1 / Math.tan(fov / 2), n = 0.1, far = 100
  const P = [f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + n) / (n - far), -1, 0, 0, (2 * far * n) / (n - far), 0]
  const V = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1]
  const out = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += P[k * 4 + r]! * V[c * 4 + k]!
  return out
}

/** Applies a CSS matrix3d to an element point and returns screen px. */
function cssPoint(transform: string, u: number, v: number): [number, number] {
  const m = transform.slice(9, -1).split(',').map(Number)
  const x = m[0]! * u + m[4]! * v + m[12]!
  const y = m[1]! * u + m[5]! * v + m[13]!
  const w = m[3]! * u + m[7]! * v + m[15]!
  return [x / w, y / w]
}

test('place() puts the element corners where the camera sees the traced corners', () => {
  // World directions as PSV gives them (right-handed: looking along +z, +x is on the left).
  const corners: Vec3[] = [[1, 1, 3], [-1, 1, 3], [-1, -1, 3], [1, -1, 3]]
  const G0 = unitSurface(corners)!
  const { w, h } = elementSize(surfaceAspect(G0))
  const G = pixelSurface(G0, w, h, 10)
  const p = place(camera(), G, w, h, 800, 800)
  assert.ok(p.allInFront)
  // x = ±1 at depth 3 with a 90° view: ±1/3 of the half-width from the centre.
  const tl = cssPoint(p.transform, 0, 0), br = cssPoint(p.transform, w, h)
  near(tl[0], 400 - 400 / 3, 1e-3); near(tl[1], 400 - 400 / 3, 1e-3)
  near(br[0], 400 + 400 / 3, 1e-3); near(br[1], 400 + 400 / 3, 1e-3)
  near(p.box!.left, tl[0], 1e-3)
})

test('place() hides a screen behind the camera', () => {
  const corners: Vec3[] = [[-1, 1, -3], [1, 1, -3], [1, -1, -3], [-1, -1, -3]]
  const G0 = unitSurface(corners.map(v => dirOf(toSph(v))))!
  const G = pixelSurface(G0, 1000, 1000, 10)
  assert.equal(place(camera(), G, 1000, 1000, 800, 800).transform, '')
})
