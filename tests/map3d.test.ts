// Run with: tsx --test tests/map3d.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  migrateMapDoc, emptyDoc, addMarker, updateMarker, removeMarker, duplicateMarker, floorForHeight,
  visibleMarkers, serializeDoc, type MapDoc, type Vec3,
} from '../shared/utils/map3d/doc.ts'
import {
  rotationMatrix, mulMat3Vec, localToWorld, worldToLocal, autoFit, detectUnitScale, transformMatrix4,
  worldBox, frameBox, heightAboveGround, splitFloors, rotatedBox, type Box3,
} from '../shared/utils/map3d/transform.ts'
import { prepareMapFiles, cleanBundlePath, isGlbMagic, gltfReferences, missingGltfFiles } from '../shared/utils/map3d/files.ts'
import { createDocHistory } from '../shared/utils/map3d/history.ts'
import { pickMapQuality } from '../shared/utils/map3d/quality.ts'

const near = (a: number[], b: number[], eps = 1e-9) =>
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < eps, `index ${i}: ${v} vs ${b[i]}`))

const SCENE = '22222222-2222-4222-8222-222222222222'

// ── transform ───────────────────────────────────────────────
test('rotation matrix matches three.js XYZ order for a quarter turn', () => {
  // Rx(-90°): a Z-up model's +Z becomes +Y.
  near(mulMat3Vec(rotationMatrix([-90, 0, 0]), [0, 0, 1]), [0, 1, 0])
  // Ry(90°): +X → -Z
  near(mulMat3Vec(rotationMatrix([0, 90, 0]), [1, 0, 0]), [0, 0, -1])
})

test('localToWorld and worldToLocal are inverses for any transform', () => {
  const local: Box3 = { min: [-3, 0, -40], max: [17, 9, 2] }
  let t = autoFit(local, { ...emptyDoc().transform, rotation: [-90, 30, 5], scale: 1.7, offset_y: 0.4 }, { detectUnits: true })
  for (const p of [[0, 0, 0], [17, 9, 2], [-3, 4.5, -20]] as Vec3[]) {
    near(worldToLocal(t, localToWorld(t, p)), p, 1e-9)
  }
  t = { ...t, north_deg: 123 } // north is a view setting: never moves the model
  near(localToWorld(t, [1, 2, 3]), localToWorld({ ...t, north_deg: 0 }, [1, 2, 3]))
})

test('auto-fit centres the model and stands it on the ground', () => {
  const local: Box3 = { min: [100, 5, 50], max: [120, 11, 80] }
  const t = autoFit(local, emptyDoc().transform)
  const wb = worldBox(local, t)
  near([wb.min[1]], [0])
  near([(wb.min[0] + wb.max[0]) / 2, (wb.min[2] + wb.max[2]) / 2], [0, 0])
  // With a vertical offset, the ground moves with it.
  const lifted = worldBox(local, { ...t, offset_y: 2 })
  near([lifted.min[1]], [2])
})

test('a Z-up export rotated upright still sits on the ground', () => {
  const local: Box3 = { min: [0, 0, 0], max: [20, 30, 8] } // 8 tall along Z
  const t = autoFit(local, { ...emptyDoc().transform, rotation: [-90, 0, 0] })
  const wb = worldBox(local, t)
  near([wb.min[1], wb.max[1]], [0, 8])
})

test('transformMatrix4 applies exactly localToWorld (column-major)', () => {
  const t = autoFit({ min: [-1, -2, -3], max: [4, 5, 6] }, { ...emptyDoc().transform, rotation: [10, 20, 30], scale: 2, offset_y: 1 })
  const m = transformMatrix4(t)
  const p: Vec3 = [1.5, -0.5, 2]
  const viaMatrix = [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ]
  near(viaMatrix, localToWorld(t, p), 1e-9)
})

test('unit detection: millimetres, centimetres, metres, toy-sized, empty', () => {
  assert.equal(detectUnitScale({ min: [0, 0, 0], max: [24000, 6000, 12000] }), 0.001)
  assert.equal(detectUnitScale({ min: [0, 0, 0], max: [2400, 600, 1200] }), 0.01)
  assert.equal(detectUnitScale({ min: [0, 0, 0], max: [24, 6, 12] }), 1)
  assert.equal(detectUnitScale({ min: [0, 0, 0], max: [0.2, 0.1, 0.1] }), 100)
  assert.equal(detectUnitScale({ min: [1, 1, 1], max: [1, 1, 1] }), 0)
})

test('rotatedBox of a cube turned 45° grows by √2 in x/z', () => {
  const rb = rotatedBox({ min: [-1, -1, -1], max: [1, 1, 1] }, [0, 45, 0])
  near([rb.max[0], rb.max[1]], [Math.SQRT2, 1], 1e-9)
})

