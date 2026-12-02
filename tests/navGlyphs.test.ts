// Run with: tsx --test tests/navGlyphs.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { NAV_COLORS, discSvg, glyphBody, navColor, navFillRgba } from '../shared/utils/navGlyphs.ts'
import { PICKER_ICON_DEFS, floorGlyph, isFloorIcon, navIconPreview } from '../shared/utils/hotspotIcons.ts'
import { buildHotspotPayload, type EditDraft } from '../features/editor/hotspotPayload.ts'

const base: EditDraft = {
  label: '', description: '', url: '', targetSceneId: '', type: 'info', icon: '',
  labelColor: '', labelBold: false, scale: 1, hoverScale: 1.3, strokeScale: 1, imageUrl: '',
}

test('saved hotspots keep their look', () => {
  // nav-floor-pin has been drawn as the beacon since faa528a; missing and older icons too.
  assert.equal(floorGlyph('nav-floor-pin'), 'beacon')
  assert.equal(floorGlyph(undefined), 'beacon')
  assert.equal(floorGlyph('nav-sphere'), 'beacon')
  assert.equal(floorGlyph('nav-floor-door'), 'door')
  assert.equal(floorGlyph('nav-floor-up'), 'up')
})

test('every navigation style in the picker draws something different', () => {
  const nav = PICKER_ICON_DEFS.filter(d => d.group === 'nav')
  assert.ok(nav.length >= 10)
  for (const d of nav) assert.ok(isFloorIcon(d.key), d.key)
  const glyphs = nav.map(d => floorGlyph(d.key))
  assert.equal(new Set(glyphs).size, glyphs.length)
})

