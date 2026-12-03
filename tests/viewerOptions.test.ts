import test from 'node:test'
import assert from 'node:assert/strict'
import { dockStartsOpen, hasOwnStartView, startSceneId } from '../shared/utils/viewerOptions.ts'

const tour = (dock?: string) => ({ space: { property_360_settings: [{ viewer_options: dock ? { dock } : null }] } })

test('the owner\'s dock choice wins over the page default', () => {
  assert.equal(dockStartsOpen(tour('closed'), true), false)
  assert.equal(dockStartsOpen(tour('open'), false), true)
})

test('no choice (or an old tour) keeps the page default', () => {
  assert.equal(dockStartsOpen(tour(), true), true)
  assert.equal(dockStartsOpen(tour(), false), false)
  assert.equal(dockStartsOpen({ space: {} }, true), true)
  assert.equal(dockStartsOpen(null, true), true)
})

test('works on a space as well as a tour', () => {
  assert.equal(dockStartsOpen({ property_360_settings: [{ viewer_options: { dock: 'closed' } }] }, true), false)
})

const withStart = (id?: string | null) => ({ space: { property_360_settings: [{ viewer_options: { start_scene_id: id } }] } })

test('the tour opens on the chosen scene, else the first', () => {
  assert.equal(startSceneId(withStart('b'), ['a', 'b', 'c']), 'b')
  assert.equal(startSceneId(withStart(null), ['a', 'b']), 'a')
  assert.equal(startSceneId(tour(), ['a', 'b']), 'a')
  // A start scene that was deleted since: the first one.
  assert.equal(startSceneId(withStart('gone'), ['a', 'b']), 'a')
  assert.equal(startSceneId(withStart('b'), []), null)
})

test('a scene has its own direction only once one is saved', () => {
  assert.equal(hasOwnStartView({ initial_yaw: 90, initial_pitch: 0 }), true)
  assert.equal(hasOwnStartView({ initial_yaw: 0, initial_pitch: -1 }), true)
  assert.equal(hasOwnStartView({ initial_yaw: 0, initial_pitch: 0 }), false)
  assert.equal(hasOwnStartView({}), false)
})

test('guided-only scenes: only existing ones, and never all of them', async () => {
  const { guidedOnlySceneIds } = await import('../shared/utils/viewerOptions.ts')
  const tour = (ids: string[]) => ({ space: { property_360_settings: [{ viewer_options: { guided_only_scene_ids: ids } }] } })
  assert.deepEqual([...guidedOnlySceneIds(tour(['b', 'gone']), ['a', 'b', 'c'])], ['b'])
  assert.equal(guidedOnlySceneIds(tour(['a', 'b']), ['a', 'b']).size, 0)
  assert.equal(guidedOnlySceneIds({}, ['a']).size, 0)
})

test('explorers get no links into guided-only scenes; other hotspots stay', async () => {
  const { withoutLinksInto } = await import('../shared/utils/viewerOptions.ts')
  const by = { a: [
    { id: '1', type: 'scene_link', targetSceneId: 'furnace' },
    { id: '2', type: 'scene_link', targetSceneId: 'yard' },
    { id: '3', type: 'info', targetSceneId: null },
  ] }
  assert.deepEqual(withoutLinksInto(by, new Set(['furnace'])).a.map(h => h.id), ['2', '3'])
  assert.equal(withoutLinksInto(by, new Set()), by)
})

test('scene audience: both by default, guided or explore only, never both lists', async () => {
  const { exploreOnlySceneIds, sceneAudience, withSceneAudience } = await import('../shared/utils/viewerOptions')
  const ids = ['a', 'b', 'c']
  const tour = (o: any) => ({ property_360_settings: [{ viewer_options: o }] })
  assert.equal(sceneAudience(tour({}), ids, 'a'), 'both')
  let o: any = withSceneAudience({}, 'a', 'explore')
  assert.deepEqual(o.explore_only_scene_ids, ['a'])
  assert.equal(sceneAudience(tour(o), ids, 'a'), 'explore')
  o = withSceneAudience(o, 'a', 'guided')
  assert.deepEqual(o.explore_only_scene_ids, [])
  assert.deepEqual(o.guided_only_scene_ids, ['a'])
  o = withSceneAudience({ ...o, start_scene_id: 'b' }, 'b', 'guided')
  assert.equal(o.start_scene_id, null)               // can't open on a guided-only scene
  o = withSceneAudience(o, 'b', 'both')
  assert.deepEqual(o.guided_only_scene_ids, ['a'])
  // A scene in both lists counts as guided-only; unknown ids are ignored.
  assert.deepEqual([...exploreOnlySceneIds(tour({ guided_only_scene_ids: ['a'], explore_only_scene_ids: ['a', 'b', 'zz'] }), ids)], ['b'])
})
