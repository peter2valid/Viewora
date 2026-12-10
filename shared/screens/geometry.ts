// Fitting a flat screen (a page element) to 4 corners traced on the panorama.
//
// The corners are 4 directions from the centre of the sphere. For any 4
// directions there is a 3×3 matrix G that takes the element's own pixel
// coordinates (u, v, 1) to points on one flat plane in the room, landing each
// element corner exactly on its traced direction. The element is then drawn
// through the camera: clip = Projection · View · [G·(u,v,1); 1], which is a
// single homography from element pixels to screen pixels. CSS matrix3d draws
// it exactly, every frame, including the camera's wide-zoom pull-back
// (wideZoom.ts) and screens that are partly behind the camera (the browser
// clips at w = 0).
//
// Pure maths; tested in tests/screenGeometry.test.ts.

export type Vec3 = [number, number, number]
/** Row-major 3×3. */
export type Mat3 = [number, number, number, number, number, number, number, number, number]
export type Spherical = { yaw: number; pitch: number }

// ── Small linear algebra ────────────────────────────────────────────────

export function mul3(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9).fill(0) as Mat3
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    r[i * 3 + j] = a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!
  }
  return r
}

export function apply3(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ]
}

export function inv3(m: Mat3): Mat3 | null {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g
  const det = a * A + b * B + c * C
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null
  const k = 1 / det
  return [
    A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
    C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
  ]
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])

/** Columns p1 p2 p3, each scaled so they add up to p4 (the projective basis). */
function basis(p1: Vec3, p2: Vec3, p3: Vec3, p4: Vec3): Mat3 | null {
  const m: Mat3 = [p1[0], p2[0], p3[0], p1[1], p2[1], p3[1], p1[2], p2[2], p3[2]]
  const inv = inv3(m)
  if (!inv) return null
  const l = apply3(inv, p4)
  return [m[0] * l[0], m[1] * l[1], m[2] * l[2], m[3] * l[0], m[4] * l[1], m[5] * l[2], m[6] * l[0], m[7] * l[1], m[8] * l[2]]
}

// ── Directions ──────────────────────────────────────────────────────────

/**
 * A direction for yaw/pitch (radians) in a right-handed frame: x right at
 * yaw 90°, y up, z ahead at yaw 0. Only used for ordering and proportions,
 * where any consistent frame gives the same answer.
 */
export function dirOf(p: Spherical): Vec3 {
  const c = Math.cos(p.pitch)
  return [c * Math.sin(p.yaw), Math.sin(p.pitch), c * Math.cos(p.yaw)]
}

/**
 * The 4 corners as top-left, top-right, bottom-right, bottom-left, whatever
 * order they were clicked in. Null when they don't make a proper 4-sided
 * shape: a crossed or dented outline, or wider than half the sphere.
 */
export function orderCorners(points: Spherical[]): Spherical[] | null {
  if (points.length !== 4) return null
  const dirs = points.map(dirOf)
  const sum: Vec3 = [0, 0, 0]
  for (const d of dirs) { sum[0] += d[0]; sum[1] += d[1]; sum[2] += d[2] }
  const n = len(sum)
  if (n < 1e-6) return null
  const c: Vec3 = [sum[0] / n, sum[1] / n, sum[2] / n]
  // Tangent frame at the centre: right (yaw grows) and up (pitch grows).
  const cy = Math.atan2(c[0], c[2]), cp = Math.asin(Math.max(-1, Math.min(1, c[1])))
  const right: Vec3 = [Math.cos(cy), 0, -Math.sin(cy)]
  const up: Vec3 = [-Math.sin(cp) * Math.sin(cy), Math.cos(cp), -Math.sin(cp) * Math.cos(cy)]
  // Gnomonic projection keeps straight lines straight, so convexity is exact.
  const flat: Array<{ x: number; y: number; i: number }> = []
  for (let i = 0; i < 4; i++) {
    const d = dirs[i]!
    const k = dot(d, c)
    if (k < 0.26) return null // more than ~75° from the middle: not a screen
    flat.push({ x: dot(d, right) / k, y: dot(d, up) / k, i })
  }
  const mx = flat.reduce((s, p) => s + p.x, 0) / 4, my = flat.reduce((s, p) => s + p.y, 0) / 4
  // Clockwise on screen (x right, y up) = decreasing angle.
  flat.sort((a, b) => Math.atan2(b.y - my, b.x - mx) - Math.atan2(a.y - my, a.x - mx))
  // Convex: every turn the same way.
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = flat[i]!, b = flat[(i + 1) % 4]!, q = flat[(i + 2) % 4]!
    const cross = (b.x - a.x) * (q.y - b.y) - (b.y - a.y) * (q.x - b.x)
    if (Math.abs(cross) < 1e-9) return null
    const s = Math.sign(cross)
    if (sign && s !== sign) return null
    sign = s
  }
  // Start at the top-left: the most up-and-left corner.
  let start = 0
  for (let i = 1; i < 4; i++) if (flat[i]!.y - flat[i]!.x > flat[start]!.y - flat[start]!.x) start = i
  const out: Spherical[] = []
  for (let k = 0; k < 4; k++) out.push(points[flat[(start + k) % 4]!.i]!)
  return out
}

// ── The surface ─────────────────────────────────────────────────────────

/** Element corners TL, TR, BR, BL in pixels (u right, v down). */
const unitCorners: Vec3[] = [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]

/**
 * G for a unit element: (u, v, 1) in [0,1]² → a point on the screen's plane.
 * dirs are TL, TR, BR, BL. Null for a crossed or degenerate outline.
 */
