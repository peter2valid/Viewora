// Run with: tsx --test tests/tileLevel.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { pickTileLevel, tileLevelSizeScale } from '../shared/utils/viewerAdapters/tileLevel.ts'

// Insta360 X4 72 MP photo: medium 4096 level + full 11904 level.
const LEVELS = [4096, 11904]
// Laptop viewer 1365×665 CSS px at the default zoom (vFov 90°, hFov ≈ 128°).
const LAPTOP = { width: 1365, height: 665 }
const hFov = 2 * Math.atan(Math.tan(Math.PI / 4) * LAPTOP.width / LAPTOP.height) * 180 / Math.PI

function scaled(size: { width: number; height: number }, s: number) {
  return { width: size.width * s, height: size.height * s }
}

test('old rule kept a 1× laptop on the 4096 tiles at the default zoom', () => {
  assert.equal(pickTileLevel(LEVELS, hFov, 90, LAPTOP), 0)
})

test('desktop at 1× DPR now uses full-res tiles at the default zoom', () => {
  assert.equal(pickTileLevel(LEVELS, hFov, 90, scaled(LAPTOP, tileLevelSizeScale(1, false))), 1)
})

test('desktop at 2× DPR uses full-res tiles', () => {
  assert.equal(pickTileLevel(LEVELS, hFov, 90, scaled(LAPTOP, tileLevelSizeScale(2, false))), 1)
})

test('phones keep CSS pixels: medium at default zoom, full-res once zoomed in', () => {
  const phone = { width: 360, height: 640 }
  const phoneHFov = 2 * Math.atan(Math.tan(Math.PI / 4) * phone.width / phone.height) * 180 / Math.PI
  assert.equal(tileLevelSizeScale(3, true), 1)
  assert.equal(pickTileLevel(LEVELS, phoneHFov, 90, scaled(phone, tileLevelSizeScale(3, true))), 0)
  assert.equal(pickTileLevel(LEVELS, 15, 25, phone), 1)
})

test('an 18 MP photo (5952 px) still picks its larger level on desktop', () => {
  assert.equal(pickTileLevel([4096, 5952], hFov, 90, scaled(LAPTOP, tileLevelSizeScale(1, false))), 1)
})
