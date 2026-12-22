import test from 'node:test'
import assert from 'node:assert/strict'
import { boxOnScreen, growStart } from '../shared/utils/smoothFullscreen'
import { isEmbedPath } from '../shared/utils/viewerAdapters/panoAdapter'

/** Where the visible part of the stage lands on the screen at the start. */
function visible(box: { x: number; y: number; w: number; h: number }, W: number, H: number) {
  const g = growStart(box, W, H, 16)
  const [tx, ty, s] = g.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number, number]
  const [cy, cx] = g.clipPath.match(/[\d.]+/g)!.map(Number) as [number, number]
  return { x: tx + cx * s, y: ty + cy * s, w: (W - 2 * cx) * s, h: (H - 2 * cy) * s, zoom: g.zoom }
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.6, `${a} vs ${b}`)

test('the growth starts exactly over the embed, on a laptop and on a phone', () => {
  for (const [box, W, H] of [[{ x: 688, y: 255, w: 568, h: 355 }, 1366, 768], [{ x: 25, y: 191, w: 340, h: 518 }, 390, 844]] as const) {
    const v = visible(box, W, H)
    near(v.x, box.x); near(v.y, box.y); near(v.w, box.w); near(v.h, box.h)
  }
})
test('a wide screen needs no camera change; a tall one opens wider, never narrower', () => {
  assert.equal(visible({ x: 0, y: 0, w: 568, h: 355 }, 1366, 768).zoom, 1)
  const z = visible({ x: 25, y: 191, w: 340, h: 518 }, 390, 844).zoom
  assert.ok(z > 0.6 && z < 0.8, String(z))
})
test('an unknown or impossible place on the screen: grow from the middle', () => {
  assert.deepEqual(boxOnScreen(null, 400, 300, 1400, 900), { x: 500, y: 300, w: 400, h: 300 })
  assert.deepEqual(boxOnScreen({ x: 5000, y: 20 }, 400, 300, 1400, 900), { x: 500, y: 300, w: 400, h: 300 })
  assert.deepEqual(boxOnScreen({ x: 60, y: 90 }, 400, 300, 1400, 900), { x: 60, y: 90, w: 400, h: 300 })
})
test('only embed pages draw the light way by default', () => {
  assert.ok(isEmbedPath('/embed/onyx')); assert.ok(isEmbedPath('/spin/audi'))
  assert.ok(!isEmbedPath('/p/onyx')); assert.ok(!isEmbedPath('/app/embed/x'))
})
