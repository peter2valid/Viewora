import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isVersionLink, rememberVersion, usesVersions, versionFor, versionIcons, versionNames, versionPairs, withoutVersionLinks, VERSION_EXAMPLES, type VersionNames } from '../shared/utils/sceneVersions.ts'
import { linkStyleOf } from '../shared/utils/doorPortal.ts'

const walk = (to: string, yaw = 0) => ({ type: 'scene_link' as const, targetSceneId: to, yaw })
const other = (to: string, versions: VersionNames = ['Day', 'Night'], yaw = 0, view?: { yaw: number }) =>
  ({ ...walk(to, yaw), linkStyle: 'versions' as const, view, versions })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`)

test('only a scene link in the versions style counts', () => {
  assert.equal(linkStyleOf('versions'), 'versions')
  assert.equal(isVersionLink(other('n')), true)
  assert.equal(isVersionLink(walk('n')), false)
  assert.equal(isVersionLink({ type: 'info', linkStyle: 'versions' }), false)
  assert.equal(isVersionLink(null), false)
})

test('the owner names both sides; blank or equal names are not a pair', () => {
  assert.deepEqual(versionNames([' With people ', 'Without people']), ['With people', 'Without people'])
  for (const bad of [undefined, null, ['Day'], ['Day', ' '], ['Day', 'day'], [1, 2]]) assert.equal(versionNames(bad), null)
  for (const ex of VERSION_EXAMPLES) assert.deepEqual(versionNames(ex), ex)
  assert.deepEqual(versionPairs({ a: [other('b', ['', ''])] }, ['a', 'b']), {})
})

test('one link pairs both scenes, and switching back undoes the turn', () => {
  const p = versionPairs({ a: [walk('bar'), other('b', ['Buffet', 'No buffet'], 0.1, { yaw: -0.05 })], b: [walk('bar')] }, ['a', 'b', 'bar'])
  assert.deepEqual(Object.keys(p).sort(), ['a', 'b'])
  assert.equal(p.a!.names[p.a!.side], 'Buffet')
  assert.equal(p.b!.names[p.b!.side], 'No buffet')
  near(p.a!.turn, -0.15)
  near(p.a!.turn + p.b!.turn, 0)
})

test('a missing half, a self link and a second pair make no switch', () => {
  assert.deepEqual(versionPairs({ a: [other('gone')] }, ['a']), {})
  assert.deepEqual(versionPairs({ a: [other('a')] }, ['a']), {})
  assert.deepEqual(Object.keys(versionPairs({ a: [other('n')], b: [other('n')] }, ['a', 'b', 'n'])).sort(), ['a', 'n'])
})

test('tours without versions are recognised from the raw data, and links filtered', () => {
  assert.equal(usesVersions([{ hotspots: [{ content: { link_style: 'interior' } }, { content: null }] }, { hotspots: null }, {}]), false)
  assert.equal(usesVersions([{}, { hotspots: [{ content: { link_style: 'versions' } }] }]), true)
  assert.deepEqual(withoutVersionLinks({ a: [walk('bar'), other('b')], b: [walk('bar')] }), { a: [walk('bar')], b: [walk('bar')] })
})

test('arrows follow the version last looked at, only for pairs of the same kind', () => {
  const p = versionPairs({
    pool: [other('poolNight')], barNight: [other('bar', ['night', 'day'])], hall: [other('hallEmpty', ['With people', 'Without people'])],
  }, ['pool', 'poolNight', 'bar', 'barNight', 'hall', 'hallEmpty', 'x'])
  const choice = new Map<string, string>()
  assert.equal(versionFor(p, 'pool', choice), 'pool')
  assert.equal(versionFor(p, 'poolNight', choice), 'poolNight') // nothing chosen yet: where the arrow points
  rememberVersion(choice, p.poolNight)
  rememberVersion(choice, undefined)
  assert.equal(versionFor(p, 'pool', choice), 'poolNight')
  assert.equal(versionFor(p, 'bar', choice), 'barNight')
  assert.equal(versionFor(p, 'hall', choice), 'hall')
  assert.equal(versionFor(p, 'x', choice), 'x')
})

test('sun and moon only for day and night', () => {
  assert.deepEqual(versionIcons(['Day', 'Night']), ['sun', 'moon'])
  assert.deepEqual(versionIcons(['Evening', 'Daytime']), ['moon', 'sun'])
  assert.equal(versionIcons(['Holiday', 'Night']), null)
  assert.equal(versionIcons(['With people', 'Without people']), null)
})
