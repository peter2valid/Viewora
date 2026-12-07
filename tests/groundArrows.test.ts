// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groundArrowMetrics, groundArrows, angleDiff, spreadYaws, smallestGap, SPREAD_ANGLE,
  arrowOnFloor, fitFloorRing, focalPx, projectFloorPoint, floorPointDirection, inFrontOfCamera, underDock, EYE, AHEAD_MIN, AHEAD_MAX, ARROW_WIDTH_MIN, ARROW_WIDTH_MAX,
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
const ringFor = (clearance = 0, pitch = 0, w = VIEW.width, h = VIEW.height) => {
  const m = groundArrowMetrics(w, h, 3, clearance)
  return { m, ring: fitFloorRing({ width: w, height: h, vFovDeg: VIEW.vFovDeg, icon: m.icon, radius: m.radius, bottom: m.bottom, pitch }) }
}
const focal = focalPx(VIEW.height, VIEW.vFovDeg)
const screen = (theta: number, pitch: number, ring = ringFor().ring) =>
  arrowOnFloor(ring, theta).map(p => projectFloorPoint(p, pitch, focal))
/** Tip (outer point) and the notch behind it, on screen. */
const tipAndTail = (theta: number, pitch = 0) => {
  const pts = screen(theta, pitch)
  return { tip: pts[0], notch: pts[3] }
}

test('every arrow lies on the floor, at eye height below the camera', () => {
  const { ring } = ringFor()
  for (const t of [0, 1, 2, 3, -1.5]) for (const p of arrowOnFloor(ring, t)) assert.equal(p.y, -EYE)
  for (const p of arrowOnFloor(ring, 0.5, ring.lift)) assert.ok(Math.abs(p.y - (-EYE + ring.lift)) < 1e-12)
})

test('the arrow ahead points away (up the screen), the one behind points back at you', () => {
  const ahead = tipAndTail(0)
  assert.ok(ahead.tip.y < ahead.notch.y, 'tip of the arrow ahead is further up')
  assert.ok(Math.abs(ahead.tip.x) < 1e-9)
  const behind = tipAndTail(Math.PI)
  assert.ok(behind.tip.y > behind.notch.y, 'tip of the arrow behind is further down')
  const right = tipAndTail(Math.PI / 2)
  assert.ok(right.tip.x > right.notch.x && right.tip.x > 0)
  const left = tipAndTail(-Math.PI / 2)
  assert.ok(left.tip.x < left.notch.x && left.tip.x < 0)
})

test('arrows are seen in perspective: the one ahead looks flatter and smaller than the one behind', () => {
  const span = (pts: { x: number; y: number }[]) => ({
    w: Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x)),
    h: Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y)),
  })
  const a = span(screen(0, 0))
  const b = span(screen(Math.PI, 0))
  assert.ok(a.w < b.w)
  assert.ok(a.h / a.w < 1, 'flattened: seen at a glancing angle')
})

test('arrows stay glued to the photographed floor whatever the pitch', () => {
  // A floor point must land exactly where the panorama shows its direction:
  // the same yaw/pitch through an ordinary rectilinear camera.
  const { ring } = ringFor()
  for (const theta of [0, 0.7, -1.2, 2.5]) {
    for (const pitch of [0, deg(20), deg(-35), deg(-80)]) {
      for (const p of arrowOnFloor(ring, theta)) {
        const s = projectFloorPoint(p, pitch, focal)
        const d = floorPointDirection(p, 0)
        // Direction → camera frame → screen.
        const v = { x: Math.cos(d.pitch) * Math.sin(d.yaw), y: Math.sin(d.pitch), z: Math.cos(d.pitch) * Math.cos(d.yaw) }
        const up = v.y * Math.cos(pitch) - v.z * Math.sin(pitch)
        const fwd = v.y * Math.sin(pitch) + v.z * Math.cos(pitch)
        assert.ok(Math.abs(s.x - (focal * v.x) / fwd) < 1e-6)
        assert.ok(Math.abs(s.y - (-focal * up) / fwd) < 1e-6)
      }
    }
  }
})

test('looking up, the arrows slide down the screen and off it; looking down they come up', () => {
  const level = tipAndTail(0, 0).tip.y
  const up = tipAndTail(0, deg(15)).tip.y
  const down = tipAndTail(0, deg(-30)).tip.y
  assert.ok(up > level && level > down)
  // Looking well up, the floor leaves the view: the arrow is not drawable or off the bottom.
  const { ring } = ringFor()
  const pts = arrowOnFloor(ring, 0)
  const pitch = deg(60)
  const gone = !pts.every(p => inFrontOfCamera(p, pitch)) || pts.every(p => projectFloorPoint(p, pitch, focal).y > VIEW.height / 2)
  assert.ok(gone)
})

