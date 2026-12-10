import test from 'node:test'
import assert from 'node:assert/strict'
import { frameToYawPitch, stripShiftPct, yawToU } from '../shared/utils/wholePhoto'

const close = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps

test('the middle of the frame is where the owner was facing', () => {
  for (const facing of [0, 1.2, -2.5, Math.PI - 0.01]) {
    const p = frameToYawPitch(500, 250, 1000, 500, facing)
    assert.ok(close(p.yaw, facing, 1e-6), `facing ${facing} → ${p.yaw}`)
    assert.ok(close(p.pitch, 0))
  }
})

test('left and right edges are half a turn away; top and bottom are straight up and down', () => {
  const left = frameToYawPitch(0, 0, 1000, 500, 0), right = frameToYawPitch(999.999, 500, 1000, 500, 0)
  assert.ok(close(Math.abs(left.yaw), Math.PI, 1e-6) && close(Math.abs(right.yaw), Math.PI, 1e-4))
  assert.ok(close(left.pitch, Math.PI / 2) && close(right.pitch, -Math.PI / 2))
})

test('a quarter of the frame to the right is a quarter turn to the right, across the seam too', () => {
  const p = frameToYawPitch(750, 250, 1000, 500, 3)       // facing near the back seam
  let expected = 3 + Math.PI / 2
  if (expected > Math.PI) expected -= 2 * Math.PI
  assert.ok(close(p.yaw, expected, 1e-6))
})

test('the strip shift puts the facing column in the middle of the frame', () => {
  // strip = 3 copies (300%); a column at u in the middle copy sits at (1 + u) / 3 of the strip
  for (const facing of [0, 1, -3]) {
    const shift = stripShiftPct(facing) / 100            // fraction of strip width
    const columnInFrame = ((1 + yawToU(facing)) / 3 + shift) * 3   // in frame widths
    assert.ok(close(columnInFrame, 0.5, 1e-9), `facing ${facing} → ${columnInFrame}`)
  }
})
