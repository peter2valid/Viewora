import test from 'node:test'
import assert from 'node:assert/strict'
import { sphericalMidpoint, traceMidHandles } from '../shared/utils/viewerAdapters/traceGeometry'
import { highlightsByScene, orderedHighlights } from '../shared/spotlight/fromHotspot'
import { buildContent, draftFromHotspot, emptyDraft } from '../features/editor/hotspotPayload'

const sq = [{ yaw: 0, pitch: 0 }, { yaw: 0.2, pitch: 0 }, { yaw: 0.2, pitch: 0.2 }, { yaw: 0, pitch: 0.2 }]
const close = (a: number, b: number) => Math.abs(a - b) < 1e-9

test('midpoint on the sphere, also across ±180°', () => {
  const m = sphericalMidpoint({ yaw: 0, pitch: 0 }, { yaw: 0.4, pitch: 0 })
  assert.ok(close(m.yaw, 0.2) && close(m.pitch, 0))
  const w = sphericalMidpoint({ yaw: 3.1, pitch: 0 }, { yaw: -3.1, pitch: 0 })
  assert.ok(Math.abs(Math.abs(w.yaw) - Math.PI) < 1e-6)
})

test('"+" handles: one per edge, closing edge only for closed shapes', () => {
  assert.deepEqual(traceMidHandles(sq, false).map(h => h.at), [1, 2, 3, 4])
  assert.deepEqual(traceMidHandles(sq, true).map(h => h.at), [1, 2, 3])
  assert.equal(traceMidHandles(sq.slice(0, 2), false).length, 0)
  assert.equal(traceMidHandles(sq.slice(0, 2), true).length, 1)
})

const hl = (id: string, extra: any = {}) => ({ id, type: 'info', yaw: 0, pitch: 0, kind: 'object', points: sq, label: id, ...extra }) as any

test('highlights follow the owner\'s order, then oldest first; hidden left out for visitors', () => {
  const list = [hl('a'), hl('b', { order: 1 }), hl('c', { order: 0 }), { id: 'x', type: 'info', yaw: 0, pitch: 0 } as any, hl('d', { hidden: true })]
  assert.deepEqual(orderedHighlights(list).map(h => h.id), ['c', 'b', 'a', 'd'])
  assert.deepEqual(highlightsByScene({ s: list }).s!.map(o => o.id), ['hs-c', 'hs-b', 'hs-a'])
  assert.equal(highlightsByScene({ s: list }, true).s!.length, 4)
})

test('order and hidden are saved, and read back', () => {
  const c = buildContent({ ...emptyDraft('info'), kind: 'object', points: sq, order: 2, hidden: true } as any)
  assert.equal(c.order, 2); assert.equal(c.hidden, true)
  const c2 = buildContent({ ...emptyDraft('info'), kind: 'object', points: sq, order: -1, hidden: false } as any)
  assert.equal(c2.order, undefined); assert.equal(c2.hidden, undefined)
  const d = draftFromHotspot(hl('z', { order: 3, hidden: true }))
  assert.equal(d.order, 3); assert.equal(d.hidden, true)
})

test('wider than a phone: a wide counter yes, a small vase no', async () => {
  const { widerThanPhone } = await import('../shared/spotlight/fromHotspot')
  const R = Math.PI / 180
  const box = (w: number) => [{ yaw: -w * R, pitch: -5 * R }, { yaw: w * R, pitch: -5 * R }, { yaw: w * R, pitch: 5 * R }, { yaw: -w * R, pitch: 5 * R }]
  assert.equal(widerThanPhone(hl('counter', { points: box(40) })), true)
  assert.equal(widerThanPhone(hl('vase', { points: box(4) })), false)
  // across the ±180° seam
  const seam = [{ yaw: 170 * R, pitch: 0 }, { yaw: -170 * R, pitch: 0 }, { yaw: -170 * R, pitch: 0.1 }, { yaw: 170 * R, pitch: 0.1 }]
  assert.equal(widerThanPhone(hl('seam', { points: seam })), false)
})
