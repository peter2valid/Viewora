import test from 'node:test'
import assert from 'node:assert/strict'
import { roomLinkInfo } from '../features/editor/navLinks.ts'
import { returnArrowYaw } from '../shared/utils/walkHeading.ts'

const rooms = [
  { id: 'a', group: 'Ward' },
  { id: 'b', group: 'Ward' },
  { id: 'c', group: null },
  { id: 'd', group: 'Ward' },
  { id: 'e', group: null },
]
const arrow = (targetSceneId: string, id = `h-${targetSceneId}`) => ({ id, type: 'scene_link', targetSceneId })

test('rooms that link here come first, then neighbours, then the same category', () => {
  const info = roomLinkInfo('b', rooms, { e: [arrow('b')], b: [] })
  assert.deepEqual(info.suggestions, [
    { id: 'e', reason: 'links-here' },
    { id: 'c', reason: 'next' },
    { id: 'a', reason: 'previous' },
    { id: 'd', reason: 'same-category' },
  ])
  assert.ok(info.linksHere.has('e'))
})

test('rooms already linked from here are not suggested; the arrow being edited does not count', () => {
  const links = { b: [arrow('c', 'x1'), arrow('a', 'editing')] }
  const info = roomLinkInfo('b', rooms, links, 'editing')
  assert.ok(info.linkedFromHere.has('c'))
  assert.ok(!info.linkedFromHere.has('a'))
  assert.deepEqual(info.suggestions.map(s => s.id), ['a', 'd'])
})

test('info hotspots and links to unknown rooms are ignored', () => {
  const info = roomLinkInfo('a', rooms, { c: [{ type: 'info', targetSceneId: 'a' }], zz: [arrow('a')] })
  assert.equal(info.suggestions[0].id, 'b')
  assert.ok(!info.linksHere.has('c'))
})

const near = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y))) < 1e-6

test('arrow back aims at the pin when both rooms are on one plan', () => {
  // A at the top, B straight below it; B's photo centre faces up the plan (0°).
  const ctx = {
    scenes: [
      { id: 'A', floor_plan_id: 'p', plan_x: 0.5, plan_y: 0.2, north_offset: 90 },
      { id: 'B', floor_plan_id: 'p', plan_x: 0.5, plan_y: 0.8, north_offset: 0 },
    ],
    plans: [{ id: 'p', width: 1000, height: 1000 }],
    linksByScene: {},
  }
  const r = returnArrowYaw(ctx, 'A', 'B', 1.234)
  assert.equal(r.source, 'plan')
  assert.ok(near(r.yaw, 0)) // A is straight ahead in B's photo
})

test('arrow back uses both facings when there is no plan', () => {
  // A faces 90°, B faces 0°; walking at yaw 0 in A heads 90° on the compass,
  // so the way back is 270°, which is yaw 270° in B.
  const ctx = { scenes: [{ id: 'A', north_offset: 90 }, { id: 'B', north_offset: 0 }], plans: [], linksByScene: {} }
  const r = returnArrowYaw(ctx, 'A', 'B', 0)
  assert.equal(r.source, 'compass')
  assert.ok(near(r.yaw, (3 * Math.PI) / 2))
})

test('with nothing known, the arrow back is opposite the way in', () => {
  const r = returnArrowYaw({ scenes: [{ id: 'A' }, { id: 'B' }], plans: [], linksByScene: {} }, 'A', 'B', 0.5)
  assert.equal(r.source, 'opposite')
  assert.ok(near(r.yaw, 0.5 + Math.PI))
})
