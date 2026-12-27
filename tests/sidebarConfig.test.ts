import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildSidebarTree, categoriesFromGroups, cloneDefaultSidebar, normalizeSidebarConfig, placeCategory, placeScene,
  removeCategory, scenesInCategory, sidebarConfigOf, type SidebarCategoryNode, type SidebarTreeNode,
} from '../shared/utils/sidebarConfig'

const scenes = [
  { id: 'a', name: 'Gate', group: 'Outside' }, { id: 'b', name: 'Yard', group: 'Outside' },
  { id: 'c', name: 'Lab', group: 'Inside' }, { id: 'd', name: 'Roof', group: null },
]
const ids = (cats: SidebarCategoryNode[], i: number) => scenesInCategory(cats[i]!, cats, scenes).map(s => s.id)
const leaves = (n: SidebarTreeNode[]): string[] => n.flatMap(x => x.kind === 'scene' ? [x.sceneId!] : leaves(x.children))

test('a tour that never had a sidebar has none', () => {
  assert.equal(sidebarConfigOf({ property_360_settings: [{ viewer_options: { dock: 'open' } }] }), null)
})

test('a saved config reads back the same; bad values fall back', () => {
  const c = { ...cloneDefaultSidebar(), enabled: true }
  assert.deepEqual(normalizeSidebarConfig(JSON.parse(JSON.stringify(c))), c)
  const bad = normalizeSidebarConfig({ position: 'top', theme: { bg_color: 'red;}', bg_opacity: 9 }, sections: ['cta', 'cta', 'x'] })
  assert.equal(bad.position, 'left')
  assert.equal(bad.theme.bg_color, '#141a21')
  assert.equal(bad.theme.bg_opacity, 1)
  assert.equal(bad.sections[0], 'cta')
  assert.equal(bad.sections.length, 8)
})

test('categories start from the scene groups and keep every scene reachable', () => {
  const cats = categoriesFromGroups(scenes)
  assert.deepEqual(cats.map(c => c.label), ['Outside', 'Inside'])
  assert.deepEqual(leaves(buildSidebarTree(scenes, cats)).sort(), ['a', 'b', 'c', 'd'])
})

test('a scene moved to another category leaves its group\'s category', () => {
  const cats = placeScene(categoriesFromGroups(scenes), scenes, 'a', cats1(), 0)
  assert.deepEqual(ids(cats, 0), ['b'])
  assert.deepEqual(ids(cats, 1), ['a', 'c'])
  assert.deepEqual(leaves(buildSidebarTree(scenes, cats)).sort(), ['a', 'b', 'c', 'd'])
})
function cats1() { return categoriesFromGroups(scenes)[1]!.id }

test('a scene taken out of its category stays out, and shows on its own', () => {
  const cats = placeScene(categoriesFromGroups(scenes), scenes, 'a', null)
  assert.deepEqual(ids(cats, 0), ['b'])
  assert.ok(buildSidebarTree(scenes, cats).some(n => n.sceneId === 'a'))
})

test('scenes reorder inside a category', () => {
  const cats = categoriesFromGroups(scenes)
  assert.deepEqual(ids(placeScene(cats, scenes, 'b', cats[0]!.id, 0), 0), ['b', 'a'])
  assert.deepEqual(ids(placeScene(cats, scenes, 'a', cats[0]!.id, 1), 0), ['b', 'a'])
})

test('categories reorder and nest, two levels at most', () => {
  const [x, y] = categoriesFromGroups(scenes) as [SidebarCategoryNode, SidebarCategoryNode]
  const z = { ...y, id: 'z', label: 'Z', group_name: null }
  assert.deepEqual(placeCategory([x, y, z], z.id, null, 0).map(c => c.id), ['z', x.id, y.id])
  assert.deepEqual(placeCategory([x, y, z], x.id, null, 1).map(c => c.id), [y.id, x.id, 'z'])
  const nested = placeCategory([x, y, z], y.id, x.id, 0)
  assert.equal(nested.find(c => c.id === y.id)!.parent_id, x.id)
  assert.equal(placeCategory(nested, z.id, y.id, 0), nested)
  assert.equal(placeCategory(nested, x.id, z.id, 0), nested)
  assert.equal(removeCategory(nested, x.id).find(c => c.id === y.id)!.parent_id, null)
})

test('deleted scenes drop out and search finds scenes in categories', () => {
  const cats = [{ id: 'k', label: 'K', scene_ids: ['gone', 'c'] }]
  assert.deepEqual(leaves(buildSidebarTree(scenes, cats)), ['c', 'a', 'b', 'd'])
  assert.deepEqual(leaves(buildSidebarTree(scenes, cats, 'lab')), ['c'])
})
