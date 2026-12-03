import test from 'node:test'
import assert from 'node:assert/strict'
import { attachSceneLimit, clampToLimit, insideLimit, normalizeLimit, sceneLimitOf, yawWidth } from '../shared/focus/sceneLimits'

const R = Math.PI / 180
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e

test('yaw width goes left to right, across ±180° too', () => {
  assert.ok(near(yawWidth([-60 * R, 60 * R]), 120 * R))
  assert.ok(near(yawWidth([150 * R, -150 * R]), 60 * R))
  assert.ok(near(yawWidth([60 * R, -60 * R]), 240 * R))
})

test('normalize drops junk and too-small ranges', () => {
  assert.equal(normalizeLimit(null), null)
  assert.equal(normalizeLimit({ yaw: [0, 5 * R] }), null)
  assert.equal(normalizeLimit({ pitch: [0, 5 * R] }), null)
  assert.equal(normalizeLimit({ yaw: ['a', 1] }), null)
  assert.deepEqual(normalizeLimit({ pitch: [-2, 2] })!.pitch, [-Math.PI / 2, Math.PI / 2])
  assert.equal(sceneLimitOf({ scene_limits: { s1: { yaw: [-1, 1] } } }, 's1')!.yaw![1], 1)
  assert.equal(sceneLimitOf({}, 's1'), null)
})

test('the view is kept inside; a free axis stays free', () => {
  const l = { yaw: [-60 * R, 60 * R] as [number, number] }
  const h = 60 * R, v = 40 * R
  const c = clampToLimit({ yaw: 90 * R, pitch: 0.3 }, l, h, v)
  assert.ok(near(c.yaw, 30 * R))      // right view edge on the limit
  assert.equal(c.pitch, 0.3)           // pitch not limited
  const seam = { yaw: [150 * R, -150 * R] as [number, number] }  // 60° behind
  const s = clampToLimit({ yaw: 0, pitch: 0 }, seam, 30 * R, v)
  assert.ok(Math.abs(Math.abs(s.yaw) - Math.PI) <= 15 * R + 1e-6)
  const p = clampToLimit({ yaw: 0, pitch: 80 * R }, { pitch: [-30 * R, 30 * R] }, h, v)
  assert.ok(near(p.pitch, 10 * R))
})

test('inside: start views and highlights', () => {
  const l = { yaw: [150 * R, -150 * R] as [number, number], pitch: [-20 * R, 20 * R] as [number, number] }
  assert.equal(insideLimit({ yaw: Math.PI, pitch: 0 }, l), true)
  assert.equal(insideLimit({ yaw: 0, pitch: 0 }, l), false)
  assert.equal(insideLimit({ yaw: Math.PI, pitch: 40 * R }, l), false)
})

test('attach clamps the visitor, not while paused, and detaches', () => {
  const ev: Record<string, Function[]> = {}
  let pos = { yaw: 90 * R, pitch: 0 }
  let paused = true
  const viewer = {
    addEventListener: (n: string, f: Function) => { (ev[n] ||= []).push(f) },
    removeEventListener: (n: string, f: Function) => { ev[n] = (ev[n] || []).filter(g => g !== f) },
    getPosition: () => pos,
    getZoomLevel: () => 50,
    dataHelper: { zoomLevelToFov: () => 40, vFovToHFov: () => 60 },
    dynamics: { position: { setValue: (p: any) => { pos = p } } },
  }
  const detach = attachSceneLimit(viewer, { yaw: [-60 * R, 60 * R] }, () => paused)
  assert.ok(near(pos.yaw, 90 * R))     // paused: left alone
  paused = false
  ev['position-updated']!.forEach(f => f())
  assert.ok(near(pos.yaw, 30 * R))
  detach()
  assert.equal(ev['position-updated']!.length, 0)
})
