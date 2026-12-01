// Run with: tsx --test tests/groundArrows.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { groundArrows, ringTilt, angleDiff } from '../shared/utils/viewerAdapters/groundArrowLayout.ts'

const L = (id: string, yaw: number, pitch: number, target = id) => ({ hotspotId: id, targetSceneId: target, name: id, yaw, pitch })
const deg = (d: number) => (d * Math.PI) / 180

test('one arrow per direction; the nearer link wins a shared direction', () => {
  const out = groundArrows([L('far', deg(10), deg(-12)), L('near', deg(0), deg(-35)), L('back', deg(180), deg(-30))])
  assert.deepEqual(out.map(a => a.hotspotId).sort(), ['back', 'near'])
})

test('two links to the same room draw one arrow', () => {
  const out = groundArrows([L('a', deg(-90), deg(-30), 'kitchen'), L('b', deg(90), deg(-20), 'kitchen')])
  assert.equal(out.length, 1)
  assert.equal(out[0].hotspotId, 'a')
})

test('directions either side of north are not merged by wrap-around mistakes', () => {
  assert.ok(Math.abs(angleDiff(deg(359), deg(1))) < deg(3))
  const out = groundArrows([L('a', deg(355), deg(-30)), L('b', deg(5), deg(-20))])
  assert.equal(out.length, 1)
})

test('ring flattens when looking down and stays in range', () => {
  assert.ok(ringTilt(deg(-45)) < ringTilt(0))
  assert.ok(ringTilt(deg(-90)) >= 28)
  assert.ok(ringTilt(deg(60)) <= 66)
})
