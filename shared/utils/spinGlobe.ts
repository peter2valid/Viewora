// ── Config ───────────────────────────────────────────────────────────────────
/** One full turn, in seconds. Constant speed, west to east. */
export const SPIN_SECONDS = 24
/** Line colour: the logo's own white. */
export const LINE_COLOR = '#ffffff'
/** The pole axis, lower-left node → upper-right node: degrees above horizontal, as drawn in the logo. */
export const TILT_DEG = 30
/** How far the north (upper-right) pole leans toward the viewer, as drawn (fitted: 35.6°). */
export const POLE_LEAN_DEG = 35.6
/** The meridians are 30° apart, so the picture repeats after a twelfth of a turn: that is one loop of the strip. */
export const LOOP_DEG = 30
/** Pictures in one loop (2 s): each moves the lines under a quarter of a pixel at the loader's size. */
export const STRIP_FRAMES = 60

/*
 * Viewora's globe as a real 3D sphere, spinning like the Earth.
 *
 * The logo (public/globe-icon.png; the curves fitted in BrandLoader.vue) is an
 * orthographic drawing of a globe: an outline, six meridians 30° apart (at
 * longitude 15.9° + 30°·k), the equator and the ±30° and ±60° latitudes. The
 * fit puts all six meridians through the two dense nodes within 0.6°, so
 * those nodes are the poles: the axis runs 30° above horizontal toward the
 * upper right, leaning 35.6° toward the viewer. Projected the same way at
 * angle 0, this draws exactly the static logo.
 *
 * The sphere turns about that fixed axis, counterclockwise seen from above the
 * north (upper-right) pole, so the near face sweeps toward the lower right.
 * Plain white, like the logo.
 *
 * Nothing here runs on a tour page. scripts/build-globe-strip.ts draws one loop
 * into public/globe-spin-v1.svg, and BrandLoader.vue slides that strip with a CSS
 * animation, which the browser runs apart from the page's scripts. Drawn live on
 * a canvas, the globe froze every time the tour starting up kept the page busy
 * (0.1-0.3 s at a time on a laptop, up to 1 s on a slow phone).
 */

type V3 = [number, number, number]

const DEG = Math.PI / 180
const TAU = Math.PI * 2
const MERIDIAN_OFFSET = 15.9 * DEG
const LATITUDES = [-60, -30, 0, 30, 60]
const SEGMENTS = 96
/** Line brightness on the far side of the sphere (front = 1). */
const BACK_ALPHA = 0.16

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

/** Screen x right, y up, z toward the viewer; unit sphere. */
export function poleAxis(tiltDeg = TILT_DEG, leanDeg = POLE_LEAN_DEG): V3 {
  const t = tiltDeg * DEG, l = leanDeg * DEG
  return [Math.cos(t) * Math.cos(l), Math.sin(t) * Math.cos(l), Math.sin(l)]
}

/** The frame the globe's lines are built in: north pole, and the meridian facing the viewer. */
function frame(N: V3) {
  const z: V3 = [0, 0, 1]
  const front = norm(add(z, N, -dot(z, N)))
  const side = cross(N, front) // a front point turning about N moves this way
  return { N, front, side }
}

/** A point at latitude/longitude (radians), longitude measured from the front meridian toward `side`. */
function onSphere(f: ReturnType<typeof frame>, lat: number, lon: number): V3 {
  const c = Math.cos(lat)
  return [
    f.N[0] * Math.sin(lat) + c * (f.front[0] * Math.cos(lon) + f.side[0] * Math.sin(lon)),
    f.N[1] * Math.sin(lat) + c * (f.front[1] * Math.cos(lon) + f.side[1] * Math.sin(lon)),
    f.N[2] * Math.sin(lat) + c * (f.front[2] * Math.cos(lon) + f.side[2] * Math.sin(lon)),
  ]
}

