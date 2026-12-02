// Focus mode: everything but one shape dims, and the camera is held on it.
//
// - Dim: an equirectangular overlay (PSV OverlaysPlugin) painted onto the
//   sphere itself, black with the shapes cut out on a soft edge. Being part
//   of the panorama, it stays exactly in place however the view moves, which
//   a screen-space dim can't do once part of a shape is behind the camera.
//   Built once per focus in the browser (a canvas, then a blob URL), so the
//   owner uploads nothing and the visitor downloads nothing.
// - Hold: while focused, the visitor's own drags and zooms are kept to the
//   shapes plus a margin (the visible-range rule, see geometry.ts). Only
//   applied when the shape needs panning; a small shape leaves the view free.
//   Camera animations are not clamped, so walks and guided visits never fight
//   it, but callers release the focus before any camera move they don't own.
// - Sweep: for a shape wider than the screen, one slow pass end to end and
//   back to the middle, so a road or a car park is seen whole. A drag stops it.
//
// One focus per viewer: starting a new one ends the old one.
import { clampToBox, densify, focusBox, growBox, needsPanning, toMaskXY, wrapAngle, type FocusBox, type SpherePoint } from './geometry'

export type { SpherePoint } from './geometry'

/** How dark the rest of the view gets (the overlay's opacity over black). */
const DIM = 0.6
const FADE_MS = 160
/** Room round the shape the held camera may still show (radians, ~8°). */
const HOLD_MARGIN = (8 * Math.PI) / 180
const EPS = 1e-4

export interface FocusOptions {
  /** Weak device or slow network: a smaller mask. */
  lite?: boolean
  /** Hold the camera on the shape when it needs panning (default true). */
  hold?: boolean
}

export interface FocusSession {
  /** The camera is being held (the shape is bigger than the view). */
  readonly holding: boolean
  /** Shape wider than the view: worth a sweep. */
  readonly wide: boolean
  /** One pass end to end and back; resolves false if the visitor took over. */
  sweep: () => Promise<boolean>
  /** One glide to `to` over `ms` (past the hold); resolves false if the visitor took over. */
  glide: (to: SpherePoint, ms: number) => Promise<boolean>
  /** Ends the focus: the dim fades out and the camera is free again. */
  release: () => void
}

const live = new WeakMap<object, FocusSession>()
let overlaySeq = 0

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The view's size in radians at a zoom level. */
function fovs(viewer: any, zoom?: number): { h: number; v: number } {
  try {
    const z = zoom ?? viewer.getZoomLevel()
    const v = viewer.dataHelper.zoomLevelToFov(z)
    const h = viewer.dataHelper.vFovToHFov(v)
    return { h: (h * Math.PI) / 180, v: (v * Math.PI) / 180 }
  } catch {
    return { h: Math.PI / 2, v: Math.PI / 3 }
  }
}

/**
 * The dim mask: black everywhere, transparent inside the shapes with a soft
 * edge. The edge comes from a blurred shadow of the shape drawn far off the
 * canvas (shadowOffset brings only the shadow back), which works in every
 * browser, unlike ctx.filter.
 */
export async function buildFocusMask(shapes: SpherePoint[][], W: number): Promise<Blob | null> {
  if (typeof document === 'undefined') return null
  const H = W / 2
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  ctx.globalCompositeOperation = 'destination-out'
  const OFF = W * 4
  ctx.shadowColor = '#000'
  ctx.shadowBlur = Math.max(4, Math.round(W / 220))
  ctx.shadowOffsetX = OFF
  for (const shape of shapes) {
    if (shape.length < 3) continue
    const xy = toMaskXY(densify(shape), W, H)
    // Shifted copies cover a shape that runs past either side of the seam.
    for (const shift of [-W, 0, W]) {
      ctx.beginPath()
      xy.forEach((q, i) => (i ? ctx.lineTo(q.x + shift - OFF, q.y) : ctx.moveTo(q.x + shift - OFF, q.y)))
      ctx.closePath()
      ctx.fill()
    }
  }
  return new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/png'))
}

/** Fades an overlay's mesh (PSV keeps it in the plugin's state) from a to b. */
function fadeOverlay(viewer: any, plugin: any, id: string, a: number, b: number, done?: () => void) {
  const mesh = plugin?.state?.overlays?.[id]?.mesh
  if (!mesh?.material || reducedMotion()) {
    if (mesh?.material) { mesh.material.opacity = b; viewer.needsUpdate?.() }
    done?.()
    return
  }
  const t0 = performance.now()
  const step = () => {
    const t = Math.min(1, (performance.now() - t0) / FADE_MS)
    mesh.material.opacity = a + (b - a) * t
    viewer.needsUpdate?.()
    if (t < 1) requestAnimationFrame(step)
    else done?.()
  }
  mesh.material.opacity = a
  requestAnimationFrame(step)
}

/**
 * A shape wider than the view at `zoom`: the views at its left and right ends
 * (the furthest the hold allows), at `pitch`. Null when it fits across.
 */
