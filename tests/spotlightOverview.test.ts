// Run with: tsx --test tests/spotlightOverview.test.ts
// The phone overview picture: a normal camera that fits the whole outline.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_ASPECT, MIN_ASPECT, overviewFrame, projectTo, unprojectFrom } from '../shared/spotlight/overview.ts'

const R = (d: number) => (d * Math.PI) / 180
// A parking lot on the ground: ~120° across, below the horizon.
const parking: Array<[number, number]> = [[-60, -14], [-20, -12], [30, -13], [62, -17], [55, -38], [0, -42], [-50, -36]]
  .map(([y, p]) => [R(y!), R(p!)])

test('the frame shows every outline point, inside the picture', () => {
  const f = overviewFrame(parking, 0)!
  assert.ok(f)
  const W = 1200, H = Math.round(W / f.aspect)
  const pr = projectTo(f, W, H)
  for (const [y, p] of parking) {
    const q = pr(y, p)!
    assert.ok(q, 'in front of the camera')
    assert.ok(q.x >= 0 && q.x <= W && q.y >= 0 && q.y <= H, `inside: ${q.x.toFixed(0)},${q.y.toFixed(0)}`)
  }
  assert.ok(f.aspect >= MIN_ASPECT - 1e-9 && f.aspect <= MAX_ASPECT + 1e-9)
})

test('project and unproject agree', () => {
  const f = overviewFrame(parking, R(170))! // across the photo's seam too
  const W = 900, H = Math.round(W / f.aspect)
  const pr = projectTo(f, W, H), un = unprojectFrom(f, W, H)
  for (const [x, y] of [[0, 0], [W / 2, H / 2], [W, H], [123, 45]] as const) {
    const s = un(x, y)
    const q = pr(s.yaw, s.pitch)!
    assert.ok(Math.abs(q.x - x) < 1e-6 && Math.abs(q.y - y) < 1e-6)
  }
})

test('straight lines stay straight (a normal camera)', () => {
  // Three points on one great circle (a straight edge in the world) stay on one line.
  const f = overviewFrame(parking, 0)!
  const pr = projectTo(f, 1000, Math.round(1000 / f.aspect))
  const a = [Math.cos(R(-20)) * Math.sin(R(-40)), Math.sin(R(-20)), Math.cos(R(-20)) * Math.cos(R(-40))]
  const b = [Math.cos(R(-25)) * Math.sin(R(40)), Math.sin(R(-25)), Math.cos(R(-25)) * Math.cos(R(40))]
  const at = (t: number) => {
    const v = a.map((ai, i) => ai * (1 - t) + b[i]! * t)
    return pr(Math.atan2(v[0]!, v[2]!), Math.atan2(v[1]!, Math.hypot(v[0]!, v[2]!)))!
  }
  const p0 = at(0), p1 = at(0.5), p2 = at(1)
  const cross = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x)
  assert.ok(Math.abs(cross) < 1e-6 * 1000 * 1000)
})

test('too few points: no frame', () => {
  assert.equal(overviewFrame([[0, 0], [0.1, 0]], 0), null)
})
