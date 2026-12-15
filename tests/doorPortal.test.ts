// Run with: tsx --test tests/doorPortal.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { doorCentre, doorHeight, doorPortalsOn, doorStepScale, doorWalk, isDoorPortal, linkStyleOf } from '../shared/utils/doorPortal.ts'

const rad = (d: number) => (d * Math.PI) / 180
const door = (yaw: number, w: number, top: number, bottom: number) => [
  { yaw: rad(yaw - w / 2), pitch: rad(top) }, { yaw: rad(yaw + w / 2), pitch: rad(top) },
  { yaw: rad(yaw + w / 2), pitch: rad(bottom) }, { yaw: rad(yaw - w / 2), pitch: rad(bottom) },
]

test('only the two known link styles are read', () => {
  assert.equal(linkStyleOf('door'), 'door')
  assert.equal(linkStyleOf('interior'), 'interior')
  assert.equal(linkStyleOf('portal'), undefined)
  assert.equal(linkStyleOf(undefined), undefined)
})

test('a door portal needs its four traced corners', () => {
  assert.equal(isDoorPortal({ type: 'scene_link', linkStyle: 'door', corners: door(0, 20, 20, -20) }), true)
  assert.equal(isDoorPortal({ type: 'scene_link', linkStyle: 'door' }), false)
  assert.equal(isDoorPortal({ type: 'scene_link', corners: door(0, 20, 20, -20) }), false)
  assert.equal(isDoorPortal({ type: 'info', linkStyle: 'door', corners: door(0, 20, 20, -20) }), false)
})

test('portals are off unless ?doors=1', () => {
  assert.equal(doorPortalsOn(''), false)
  assert.equal(doorPortalsOn('?doors=1'), true)
  assert.equal(doorPortalsOn('?doors=0'), false)
})

test('the centre of a door across the back (±180°) stays behind, not in front', () => {
  const c = doorCentre(door(180, 20, 15, -15))
  assert.ok(Math.abs(Math.abs(c.yaw) - Math.PI) < 1e-9)
  assert.ok(Math.abs(c.pitch) < 1e-9)
})

test('a near door gets a shorter step than a far one, within bounds', () => {
  assert.ok(Math.abs(doorHeight(door(0, 20, 20, -14)) - rad(34)) < 1e-9)
  const near = doorStepScale(door(0, 40, 40, -35))
  const typical = doorStepScale(door(0, 20, 20, -14))
  const far = doorStepScale(door(0, 6, 6, -4))
  assert.equal(near, 0.7)
  assert.ok(Math.abs(typical - 1.01) < 0.02)
  assert.equal(far, 1.35)
})

test('the walk turns to the door and lands on the author view, zoom included', () => {
  const base = { towardYaw: 0.3, arrive: { yaw: 2, pitch: 0.1 }, stepScale: 1, step: false, previewUrl: 'p.webp' }
  const withView = doorWalk(base, { corners: door(90, 20, 20, -14), view: { yaw: -1, pitch: -0.05, zoom: 40 } })
  assert.ok(Math.abs(withView.towardYaw! - rad(90)) < 1e-9)
  assert.deepEqual(withView.arrive, { yaw: -1, pitch: -0.05 })
  assert.equal(withView.arriveZoom, 40)
  assert.equal(withView.step, true)
  assert.equal(withView.previewUrl, 'p.webp')
  const noView = doorWalk(base, { corners: door(90, 20, 20, -14) })
  assert.deepEqual(noView.arrive, base.arrive)
  assert.equal('arriveZoom' in noView, false)
})
