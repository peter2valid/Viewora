import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { globeLogo, globeRings, globeStrip, LOOP_DEG, poleAxis, STRIP_FRAMES, TILT_DEG } from '../shared/utils/spinGlobe'

const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps

test('pole axis: 30° above horizontal toward the upper right, north leaning toward the viewer', () => {
  const [x, y, z] = poleAxis()
  assert.ok(close(Math.atan2(y, x) * 180 / Math.PI, TILT_DEG))
  assert.ok(z > 0 && x > 0 && y > 0)
})

test('every meridian passes through both poles, at every spin angle', () => {
  const N = poleAxis()
  for (const spin of [0, 1, 2.5]) {
    const rings = globeRings(spin)
    for (const ring of rings.slice(0, 6)) {
      const hits = [1, -1].map(s => Math.min(...ring.map(p => Math.hypot(p[0] - s * N[0], p[1] - s * N[1], p[2] - s * N[2]))))
      assert.ok(hits.every(h => h < 1e-9))
    }
  }
})

test('the axis stays fixed and the near face moves toward the lower right (west to east)', () => {
  // A point on the equator facing the viewer, a moment later.
  const eq0 = globeRings(0)[8], eq1 = globeRings(0.01)[8]
  const i = eq0.reduce((best, p, k) => (p[2] > eq0[best][2] ? k : best), 0)
  const dx = eq1[i][0] - eq0[i][0], dy = eq1[i][1] - eq0[i][1]
  assert.ok(dx > 0 && dy < 0, 'moves right and down on screen')
  const N = poleAxis()
  assert.ok(close(dx * N[0] + dy * N[1] + (eq1[i][2] - eq0[i][2]) * N[2], 0, 1e-9), 'perpendicular to the axis')
})

test('frame zero matches the logo: the meridians project to the fitted ellipses', () => {
  // Fitted logo meridian l7 (BrandLoader.vue): minor/major 9.51/48.18, major axis at -68° (SVG, y down).
  const rings = globeRings(0)
  const ratios = rings.slice(0, 6).map(r => {
    const xs = r.map(p => [p[0], p[1]])
    const major = Math.max(...xs.map(([x, y]) => Math.hypot(x, y)))
    const minor = Math.min(...xs.map(([x, y]) => Math.hypot(x, y)))
    return minor / major
  }).sort((a, b) => a - b)
  // Minor radii of the logo's six meridians (l7, l4, l2, l6, l1, l3), of a 48.1 radius.
  const logo = [9.51, 10.45, 27.48, 28.12, 37.88, 38.17].map(v => v / 48.1)
  ratios.forEach((r, k) => assert.ok(Math.abs(r - logo[k]) < 0.02, `meridian ${k}: ${r.toFixed(3)} vs ${logo[k].toFixed(3)}`))
})

test('the strip and the logo in the loader are the ones this file draws', () => {
  // Out of date? npx tsx scripts/build-globe-strip.ts
  assert.equal(readFileSync(new URL('../public/globe-spin-v1.svg', import.meta.url), 'utf8'), globeStrip())
  const loader = readFileSync(new URL('../components/viewer/BrandLoader.vue', import.meta.url), 'utf8')
  assert.ok(loader.includes(globeLogo()))
  assert.ok(loader.includes(`steps(${STRIP_FRAMES})`))
  assert.ok(loader.includes(`height: ${STRIP_FRAMES * 100}%`))
})

test('one loop ends where it began: the meridians line up again after 30°', () => {
  const key = (spin: number) => globeRings(spin).slice(0, 6)
    .map(r => Math.min(...r.map(p => Math.hypot(p[0], p[1])))).sort((a, b) => a - b)
  key(0).forEach((v, i) => assert.ok(close(v, key(LOOP_DEG * Math.PI / 180)[i]!, 0.02)))
})
