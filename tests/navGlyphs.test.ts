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