test('colour reaches the glyph, unknown colours fall back to red', () => {
  assert.match(glyphBody('stairs-up', 'blue'), /#1e88e5/)
  assert.doesNotMatch(glyphBody('stairs-up', 'blue'), /#e53935/)
  assert.equal(navColor('purple').key, 'red')
  assert.equal(navColor(undefined).key, 'red')
  assert.match(glyphBody('pin', undefined), /#e53935/)
  // White glyphs get dark ink so their details stay visible.
  assert.match(glyphBody('lift', 'white'), /#1f2937/)
  assert.equal(navFillRgba('red', 0.5), 'rgba(229, 57, 53, 0.5)')
})

test('beacon and ring show only a tap area in the public viewer, a pin in the editor', () => {
  assert.match(glyphBody('beacon', 'red', true), /fill-opacity="0.004"/)
  assert.match(glyphBody('ring', 'red', true), /fill-opacity="0.004"/)
  assert.match(glyphBody('ring', 'red', false), /<path/)
  assert.match(glyphBody('door', 'red', true), /<path/)
})

test('discs and previews are self-contained SVG data URLs in the colour', () => {
  assert.match(decodeURIComponent(discSvg('beacon', 'green')), /#2e7d32/)
  assert.match(decodeURIComponent(discSvg('ring', 'amber')), /#f9a825/)
  for (const c of NAV_COLORS) assert.match(decodeURIComponent(navIconPreview('nav-floor-exit', c.key)), new RegExp(c.fill))
})

test('nav_color is saved for Move hotspots only', () => {
  const move = buildHotspotPayload({ ...base, type: 'scene_link', targetSceneId: '00000000-0000-0000-0000-000000000001', icon: 'nav-floor-lift', navColor: 'blue' }, { yaw: 0, pitch: -0.5 })
  assert.equal(move.content.nav_color, 'blue')
  const info = buildHotspotPayload({ ...base, navColor: 'blue' }, { yaw: 0, pitch: 0 })
  assert.equal(info.content?.nav_color, undefined)
  const red = buildHotspotPayload({ ...base, type: 'scene_link', targetSceneId: 'x', navColor: '' }, { yaw: 0, pitch: -0.5 })
  assert.equal(red.content.nav_color, undefined)
})

test('every style in every set exists, and sets cover each kind of place', async () => {
  const { NAV_SETS, isFloorIcon, floorGlyph: fg } = await import('../shared/utils/hotspotIcons.ts')
  assert.deepEqual(NAV_SETS.map(s => s.key), ['move', 'floors', 'home', 'hotel', 'health', 'industry', 'public'])
  for (const set of NAV_SETS) {
    assert.ok(set.icons.length >= 5, set.key)
    for (const i of set.icons) assert.ok(isFloorIcon(i.key) && fg(i.key) !== 'beacon' || i.key === 'nav-floor-pin', i.key)
  }
})

test('destination signs draw their own symbol on the plate', async () => {
  const { NAV_SYMBOLS } = await import('../shared/utils/navGlyphs.ts')
  const bodies = new Set<string>()
  for (const sym of Object.keys(NAV_SYMBOLS)) {
    const body = glyphBody(`sign-${sym}` as any, 'blue')
    assert.match(body, /translate\(5\.4 5\.9\)/, sym)
    assert.doesNotMatch(body, / S\/>/, sym)
    bodies.add(body)
  }
  assert.equal(bodies.size, Object.keys(NAV_SYMBOLS).length)
})

test('floor badge only on floor-change styles, only short letters and digits', async () => {
  const { cleanFloorLabel } = await import('../shared/utils/navGlyphs.ts')
  assert.match(glyphBody('lift', 'red', false, 'lg'), />LG</)
  assert.match(glyphBody('escalator-up', 'red', false, '2'), />2</)
  assert.doesNotMatch(glyphBody('sign-pool', 'red', false, 'LG'), /<text/)
  assert.equal(cleanFloorLabel('<b>'), '')
  assert.equal(cleanFloorLabel('level'), '')
  assert.equal(cleanFloorLabel(' b2 '), 'B2')
})

test('floor_label is saved for floor-change styles only', () => {
  const pos = { yaw: 0, pitch: -0.5 }
  const move = { ...base, type: 'scene_link' as const, targetSceneId: 'x' }
  assert.equal(buildHotspotPayload({ ...move, icon: 'nav-floor-lift', floorLabel: 'ug' }, pos).content.floor_label, 'UG')
  assert.equal(buildHotspotPayload({ ...move, icon: 'nav-sign-pool', floorLabel: 'UG' }, pos).content.floor_label, undefined)
  assert.equal(buildHotspotPayload({ ...base, icon: 'nav-floor-lift', floorLabel: 'UG' }, pos).content?.floor_label, undefined)
})

test('doorway plate sits over the top edge, also across yaw ±π', async () => {
  const { doorwayTop } = await import('../shared/utils/doorway.ts')
  const d = doorwayTop([{ yaw: 0.1, pitch: -0.3 }, { yaw: 0.3, pitch: -0.3 }, { yaw: 0.3, pitch: 0.2 }, { yaw: 0.1, pitch: 0.2 }])
  assert.ok(Math.abs(d.yaw - 0.2) < 1e-9)
  assert.ok(d.pitch > 0.2)
  const wrap = doorwayTop([{ yaw: 3.1, pitch: 0.2 }, { yaw: -3.1, pitch: 0.2 }, { yaw: 3.1, pitch: -0.3 }, { yaw: -3.1, pitch: -0.3 }])
  assert.ok(Math.abs(Math.abs(wrap.yaw) - Math.PI) < 1e-6)
})

test('changing a Move to another type drops a traced doorway', async () => {
  const { switchDraftType } = await import('../features/editor/hotspotTypeSwitch.ts')
  const corners = [{ yaw: 0, pitch: 0 }, { yaw: 0.1, pitch: 0 }, { yaw: 0.1, pitch: 0.2 }, { yaw: 0, pitch: 0.2 }]
  const door = { ...base, type: 'scene_link' as const, targetSceneId: 's2', corners }
  assert.equal(switchDraftType(door, 'media').corners, undefined)
  assert.deepEqual(switchDraftType(door, 'move').corners, corners)
})
