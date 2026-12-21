// ── Config ───────────────────────────────────────────────────────────────────
/** One full turn, in seconds. Constant speed, west to east. */
export const SPIN_SECONDS = 24
/** Glow and core colours of the lines (electric cyan, near-white core). */
export const GLOW_COLOR = '#2fd8ff'
export const CORE_COLOR = '#b5f3ff'
/** Bloom: strength of the soft halo drawn under each line (0 = none). */
export const GLOW_STRENGTH = 0.13
/** The pole axis, lower-left node → upper-right node: degrees above horizontal, as drawn in the logo. */
export const TILT_DEG = 30
/** How far the north (upper-right) pole leans toward the viewer, as drawn (fitted: 35.6°). */
export const POLE_LEAN_DEG = 35.6
/** prefers-reduced-motion: 0 pauses on the static logo; e.g. 0.1 = 10× slower. */
export const REDUCED_MOTION_SPEED = 0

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
 * Canvas 2D, additive: no second WebGL context next to the tour's viewer, and
 * ~20 stroke calls a frame.
 */

type V3 = [number, number, number]

const DEG = Math.PI / 180
const TAU = Math.PI * 2
const MERIDIAN_OFFSET = 15.9 * DEG
const LATITUDES = [-60, -30, 0, 30, 60]
const SEGMENTS = 96
/** Depth bands for the far-side fade (one path per band). */
const BANDS = 8
/** Line brightness on the far side of the sphere (front = 1). */
const BACK_ALPHA = 0.16
/** Canvas size relative to the globe, room for the orbit ring and particles. */
export const CANVAS_SCALE = 1.7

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

/** Small deterministic random, so every load draws the same particles. */
function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
}

interface Particle { a: V3; b: V3; r: number; speed: number; phase: number; size: number; twinkle: number }

function makeParticles(f: ReturnType<typeof frame>, count: number): Particle[] {
  const rand = rng(7)
  const out: Particle[] = []
  for (let i = 0; i < count; i++) {
    // Orbits near the orbital plane (±25°), drifting the same way the globe turns.
    const tiltAxis = norm(add(f.front, f.side, rand() * 2 - 1))
    const tip = (rand() * 2 - 1) * 25 * DEG
    const n = norm(add(f.N, cross(tiltAxis, f.N), Math.tan(tip)))
    const a = norm(cross(n, tiltAxis))
    const b = cross(n, a)
    out.push({ a, b, r: 1.14 + rand() * 0.34, speed: (0.35 + rand() * 0.6) * (TAU / SPIN_SECONDS), phase: rand() * TAU, size: 0.55 + rand() * 0.6, twinkle: rand() * TAU })
  }
  return out
}

export interface SpinGlobe {
  /** Draw the frame for `seconds` since the loader first appeared. */
  draw(seconds: number): void
  /** Canvas pixel size changed (CSS px × device pixel ratio). */
  resize(): void
}