test('frameBox keeps the whole model in view and plan view looks down', () => {
  const box: Box3 = { min: [-10, 0, -5], max: [10, 6, 5] }
  const top = frameBox(box, 'top', { fovDeg: 40, aspect: 0.5 })
  assert.ok(top.position[1] > 20)
  near([top.position[0], top.position[2]], [0, 0], 0.01)
  const p = frameBox(box, 'perspective', { fovDeg: 40, aspect: 1.8 })
  const d = Math.hypot(p.position[0] - p.target[0], p.position[1] - p.target[1], p.position[2] - p.target[2])
  assert.ok(d > p.radius, 'camera is outside the bounding sphere')
})

test('heights above ground and equal floor bands', () => {
  const t = autoFit({ min: [0, 10, 0], max: [10, 19, 10] }, emptyDoc().transform)
  near([heightAboveGround(t, [5, 13, 5])], [3])
  assert.deepEqual(splitFloors(9, 3), [{ y_min: null, y_max: 3 }, { y_min: 3, y_max: 6 }, { y_min: 6, y_max: null }])
})

// ── doc & markers ───────────────────────────────────────────
test('migrateMapDoc: empty → defaults; repairs; newer schema refused', () => {
  const d = migrateMapDoc({})!
  assert.equal(d.schema_version, 1)
  assert.equal(d.transform.scale, 1)
  assert.equal(migrateMapDoc({ schema_version: 2 }), null)
  const repaired = migrateMapDoc({
    schema_version: 1,
    transform: { scale: 0, north_deg: -90 },
    floors: [{ id: 'f1', name: '' }, { id: 'f1', name: 'dup' }],
    markers: [
      { id: 'a', position: [1, 2, 3], floor_id: 'gone', category: 'weird', scene_id: 'not-a-uuid' },
      { id: 'b', position: [NaN, 0, 0] },
      { id: 'a', position: [0, 0, 0] },
    ],
    camera: { default_preset_id: 'x', presets: [] },
  })!
  assert.equal(repaired.transform.scale, 0.01)
  assert.equal(repaired.transform.north_deg, 270)
  assert.equal(repaired.floors.length, 1)
  assert.equal(repaired.floors[0].name, 'Floor 1')
  assert.deepEqual(repaired.markers.map(m => [m.id, m.floor_id, m.category, m.scene_id]), [['a', null, 'room', null]])
  assert.equal(repaired.camera.default_preset_id, null)
})

test('a saved view keeps the screen shape it was saved on; bad values are dropped', () => {
  const view = (id: string, aspect: unknown) => ({ id, name: id, mode: 'iso', position: [10, 8, 10], target: [0, 0, 0], aspect })
  const d = migrateMapDoc({ schema_version: 1, camera: { default_preset_id: 'w', presets: [view('w', 1.6), view('x', 99), view('y', 'wide')] } })!
  assert.equal(d.camera.presets[0].aspect, 1.6)
  assert.equal(d.camera.presets[1].aspect, undefined)
  assert.equal(d.camera.presets[2].aspect, undefined)
  assert.equal(d.camera.default_preset_id, 'w')
})

test('markers serialize and reopen with identical local coordinates', () => {
  let doc: MapDoc = emptyDoc()
  const a = addMarker(doc, { position: [1.234567, 0.5, -9.87654], scene_id: SCENE, label: 'Reception', category: 'entrance' })
  doc = a.doc
  const reopened = migrateMapDoc(JSON.parse(serializeDoc(doc)))!
  assert.deepEqual(reopened.markers[0].position, [1.234567, 0.5, -9.87654])
  assert.equal(reopened.markers[0].scene_id, SCENE)
  assert.equal(serializeDoc(reopened), serializeDoc(doc))
})

test('rename, duplicate, hide and delete markers', () => {
  let doc = addMarker(emptyDoc(), { id: 'm_a', position: [0, 0, 0], label: 'Pool' }).doc
  doc = updateMarker(doc, 'm_a', { label: 'Pool deck', hidden: true })
  assert.equal(doc.markers[0].label, 'Pool deck')
  const dup = duplicateMarker(doc, 'm_a', 0.5)!
  assert.equal(dup.marker.label, 'Pool deck copy')
  assert.notEqual(dup.marker.id, 'm_a')
  near(dup.marker.position, [0.5, 0, 0.5])
  doc = removeMarker(dup.doc, 'm_a')
  assert.deepEqual(doc.markers.map(m => m.id), [dup.marker.id])
  assert.equal(duplicateMarker(doc, 'nope', 1), null)
})

test('floorForHeight and visibleMarkers', () => {
  const floors = [
    { id: 'g', name: 'Ground', order: 0, y_min: null, y_max: 3, visible: true },
    { id: 'u', name: 'Upper', order: 1, y_min: 3, y_max: null, visible: true },
  ]
  assert.equal(floorForHeight(floors, 1), 'g')
  assert.equal(floorForHeight(floors, 3), 'u')
  const doc: MapDoc = { ...emptyDoc(), floors, markers: [
    { id: 'a', scene_id: SCENE, floor_id: 'g', category: 'room', label: '', position: [0, 0, 0], normal: null, hidden: false },
    { id: 'b', scene_id: SCENE, floor_id: 'u', category: 'room', label: '', position: [0, 0, 0], normal: null, hidden: false },
    { id: 'c', scene_id: null, floor_id: null, category: 'room', label: '', position: [0, 0, 0], normal: null, hidden: false },
    { id: 'd', scene_id: SCENE, floor_id: null, category: 'room', label: '', position: [0, 0, 0], normal: null, hidden: true },
  ] }
  assert.deepEqual(visibleMarkers(doc, new Set([SCENE]), new Set(['u'])).map(m => m.id), ['a'])
  // Deleted scene: its marker disappears from the viewer.
  assert.deepEqual(visibleMarkers(doc, new Set()).map(m => m.id), [])
})

