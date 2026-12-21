// Run with: tsx --test tests/tileLevel.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { pickTileLevel, tileLevelSizeScale, tilesInBox } from '../shared/utils/viewerAdapters/tileLevel.ts'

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

test('phones in a guided visit or spotlight count real pixels, capped at 2×', () => {
  const phone = { width: 393, height: 873 } // Redmi Note 9S, 2.75 DPR
  assert.equal(tileLevelSizeScale(2.75, true, true), 2)
  assert.equal(tileLevelSizeScale(1, true, true), 1)
  // A spotlight close-up (hFov 40°) that stayed on medium tiles now gets full-res.
  assert.equal(pickTileLevel(LEVELS, 40, 80, scaled(phone, tileLevelSizeScale(2.75, true))), 0)
  assert.equal(pickTileLevel(LEVELS, 40, 80, scaled(phone, tileLevelSizeScale(2.75, true, true))), 1)
})

test('tilesInBox: the tiles around a box, centre first, wrapping the seam', () => {
  // 24 × 12 grid (11904 px, 496 px tiles). A small box straight ahead sits on the
  // corner of columns 11-12 and rows 5-6: those four tiles.
  const ahead = tilesInBox({ yawMin: -0.1, yawMax: 0.1, pitchMin: -0.1, pitchMax: 0.1 }, 24, 12)
  assert.deepEqual(ahead.map(([c, r]) => `${c}_${r}`).sort(), ['11_5', '11_6', '12_5', '12_6'])
  // A box right of centre: its own tile comes first.
  const right = tilesInBox({ yawMin: 0.3, yawMax: 0.9, pitchMin: -0.3, pitchMax: 0.3 }, 24, 12)
  assert.deepEqual(right[0], [14, 5])
  // Across the seam (yaw ±π): columns 23 and 0.
  const seam = tilesInBox({ yawMin: Math.PI - 0.1, yawMax: -Math.PI + 0.1, pitchMin: 0, pitchMax: 0.05 }, 24, 12)
  const cols = new Set(seam.map(([c]) => c))
  assert.ok(cols.has(23) && cols.has(0), JSON.stringify(seam))
  // Capped.
  assert.equal(tilesInBox({ yawMin: -3, yawMax: 3, pitchMin: -1.5, pitchMax: 1.5 }, 24, 12, 10).length, 10)
})
