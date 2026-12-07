// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groundArrowMetrics, groundArrows, angleDiff, spreadYaws, smallestGap, SPREAD_ANGLE,
  arrowOnFloor, arrowDistance, focalPx, projectFloorPoint, floorPointDirection, inFrontOfCamera, underDock, EYE,
  ARROW_DISTANCE, ARROW_DISTANCE_MIN, ARROW_DISTANCE_MAX, ARROW_THICKNESS, ARROW_WIDTH,
} from '../shared/utils/viewerAdapters/groundArrowLayout.ts'
import { GROUND_ARROW_CHEVRON } from '../shared/utils/viewerAdapters/groundArrows.ts'

const L = (id: string, yaw: number, pitch: number, target = id) => ({ hotspotId: id, targetSceneId: target, name: id, yaw, pitch })
const deg = (d: number) => (d * Math.PI) / 180

test('two rooms in nearly the same direction both get an arrow', () => {
  const out = groundArrows([L('far', deg(10), deg(-12)), L('near', deg(0), deg(-35)), L('back', deg(180), deg(-30))])
  assert.deepEqual(out.map(a => a.hotspotId).sort(), ['back', 'far', 'near'])
})

test('close arrows fan apart around their middle; lone ones stay put', () => {
  const ys = [deg(0), deg(10), deg(180)]
  const out = spreadYaws(ys)
  assert.ok(Math.abs(angleDiff(out[1], out[0]) - SPREAD_ANGLE) < 1e-9)
  assert.ok(Math.abs(angleDiff(out[0] + out[1], deg(10))) < 1e-9) // middle kept at 5°
  assert.equal(out[2], ys[2])
  assert.ok(Math.abs(smallestGap(out) - SPREAD_ANGLE) < 1e-9)
})

test('fanning works across north and keeps the order round the ring', () => {
  const out = spreadYaws([deg(355), deg(5), deg(15)])
  // Centred on 5°: -55°, 5°, 65°.
  assert.ok(Math.abs(angleDiff(out[0], deg(-55))) < 1e-9)
  assert.ok(Math.abs(angleDiff(out[1], deg(5))) < 1e-9)
  assert.ok(Math.abs(angleDiff(out[2], deg(65))) < 1e-9)
})

test('too many arrows for the gap: an even ring', () => {
  const out = spreadYaws([0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07])
  assert.ok(Math.abs(smallestGap(out) - Math.PI / 4) < 1e-9)
})

test('fanned neighbours get a ring wide enough that they cannot touch', () => {
  const normal = groundArrowMetrics(360, 640, 2, 0)
  const fanned = groundArrowMetrics(360, 640, 2, 0, SPREAD_ANGLE)
  assert.ok(fanned.radius > normal.radius)
  // Inner ends (half a depth in) a full width apart.
  const inner = fanned.radius - (fanned.icon * 0.56) / 2
  assert.ok(2 * inner * Math.sin(SPREAD_ANGLE / 2) >= fanned.icon)
})

test('two links to the same room draw one arrow', () => {
  const out = groundArrows([L('a', deg(-90), deg(-30), 'kitchen'), L('b', deg(90), deg(-20), 'kitchen')])
  assert.equal(out.length, 1)
  assert.equal(out[0].hotspotId, 'a')
})

test('directions either side of north are close, not a full turn apart', () => {
  assert.ok(Math.abs(angleDiff(deg(359), deg(1))) < deg(3))
  const out = spreadYaws([deg(355), deg(5)])
  assert.ok(Math.abs(Math.abs(angleDiff(out[0], out[1])) - SPREAD_ANGLE) < 1e-9)
})

