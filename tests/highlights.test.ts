import test from 'node:test'
import assert from 'node:assert/strict'
import { highlightToSpotlight, highlightsByScene, isHighlight } from '../shared/spotlight/fromHotspot'
import { buildContent, draftFromHotspot, emptyDraft } from '../features/editor/hotspotPayload'

const square = [{ yaw: 0.1, pitch: -0.1 }, { yaw: 0.3, pitch: -0.1 }, { yaw: 0.3, pitch: 0.1 }, { yaw: 0.1, pitch: 0.1 }]

test('a highlight hotspot becomes a spotlight object', () => {
  const o = highlightToSpotlight({
    id: 'h1', type: 'info', yaw: 0.2, pitch: 0, kind: 'object', points: square, label: 'Corner sofa',
    description: 'Seats six.\nWashable covers.', tag: 'Seating', display: 'focus', ask: false,
    facts: [{ label: 'Seats', value: '6' }, { label: '', value: 'dropped' }],
  } as any)!
  assert.equal(o.id, 'hs-h1')
  assert.equal(o.label, 'Seating')
  assert.equal(o.title, 'Corner sofa')
  assert.deepEqual(o.lines, ['Seats six.', 'Washable covers.', 'Seats: 6'])
  assert.equal(o.polygon.length, 4)
  assert.ok(Math.abs(o.yaw - 0.2) < 1e-6)
  assert.equal(o.focus, true)
  assert.equal(o.ask, false)
})

test('a saved view wins; defaults fill the rest', () => {
  const o = highlightToSpotlight({ id: 'h2', type: 'info', yaw: 0, pitch: 0, kind: 'area', points: square, view: { yaw: 1, pitch: 0.2, zoom: 40 } } as any)!
  assert.equal(o.yaw, 1); assert.equal(o.zoom, 40)
  assert.equal(o.label, 'Area'); assert.equal(o.title, 'Highlight'); assert.equal(o.ask, undefined)
})

test('only outlined objects / areas count, grouped by scene', () => {
  assert.equal(isHighlight({ kind: 'object', points: square.slice(0, 2) } as any), false)
  assert.equal(isHighlight({ kind: 'plot', points: square } as any), false)
  const m = highlightsByScene({ s1: [{ id: 'a', type: 'info', yaw: 0, pitch: 0, kind: 'object', points: square } as any, { id: 'b', type: 'info', yaw: 0, pitch: 0 } as any], s2: [] })
  assert.deepEqual(Object.keys(m), ['s1'])
  assert.equal(m.s1!.length, 1)
})

test('the editor saves a highlight\'s fields in content', () => {
  const d = { ...emptyDraft('info'), label: 'Sofa', kind: 'object' as const, points: square, tag: ' Seating ', display: 'focus' as const, ask: false,
    facts: [{ label: 'Seats', value: '6' }, { label: ' ', value: 'x' }], view: { yaw: 1, pitch: 0, zoom: 140 } }
  const c = buildContent(d)
  assert.equal(c.kind, 'object'); assert.equal(c.points.length, 4)
  assert.equal(c.tag, 'Seating'); assert.equal(c.display, 'focus'); assert.equal(c.ask, false)
  assert.deepEqual(c.facts, [{ label: 'Seats', value: '6' }])
  assert.equal(c.view.zoom, 100)
  // round trip
  const back = draftFromHotspot({ id: 'x', type: 'info', yaw: 0, pitch: 0, kind: 'object', points: square, tag: 'Seating', display: 'focus', ask: false, facts: c.facts } as any)
  assert.equal(back.display, 'focus'); assert.equal(back.ask, false); assert.equal(back.tag, 'Seating')
})
