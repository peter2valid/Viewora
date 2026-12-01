// Run with: tsx --test tests/wideZoom.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { routeZoom, wheelAmount, pinchAmount, clampWide, WIDE_MAX, WIDE_STEP } from '../shared/utils/viewerAdapters/wideZoom.ts'

test('zooming out before the widest view is left to PSV', () => {
  assert.deepEqual(routeZoom(40, 0, WIDE_STEP), { wide: 0, consumed: false })
})

test('zooming out at the widest view pulls the camera back, capped', () => {
  let w = 0
  for (let i = 0; i < 20; i++) w = routeZoom(0, w, WIDE_STEP).wide
  assert.equal(w, WIDE_MAX)
})

test('zooming in undoes the pull-back before PSV zooms in', () => {
  const r = routeZoom(0, 0.7, -WIDE_STEP)
  assert.equal(r.consumed, true)
  assert.equal(r.wide, 0.35)
  assert.equal(routeZoom(0, 0.2, -WIDE_STEP).wide, 0)
  assert.deepEqual(routeZoom(0, 0, -WIDE_STEP), { wide: 0, consumed: false })
})

test('about six wheel notches go from normal to widest', () => {
  const notch = wheelAmount(100, 0)
  assert.ok(notch > 0 && WIDE_MAX / notch >= 4 && WIDE_MAX / notch <= 8)
  assert.equal(Math.sign(wheelAmount(-3, 1)), -1)
})

test('pinching fingers together zooms out, apart zooms in', () => {
  assert.ok(pinchAmount(200, 180) > 0)
  assert.ok(pinchAmount(180, 200) < 0)
  assert.equal(pinchAmount(0, 200), 0)
})

test('clampWide keeps values in range', () => {
  assert.equal(clampWide(-1), 0)
  assert.equal(clampWide(9), WIDE_MAX)
})
