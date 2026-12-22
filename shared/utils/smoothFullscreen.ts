// Full screen from an embed as one fluid growth, not a jump.
//
// A browser switches an iframe to full screen in one or more hard steps (first
// the page area, then the toolbars go), and the tour redraws at each one. So:
//   1. hold: the tour keeps its exact place and size on the screen, on black,
//      while the browser does its steps;
//   2. it is laid out once at the final size, scaled down over that same spot;
//   3. it grows to the edges with transform + clip-path only, which the
//      graphics chip does without laying out or redrawing the page.
// Everything happens inside the tour's own page, so it needs nothing from the
// site it is embedded in. Leaving runs the same steps backwards (Esc can't be
// held back by a page: the browser leaves at once, and we only tidy up).
//
// The page marks the element that goes full screen with [data-fullscreen-root]
// and its one full-size child with [data-fullscreen-stage] (browsers don't let
// the full-screen element itself be transformed). CSS: pages/embed/[slug].vue.

export interface Box { x: number; y: number; w: number; h: number }

/** The start of the growth: how the full-size stage sits over the small box. */
export interface GrowStart {
  transform: string
  clipPath: string
  /** Camera zoom at the start, so a tall phone view matches the small one (1 = same). */
  zoom: number
}

/**
 * The stage (W×H, transform-origin 0 0) scaled to cover `box`, centred on it,
 * and clipped to it. The viewer keeps its vertical field of view when resized,
 * so the picture is the same size as before when the scale is box.h / H; when
 * covering the box needs more than that (a tall screen), the camera opens
 * wider by the difference.
 */
export function growStart(box: Box, W: number, H: number, radius = 0): GrowStart {
  const s = Math.max(box.w / W, box.h / H)
  const tx = box.x + box.w / 2 - (W * s) / 2
  const ty = box.y + box.h / 2 - (H * s) / 2
  const cx = Math.max(0, (W - box.w / s) / 2)
  const cy = Math.max(0, (H - box.h / s) / 2)
  const n = (v: number) => +v.toFixed(3)
  return {
    transform: `translate(${n(tx)}px, ${n(ty)}px) scale(${+s.toFixed(5)})`,
    clipPath: `inset(${n(cy)}px ${n(cx)}px round ${n(radius / s)}px)`,
    zoom: +(box.h / H / s).toFixed(4),
  }
}

/** Where the embed sat on the screen; centred when the browser didn't say (keyboard, privacy modes). */
export function boxOnScreen(origin: { x: number; y: number } | null, w: number, h: number, W: number, H: number): Box {
  const bw = Math.min(w, W), bh = Math.min(h, H)
  const ok = origin && Number.isFinite(origin.x) && Number.isFinite(origin.y)
    && origin.x > -bw / 2 && origin.y > -bh / 2 && origin.x < W - bw / 2 && origin.y < H - bh / 2
  return ok ? { x: origin!.x, y: origin!.y, w: bw, h: bh } : { x: (W - bw) / 2, y: (H - bh) / 2, w: bw, h: bh }
}

// ── The 360 viewers on the page ────────────────────────────────────────────
interface ZoomableViewer { autoSize: () => void; needsUpdate: () => void; renderer: any; destroy: (...a: any[]) => any; addEventListener: (t: string, f: () => void) => void }
const viewers = new Set<ZoomableViewer>()

function drawNow(v: ZoomableViewer): void {
  try { v.renderer.renderer.render(v.renderer.scene, v.renderer.camera) } catch { /* not drawing yet */ }
}

/** Called once per 360 viewer. Resizing a canvas clears it: draw again in the same frame, so none is ever shown empty. */
export function installSteadyResize(viewer: any): void {
  if (typeof window === 'undefined') return
  viewers.add(viewer)
  viewer.addEventListener('size-updated', () => drawNow(viewer))
  const destroy = viewer.destroy?.bind(viewer)
  if (destroy) viewer.destroy = (...a: any[]) => { viewers.delete(viewer); return destroy(...a) }
}

/** Take the new size now (the viewer's own check runs up to 50 ms later). */
export function fitViewers(): void {
  for (const v of viewers) { try { v.autoSize() } catch { /* being built or destroyed */ } }
}

function setCameraZoom(zoom: number): void {
  for (const v of viewers) {
    const cam = v.renderer?.camera
    if (!cam || cam.zoom === zoom) continue
    cam.zoom = zoom
    cam.updateProjectionMatrix?.()
    v.needsUpdate()
  }
}

// Leaves gently, glides, lands softly. embed.js uses the same numbers.
const EASE = 'cubic-bezier(.4,.05,.1,1)'
export const GROW_MS = 400
export const SHRINK_MS = 300
/** How long the buttons take to fade back in (CSS: pages/embed/[slug].vue). */
const BUTTONS_MS = 160

