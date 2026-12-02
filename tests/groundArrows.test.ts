// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groundArrowMetrics, groundArrowPose, groundArrows, ringTilt, angleDiff, spreadYaws, smallestGap, ringReach, SPREAD_ANGLE,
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

test('the ring sits low, and exactly clears what is under it', () => {
  const free = groundArrowMetrics(360, 664, 3, 0)
  assert.ok(free.bottom <= 150, `ring at ${free.bottom}px`)
  const docked = groundArrowMetrics(360, 664, 3, 216)
  const reach = ringReach(docked.radius, docked.icon, ringTilt(0))
  assert.equal(docked.bottom, Math.round(216 + reach + 10))
  // No more than the ring's own reach above the dock (the room the ring needs, nothing extra).
  assert.ok(docked.bottom - 216 <= docked.radius + docked.icon)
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

test('ring flattens when looking down and stays in range', () => {
  assert.ok(ringTilt(deg(-45)) < ringTilt(0))
  assert.ok(ringTilt(deg(-90)) >= 24)
  assert.ok(ringTilt(deg(60)) <= 76)
})

test('arrow plane follows the photographed floor as camera pitch changes', () => {
  const level = groundArrowPose(0, 640, 190, 130)
  const lookingUp = groundArrowPose(deg(45), 640, 190, 130)
  const lookingDown = groundArrowPose(deg(-45), 640, 190, 130)
  assert.ok(lookingUp.bottom < level.bottom)
  assert.ok(lookingUp.tilt > level.tilt)
  assert.ok(lookingDown.bottom > level.bottom)
  assert.ok(lookingDown.tilt < level.tilt)
  assert.ok(lookingUp.bottom >= 130)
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