// ── history ─────────────────────────────────────────────────
test('undo / redo snapshots, no-op changes are not recorded', () => {
  const h = createDocHistory<{ n: number }>()
  h.record('same', { n: 1 }, { n: 1 })
  assert.equal(h.canUndo(), false)
  h.record('one', { n: 0 }, { n: 1 })
  h.record('two', { n: 1 }, { n: 2 })
  assert.deepEqual(h.undo(), { label: 'two', doc: { n: 1 } })
  assert.deepEqual(h.redo(), { label: 'two', doc: { n: 2 } })
  h.undo()
  h.record('three', { n: 1 }, { n: 3 })
  assert.equal(h.canRedo(), false, 'a new change clears redo')
})

// ── files ───────────────────────────────────────────────────
function glbFile(name = 'lodge.glb', version = 2, type = 'model/gltf-binary') {
  const b = new Uint8Array(64)
  b.set([0x67, 0x6c, 0x54, 0x46])
  new DataView(b.buffer).setUint32(4, version, true)
  return new File([b], name, { type })
}

test('GLB magic and file preparation', async () => {
  assert.equal(isGlbMagic(new Uint8Array([0x67, 0x6c, 0x54, 0x46])), true)
  const ok = await prepareMapFiles([glbFile()])
  assert.ok(!('error' in ok) && ok.format === 'glb')

  const renamedPng = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])], 'fake.glb', { type: '' })
  assert.match((await prepareMapFiles([renamedPng]) as any).error, /isn't a real GLB/)
  assert.match((await prepareMapFiles([glbFile('a.glb', 1)]) as any).error, /glTF 2\.0/)
  assert.match((await prepareMapFiles([new File(['x'], 'plan.png', { type: 'image/png' })]) as any).error, /Floor Plan tab/)
  assert.match((await prepareMapFiles([new File(['x'], 'lodge.usdz')]) as any).error, /USDZ/)
  assert.match((await prepareMapFiles([new File(['x'], 'lodge.fbx')]) as any).error, /Export it as \.glb/)
  assert.match((await prepareMapFiles([glbFile(), glbFile('b.glb')]) as any).error, /one model/)
  assert.match((await prepareMapFiles([glbFile('a.glb', 2, 'text/html')]) as any).error, /doesn't look like/)
  assert.match((await prepareMapFiles([new File([], 'empty.glb')]) as any).error, /empty/)
})

test('.gltf bundle: missing and unsafe references are found before upload', async () => {
  const gltf = { asset: { version: '2.0' }, buffers: [{ uri: 'scene.bin' }], images: [{ uri: 'tex/wall.jpg' }, { uri: 'https://evil.example/x.png' }, { uri: 'data:image/png;base64,AA==' }] }
  assert.deepEqual(gltfReferences(gltf), ['scene.bin', 'tex/wall.jpg', 'https://evil.example/x.png'])
  const set = await prepareMapFiles([
    new File([JSON.stringify(gltf)], 'lodge.gltf', { type: 'model/gltf+json' }),
    new File([new Uint8Array(4)], 'scene.bin', { type: 'application/octet-stream' }),
  ])
  assert.ok(!('error' in set))
  const r = await missingGltfFiles(set as any)
  assert.deepEqual(r.missing, ['tex/wall.jpg'])
  assert.deepEqual(r.unsafe, ['https://evil.example/x.png'])
  assert.match((await prepareMapFiles([new File(['{}'], 'a.gltf'), new File(['x'], 'evil.js')]) as any).error, /isn't part of a glTF/)
})

test('cleanBundlePath matches the server rule', () => {
  assert.equal(cleanBundlePath('./tex/a.png'), 'tex/a.png')
  for (const bad of ['../a.png', '/a.png', 'a/b/c.png', 'a b.png', 'x\\y.png']) assert.equal(cleanBundlePath(bad), null)
})

// ── quality ─────────────────────────────────────────────────
test('quality tiers: low devices and Save-Data get the light map', () => {
  assert.equal(pickMapQuality({ tier: 'high', devicePixelRatio: 3 }).maxPixelRatio, 2)
  assert.equal(pickMapQuality({ tier: 'high', saveData: true }).level, 'low')
  assert.equal(pickMapQuality({ tier: 'high', maxTextureSize: 2048 }).level, 'mid')
  const low = pickMapQuality({ tier: 'low', devicePixelRatio: 2 })
  assert.equal(low.shadows, false)
  assert.equal(low.maxPixelRatio, 1)
  assert.ok(pickMapQuality({ tier: 'mid', slowNetwork: true }).autoLoadBytes <= 4 * 1048576)
})
