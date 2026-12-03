import test from 'node:test'
import assert from 'node:assert/strict'
import { sceneNameFromFile } from '../shared/utils/sceneName'

test('camera words, dates and sort numbers are dropped', () => {
  assert.equal(sceneNameFromFile('03_Interior_equirectangular.jpg', 3), 'Interior')
  assert.equal(sceneNameFromFile('04 Interior Top Down equirectangular.jpg', 4), 'Interior Top Down')
  assert.equal(sceneNameFromFile('IMG_20240101_123456.jpg', 2), 'Scene 2')
  assert.equal(sceneNameFromFile('PXL_20250312_0001_PANO.jpg', 5), 'Scene 5')
  assert.equal(sceneNameFromFile('living-room.jpg', 1), 'Living room')
})

test('real names stay, Kiswahili and numbers in names too', () => {
  assert.equal(sceneNameFromFile('Lift Lobby & Staircase.jpg', 1), 'Lift Lobby & Staircase')
  assert.equal(sceneNameFromFile('chumba_cha_kulala.jpg', 1), 'Chumba cha kulala')
  assert.equal(sceneNameFromFile('Bedroom 2.jpg', 1), 'Bedroom 2')
  assert.equal(sceneNameFromFile('2 Bedroom.jpg', 1), 'Bedroom')
})

test('random camera names and empty names fall back to Scene N', () => {
  assert.equal(sceneNameFromFile('dsgxkp_xkxjdfyfw.jpg', 2), 'Scene 2')
  assert.equal(sceneNameFromFile('.jpg', 7), 'Scene 7')
  assert.equal(sceneNameFromFile('0042.jpg', 3), 'Scene 3')
  assert.equal(sceneNameFromFile('x'.repeat(100) + 'a'.repeat(100) + '.jpg', 1).length, 64)
})