test('the chevron is two mirror-image arms mitred on the centre line', () => {
  const pts = GROUND_ARROW_CHEVRON.replace(/[MLZ]/g, ' ').trim().split(/\s+/).map(Number)
  const xy: [number, number][] = []
  for (let i = 0; i < pts.length; i += 2) xy.push([pts[i], pts[i + 1]])
  // Every point has its mirror about x = 50.
  for (const [x, y] of xy) assert.ok(xy.some(([u, v]) => Math.abs(u - (100 - x)) < 1e-9 && v === y), `${x},${y}`)
  // Outer point straight above the inner notch.
  const apex = xy.reduce((a, b) => (b[1] < a[1] ? b : a))
  const notch = xy.filter(([x]) => x === 50).reduce((a, b) => (b[1] > a[1] ? b : a))
  assert.equal(apex[0], notch[0])
  // Ends cut upright (parallel to the joint), and the arm's edges parallel.
  const right = xy.filter(([x]) => x === 92)
  assert.equal(right.length, 2)
  const slope = (a: [number, number], b: [number, number]) => (b[1] - a[1]) / (b[0] - a[0])
  const [outer, inner] = right.sort((a, b) => a[1] - b[1])
  assert.equal(slope(apex, outer), slope(notch, inner))
})

test('ground arrows shrink when crowded and clear a measured dock', () => {
  const open = groundArrowMetrics(360, 640, 3, 180)
  const clear = groundArrowMetrics(360, 640, 3, 0)
  const crowded = groundArrowMetrics(360, 640, 6, 0)
  assert.ok(open.bottom > clear.bottom)
  assert.ok(crowded.icon < clear.icon)
  assert.ok(clear.icon >= 54)
})

// ── Arrows on the floor ──────────────────────────────────────────────────

const VIEW = { width: 360, height: 640, vFovDeg: 70 }
const focal = focalPx(VIEW.height, VIEW.vFovDeg)
const D = ARROW_DISTANCE
const screen = (theta: number, pitch: number, d = D) => arrowOnFloor(d, theta).map(p => projectFloorPoint(p, pitch, focal))
/** Tip (outer point) and the notch behind it, on screen. */
const tipAndTail = (theta: number, pitch = 0) => {
  const pts = screen(theta, pitch)
  return { tip: pts[0], notch: pts[3] }
}

test('every arrow lies flat on the floor, at eye height below the camera', () => {
  for (const t of [0, 1, 2, 3, -1.5]) for (const p of arrowOnFloor(D, t)) assert.equal(p.y, -EYE)
  for (const p of arrowOnFloor(D, 0.5, ARROW_THICKNESS)) assert.ok(Math.abs(p.y - (-EYE + ARROW_THICKNESS)) < 1e-12)
})

test('one arrow, one slab: the top face sits almost on its footprint (no second outline)', () => {
  // Seen straight down, top and footprint differ by a hair, not an arrow-sized offset.
  const pitch = deg(-90)
  const f = arrowOnFloor(D, 0).map(p => projectFloorPoint(p, pitch, focal))
  const t = arrowOnFloor(D, 0, ARROW_THICKNESS).map(p => projectFloorPoint(p, pitch, focal))
  const width = Math.max(...f.map(p => p.x)) - Math.min(...f.map(p => p.x))
  for (let i = 0; i < f.length; i++) assert.ok(Math.hypot(f[i].x - t[i].x, f[i].y - t[i].y) < width * 0.06)
})

test('the arrow ahead points away (up the screen); side arrows point sideways', () => {
  const ahead = tipAndTail(0, deg(-20))
  assert.ok(ahead.tip.y < ahead.notch.y)
  assert.ok(Math.abs(ahead.tip.x) < 1e-9)
  const right = tipAndTail(Math.PI / 2, deg(-60))
  assert.ok(right.tip.x > right.notch.x && right.tip.x > 0)
  const left = tipAndTail(-Math.PI / 2, deg(-60))
  assert.ok(left.tip.x < left.notch.x && left.tip.x < 0)
})

