import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { usePhotoSaves, type PhotoSave } from '../features/editor/composables/usePhotoSaves'
import { cropCorners } from '../shared/utils/viewerAdapters/photoPreview'

function later<T>() {
  let resolve!: (v: T) => void, reject!: (e: any) => void
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b })
  return { promise, resolve, reject }
}
const tick = () => new Promise(r => setTimeout(r, 0))
const image = {} as HTMLCanvasElement

function setup(canReopen = true) {
  const sent = later<{ variant: string; usage?: any }>(), ready = later<boolean>()
  const toasts: string[] = [], reopened: string[] = []
  const scope = effectScope()
  const saves = scope.run(() => usePhotoSaves({
    waitForVariant: () => ready.promise, toast: m => { toasts.push(m) },
    canReopen: () => canReopen, sceneName: () => 'Library',
  }))!
  const save: PhotoSave = { sceneId: 'a', picture: Promise.resolve({ image }), send: () => sent.promise, reopen: m => { reopened.push(m) } }
  return { saves, save, sent, ready, toasts, reopened, scope }
}

test('the edit shows before the server answers, and stays until the real photo is there', async () => {
  const t = setup()
  const run = t.saves.run(t.save)
  await tick()
  assert.equal(t.saves.previews.value.a?.image, image)
  assert.equal(t.saves.sending.value, true)
  t.sent.resolve({ variant: 'v1' })
  await tick()
  assert.equal(t.saves.sending.value, false, 'safe to leave the page')
  assert.equal(t.saves.saving.value.a, 'building')
  assert.ok(t.saves.previews.value.a)
  t.ready.resolve(true)
  assert.equal(await run, 'saved')
  assert.deepEqual([t.saves.previews.value, t.saves.saving.value], [{}, {}])
  assert.equal(t.toasts.at(-1), 'Photo updated')
})

test('a refused save takes the preview away and gives the edit back', async () => {
  const t = setup()
  const run = t.saves.run(t.save)
  await tick()
  t.sent.reject({ data: { statusMessage: 'No edits left.' } })
  assert.equal(await run, 'failed')
  assert.deepEqual([t.saves.previews.value, t.saves.saving.value], [{}, {}])
  assert.deepEqual(t.reopened, ['Your edit wasn’t saved. No edits left.'])
})

test('a refused save on a scene they have left says which photo', async () => {
  const t = setup(false)
  const run = t.saves.run(t.save)
  t.sent.reject(new Error('offline'))
  await run
  assert.deepEqual(t.reopened, [])
  assert.match(t.toasts[0]!, /Library wasn’t saved/)
})

test('a photo that never arrives is not passed off as saved', async () => {
  const t = setup()
  const run = t.saves.run(t.save)
  t.sent.resolve({ variant: 'v1' }); t.ready.resolve(false)
  assert.equal(await run, 'slow')
  assert.deepEqual(t.saves.previews.value, {})
  assert.match(t.toasts.at(-1)!, /isn’t ready yet/)
})

test('a picture that is ready too late is not shown', async () => {
  const t = setup(), picture = later<{ image: HTMLCanvasElement }>()
  const run = t.saves.run({ ...t.save, picture: picture.promise })
  t.sent.resolve({ variant: 'v1' }); t.ready.resolve(true)
  await run
  picture.resolve({ image })
  await tick()
  assert.deepEqual(t.saves.previews.value, {})
})

test('leaving the editor keeps quiet', async () => {
  const t = setup()
  const run = t.saves.run(t.save)
  t.sent.resolve({ variant: 'v1' })
  await tick()
  const before = t.toasts.length
  t.scope.stop(); t.ready.resolve(false)
  await run
  assert.equal(t.toasts.length, before)
})

test('a crop straight ahead spans its field of view; one straight up is centred there', () => {
  const [tl, tr, br, bl] = cropCorners({ yaw: 0, pitch: 0, fovDeg: 90 })
  assert.ok(Math.abs(tl!.yaw + Math.PI / 4) < 1e-9 && Math.abs(tr!.yaw - Math.PI / 4) < 1e-9)
  assert.ok(tl!.pitch > 0 && br!.pitch < 0 && Math.abs(bl!.pitch + tl!.pitch) < 1e-9)
  const up = cropCorners({ yaw: 1, pitch: Math.PI / 2, fovDeg: 60 })
  for (const c of up) assert.ok(Math.abs(c.pitch - up[0]!.pitch) < 1e-9)
})
