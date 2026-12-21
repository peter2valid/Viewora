// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groundArrowMetrics, groundArrows, angleDiff, RING_GAP, spreadYaws, smallestGap, SPREAD_ANGLE,
  arrowOnFloor, arrowOnScreen, arrowRing, ringReachPx, ringOpacity, ringViewAngle, projectFloorPoint, EYE, THICKNESS_SHARE, HOVER_GROW,
  VIEW_ANGLE_LEVEL, VIEW_ANGLE_MIN, VIEW_ANGLE_MAX, SHORT_VIEW_CENTRE,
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

// ── The arrow ring (Street View: fixed spot, viewing angle follows the pitch) ──

const DEVICES: [string, number, number, number][] = [
  ['small phone', 320, 568, 200], ['phone', 360, 740, 226], ['big phone', 430, 932, 240],
  ['tablet', 820, 1180, 230], ['laptop', 1280, 800, 210], ['short laptop', 1280, 534, 210], ['desktop', 1920, 1080, 230],
]
const metricsOf = (w: number, h: number, dock = 0, count = 2) => groundArrowMetrics(w, h, count, dock)
const PM = metricsOf(360, 740)
const at = (pitchDeg: number) => arrowRing(PM.icon, PM.radius, ringViewAngle(deg(pitchDeg)))
const span = (pts: { x: number; y: number }[]) => ({
  w: Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)),
  h: Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)),
})
const centreOf = (pts: { x: number; y: number }[]) => ({ x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length })
const PITCHES = [-90, -60, -40, -20, 0, 15, 30, 45]

test('the ring keeps one screen spot at every pitch: its centre never moves', () => {
  for (const p of PITCHES) {
    const r = at(p)
    const c = projectFloorPoint({ x: 0, y: -EYE, z: r.ahead }, -r.angle, r.focal)
    assert.ok(Math.abs(c.x) < 1e-9 && Math.abs(c.y) < 1e-9, `pitch ${p}`)
  }
})

test('side arrows keep their spacing at every pitch (the ring does not grow or shrink sideways)', () => {
  for (const p of PITCHES) {
    const c = centreOf(arrowOnScreen(at(p), Math.PI / 2))
    assert.ok(Math.abs(c.x - PM.radius) < PM.radius * 0.08, `pitch ${p}: ${c.x} vs ${PM.radius}`)
  }
})

test('like Street View: looking down shows the arrows from above, looking up edge-on', () => {
  // The slant of the arrow ahead (its height over its width) grows as the visitor looks down.
  const slant = (p: number) => { const s = span(arrowOnScreen(at(p), 0)); return s.h / s.w }
  for (let i = 1; i < PITCHES.length; i++) {
    const lower = PITCHES[i - 1]; const higher = PITCHES[i]
    assert.ok(slant(lower) >= slant(higher) - 1e-9, `${lower}° vs ${higher}°`)
  }
  assert.ok(slant(-60) > slant(0) * 2, 'looking down opens the arrows up')
  assert.ok(slant(30) < slant(0) * 0.6, 'looking up flattens them')
  assert.equal(ringViewAngle(0), VIEW_ANGLE_LEVEL)
  assert.equal(ringViewAngle(deg(-90)), VIEW_ANGLE_MAX)
  assert.equal(ringViewAngle(deg(60)), VIEW_ANGLE_MIN)
  assert.equal(ringViewAngle(Number.NaN), VIEW_ANGLE_LEVEL)
})

test('the change is smooth: a small pitch change moves no corner far', () => {
  for (let p = -90; p < 45; p += 1) {
    const a = arrowOnScreen(at(p), 0.6); const b = arrowOnScreen(at(p + 1), 0.6)
    a.forEach((q, i) => assert.ok(Math.hypot(q.x - b[i].x, q.y - b[i].y) < 6, `pitch ${p}`))
  }
})

test('turning spins the ring in place; a full turn draws exactly the same', () => {
  const r = at(-20)
  const right = centreOf(arrowOnScreen(r, Math.PI / 2))
  const left = centreOf(arrowOnScreen(r, -Math.PI / 2))
  assert.ok(Math.abs(right.x + left.x) < 1e-9 && Math.abs(right.y - left.y) < 1e-9)
  const a = arrowOnScreen(r, 0.7); const b = arrowOnScreen(r, 0.7 + 2 * Math.PI)
  a.forEach((p, i) => assert.ok(Math.abs(p.x - b[i].x) < 1e-9 && Math.abs(p.y - b[i].y) < 1e-9))
})