const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } }
const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()))
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** The camera follows the growth, read from the animation's own clock. */
function followZoom(anim: Animation, from: number, to: number): void {
  if (Math.abs(from - to) < 0.01) { setCameraZoom(to); return }
  const step = () => {
    const p = anim.effect?.getComputedTiming().progress
    if (anim.playState !== 'running' && anim.playState !== 'paused') { setCameraZoom(to); return }
    setCameraZoom(from + (to - from) * (p ?? 0))
    requestAnimationFrame(step)
  }
  setCameraZoom(from)
  requestAnimationFrame(step)
}

// ── The site around the embed does the growing (public/embed.js) ───────────
// Only that page can let the tour spread over the site and fill the window with
// no browser bar moving. An iframe can only ask for the browser's full screen,
// which blacks out everything around it in one frame.
// Sites without embed.js get the version below, which starts on that black.
let hostGrows = false
let hostFull = false
const hostWatchers = new Set<(full: boolean) => void>()
let hostListening = false
let asked = false // waiting for the page to answer a press
let landed = 0 // timer: the growth is over, and this tour's page is about to get its full size

const fsRoot = () => document.querySelector<HTMLElement>('[data-fullscreen-root]')
const toHost = (msg: Record<string, unknown>) => { try { window.parent.postMessage({ source: 'viewora', ...msg }, '*') } catch { /* no host */ } }

export function listenToHost(): void {
  if (hostListening || typeof window === 'undefined' || window.parent === window) return
  hostListening = true
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent || e.data?.source !== 'viewora-host') return
    const d = e.data
    if (d.type === 'hello' && d.grows === true) hostGrows = true
    if (d.type === 'fullscreen-zoom' && d.zoom > 0.3 && d.zoom <= 1.001) {
      setCameraZoom(Math.min(1, d.zoom))
      if (d.across > 0) showPart({ across: Math.min(1, d.across), down: Math.min(1, d.zoom) })
    }
    if (d.type === 'fullscreen-still') { void sendStill(); return }
    if (d.type === 'fullscreen-state') {
      asked = false
      hostFull = !!d.expanded
      const root = fsRoot()
      if (d.moving === true) { if (root) root.dataset.fs = 'hold'; return } // only the picture moves now
      // The full size (or the small one again) comes with a resize. Until then the
      // camera keeps the opening the last frame of the motion gave it.
      clearTimeout(landed)
      landed = window.setTimeout(settle, 250)
    }
  })
  // Everything that takes time happens here, after the motion: one new canvas, drawn
  // in the same frame, and the buttons for this size.
  function settle(): void {
    clearTimeout(landed)
    landed = 0
    setCameraZoom(1)
    fitViewers()
    showPart(null)
    for (const w of hostWatchers) w(hostFull)
    // Drawn, and handed to the screen: a still laid over the change can go.
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => toHost({ type: 'fullscreen-ready' }))))
    const root = fsRoot()
    if (!root?.dataset.fs) return
    root.dataset.fs = 'settle'
    setTimeout(() => { if (root.dataset.fs === 'settle') delete root.dataset.fs }, BUTTONS_MS + 20)
  }
  window.addEventListener('resize', () => { if (landed) settle() })
  // Esc pressed inside the tour never reaches the page around it. Something open
  // in the tour takes the key first (it calls preventDefault).
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && hostFull) setTimeout(() => { if (!e.defaultPrevented && hostFull) toggleHostFullscreen() })
  })
  toHost({ type: 'hello' })
}
/** What the tour shows now, for the site around it to lay over the change of size. */
async function sendStill(): Promise<void> {
  let picture: ImageBitmap | null = null
  try {
    const shown = [...document.querySelectorAll<HTMLCanvasElement>('.psv-canvas, .vsv__canvas')]
      .find(c => c.width > 1 && c.height > 1 && getComputedStyle(c).visibility !== 'hidden')
    if (shown) {
      for (const v of viewers) if (v.renderer?.renderer?.domElement === shown) drawNow(v) // WebGL empties its canvas once shown
      picture = await createImageBitmap(shown)
    }
    window.parent.postMessage({ source: 'viewora', type: 'fullscreen-still', picture }, '*', picture ? [picture] : [])
  } catch { toHost({ type: 'fullscreen-still', picture: null }) } // a photo the browser won't share
}
/** The middle part of the tour in view while it grows or shrinks (fractions of its box); null at rest. */
export interface PartInView { across: number; down: number }
const partWatchers = new Set<(part: PartInView | null) => void>()
function showPart(part: PartInView | null): void { for (const w of partWatchers) w(part) }
/** For pictures that fill their box without the 360 camera (car photos): frame them for this part. */
export function onPartInView(fn: (part: PartInView | null) => void): () => void { partWatchers.add(fn); return () => { partWatchers.delete(fn) } }
export function onHostFullscreen(fn: (full: boolean) => void): () => void { hostWatchers.add(fn); return () => { hostWatchers.delete(fn) } }
/** True when the surrounding page took the request (call it straight from the click). */
export function toggleHostFullscreen(): boolean {
  if (!hostGrows || nativeFs()) return false
  if (asked) return true
  asked = true
  const action = hostFull ? 'exit' : 'enter'
  const root = fsRoot()
  if (root) { root.dataset.fs = 'hold'; hushTooltips(root) }
  toHost({ type: 'fullscreen', action })
  setTimeout(() => {
    if (!asked) return
    asked = false // no answer: put the buttons back
    if (root?.dataset.fs === 'hold') delete root.dataset.fs
  }, 800)
  return true
}

