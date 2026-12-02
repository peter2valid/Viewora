// Phones, a spotlight wider than the view: the whole object as one flat
// picture, seen through a normal (rectilinear) camera like a laptop's wide
// view, so straight edges stay straight. Drawn on the phone from the scene's
// base photo (already loaded for the viewer, CORS-enabled for WebGL), in
// small slices between frames so the panel's animation keeps its pace.
//
// Angles are radians in PSV's convention: yaw 0 = centre of the photo,
// direction (cos p · sin y, sin p, cos p · cos y).

export interface OverviewFrame {
  /** Where the camera looks. */
  yaw: number
  pitch: number
  /** tan of the half field of view, across and up. */
  tx: number
  ty: number
  /** Width / height of the picture (tx / ty). */
  aspect: number
}

type V3 = [number, number, number]

const dir = (yaw: number, pitch: number): V3 => [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** Camera axes: forward, right (yaw grows to the right), up. */
function basis(yaw: number, pitch: number): { f: V3; r: V3; u: V3 } {
  const f = dir(yaw, pitch)
  const r: V3 = [Math.cos(yaw), 0, -Math.sin(yaw)]
  const u: V3 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]]
  return { f, r, u }
}

/** Widest it goes across (130°): past that a flat picture stretches too much at the sides. */
const MAX_TX = Math.tan((65 * Math.PI) / 180)
/** Picture shape limits (width / height): a strip, never a square or a sliver. */
export const MIN_ASPECT = 2.2
export const MAX_ASPECT = 4

/** The camera that shows the whole outline, with a little room round it. */
export function overviewFrame(polygon: Array<[number, number]>, centreYaw: number): OverviewFrame | null {
  if (polygon.length < 3) return null
  let yMin = 0, yMax = 0, pMin = Infinity, pMax = -Infinity
  for (const [yaw, pitch] of polygon) {
    const dy = wrap(yaw - centreYaw)
    yMin = Math.min(yMin, dy); yMax = Math.max(yMax, dy)
    pMin = Math.min(pMin, pitch); pMax = Math.max(pMax, pitch)
  }
  const yaw = wrap(centreYaw + (yMin + yMax) / 2)
  const pitch = (pMin + pMax) / 2
  const { f, r, u } = basis(yaw, pitch)
  let ax = 0, ay = 0
  for (const [py, pp] of polygon) {
    const v = dir(py, pp)
    const z = dot(v, f)
    if (z <= 0.05) { ax = Infinity; continue }
    ax = Math.max(ax, Math.abs(dot(v, r) / z))
    ay = Math.max(ay, Math.abs(dot(v, u) / z))
  }
  let tx = Math.min(MAX_TX, ax * 1.1)
  let ty = Math.max(ay * 1.25, 0.05)
  if (tx / ty > MAX_ASPECT) ty = tx / MAX_ASPECT
  if (tx / ty < MIN_ASPECT) tx = ty * MIN_ASPECT
  return { yaw, pitch, tx, ty, aspect: tx / ty }
}

/** A sphere point → picture coordinates (0..W, 0..H), or null behind the camera. */
export function projectTo(frame: OverviewFrame, W: number, H: number) {
  const { f, r, u } = basis(frame.yaw, frame.pitch)
  return (yaw: number, pitch: number): { x: number; y: number } | null => {
    const v = dir(yaw, pitch)
    const z = dot(v, f)
    if (z <= 0.01) return null
    return { x: ((dot(v, r) / z / frame.tx + 1) / 2) * W, y: ((1 - dot(v, u) / z / frame.ty) / 2) * H }
  }
}

/** Picture coordinates → the sphere point seen there. */
export function unprojectFrom(frame: OverviewFrame, W: number, H: number) {
  const { f, r, u } = basis(frame.yaw, frame.pitch)
  return (x: number, y: number): { yaw: number; pitch: number } => {
    const a = ((2 * x) / W - 1) * frame.tx
    const b = (1 - (2 * y) / H) * frame.ty
    const v0 = f[0] + a * r[0] + b * u[0]
    const v1 = f[1] + a * r[1] + b * u[1]
    const v2 = f[2] + a * r[2] + b * u[2]
    return { yaw: Math.atan2(v0, v2), pitch: Math.atan2(v1, Math.hypot(v0, v2)) }
  }
}

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image()
  img.crossOrigin = 'anonymous' // same as PSV's loader: the cached copy is reused
  img.decoding = 'async'
  img.onload = () => resolve(img)
  img.onerror = () => reject(new Error('overview image'))
  img.src = src
})

