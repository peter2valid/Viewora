// Run with: tsx --test tests/navigationArrow.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { navigationTurn, routeNavigationTurn } from '../shared/utils/viewerAdapters/navigationArrow.ts'
import { groundArrowMetrics } from '../shared/utils/viewerAdapters/groundArrowLayout.ts'

const deg = (d: number) => (d * Math.PI) / 180

test('camera-relative direction has a stable straight zone', () => {
  assert.equal(navigationTurn(deg(-31)), 'straight')
  assert.equal(navigationTurn(deg(46)), 'right')
  assert.equal(navigationTurn(deg(-46)), 'left')
})

test('floor-plan route direction recognises left and right bends', () => {
  const here = { x: 1, y: 0, floorId: 'ground' }
  assert.equal(routeNavigationTurn({ x: 0, y: 0, floorId: 'ground' }, here, { x: 1, y: 1, floorId: 'ground' }), 'right')
  assert.equal(routeNavigationTurn({ x: 0, y: 0, floorId: 'ground' }, here, { x: 1, y: -1, floorId: 'ground' }), 'left')
  assert.equal(routeNavigationTurn({ x: 0, y: 0, floorId: 'ground' }, here, { x: 2, y: 0.1, floorId: 'ground' }), 'straight')
})

test('route direction does not invent a bend across floors', () => {
  assert.equal(routeNavigationTurn(
    { x: 0, y: 0, floorId: 'ground' },
    { x: 1, y: 0, floorId: 'ground' },
    { x: 1, y: 1, floorId: 'first' },
  ), 'straight')
})

test('ground arrows shrink when crowded and clear a measured dock', () => {
  const open = groundArrowMetrics(360, 640, 3, 180)
  const clear = groundArrowMetrics(360, 640, 3, 0)
  const crowded = groundArrowMetrics(360, 640, 6, 0)
  assert.ok(open.bottom > clear.bottom)
  assert.ok(crowded.icon < clear.icon)
  assert.ok(clear.icon >= 54)
})