test('turning the camera turns the arrows with the floor', () => {
  // Facing 90° to the right of an arrow, it points left along the floor.
  const t = tipAndTail(angleDiff(0, deg(90)))
  assert.ok(t.tip.x < t.notch.x)
  // Every pitch from straight down to level: the ring stays drawable.
  const { ring } = ringFor()
  for (let p = -90; p <= 0; p += 10)
    for (let th = -3; th <= 3; th += 0.5)
      assert.ok(arrowOnFloor(ring, th).every(q => inFrontOfCamera(q, deg(p))), `pitch ${p}, theta ${th}`)
})

test('looking level, the ring centre sits where the screen layout put it', () => {
  const { m, ring } = ringFor()
  const centre = projectFloorPoint({ x: 0, y: -EYE, z: ring.ahead }, 0, focal)
  assert.ok(Math.abs(VIEW.height / 2 + centre.y - (VIEW.height - m.bottom)) < 0.5)
  assert.ok(ring.radius <= ring.ahead / 2)
})

test('fitted for the pitch the visitor arrived at: the ring centre lands where the layout put it', () => {
  for (const p of [-8, -20]) {
    const { m, ring } = ringFor(0, deg(p))
    if (ring.ahead === AHEAD_MIN || ring.ahead === AHEAD_MAX) continue
    const c = projectFloorPoint({ x: 0, y: -EYE, z: ring.ahead }, deg(p), focal)
    assert.ok(Math.abs(VIEW.height / 2 + c.y - (VIEW.height - m.bottom)) < 0.5, `pitch ${p}`)
  }
})

test('the ring keeps to a real spot and size on the floor, whatever the layout', () => {
  // A dock leaving no floor in view, a huge screen, a tiny one: never a sliver on the horizon or a giant at your feet.
  for (const [w, h, dock, p] of [[360, 640, 0, 0], [360, 640, 400, 0], [1280, 534, 210, 0], [1920, 1080, 0, -0.5], [320, 480, 120, -0.3]]) {
    const m = groundArrowMetrics(w, h, 3, dock)
    const r = fitFloorRing({ width: w, height: h, vFovDeg: 90, icon: m.icon, radius: m.radius, bottom: m.bottom, pitch: p })
    assert.ok(r.ahead >= AHEAD_MIN && r.ahead <= AHEAD_MAX, `${w}x${h} ahead ${r.ahead}`)
    assert.ok(r.width >= ARROW_WIDTH_MIN * EYE - 1e-12 && r.width <= ARROW_WIDTH_MAX * EYE + 1e-12)
    // The arrow behind you stays in front of you, never under the camera.
    assert.ok(r.ahead - r.radius - r.depth > 0)
  }
})

test('neighbouring arrows never touch, even fanned 60° apart', () => {
  for (const dock of [0, 216, 400]) {
    const { ring } = ringFor(dock)
    // Two arrows SPREAD_ANGLE apart on the ring: their centres a chord apart, at least a width.
    assert.ok(2 * ring.radius * Math.sin(SPREAD_ANGLE / 2) >= ring.width - 1e-12, `dock ${dock}`)
  }
})

test('an arrow is only dropped when the dock covers all of it', () => {
  assert.equal(underDock([{ y: 100 }, { y: 200 }], 300), false)
  assert.equal(underDock([{ y: 100 }, { y: 301 }], 300), false)
  assert.equal(underDock([{ y: 302 }, { y: 301 }], 300), true)
  assert.equal(underDock([], 300), false)
  // Looking up moves the ring down until the dock hides it.
  const { ring } = ringFor(216)
  const line = VIEW.height / 2 - 216 // screen y relative to the centre
  const at = (pitch: number) => arrowOnFloor(ring, 0).map(p => projectFloorPoint(p, pitch, focal))
  assert.equal(underDock(at(deg(-10)), line), false)
  assert.equal(underDock(at(deg(35)), line), true)
})

test('the ring never depends on where the visitor looks', () => {
  // fitFloorRing takes no pitch or yaw: same size and place for every view.
  assert.deepEqual(ringFor(150).ring, ringFor(150).ring)
  assert.equal(fitFloorRing.length, 1)
  // Its pitch is the arrival pitch, clamped: looking up on arrival fits as if level.
  assert.deepEqual(ringFor(0, deg(30)).ring, ringFor(0, 0).ring)
})
