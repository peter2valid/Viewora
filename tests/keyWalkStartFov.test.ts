import test from 'node:test'
import assert from 'node:assert/strict'
import { keyWalkDirection, pickKeyWalkLink } from '../shared/utils/keyWalk'
import { horizontalFov, widestFov } from '../shared/utils/viewerAdapters/startFov'

const deg = (d: number) => (d * Math.PI) / 180
const links = [
  { yaw: deg(10), targetSceneId: 'ahead' },
  { yaw: deg(-50), targetSceneId: 'ahead-left' },
  { yaw: deg(185), targetSceneId: 'behind' },
  { yaw: deg(95), targetSceneId: 'side' },
]

test('↑ walks to the link nearest straight ahead', () => {
  assert.equal(pickKeyWalkLink(links, 0, 'forward')?.targetSceneId, 'ahead')
  assert.equal(pickKeyWalkLink(links, deg(-45), 'forward')?.targetSceneId, 'ahead-left')
})

test('↓ steps back to the link behind, across the ±180° seam', () => {
  assert.equal(pickKeyWalkLink(links, 0, 'back')?.targetSceneId, 'behind')
  assert.equal(pickKeyWalkLink([{ yaw: deg(-175), targetSceneId: 'b' }], deg(2), 'back')?.targetSceneId, 'b')
})

test('nothing within 70° of the key: no walk', () => {
  assert.equal(pickKeyWalkLink([{ yaw: deg(95), targetSceneId: 'side' }], 0, 'forward'), null)
  assert.equal(pickKeyWalkLink([], 0, 'back'), null)
  assert.equal(pickKeyWalkLink([{ yaw: NaN, targetSceneId: 'x' }], 0, 'forward'), null)
})

test('keys: up/down (and W/S) walk; left/right are left to the viewer', () => {
  assert.equal(keyWalkDirection('ArrowUp'), 'forward')
  assert.equal(keyWalkDirection('ArrowDown'), 'back')
  assert.equal(keyWalkDirection('w'), 'forward')
  assert.equal(keyWalkDirection('ArrowLeft'), null)
  assert.equal(keyWalkDirection('ArrowRight'), null)
})

test('start view: wider on phones, unchanged on wide laptop screens', () => {
  // Phone held upright: 112° tall, about 80° across (was 58°)
  assert.equal(widestFov(360, 640), 112)
  assert.ok(horizontalFov(112, 360, 640) > 78)
  // Tablet 4:3: limited by 120° across
  const tab = widestFov(1024, 768)
  assert.ok(tab > 100 && tab < 106)
  assert.ok(Math.abs(horizontalFov(tab, 1024, 768) - 120) < 1)
  // 16:9 and wider laptops: already wider than 120° across at 90°, so 90
  assert.equal(widestFov(1280, 720), 90)
  assert.equal(widestFov(1362, 615), 90)
  // No size yet: PSV's own
  assert.equal(widestFov(0, 0), 90)
})