test('the arrow ahead is further up and smaller, the one behind lower and bigger, pointing back', () => {
  for (const p of [-40, 0]) {
    const r = at(p)
    const ahead = arrowOnScreen(r, 0); const behind = arrowOnScreen(r, Math.PI)
    assert.ok(centreOf(ahead).y < 0 && centreOf(behind).y > 0)
    assert.ok(span(ahead).w < span(behind).w)
    assert.ok(ahead[0].y < ahead[3].y && behind[0].y > behind[3].y)
  }
  const r = at(0)
  const rt = arrowOnScreen(r, Math.PI / 2)
  assert.ok(rt[0].x > rt[3].x)
})

test('size and spacing per device; neighbours never touch at any pitch', () => {
  for (const [name, w, h, dock] of DEVICES) {
    for (const count of [2, 4, 6]) {
      const m = metricsOf(w, h, dock, count)
      for (const p of [-60, 0, 30]) {
        const r = arrowRing(m.icon, m.radius, ringViewAngle(deg(p)))
        const a = arrowOnScreen(r, -SPREAD_ANGLE / 2); const b = arrowOnScreen(r, SPREAD_ANGLE / 2)
        assert.ok(Math.max(...a.map(q => q.x)) <= Math.min(...b.map(q => q.x)) + 1, `${name} x${count} ${p}°`)
        const reach = Math.max(...[0, 1, 2, 3, 4, 5].flatMap(k => arrowOnScreen(r, k).map(q => Math.abs(q.x))))
        assert.ok(reach < w / 2, `${name} x${count} fits`)
      }
    }
  }
})

test('one fixed spot that clears the dock for every pitch, on every device', () => {
  for (const [name, w, h, dock] of DEVICES) {
    const m = metricsOf(w, h, dock)
    const reach = ringReachPx(m.icon, m.radius)
    const bottom = Math.max(m.bottom, dock + reach + RING_GAP)
    for (const p of PITCHES) {
      const r = arrowRing(m.icon, m.radius, ringViewAngle(deg(p)))
      const lowest = Math.max(...arrowOnScreen(r, Math.PI, r.width * THICKNESS_SHARE, HOVER_GROW).map(q => q.y), ...arrowOnScreen(r, Math.PI, 0, HOVER_GROW).map(q => q.y))
      assert.ok(h - bottom + lowest <= h - dock - RING_GAP + 1e-6, `${name} ${p}°`)
    }
    assert.ok(h - bottom > 0, `${name}: on screen`)
  }
})

test('one arrow, one slab: a chunky edge joined to the top, not a second arrow', () => {
  for (const p of [-60, 0]) {
    const r = at(p)
    const lift = r.width * THICKNESS_SHARE
    const f = arrowOnScreen(r, 0.4); const t = arrowOnScreen(r, 0.4, lift)
    const w = span(f).w
    // Same shape, shifted by the edge thickness only: every corner moves the same way.
    const dx = t[0].x - f[0].x; const dy = t[0].y - f[0].y
    f.forEach((q, i) => assert.ok(Math.abs(t[i].x - q.x - dx) < w * 0.04 && Math.abs(t[i].y - q.y - dy) < w * 0.04))
    assert.ok(Math.hypot(dx, dy) < w * 0.2)
  }
  for (const p of arrowOnFloor(at(0), 1)) assert.equal(p.y, -EYE)
})

test('looking steeply up the arrows fade; level or down they are fully there', () => {
  for (const p of [-90, -40, 0, 20, 40]) assert.equal(ringOpacity(deg(p)), 1, `pitch ${p}`)
  for (const p of [60, 90]) assert.equal(ringOpacity(deg(p)), 0)
  let prev = 1
  for (let p = 40; p <= 60; p++) { const o = ringOpacity(deg(p)); assert.ok(o <= prev + 1e-12); prev = o }
})

test('a short embed keeps the ring low, on the floor, not up on the walls', () => {
  for (const [w, h, dock] of [[570, 355, 72], [640, 400, 72], [800, 450, 72]]) {
    for (const count of [2, 3]) {
      const m = groundArrowMetrics(w, h, count, dock)
      const bottom = Math.max(m.bottom, dock + ringReachPx(m.icon, m.radius) + RING_GAP)
      assert.ok(bottom <= h * SHORT_VIEW_CENTRE + 1, `${w}x${h} x${count}: centre ${bottom}px up`)
      assert.ok(m.icon >= 40, `${w}x${h}: arrows stay tappable`)
      const r = arrowRing(m.icon, m.radius, ringViewAngle(0))
      const a = arrowOnScreen(r, -Math.PI / 2); const b = arrowOnScreen(r, 0)
      assert.ok(Math.max(...a.map(q => q.x)) <= Math.min(...b.map(q => q.x)) + 1, `${w}x${h}: side and ahead don't touch`)
    }
  }
})
