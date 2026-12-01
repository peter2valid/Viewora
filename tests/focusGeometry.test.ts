// Run with: tsx --test tests/focusGeometry.test.ts
// Focus mode geometry: the dim mask's shape, the box round a shape, the hold.
import test from 'node:test'
import assert from 'node:assert/strict'
import { clampToBox, densify, focusBox, growBox, needsPanning, toMaskXY } from '../shared/focus/geometry.ts'
import { buildRoadRibbon, focusShapeFor } from '../shared/utils/viewerAdapters/landMarkers.ts'

const R = (d: number) => (d * Math.PI) / 180
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`)

test('densify adds points along long edges and keeps the corners', () => {
  const sq = [{ yaw: R(0), pitch: R(0) }, { yaw: R(30), pitch: R(0) }, { yaw: R(30), pitch: R(-10) }, { yaw: R(0), pitch: R(-10) }]
  const d = densify(sq, R(1.5))
  assert.ok(d.length > 40, `got ${d.length}`)
  near(d[0]!.yaw, 0); near(d[0]!.pitch, 0)
  // Every step is at most ~1.5°.
  for (let i = 1; i < d.length; i++) {
    const a = d[i - 1]!, b = d[i]!
    const dot = Math.sin(a.pitch) * Math.sin(b.pitch) + Math.cos(a.pitch) * Math.cos(b.pitch) * Math.cos(a.yaw - b.yaw)
    assert.ok(Math.acos(Math.min(1, dot)) <= R(1.6))
  }
})

test('mask positions: yaw 0 is the middle of the image, the seam does not split a shape', () => {
  const [c] = toMaskXY([{ yaw: 0, pitch: 0 }], 2048, 1024)
  near(c!.x, 1024); near(c!.y, 512)
  const xy = toMaskXY([{ yaw: R(170), pitch: 0 }, { yaw: R(-170), pitch: 0 }], 2048, 1024)
  // 20° apart across the seam, not 340°.
  near(Math.abs(xy[1]!.x - xy[0]!.x), 2048 * 20 / 360, 1e-3)
})

test('the box is measured round the shape, across the seam too', () => {
  const b = focusBox([[{ yaw: R(170), pitch: R(-5) }, { yaw: R(-170), pitch: R(-5) }, { yaw: R(-170), pitch: R(-20) }, { yaw: R(170), pitch: R(-20) }]])!
  near(Math.abs(b.centerYaw), Math.PI, 1e-9)
  near(b.maxYaw - b.minYaw, R(20), 1e-9)
  near(b.minPitch, R(-20)); near(b.maxPitch, R(-5))
})

test('the hold keeps the view inside the box, and locks a box narrower than the view', () => {
  const box = growBox(focusBox([[{ yaw: R(-60), pitch: R(-5) }, { yaw: R(60), pitch: R(-5) }, { yaw: R(60), pitch: R(-25) }, { yaw: R(-60), pitch: R(-25) }]])!, R(8))
  const h = R(90), v = R(60)
  assert.ok(needsPanning(box, h, v))
  // Inside: unchanged.
  const ok = clampToBox({ yaw: R(10), pitch: R(-15) }, box, h, v)
  near(ok.yaw, R(10))
  // Too far right: the right edge of the view stops at the box's edge (68° - 45°).
  const right = clampToBox({ yaw: R(120), pitch: R(-15) }, box, h, v)
  near(right.yaw, R(68 - 45))
  // The box is 36° tall, the view 60°: pitch locks on the middle.
  near(right.pitch, R(-15))
  // A small box doesn't need panning.
  const small = growBox(focusBox([[{ yaw: 0, pitch: 0 }, { yaw: R(10), pitch: 0 }, { yaw: R(10), pitch: R(-5) }]])!, R(8))
  assert.equal(needsPanning(small, h, v), false)
})

test('a road focuses on a band along it; pins have nothing to cut out', () => {
  const road = [{ yaw: R(-40), pitch: R(-20) }, { yaw: R(0), pitch: R(-12) }, { yaw: R(40), pitch: R(-20) }]
  const band = buildRoadRibbon(road)!
  assert.equal(band.length, 6)
  assert.ok(band.every(p => p.pitch < 0), 'stays on the ground')
  assert.ok(focusShapeFor({ id: 'r', type: 'info', kind: 'road', points: road } as any))
  assert.equal(focusShapeFor({ id: 'b', type: 'info', kind: 'beacon', points: [road[0]] } as any), null)
  const plot = [{ yaw: 0, pitch: R(-20) }, { yaw: R(10), pitch: R(-20) }, { yaw: R(10), pitch: R(-30) }]
  assert.deepEqual(focusShapeFor({ id: 'p', type: 'info', kind: 'plot', points: plot } as any), plot)
})
