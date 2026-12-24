import test from 'node:test'
import assert from 'node:assert/strict'
import { isEmbedPath, panoModeFor } from '../shared/utils/viewerAdapters/tourPath'
import { DragFeel, followScale } from '../shared/utils/viewerAdapters/dragFeel'

test('every tour page draws the light way, the editor does not', () => {
  for (const p of ['/p/onyx', '/p/preview/123', '/view/p/onyx', '/embed/onyx', '/spin/audi']) assert.equal(panoModeFor(p, undefined), 'on', p)
  for (const p of ['/app/spaces/1', '/app/embed/x', '/partners', '/pricing', '/']) assert.equal(panoModeFor(p, null), 'off', p)
  assert.ok(isEmbedPath('/embed/onyx')); assert.ok(!isEmbedPath('/p/onyx'))
})
test('?pano switches it by hand', () => {
  assert.equal(panoModeFor('/p/onyx', '0'), 'off')
  assert.equal(panoModeFor('/embed/onyx', '0'), 'off')
  assert.equal(panoModeFor('/app/x', '1'), 'on')
  assert.equal(panoModeFor('/p/onyx', 'force'), 'force')
})
test('the picture follows the hand equally in both directions, on every screen and zoom', () => {
  for (const [width, height, vFov] of [[1920, 930, 90], [1920, 930, 30], [390, 844, 112], [390, 844, 30]] as const) {
    const hFov = 2 * Math.atan(Math.tan(vFov * Math.PI / 360) * width / height) * 180 / Math.PI
    const k = { yaw: 0, pitch: 0 }
    followScale({ size: { width, height }, hFov, vFov }, 1.5, 1.3, k)
    const focal = height / 2 / Math.tan(vFov * Math.PI / 360)
    const RAD = Math.PI / 180
    assert.ok(Math.abs(1.5 * hFov * RAD / width * k.yaw * focal - 1.3) < 1e-9)
    assert.ok(Math.abs(1.5 * vFov * RAD / height * k.pitch * focal - 1.3) < 1e-9)
  }
})
test('a drag ends where the hand put it, at any frame rate', () => {
  for (const gap of [8, 16, 45]) {
    const f = new DragFeel(), out = { yaw: 0, pitch: 0, zoom: 0 }
    f.start(0); let shown = 0
    for (let i = 1; i <= 10; i++) { f.input(0.05, 0, i * gap); f.step(gap, out); shown += out.yaw }
    for (let i = 0; i < 100; i++) { f.step(gap, out); shown += out.yaw }
    assert.ok(Math.abs(shown - 0.5) < 1e-4, `${gap}: ${shown}`)
  }
})
