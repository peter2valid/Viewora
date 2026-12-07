// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groundArrowMetrics, groundArrows, angleDiff, RING_GAP, spreadYaws, smallestGap, SPREAD_ANGLE,
  arrowOnFloor, arrowOnScreen, arrowRing, ringReachPx, ringOpacity, projectFloorPoint, EYE, VIRTUAL_PITCH, THICKNESS_SHARE, HOVER_GROW,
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

// ── The arrow ring (fixed virtual camera) ────────────────────────────────

const DEVICES: [string, number, number, number][] = [
  ['small phone', 320, 568, 200], ['phone', 360, 740, 226], ['big phone', 430, 932, 240],
  ['tablet', 820, 1180, 230], ['laptop', 1280, 800, 210], ['short laptop', 1280, 534, 210], ['desktop', 1920, 1080, 230],
]
const ringOf = (w: number, h: number, dock = 0, count = 2, gap = Math.PI) => {
  const m = groundArrowMetrics(w, h, count, dock, gap)
  return { m, ring: arrowRing(m.icon, m.radius) }
}
const R = ringOf(360, 740).ring
const span = (pts: { x: number; y: number }[]) => ({
  w: Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)),
  h: Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)),
})
const centreOf = (pts: { x: number; y: number }[]) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length })

test('the ring depends only on the layout: nothing about where the visitor looks', () => {
  // No pitch, zoom or field of view goes in, so the same layout gives the same ring every frame.
  assert.equal(arrowRing.length, 2)
  assert.deepEqual(arrowRing(70, 100), arrowRing(70, 100))
  assert.equal(arrowOnScreen.length, 2)
})

test('turning spins the ring in place: its centre stays fixed, every arrow the same distance round', () => {
  // A side arrow's centre is `radius` px out; the ring centre is the origin for every heading.
  const right = centreOf(arrowOnScreen(R, Math.PI / 2))
  const left = centreOf(arrowOnScreen(R, -Math.PI / 2))
  assert.ok(Math.abs(right.x + left.x) < 1e-9 && Math.abs(right.y - left.y) < 1e-9, 'mirror images')
  // Ahead and behind are on the vertical axis.
  assert.ok(Math.abs(centreOf(arrowOnScreen(R, 0)).x) < 1e-9)
  assert.ok(Math.abs(centreOf(arrowOnScreen(R, Math.PI)).x) < 1e-9)
  // A full turn comes back to exactly the same drawing.
  const a = arrowOnScreen(R, 0.7)
  const b = arrowOnScreen(R, 0.7 + 2 * Math.PI)
  a.forEach((p, i) => assert.ok(Math.abs(p.x - b[i].x) < 1e-9 && Math.abs(p.y - b[i].y) < 1e-9))
})

test('like Street View: the arrow ahead is further up and smaller, the one behind lower and bigger, pointing back', () => {
  const ahead = arrowOnScreen(R, 0)
  const behind = arrowOnScreen(R, Math.PI)
  assert.ok(centreOf(ahead).y < 0 && centreOf(behind).y > 0)
  assert.ok(span(ahead).w < span(behind).w)
  // Tip of the arrow ahead points up the screen, the one behind down.
  assert.ok(ahead[0].y < ahead[3].y)
  assert.ok(behind[0].y > behind[3].y)
  // Lying down, not standing up: seen at a slant, flatter than the flat icon.
  assert.ok(span(ahead).h / span(ahead).w < 0.64)
  // Perspective is mild: behind no more than ~1.8x the width of ahead.
  assert.ok(span(behind).w / span(ahead).w < 1.8)
})

test('side arrows point sideways', () => {
  const r = arrowOnScreen(R, Math.PI / 2)
  assert.ok(r[0].x > r[3].x && centreOf(r).x > 0)
  const l = arrowOnScreen(R, -Math.PI / 2)
  assert.ok(l[0].x < l[3].x && centreOf(l).x < 0)
})

test('size and spacing match the device layout, and neighbours never touch', () => {
  for (const [name, w, h, dock] of DEVICES) {
    for (const count of [2, 4, 6]) {
      const { m, ring } = ringOf(w, h, dock, count)
      // A side arrow sits `radius` px from the centre, about `icon` px wide.
      const side = arrowOnScreen(ring, Math.PI / 2)
      assert.ok(Math.abs(centreOf(side).x - m.radius) < m.radius * 0.12, `${name} x${count} radius`)
      // Two arrows 60° apart (the closest fanned pair) don't overlap, even ahead where they're smallest.
      const a = arrowOnScreen(ring, -SPREAD_ANGLE / 2)
      const b = arrowOnScreen(ring, SPREAD_ANGLE / 2)
      assert.ok(Math.max(...a.map(p => p.x)) <= Math.min(...b.map(p => p.x)) + 1, `${name} x${count} overlap`)
      // Whole ring fits on screen.
      const reach = Math.max(...[0, 1, 2, 3, 4, 5].flatMap(k => arrowOnScreen(ring, k).map(p => Math.abs(p.x))))
      assert.ok(reach < w / 2, `${name} x${count} width`)
    }
  }
})

test('the arrow behind always clears the dock, on every device', () => {
  for (const [name, w, h, dock] of DEVICES) {
    const { m, ring } = ringOf(w, h, dock)
    const bottom = Math.max(m.bottom, dock + ringReachPx(ring) + RING_GAP)
    const lowest = h - bottom + ringReachPx(ring)
    assert.ok(lowest <= h - dock - RING_GAP + 1e-9, name)
    assert.ok(h - bottom - ringReachPx(ring) > 0, `${name}: on screen`)
  }
})

test('one arrow, one slab: the top face a hair above its footprint', () => {
  const lift = R.width * THICKNESS_SHARE
  for (const th of [0, 1, Math.PI, -2]) {
    const f = arrowOnScreen(R, th)
    const t = arrowOnScreen(R, th, lift)
    const w = span(f).w
    f.forEach((p, i) => assert.ok(Math.hypot(p.x - t[i].x, p.y - t[i].y) < Math.max(3, w * 0.08)))
  }
  for (const p of arrowOnFloor(R, 1)) assert.equal(p.y, -EYE)
})

test('the virtual camera looks down on the ring at its centre', () => {
  const c = projectFloorPoint({ x: 0, y: -EYE, z: R.ahead }, -VIRTUAL_PITCH, R.focal)
  assert.ok(Math.abs(c.x) < 1e-9 && Math.abs(c.y) < 1e-9)
})

test('looking up at the ceiling or sky the arrows fade out; level or down they are fully there', () => {
  for (const p of [-90, -40, 0, 5, 10]) assert.equal(ringOpacity(deg(p)), 1, `pitch ${p}`)
  for (const p of [25, 40, 90]) assert.equal(ringOpacity(deg(p)), 0, `pitch ${p}`)
  let prev = 1
  for (let p = 10; p <= 25; p += 1) { const o = ringOpacity(deg(p)); assert.ok(o <= prev + 1e-12 && o >= 0 && o <= 1); prev = o }
  assert.equal(ringOpacity(Number.NaN), 1)
})