/** The button's label stays away after a press until the pointer really moves, or presses again. */
function hushTooltips(root: HTMLElement): void {
  root.dataset.fsHush = ''
  let from: { x: number; y: number } | null = null
  const on = (e: PointerEvent) => {
    from ??= { x: e.screenX, y: e.screenY }
    if (e.type === 'pointermove' && Math.hypot(e.screenX - from.x, e.screenY - from.y) < 6) return
    delete root.dataset.fsHush
    window.removeEventListener('pointermove', on, true)
    window.removeEventListener('pointerdown', on, true)
  }
  window.addEventListener('pointermove', on, true)
  window.addEventListener('pointerdown', on, true)
}

// ── Where this page sits on the screen ─────────────────────────────────────
let origin: { x: number; y: number } | null = null
let watching = false
/** Any press tells us: its place on the screen minus its place in the page. */
export function watchScreenPlace(): void {
  if (watching || typeof window === 'undefined') return
  watching = true
  const note = (e: PointerEvent) => {
    if (nativeFs()) return
    const x = e.screenX - e.clientX - (((screen as any).left as number) || 0)
    const y = e.screenY - e.clientY - (((screen as any).top as number) || 0)
    // Privacy modes report page coordinates as screen ones: 0,0 says nothing.
    origin = x === 0 && y === 0 ? null : { x, y }
  }
  window.addEventListener('pointerdown', note, { capture: true, passive: true })
  // A finger that started a drag elsewhere: the press that matters is the last one.
  window.addEventListener('pointerup', note, { capture: true, passive: true })
}

function nativeFs(): Element | null {
  const d = document as any
  return d.fullscreenElement || d.webkitFullscreenElement || null
}

const set = (el: HTMLElement, o: Record<string, string>) => { for (const k in o) (el.style as any)[k] = o[k] }
const STAGE_KEYS = ['position', 'left', 'top', 'right', 'bottom', 'width', 'height', 'transform', 'transformOrigin', 'clipPath', 'willChange'] as const
function clearStage(stage: HTMLElement): void { for (const k of STAGE_KEYS) (stage.style as any)[k] = '' }

/** The stage at a fixed size and place while the browser changes the page around it. */
function pin(stage: HTMLElement, box: Box, small: Box): void {
  const W = window.innerWidth, H = window.innerHeight
  const inside = W <= small.w + 2 && H <= small.h + 2 // still (or again) the embed's own box
  const full = W >= screen.width - 2 && H >= screen.height - 2
  // Between the two, Firefox can say where the page is; elsewhere the last step is assumed.
  const w = window as any
  const ox = !inside && !full && typeof w.mozInnerScreenX === 'number' ? w.mozInnerScreenX : 0
  const oy = !inside && !full && typeof w.mozInnerScreenY === 'number' ? w.mozInnerScreenY : 0
  set(stage, { position: 'absolute', right: 'auto', bottom: 'auto', left: `${inside ? 0 : box.x - ox}px`, top: `${inside ? 0 : box.y - oy}px`, width: `${small.w}px`, height: `${small.h}px` })
}

/** Resolves once the page has stopped changing size (3 equal frames), or after `max` ms. */
async function settled(max: number, done: () => boolean, each: () => void): Promise<void> {
  const t0 = performance.now()
  let w = -1, h = -1, same = 0
  while (performance.now() - t0 < max) {
    await frame()
    each()
    if (window.innerWidth === w && window.innerHeight === h) same++
    else { same = 0; w = window.innerWidth; h = window.innerHeight }
    if (same >= 3 && (done() || performance.now() - t0 > 260)) return
  }
}