export function unitSurface(dirs: Vec3[]): Mat3 | null {
  if (dirs.length !== 4) return null
  const A = basis(dirs[0]!, dirs[1]!, dirs[2]!, dirs[3]!)
  const B = basis(unitCorners[0]!, unitCorners[1]!, unitCorners[2]!, unitCorners[3]!)
  const Binv = B && inv3(B)
  if (!A || !Binv) return null
  let G = mul3(A, Binv)
  // Every corner must land in front of the centre, along its own direction.
  const signs = unitCorners.map((c, i) => Math.sign(dot(apply3(G, c), dirs[i]!)))
  if (signs.some(s => s === 0) || signs.some(s => s !== signs[0])) return null
  if (signs[0]! < 0) G = G.map(x => -x) as Mat3
  return G
}

/** Width ÷ height of the real-world screen the corners outline. */
export function surfaceAspect(G: Mat3): number {
  const w = len([G[0], G[3], G[6]]), h = len([G[1], G[4], G[7]])
  return h > 0 ? w / h : 1
}

/** Element size in CSS px: its longer side `long`, the shorter one by the screen's own shape. */
export function elementSize(aspect: number, long = 1000): { w: number; h: number } {
  const a = Math.max(0.2, Math.min(5, Number.isFinite(aspect) ? aspect : 1))
  return a >= 1 ? { w: long, h: Math.round(long / a) } : { w: Math.round(long * a), h: long }
}

/**
 * G for an element of w×h px, scaled so its centre sits on the sphere
 * (radius `r`), where the panorama is drawn.
 */
export function pixelSurface(unit: Mat3, w: number, h: number, r: number): Mat3 {
  const G = mul3(unit, [1 / w, 0, 0, 0, 1 / h, 0, 0, 0, 1])
  const centre = apply3(G, [w / 2, h / 2, 1])
  const k = r / (len(centre) || 1)
  return G.map(x => x * k) as Mat3
}

// ── Through the camera ──────────────────────────────────────────────────

export interface Placement {
  /** The CSS transform, or '' when the screen is wholly behind the camera. */
  transform: string
  /** Screen-pixel box of the corners in front of the camera (null if none). */
  box: { left: number; top: number; right: number; bottom: number } | null
  /** All four corners are in front of the camera. */
  allInFront: boolean
  /** Where an element pixel lands on the page (null behind the camera). */
  project?: (u: number, v: number) => [number, number] | null
}

/**
 * camera: Projection · View as a column-major 4×4 (three.js `elements`).
 * G: pixelSurface(). view: the viewer's size in px.
 */
export function place(camera: ArrayLike<number>, G: Mat3, w: number, h: number, viewW: number, viewH: number): Placement {
  const q = (r: number, c: number) => camera[c * 4 + r]!
  // [X; 1] = G4 · (u, v, 1) with G4 = [G; 0 0 1]: rows x, y, w of the clip coordinates.
  const row = (r: number): Vec3 => [
    q(r, 0) * G[0] + q(r, 1) * G[3] + q(r, 2) * G[6],
    q(r, 0) * G[1] + q(r, 1) * G[4] + q(r, 2) * G[7],
    q(r, 0) * G[2] + q(r, 1) * G[5] + q(r, 2) * G[8] + q(r, 3),
  ]
  const cx = row(0), cy = row(1), cw = row(3)
  // Clip → pixels: x' = (x + w)·W/2, y' = (w − y)·H/2.
  const hx: Vec3 = [(cx[0] + cw[0]) * viewW / 2, (cx[1] + cw[1]) * viewW / 2, (cx[2] + cw[2]) * viewW / 2]
  const hy: Vec3 = [(cw[0] - cy[0]) * viewH / 2, (cw[1] - cy[1]) * viewH / 2, (cw[2] - cy[2]) * viewH / 2]
  const corners: Vec3[] = [[0, 0, 1], [w, 0, 1], [w, h, 1], [0, h, 1]]
  const ws = corners.map(c => dot(cw, c))
  if (ws.every(x => x <= 0)) return { transform: '', box: null, allInFront: false }
  // A positive scale keeps the w signs (which side of the camera) and the numbers tidy.
  const k = 1 / (Math.abs(dot(cw, [w / 2, h / 2, 1])) || Math.max(...ws.map(Math.abs)) || 1)
  const m = [
    hx[0] * k, hy[0] * k, 0, cw[0] * k,
    hx[1] * k, hy[1] * k, 0, cw[1] * k,
    0, 0, 1, 0,
    hx[2] * k, hy[2] * k, 0, cw[2] * k,
  ]
  let box: Placement['box'] = null
  corners.forEach((c, i) => {
    if (ws[i]! <= 0) return
    const x = dot(hx, c) / ws[i]!, y = dot(hy, c) / ws[i]!
    if (!box) box = { left: x, top: y, right: x, bottom: y }
    else { box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y) }
  })
  return {
    transform: `matrix3d(${m.map(n => (Math.abs(n) < 1e-12 ? 0 : +n.toPrecision(10))).join(',')})`,
    box,
    allInFront: ws.every(x => x > 0),
    project: (u, v) => {
      const c: Vec3 = [u, v, 1]
      const wv = dot(cw, c)
      return wv > 1e-9 ? [dot(hx, c) / wv, dot(hy, c) / wv] : null
    },
  }
}

/** On screen at all (with a margin), given a placement. */
export function onScreen(p: Placement, viewW: number, viewH: number, margin = 40): boolean {
  if (!p.transform) return false
  if (!p.allInFront) return true // straddles the camera: some of it is in view
  const b = p.box!
  return b.right > -margin && b.left < viewW + margin && b.bottom > -margin && b.top < viewH + margin
}
