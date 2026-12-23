import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fitPartRect, fitRect } from '../shared/utils/vehicleViews'

const js = readFileSync(new URL('../public/embed.js', import.meta.url), 'utf8')

test('embed.js never asks for the browser\'s full screen: its bars folding move the whole site', () => {
  assert.doesNotMatch(js, /requestFullscreen|exitFullscreen/i)
})

test('a car photo looks the same just before and just after the tour gets its full size', () => {
  const img = { w: 1920, h: 1080 }
  for (const [small, full] of [[{ w: 568, h: 355 }, { w: 1366, h: 680 }], [{ w: 340, h: 474 }, { w: 390, h: 744 }], [{ w: 900, h: 400 }, { w: 1366, h: 680 }]] as const)
    for (const fit of ['cover', 'contain'] as const) for (const bottom of [false, true]) {
      const s = Math.max(full.w / small.w, full.h / small.h) // embed.js place() at the end of the growth
      const part = { across: full.w / small.w / s, down: full.h / small.h / s }
      const r = fitPartRect(small, img, fit, part, bottom)
      const end = fitPartRect(full, img, fit, null, bottom)
      const off = { x: (full.w - small.w * s) / 2, y: (full.h - small.h * s) / 2 }
      for (const [a, b] of [[r.x * s + off.x, end.x], [r.y * s + off.y, end.y], [r.w * s, end.w], [r.h * s, end.h]]) assert.ok(Math.abs(a! - b!) < 0.01, `${a} vs ${b}`)
    }
  assert.deepEqual(fitPartRect({ w: 500, h: 300 }, img, 'cover', null), fitRect({ w: 500, h: 300 }, img, 'cover'))
})

// Until it is redrawn at a new size, the 360 canvas is stretched over the tour. Its own
// box (from the library, sized by nothing) must fill the tour, or the canvas shows at its
// size in pixels: a small picture in the corner of a white page.
test('the 360 canvas and the box around it both fill the tour', () => {
  const page = readFileSync(new URL('../pages/embed/[slug].vue', import.meta.url), 'utf8')
  assert.match(page, /:deep\(\.psv-canvas-container\) \{ width: 100%; height: 100%; \}/)
  assert.match(page, /:deep\(\.psv-canvas\) \{ width: 100% !important; height: 100% !important; object-fit: cover; \}/)
})

// The tour answers every hello with its first frame, so a hello back never ends.
test('embed.js does not greet a first frame', () => {
  const js = readFileSync(new URL('../public/embed.js', import.meta.url), 'utf8')
  const stop = js.indexOf("if (d.type === 'first-frame') { reveal(f); return; }")
  assert.ok(stop > 0 && stop < js.indexOf("type: 'hello'", js.indexOf("window.addEventListener('message'")))
})