test('arrows are fixed in the room: turning only turns the camera, nothing slides', () => {
  // A world direction W seen while facing V is drawn at theta = W − V. Its floor
  // position, rotated back by V, is the same for every V.
  const W = deg(40)
  const ref = arrowOnFloor(D, W)
  for (const V of [deg(-90), deg(10), deg(35), deg(170)]) {
    const pts = arrowOnFloor(D, angleDiff(W, V))
    pts.forEach((p, i) => {
      // camera frame → world frame: rotate by V about the vertical
      const x = p.x * Math.cos(V) + p.z * Math.sin(V)
      const z = -p.x * Math.sin(V) + p.z * Math.cos(V)
      assert.ok(Math.abs(x - ref[i].x) < 1e-9 && Math.abs(z - ref[i].z) < 1e-9)
    })
  }
})

test('arrows stay glued to the photographed floor whatever the pitch', () => {
  for (const theta of [0, 0.7, -1.2, 2.5]) {
    for (const pitch of [0, deg(20), deg(-35), deg(-80)]) {
      for (const p of arrowOnFloor(D, theta)) {
        const s = projectFloorPoint(p, pitch, focal)
        const d = floorPointDirection(p, 0)
        const v = { x: Math.cos(d.pitch) * Math.sin(d.yaw), y: Math.sin(d.pitch), z: Math.cos(d.pitch) * Math.cos(d.yaw) }
        const up = v.y * Math.cos(pitch) - v.z * Math.sin(pitch)
        const fwd = v.y * Math.sin(pitch) + v.z * Math.cos(pitch)
        assert.ok(Math.abs(s.x - (focal * v.x) / fwd) < 1e-6)
        assert.ok(Math.abs(s.y - (-focal * up) / fwd) < 1e-6)
      }
    }
  }
})

test('looking up, the arrows sink down the screen and out; looking down they come up', () => {
  const level = tipAndTail(0, 0).tip.y
  assert.ok(tipAndTail(0, deg(15)).tip.y > level && level > tipAndTail(0, deg(-30)).tip.y)
  const pts = arrowOnFloor(D, 0)
  const pitch = deg(60)
  assert.ok(!pts.every(p => inFrontOfCamera(p, pitch)) || pts.every(p => projectFloorPoint(p, pitch, focal).y > VIEW.height / 2))
})

test('looking straight down, the nearest arrows all round you are drawable', () => {
  for (let th = -3; th <= 3; th += 0.5) assert.ok(arrowOnFloor(ARROW_DISTANCE_MIN, th).every(q => inFrontOfCamera(q, deg(-90))))
})

test('an arrow behind you is not drawn while you look ahead', () => {
  assert.equal(arrowOnFloor(D, Math.PI).every(p => inFrontOfCamera(p, 0)), false)
})

test('each arrow sits on clear floor before the spot it leads to', () => {
  // Spot 4 eye heights away: the arrow halfway, 2.
  assert.ok(Math.abs(arrowDistance(-Math.atan(1 / 4)) - 2) < 1e-9)
  // Very near or very far spots: kept in range. Unknown / above the horizon: the default.
  assert.equal(arrowDistance(deg(-80)), ARROW_DISTANCE_MIN)
  assert.equal(arrowDistance(deg(-4)), ARROW_DISTANCE_MAX)
  assert.equal(arrowDistance(deg(5)), ARROW_DISTANCE)
  assert.equal(arrowDistance(Number.NaN), ARROW_DISTANCE)
})

test('neighbouring arrows never touch, even fanned 60° apart at the nearest distance', () => {
  assert.ok(2 * ARROW_DISTANCE_MIN * Math.sin(SPREAD_ANGLE / 2) >= ARROW_WIDTH)
  // Nor reach back under the camera.
  assert.ok(ARROW_DISTANCE_MIN - ARROW_WIDTH > 0)
})

test('an arrow is only dropped when the dock covers all of it', () => {
  assert.equal(underDock([{ y: 100 }, { y: 200 }], 300), false)
  assert.equal(underDock([{ y: 100 }, { y: 301 }], 300), false)
  assert.equal(underDock([{ y: 302 }, { y: 301 }], 300), true)
  assert.equal(underDock([], 300), false)
})
