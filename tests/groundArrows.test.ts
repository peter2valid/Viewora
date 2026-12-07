// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groundArrowMetrics, groundArrows, angleDiff, spreadYaws, smallestGap, SPREAD_ANGLE,
  arrowOnFloor, fitFloorRing, ringCentre, focalPx, projectFloorPoint, floorPointDirection, inFrontOfCamera, underDock, EYE,
  AHEAD_MIN, AHEAD_MAX, NEAREST, THICKNESS_SHARE, HOVER_GROW,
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

/** Devices: [name, width, height, vFov (PSV's for that shape), dock height]. */
const DEVICES: [string, number, number, number, number][] = [
  ['small phone', 320, 568, 112, 200],
  ['phone', 360, 740, 112, 226],
  ['big phone', 430, 932, 112, 240],
  ['tablet', 820, 1180, 90, 230],
  ['laptop', 1280, 800, 90, 210],
  ['short laptop', 1280, 534, 90, 210],
  ['desktop', 1920, 1080, 90, 230],
]
const fit = (w: number, h: number, fov: number, dock: number, count = 2, gap = Math.PI) => {
  const m = groundArrowMetrics(w, h, count, dock, gap)
  return { m, ring: fitFloorRing({ height: h, vFovDeg: fov, icon: m.icon, radius: m.radius, bottom: m.bottom, clearance: dock }), focal: focalPx(h, fov) }
}
const PHONE = fit(360, 740, 112, 0)
const shot = (ring: typeof PHONE.ring, theta: number, pitch: number, focal = PHONE.focal) =>
  arrowOnFloor(ring, ringCentre(ring, pitch), theta).map(p => projectFloorPoint(p, pitch, focal))
const tipAndNotch = (theta: number, pitch = 0) => { const p = shot(PHONE.ring, theta, pitch); return { tip: p[0], notch: p[3] } }
const spanOf = (pts: { x: number; y: number }[]) => ({
  w: Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)),
  h: Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)),
})

test('like Street View: at a level view the arrow ahead and the arrow behind both show, low in the middle', () => {
  for (const [name, w, h, fov, dock] of DEVICES) {
    const { ring, focal } = fit(w, h, fov, dock)
    for (const theta of [0, Math.PI]) {
      const pts = shot(ring, theta, 0, focal)
      assert.ok(arrowOnFloor(ring, ring.ahead, theta).every(p => inFrontOfCamera(p, 0)), `${name} ${theta}`)
      for (const p of pts) {
        assert.ok(p.y > 0, `${name}: below the horizon`)
        assert.ok(Math.abs(p.x) < w / 2, `${name}: on screen`)
      }
    }
  }
})

test('the arrow ahead points away and looks smaller; the one behind points back at you and looks bigger', () => {
  const ahead = tipAndNotch(0)
  const behind = tipAndNotch(Math.PI)
  assert.ok(ahead.tip.y < ahead.notch.y)
  assert.ok(behind.tip.y > behind.notch.y)
  assert.ok(spanOf(shot(PHONE.ring, 0, 0)).w < spanOf(shot(PHONE.ring, Math.PI, 0)).w)
  const right = tipAndNotch(Math.PI / 2)
  assert.ok(right.tip.x > right.notch.x && right.tip.x > 0)
})

test('size and spacing adjust to the device: about the layout\'s size on every screen, never touching', () => {
  for (const [name, w, h, fov, dock] of DEVICES) {
    for (const count of [2, 4, 6]) {
      const { m, ring, focal } = fit(w, h, fov, dock, count)
      // Drawn width of a side arrow (level view) close to the layout's icon size, unless clamped.
      const side = spanOf(shot(ring, Math.PI / 2, 0, focal))
      const front = ring.width * focal / Math.hypot(ring.ahead, EYE)
      assert.ok(front <= m.icon * 1.01 + 1 || ring.width <= 0.35 + 1e-9, `${name} x${count}: ${front} vs ${m.icon}`)
      assert.ok(side.h > 0)
      // Two arrows 60° apart don't touch; the one behind stays in front of the camera.
      assert.ok(2 * ring.radius * Math.sin(SPREAD_ANGLE / 2) >= ring.width - 1e-9, `${name} x${count} spacing`)
      assert.ok(ring.ahead - ring.radius - ring.width * 0.32 >= NEAREST - 1e-9, `${name} x${count} behind`)
      assert.ok(ring.ahead >= AHEAD_MIN && ring.ahead <= AHEAD_MAX)
    }
  }
  // Phones show bigger arrows for their screen than desktops do.
  const phone = fit(360, 740, 112, 0).m.icon / 360
  const desk = fit(1920, 1080, 90, 0).m.icon / 1920
  assert.ok(phone > desk)
})