/** Yield to the browser between slices (a frame's worth of work at most). */
const nextSlice = () => new Promise<void>(r => setTimeout(r, 0))

/**
 * Draws the frame from an equirectangular photo onto a new canvas `outW` wide.
 * Only the part of the photo the frame sees is read. Null if the photo can't
 * be read (no CORS) or `cancelled()` turns true on the way.
 */
export async function renderOverview(src: string, frame: OverviewFrame, maxW: number, cancelled: () => boolean): Promise<HTMLCanvasElement | null> {
  let img: HTMLImageElement
  try { img = await loadImage(src) } catch { return null }
  if (cancelled()) return null
  const IW = img.naturalWidth, IH = img.naturalHeight
  if (!IW || !IH) return null

  // The photo's pixels per radian bound the useful picture size.
  const pxPerRad = IW / (2 * Math.PI)
  const fovX = 2 * Math.atan(frame.tx)
  const W = Math.max(320, Math.min(maxW, Math.round(fovX * pxPerRad * 1.15)))
  const H = Math.max(80, Math.round(W / frame.aspect))
  const un = unprojectFrom(frame, W, H)

  // The photo region the picture covers (sampled on a grid, yaw round the frame's).
  let dMin = Infinity, dMax = -Infinity, pMin = Infinity, pMax = -Infinity
  for (let gy = 0; gy <= 8; gy++) {
    for (let gx = 0; gx <= 16; gx++) {
      const q = un((gx / 16) * W, (gy / 8) * H)
      const d = wrap(q.yaw - frame.yaw)
      dMin = Math.min(dMin, d); dMax = Math.max(dMax, d)
      pMin = Math.min(pMin, q.pitch); pMax = Math.max(pMax, q.pitch)
    }
  }
  const sxOf = (yaw: number) => (yaw / (2 * Math.PI) + 0.5) * IW
  const syOf = (pitch: number) => (0.5 - pitch / Math.PI) * IH
  const x0 = Math.floor(sxOf(frame.yaw + dMin)) - 2
  const cw = Math.min(IW, Math.ceil(((dMax - dMin) / (2 * Math.PI)) * IW) + 4)
  const y0 = Math.max(0, Math.floor(syOf(pMax)) - 2)
  const ch = Math.max(1, Math.min(IH - y0, Math.ceil(syOf(pMin)) + 2 - y0))

  const crop = document.createElement('canvas')
  crop.width = cw; crop.height = ch
  const cctx = crop.getContext('2d', { willReadFrequently: true })
  if (!cctx) return null
  // The region may cross the photo's seam: draw it on either side as well.
  for (const k of [-1, 0, 1]) cctx.drawImage(img, -x0 + k * IW, -y0)
  let src8: Uint8ClampedArray
  try { src8 = cctx.getImageData(0, 0, cw, ch).data } catch { return null } // tainted: no CORS
  crop.width = 0 // free it

  const out = document.createElement('canvas')
  out.width = W; out.height = H
  const octx = out.getContext('2d')
  if (!octx) return null
  const outImg = octx.createImageData(W, H)
  const o8 = outImg.data
  const BUDGET_MS = 6
  let row = 0
  while (row < H) {
    const t0 = performance.now()
    for (; row < H && performance.now() - t0 < BUDGET_MS; row++) {
      for (let x = 0; x < W; x++) {
        const q = un(x + 0.5, row + 0.5)
        let sx = sxOf(q.yaw) - x0
        sx = ((sx % IW) + IW) % IW
        const sy = syOf(q.pitch) - y0
        // Bilinear: four neighbours, clamped to the crop.
        const fx = Math.min(cw - 1.001, Math.max(0, sx - 0.5))
        const fy = Math.min(ch - 1.001, Math.max(0, sy - 0.5))
        const ix = fx | 0, iy = fy | 0
        const ax = fx - ix, ay = fy - iy
        const i00 = (iy * cw + ix) * 4, i10 = i00 + 4, i01 = i00 + cw * 4, i11 = i01 + 4
        const o = (row * W + x) * 4
        for (let c = 0; c < 3; c++) {
          const top = src8[i00 + c]! + (src8[i10 + c]! - src8[i00 + c]!) * ax
          const bot = src8[i01 + c]! + (src8[i11 + c]! - src8[i01 + c]!) * ax
          o8[o + c] = top + (bot - top) * ay
        }
        o8[o + 3] = 255
      }
    }
    if (row < H) {
      await nextSlice()
      if (cancelled()) return null
    }
  }
  octx.putImageData(outImg, 0, 0)
  return out
}
