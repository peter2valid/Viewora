import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyDraft, type EditDraft } from '../features/editor/hotspotPayload.ts'
import { copyStyle, pasteStyle, describeStyle } from '../features/editor/hotspotStyle.ts'

const nav = (over: Partial<EditDraft> = {}): EditDraft => ({ ...emptyDraft('scene_link'), targetSceneId: 'room-a', ...over })

test('the look travels, the content stays', () => {
  const from = nav({ icon: 'door', navColor: 'green', scale: 1.4, labelColor: '#fff', labelBold: true, label: 'Kitchen', targetSceneId: 'kitchen' })
  const to = nav({ icon: 'arrow', navColor: '', label: 'Bedroom', targetSceneId: 'bedroom', floorLabel: '2',
    corners: [{ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 0 }, { yaw: 1, pitch: 1 }, { yaw: 0, pitch: 1 }] })
  const out = pasteStyle(to, copyStyle(from))
  assert.equal(out.icon, 'door')
  assert.equal(out.navColor, 'green')
  assert.equal(out.scale, 1.4)
  assert.equal(out.labelBold, true)
  assert.equal(out.label, 'Bedroom')
  assert.equal(out.targetSceneId, 'bedroom')
  assert.equal(out.floorLabel, '2')
  assert.equal(out.corners?.length, 4)
})

test('a navigation icon is not pasted onto an info pin, but sizes are', () => {
  const style = copyStyle(nav({ icon: 'door', navColor: 'green', scale: 1.5 }))
  const info = { ...emptyDraft('info'), icon: 'info', description: 'Fitted wardrobes' }
  const out = pasteStyle(info, style)
  assert.equal(out.icon, 'info')
  assert.equal(out.navColor, undefined)
  assert.equal(out.scale, 1.5)
  assert.equal(out.description, 'Fitted wardrobes')
})

test('land markers keep their own shape', () => {
  const style = copyStyle({ ...emptyDraft('info'), icon: 'star', scale: 2 })
  const beacon = { ...emptyDraft('info'), kind: 'beacon' as const, icon: '' }
  const out = pasteStyle(beacon, style)
  assert.equal(out.icon, '')
  assert.equal(out.scale, 2)
})

test('road arrow width only goes road to road', () => {
  const road = { ...emptyDraft('info'), kind: 'road' as const, arrowWidth: 1.8 }
  const style = copyStyle(road)
  assert.equal(pasteStyle({ ...road, arrowWidth: 1 }, style).arrowWidth, 1.8)
  assert.equal(pasteStyle(emptyDraft('info'), style).arrowWidth, undefined)
})

test('the paste button names the copied style', () => {
  const style = copyStyle(nav({ scale: 1.2 }))
  assert.equal(describeStyle(style, { color: 'Green', icon: 'door' }), 'Green door 120%')
  assert.equal(describeStyle(copyStyle(nav())), 'Copied style')
})