export function createSpinGlobe(canvas: HTMLCanvasElement, opts: { motion: number } = { motion: 1 }): SpinGlobe | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const N = poleAxis()
  const f = frame(N)
  const particles = makeParticles(f, 10)
  // The orbital plane: a faint ring around the equator, further out.
  const orbit: V3[] = []
  for (let i = 0; i <= SEGMENTS; i++) orbit.push(onSphere(f, 0, (i / SEGMENTS) * TAU).map(v => v * 1.42) as V3)
  // Light trails: which ring, how fast along it (turns per second), start.
  const trails = [
    { ring: 8, speed: 0.11, phase: 0.0 },  // equator
    { ring: 2, speed: 0.08, phase: 0.45 }, // a meridian
    { ring: 9, speed: -0.13, phase: 0.7 }, // 30° north
  ]

  let W = 0, H = 0, cx = 0, cy = 0, R = 0, px = 1
  const resize = () => {
    const rect = canvas.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    W = Math.max(1, Math.round(rect.width * dpr))
    H = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== W) canvas.width = W
    if (canvas.height !== H) canvas.height = H
    cx = W / 2; cy = H / 2
    // The logo's outline is 48 of its 100-unit box; the canvas is CANVAS_SCALE boxes wide.
    R = (Math.min(W, H) / CANVAS_SCALE) * 0.48
    px = dpr
  }
  resize()

  const depthAlpha = (z: number) => {
    const t = Math.min(1, Math.max(0, (z + 0.35) / 0.7))
    return BACK_ALPHA + (1 - BACK_ALPHA) * t * t * (3 - 2 * t)
  }
  const X = (p: V3) => cx + p[0] * R
  const Y = (p: V3) => cy - p[1] * R

  /** Strokes polylines with the far side faded: a wide soft pass (bloom), then the thin core. */
  const strokeFaded = (lines: V3[][], width: number, gain: number) => {
    const paths: Path2D[] = Array.from({ length: BANDS }, () => new Path2D())
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const p = line[i - 1], q = line[i]
        const z = (p[2] + q[2]) / 2
        const band = Math.min(BANDS - 1, Math.max(0, Math.floor(((z + 1) / 2) * BANDS)))
        paths[band].moveTo(X(p), Y(p))
        paths[band].lineTo(X(q), Y(q))
      }
    }
    for (let b = 0; b < BANDS; b++) {
      const a = depthAlpha(((b + 0.5) / BANDS) * 2 - 1) * gain
      ctx.strokeStyle = GLOW_COLOR
      ctx.globalAlpha = a * GLOW_STRENGTH
      ctx.lineWidth = width * 3.5
      ctx.stroke(paths[b])
      ctx.strokeStyle = CORE_COLOR
      ctx.globalAlpha = a
      ctx.lineWidth = width
      ctx.stroke(paths[b])
    }
  }

  const glowDot = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, CORE_COLOR)
    g.addColorStop(0.25, GLOW_COLOR)
    g.addColorStop(1, 'rgba(47, 216, 255, 0)')
    ctx.globalAlpha = a
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill()
  }

  const draw = (seconds: number) => {
    const t = seconds * opts.motion
    const spin = ((t / SPIN_SECONDS) % 1) * TAU
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, W, H)
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    // Thin and crisp: ~1.5% of the globe's width, never under one CSS pixel.
    const lw = Math.max(px, R * 2 * 0.015)

    // Orbital plane, very faint.
    strokeFaded([orbit], lw * 0.6, 0.16)

    // The globe.
    const rings = globeRings(spin, N)
    strokeFaded(rings, lw, 0.9)

    // The outline is the sphere's silhouette: it never moves.
    ctx.strokeStyle = GLOW_COLOR
    ctx.globalAlpha = GLOW_STRENGTH
    ctx.lineWidth = lw * 3.5
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke()
    ctx.strokeStyle = CORE_COLOR
    ctx.globalAlpha = 0.95
    ctx.lineWidth = lw
    ctx.stroke()

    // Light trails travelling along a few rings (in the turning globe's frame).
    for (const tr of trails) {
      const ring = rings[tr.ring]
      const n = ring.length - 1
      const head = ((((t * tr.speed + tr.phase) % 1) + 1) % 1) * n
      const len = Math.round(n * 0.16)
      const dir = tr.speed < 0 ? -1 : 1
      for (let k = 0; k < len; k++) {
        const i0 = Math.floor(head - dir * k + n * 2) % n
        const i1 = (i0 + dir + n) % n
        const p = ring[i0], q = ring[i1]
        const fade = 1 - k / len
        const a = depthAlpha((p[2] + q[2]) / 2) * fade * fade
        ctx.strokeStyle = GLOW_COLOR
        ctx.globalAlpha = a * 0.5
        ctx.lineWidth = lw * 3
        ctx.beginPath(); ctx.moveTo(X(p), Y(p)); ctx.lineTo(X(q), Y(q)); ctx.stroke()
        ctx.strokeStyle = CORE_COLOR
        ctx.globalAlpha = a
        ctx.lineWidth = lw * 1.2
        ctx.stroke()
      }
    }

    // The poles: soft, pulsing glow (the far pole dimmer).
    const pulse = 0.5 + 0.5 * Math.sin((t / 2.6) * TAU)
    for (const s of [1, -1]) {
      const p: V3 = [N[0] * s, N[1] * s, N[2] * s]
      const a = depthAlpha(p[2])
      glowDot(X(p), Y(p), R * (0.2 + 0.06 * pulse), a * (0.45 + 0.3 * pulse))
    }

    // Data-dots drifting near the sphere.
    ctx.fillStyle = CORE_COLOR
    for (const d of particles) {
      const ang = d.phase + t * d.speed
      const p: V3 = add(d.a.map(v => v * Math.cos(ang) * d.r) as V3, d.b, Math.sin(ang) * d.r)
      // Behind the globe: dimmed, as if seen through it.
      const hidden = p[2] < 0 && Math.hypot(p[0], p[1]) < 1
      const tw = 0.55 + 0.45 * Math.sin(t * 1.7 + d.twinkle)
      ctx.globalAlpha = (hidden ? 0.18 : 0.75) * tw * depthAlpha(p[2] / d.r)
      ctx.beginPath(); ctx.arc(X(p), Y(p), d.size * px, 0, TAU); ctx.fill()
    }
    ctx.globalAlpha = 1
  }

  return { draw, resize }
}