test('where there is room, the arrow behind clears the dock at a level view', () => {
  for (const [name, w, h, fov, dock] of DEVICES) {
    const { ring, focal } = fit(w, h, fov, dock)
    if (ring.ahead >= AHEAD_MAX) continue // no room: covered by the dock until the visitor looks down a little
    const lowest = Math.max(...arrowOnFloor(ring, ring.ahead, Math.PI, 0, HOVER_GROW).map(p => projectFloorPoint(p, 0, focal).y))
    assert.ok(h / 2 + lowest <= h - dock - 10 + 0.5, name)
  }
})

test('turning spins the ring in place: its centre stays put on screen', () => {
  const centreOnScreen = (pitch: number) => projectFloorPoint({ x: 0, y: -EYE, z: ringCentre(PHONE.ring, pitch) }, pitch, PHONE.focal)
  // The centre is on the view's vertical axis for every pitch; turning (theta) never moves it.
  for (const p of [0, -20, -50, -85]) assert.ok(Math.abs(centreOnScreen((p * Math.PI) / 180).x) < 1e-9)
})

test('looking up or down a little, the ring stays on the same patch of floor', () => {
  assert.equal(ringCentre(PHONE.ring, 0), PHONE.ring.ahead)
  assert.equal(ringCentre(PHONE.ring, deg(20)), PHONE.ring.ahead)
  assert.equal(ringCentre(PHONE.ring, deg(-25)), PHONE.ring.ahead)
  const level = tipAndNotch(0, 0).tip.y
  assert.ok(tipAndNotch(0, deg(15)).tip.y > level && level > tipAndNotch(0, deg(-20)).tip.y)
})

test('looking steeply down, the ring eases in under your feet (turning there spins it in place, no sweep)', () => {
  const r = PHONE.ring
  let prev = Infinity
  for (let p = -25; p >= -90; p -= 5) {
    const c = ringCentre(r, deg(p))
    assert.ok(c <= prev + 1e-12); prev = c
  }
  assert.ok(ringCentre(r, deg(-90)) < 1e-9)
  // Straight down: every arrow round you is drawable.
  for (let th = -3; th <= 3; th += 0.5)
    assert.ok(arrowOnFloor(r, ringCentre(r, deg(-90)), th).every(q => inFrontOfCamera(q, deg(-90))), `theta ${th}`)
})

test('arrows stay glued to the photographed floor whatever the pitch', () => {
  const r = PHONE.ring
  for (const theta of [0, 0.7, -1.2, 2.5]) for (const pitch of [0, deg(20), deg(-35)]) {
    for (const p of arrowOnFloor(r, r.ahead, theta)) {
      const s = projectFloorPoint(p, pitch, PHONE.focal)
      const d = floorPointDirection(p, 0)
      const v = { x: Math.cos(d.pitch) * Math.sin(d.yaw), y: Math.sin(d.pitch), z: Math.cos(d.pitch) * Math.cos(d.yaw) }
      const up = v.y * Math.cos(pitch) - v.z * Math.sin(pitch)
      const fwd = v.y * Math.sin(pitch) + v.z * Math.cos(pitch)
      assert.ok(Math.abs(s.x - (PHONE.focal * v.x) / fwd) < 1e-6)
      assert.ok(Math.abs(s.y - (-PHONE.focal * up) / fwd) < 1e-6)
    }
  }
})

test('one arrow, one slab: flat on the floor, top face a hair above its footprint', () => {
  const r = PHONE.ring
  for (const p of arrowOnFloor(r, r.ahead, 1)) assert.equal(p.y, -EYE)
  const lift = r.width * THICKNESS_SHARE
  const f = shot(r, 0, deg(-40))
  const t = arrowOnFloor(r, ringCentre(r, deg(-40)), 0, lift).map(p => projectFloorPoint(p, deg(-40), PHONE.focal))
  const w = spanOf(f).w
  for (let i = 0; i < f.length; i++) assert.ok(Math.hypot(f[i].x - t[i].x, f[i].y - t[i].y) < w * 0.06)
})

test('the ring never depends on where the visitor looks', () => {
  assert.deepEqual(fit(360, 740, 112, 226).ring, fit(360, 740, 112, 226).ring)
  assert.equal(fitFloorRing.length, 1)
})

test('an arrow is only dropped when the dock covers all of it', () => {
  assert.equal(underDock([{ y: 100 }, { y: 301 }], 300), false)
  assert.equal(underDock([{ y: 302 }, { y: 301 }], 300), true)
  assert.equal(underDock([], 300), false)
})