/** The globe's rings at spin angle `spin` (radians): arrays of 3D points, closed. */
export function globeRings(spin: number, N: V3 = poleAxis()): V3[][] {
  const f = frame(N)
  const rings: V3[][] = []
  for (let k = 0; k < 6; k++) {
    const lon = MERIDIAN_OFFSET + k * 30 * DEG + spin
    const ring: V3[] = []
    for (let i = 0; i <= SEGMENTS; i++) ring.push(onSphere(f, (i / SEGMENTS) * TAU, lon))
    rings.push(ring)
  }
  for (const latDeg of LATITUDES) {
    const ring: V3[] = []
    for (let i = 0; i <= SEGMENTS; i++) ring.push(onSphere(f, latDeg * DEG, (i / SEGMENTS) * TAU + spin))
    rings.push(ring)
  }
  return rings
}

/** Line brightness by depth: far side to near side, with a soft change at the edge of the sphere. */
const DEPTHS = [
  { below: -0.3, alpha: BACK_ALPHA },
  { below: -0.1, alpha: 0.27 },
  { below: 0.1, alpha: 0.58 },
  { below: 0.3, alpha: 0.89 },
  { below: Infinity, alpha: 1 },
]
const depthBand = (z: number) => DEPTHS.findIndex(d => z < d.below)

/** One ring as SVG path pieces, by depth band. The globe's box is 1000 wide; `top` moves it down. */
function ringPaths(ring: V3[], top: number, out: string[]): void {
  const n = ring.length - 1
  const at = (i: number): [number, number] => {
    const p = ring[i % n]!
    return [Math.round((50 + p[0] * 48) * 10), Math.round((50 - p[1] * 48) * 10 + top)]
  }
  const bandAt = (i: number) => depthBand((ring[i % n]![2] + ring[(i + 1) % n]![2]) / 2)
  // Start where the brightness changes, so no piece is cut in two.
  let start = 0
  while (start < n && bandAt(start) === bandAt(start + n - 1)) start++
  for (let i = 0; i < n;) {
    const band = bandAt(start + i)
    let j = i
    while (j < n && bandAt(start + j) === band) j++
    let from = at(start + i)
    let d = `M${from}l`
    for (let k = i; k < j;) {
      k = Math.min(k + STEP, j)
      const to = at(start + k)
      const dx = to[0] - from[0], dy = to[1] - from[1]
      d += `${d.endsWith('l') || dx < 0 ? '' : ' '}${dx}${dy < 0 ? '' : ' '}${dy}`
      from = to
    }
    out[band] += d
    i = j
  }
}
const STEP = 3

const drawn = (bands: string[]) => bands.map((d, i) => (d ? `<path${DEPTHS[i]!.alpha < 1 ? ` opacity="${DEPTHS[i]!.alpha}"` : ''} d="${d}"/>` : '')).join('')
const noBands = () => DEPTHS.map(() => '')
/** What stays put while the globe turns: the outline and the latitudes. */
function stillLines(): string {
  const bands = noBands()
  for (const ring of globeRings(0).slice(6)) ringPaths(ring, 0, bands)
  return `<circle cx="500" cy="500" r="480"/>${drawn(bands)}`
}

/** The lines of the first picture (the logo's pose), for the copy drawn into BrandLoader.vue. */
export function globeLogo(): string {
  const bands = noBands()
  for (const ring of globeRings(0).slice(0, 6)) ringPaths(ring, 0, bands)
  return stillLines() + drawn(bands)
}

/** One loop, STRIP_FRAMES pictures one under the other, as an SVG file. */
export function globeStrip(): string {
  const bands = noBands()
  let still = ''
  for (let i = 0; i < STRIP_FRAMES; i++) {
    for (const ring of globeRings((i / STRIP_FRAMES) * LOOP_DEG * DEG).slice(0, 6)) ringPaths(ring, i * 1000, bands)
    still += `<use href="#s" y="${i * 1000}"/>`
  }
  const h = STRIP_FRAMES * 1000
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="${h / 10}" viewBox="0 0 1000 ${h}" fill="none" stroke="${LINE_COLOR}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"><defs><g id="s">${stillLines()}</g></defs>${still}${drawn(bands)}</svg>\n`
}