export function panEnds(viewer: any, shapes: SpherePoint[][], zoom: number, pitch: number): { left: SpherePoint; right: SpherePoint } | null {
  const raw = focusBox(shapes.filter(s => s.length >= 3))
  if (!raw) return null
  const box = growBox(raw, HOLD_MARGIN)
  const f = fovs(viewer, zoom)
  if (box.maxYaw - box.minYaw <= f.h * 0.92) return null
  return {
    left: clampToBox({ yaw: box.centerYaw + box.minYaw, pitch }, box, f.h, f.v),
    right: clampToBox({ yaw: box.centerYaw + box.maxYaw, pitch }, box, f.h, f.v),
  }
}

/**
 * Focuses the view on shapes (closed outlines, radians). Call once the camera
 * is where it should be; release() before moving the camera elsewhere.
 */
export function startFocus(viewer: any, shapes: SpherePoint[][], opts: FocusOptions = {}): FocusSession {
  live.get(viewer)?.release()
  const usable = shapes.filter(s => s.length >= 3)
  const raw = focusBox(usable)
  const box: FocusBox | null = raw ? growBox(raw, HOLD_MARGIN) : null
  const f = fovs(viewer)
  const wide = !!box && needsPanning(box, f.h, f.v)
  const holding = wide && opts.hold !== false

  let released = false
  let overlayId: string | null = null
  const plugin: any = (() => { try { return viewer.getPlugin?.('overlays') } catch { return null } })()

  // ── Dim ──
  if (plugin && usable.length) {
    const id = `vw-focus-${++overlaySeq}`
    buildFocusMask(usable, opts.lite ? 1024 : 2048).then(async (blob) => {
      if (!blob || released) return
      const url = URL.createObjectURL(blob)
      try {
        await plugin.addOverlay({ id, path: url, opacity: DIM, zIndex: 0 })
        if (released) { try { plugin.removeOverlay(id) } catch { /* gone */ } return }
        overlayId = id
        fadeOverlay(viewer, plugin, id, 0, DIM)
      } catch { /* no dim: the focus still holds */ } finally {
        URL.revokeObjectURL(url)
      }
    })
  }

  // ── Hold: the visitor's moves only (see the header) ──
  let animating = 0
  const hold = () => {
    if (!holding || !box || released || animating) return
    const pos = viewer.getPosition?.()
    if (!pos) return
    const fv = fovs(viewer)
    const to = clampToBox(pos, box, fv.h, fv.v)
    if (Math.abs(wrapAngle(to.yaw - pos.yaw)) > EPS || Math.abs(to.pitch - pos.pitch) > EPS) {
      try { viewer.dynamics.position.setValue(to) } catch { try { viewer.rotate(to) } catch { /* noop */ } }
    }
  }
  if (holding) {
    viewer.addEventListener('position-updated', hold)
    viewer.addEventListener('zoom-updated', hold)
    hold()
  }

  async function sweep(): Promise<boolean> {
    if (!wide || !box || released || reducedMotion()) return false
    const start = viewer.getPosition?.()
    if (!start) return false
    const fv = fovs(viewer)
    // The furthest legal views to each side, at the current zoom.
    const left = clampToBox({ yaw: box.centerYaw + box.minYaw, pitch: start.pitch }, box, fv.h, fv.v)
    const right = clampToBox({ yaw: box.centerYaw + box.maxYaw, pitch: start.pitch }, box, fv.h, fv.v)
    // Phones show a narrow slice, so the glide is slower there: time to take
    // in each part of the object as it passes.
    const narrow = (viewer.state?.size?.width ?? 1000) < 640
    const legMs = (a: SpherePoint, b: SpherePoint) =>
      Math.round(Math.min(narrow ? 3200 : 2200, Math.max(narrow ? 1000 : 700, Math.abs(wrapAngle(b.yaw - a.yaw)) * (180 / Math.PI) * (narrow ? 32 : 22))))
    let at: SpherePoint = start
    for (const to of [left, right, start]) {
      if (released) return false
      animating++
      let ok: unknown = false
      try { ok = await viewer.animate({ yaw: to.yaw, pitch: to.pitch, speed: legMs(at, to) }) } catch { ok = false } finally { animating-- }
      if (ok !== true) { hold(); return false }
      at = to
    }
    return true
  }

  async function glide(to: SpherePoint, ms: number): Promise<boolean> {
    if (released) return false
    animating++
    let ok: unknown = false
    try { ok = await viewer.animate({ yaw: to.yaw, pitch: to.pitch, speed: Math.round(ms) }) } catch { ok = false } finally { animating-- }
    if (ok !== true) hold()
    return ok === true
  }

  function release() {
    if (released) return
    released = true
    if (holding) {
      viewer.removeEventListener?.('position-updated', hold)
      viewer.removeEventListener?.('zoom-updated', hold)
    }
    const id = overlayId
    if (id && plugin) {
      const remove = () => { try { plugin.removeOverlay(id) } catch { /* already cleared (scene change) */ } }
      if (plugin.state?.overlays?.[id]) fadeOverlay(viewer, plugin, id, DIM, 0, remove)
      else remove()
    }
    if (live.get(viewer) === session) live.delete(viewer)
  }

  const session: FocusSession = { holding, wide, sweep, glide, release }
  live.set(viewer, session)
  return session
}

/** Ends whatever focus the viewer has (a scene change, a walk, a guided visit). */
export function releaseFocus(viewer: any): void {
  if (viewer) live.get(viewer)?.release()
}