/** Two smooth frames in a row, or `max` ms: the work of the resize is over. */
async function quiet(max: number): Promise<void> {
  const t0 = performance.now()
  let prev = t0, good = 0
  await frame()
  while (good < 2 && performance.now() - t0 < max) {
    await frame()
    const now = performance.now()
    good = now - prev < 26 ? good + 1 : 0
    prev = now
  }
}

let busy = false
let last: { box: Box; small: Box; radius: number } | null = null

function stageOf(root: HTMLElement): HTMLElement | null { return root.querySelector<HTMLElement>('[data-fullscreen-stage]') }

/** Whether the smooth version can run here (else use the plain browser switch). */
export function canGrow(root: HTMLElement | null | undefined): root is HTMLElement {
  return !!root && !!stageOf(root) && typeof root.animate === 'function' && !reduced()
}

/** Rejects like requestFullscreen does when the browser refuses. Call it straight from the click. */
export async function enterFullscreenSmoothly(root: HTMLElement): Promise<void> {
  const el = root as any
  const request = el.requestFullscreen || el.webkitRequestFullscreen
  const stage = stageOf(root)
  if (busy || !stage) return
  busy = true
  const small: Box = { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight }
  const box = boxOnScreen(origin, small.w, small.h, screen.width, screen.height)
  const place = () => pin(stage, box, small)
  try {
    place()
    root.dataset.fs = 'hold'
    window.addEventListener('resize', place)
    await request.call(root)
    await settled(700, () => window.innerWidth >= screen.width - 2 && window.innerHeight >= screen.height - 2, place)
    window.removeEventListener('resize', place)
    if (!nativeFs()) return // left again meanwhile

    const W = window.innerWidth, H = window.innerHeight
    const at = boxOnScreen({ x: box.x, y: box.y }, small.w, small.h, W, H)
    last = { box: at, small, radius: 16 }
    const start = growStart(at, W, H, last.radius)
    // One layout at the final size, drawn in the same frame, still looking exactly like the small one.
    clearStage(stage)
    set(stage, { transformOrigin: '0 0', transform: start.transform, clipPath: start.clipPath, willChange: 'transform, clip-path' })
    setCameraZoom(start.zoom)
    fitViewers()
    await quiet(320) // the big picture is on the graphics chip, and the page at rest, before anything moves
    const anim = stage.animate(
      [{ transform: start.transform, clipPath: start.clipPath }, { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px round 0px)' }],
      { duration: GROW_MS, easing: EASE, fill: 'forwards' },
    )
    followZoom(anim, start.zoom, 1)
    setTimeout(() => { if (root.dataset.fs === 'hold') root.dataset.fs = 'settle' }, GROW_MS * 0.8) // as good as there: the buttons come back
    await Promise.race([anim.finished.catch(() => {}), wait(GROW_MS + 400)])
    clearStage(stage)
    anim.cancel()
  } finally {
    window.removeEventListener('resize', place)
    finish(root, stage)
  }
}

/** The way back, for our own button. */
export async function exitFullscreenSmoothly(root: HTMLElement): Promise<void> {
  const d = document as any
  const leave = () => Promise.resolve(document.exitFullscreen?.() ?? d.webkitExitFullscreen?.()).catch(() => {})
  const stage = stageOf(root)
  if (busy) return
  if (!stage || !last || !canGrow(root)) { await leave(); return }
  busy = true
  const { box, small, radius } = last
  const place = () => pin(stage, box, small)
  try {
    const end = growStart(box, window.innerWidth, window.innerHeight, radius)
    root.dataset.fs = 'shrink'
    set(stage, { transformOrigin: '0 0', willChange: 'transform, clip-path' })
    const anim = stage.animate(
      [{ transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px round 0px)' }, { transform: end.transform, clipPath: end.clipPath }],
      { duration: SHRINK_MS, easing: EASE, fill: 'forwards' },
    )
    followZoom(anim, 1, end.zoom)
    await Promise.race([anim.finished.catch(() => {}), wait(SHRINK_MS + 400)])
    if (nativeFs()) {
      // Small for real, on the same spot, then let the browser change the page around it.
      clearStage(stage)
      place()
      anim.cancel()
      setCameraZoom(1)
      fitViewers()
      root.dataset.fs = 'hold'
      window.addEventListener('resize', place)
      await frame()
      await leave()
      await settled(700, () => window.innerWidth <= small.w + 2, place)
    } else anim.cancel()
  } finally {
    window.removeEventListener('resize', place)
    finish(root, stage)
  }
}

function finish(root: HTMLElement, stage: HTMLElement): void {
  busy = false
  clearStage(stage)
  setCameraZoom(1)
  fitViewers()
  // The buttons fade back in at their new places.
  root.dataset.fs = 'settle'
  setTimeout(() => { if (!busy) delete root.dataset.fs }, BUTTONS_MS + 20)
}
