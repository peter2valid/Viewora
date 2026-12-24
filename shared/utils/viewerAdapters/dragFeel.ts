// Drag feel for the 360 viewer: a time-based chase while dragging and a real
// velocity glide after release. It replaces PSV 5.14's moveInertia logic.
//
// What PSV does (EventsHandler.__applyMoveDelta / __stopMove):
//  - every rendered frame it applies 40% of the not-yet-applied drag
//    (1 - moveInertia) and keeps 60%. That is a fixed fraction per frame, not
//    per second, so the chase is twice as slow at 30 fps as at 60 fps, and on
//    a laptop whose frames swing between 19 and 40 ms the on-screen speed
//    swings with them;
//  - on release it glides only on whatever drag was still unapplied (about
//    the last 1–2 frames of input), times ~1.8. The glide is short (≈ 45 ms
//    of hand speed at 60 Hz), and its length depends on whether the last
//    mousemove landed just before or just after a frame: random flings and
//    dead stops from the same gesture.
//
// What CloudPano does (Panolens OrbitControls, three r134, read from their
// bundle on 2026-12-17): each pixel moved adds velocity, velocity is capped
// at 0.04 rad per frame and multiplied by 0.9 every frame, during the drag
// and after it. So the image floats ~10 frames behind the hand and keeps
// gliding ~10 frames' worth after release. Also per frame, not per second.
//
// This module replaces both ends. Input:
//  - speed: PSV turns pixels into degrees as fov / size, which is not how far
//    the picture moves: on a wide laptop view the middle of the photo went
//    0.8× the hand sideways and 1.2× up and down, zoomed in 1.4×. Here it is
//    `follow`× the hand in both directions, on every screen and zoom;
//  - start: the 4 px that tell a drag from a click are given back, not lost.
// Output:
//  - dragging: the camera chases the hand with time constant tauDrag (seconds),
//    the same at any frame rate and on uneven frames;
//  - release: velocity is a least-squares slope over the last `window`
//    seconds of hand positions (not the last event), zero if the hand had
//    stopped for `stopGap` before letting go, capped at maxSpeed;
//  - glide: velocity decays as exp(-t / tauGlide), integrated exactly per
//    frame, and still passes through the chase so release has no corner.
// Everything is per second, so 30, 60, 120 and 144 Hz screens feel the same.

export interface DragFeelConfig {
  /** Chase time constant while dragging, s. 0 = glued to the hand. */
  tauDrag: number
  /** How far the picture moves at the screen centre per pixel of hand travel. */
  follow: number
  /** Glide decay time constant after release, s. 0 = no glide. */
  tauGlide: number
  /** Release speed cap, rad/s. */
  maxSpeed: number
  /** Hand-position history used for the release speed, s. */
  window: number
  /** Hand still this long before release → no glide, s. */
  stopGap: number
  /** Glide ends below this speed, rad/s. */
  minSpeed: number
}

export const DRAG_FEEL_DEFAULTS: DragFeelConfig = {
  tauDrag: 0.035,
  follow: 1.3,
  tauGlide: 0.16,
  maxSpeed: 3.2,
  window: 0.1,
  stopGap: 0.07,
  minSpeed: 0.01,
}

const N = 32 // sample ring size (≥ window at 300 events/s)
const MAX_DT = 0.05
const EPS = 1e-5

export class DragFeel {
  cfg: DragFeelConfig
  /** Input not yet shown (rad), in PSV's moveDelta convention. */
  pendingYaw = 0
  pendingPitch = 0
  pendingZoom = 0
  /** Glide velocity (rad/s). */
  vYaw = 0
  vPitch = 0
  dragging = false

  // cumulative hand position + time, ring buffer, no allocation per event
  private ts = new Float64Array(N)
  private ys = new Float64Array(N)
  private ps = new Float64Array(N)
  private head = 0
  private count = 0
  private sumYaw = 0
  private sumPitch = 0

  constructor(cfg: Partial<DragFeelConfig> = {}) {
    this.cfg = { ...DRAG_FEEL_DEFAULTS, ...cfg }
  }

  /** Hand went down and crossed the move threshold. */
  start(t: number): void {
    this.clear()
    this.dragging = true
    this.sample(t)
  }

  /** Hand moved by (dYaw, dPitch) rad at time t (ms). */
  input(dYaw: number, dPitch: number, t: number): void {
    this.pendingYaw += dYaw
    this.pendingPitch += dPitch
    this.sumYaw += dYaw
    this.sumPitch += dPitch
    this.sample(t)
  }

  /** Hand lifted at time t (ms). Sets the glide velocity. */
  release(t: number): void {
    if (!this.dragging) return
    this.dragging = false
    this.vYaw = 0
    this.vPitch = 0
    const c = this.cfg
    if (c.tauGlide <= 0 || this.count < 2) return
    const last = (this.head - 1 + N) % N
    if (t - this.ts[last]! > c.stopGap * 1000) return // paused before letting go
    // Samples inside the window, plus the one just before it as an anchor.
    const from = this.ts[last]! - c.window * 1000
    let k = 0
    let mt = 0, my = 0, mp = 0
    for (let i = 0; i < this.count; i++) {
      const j = (last - i + N) % N
      k++
      mt += this.ts[j]!; my += this.ys[j]!; mp += this.ps[j]!
      if (this.ts[j]! < from) break
    }
    if (k < 2) return
    mt /= k; my /= k; mp /= k
    let stt = 0, sty = 0, stp = 0
    for (let i = 0; i < k; i++) {
      const j = (last - i + N) % N
      const dt = this.ts[j]! - mt
      stt += dt * dt
      sty += dt * (this.ys[j]! - my)
      stp += dt * (this.ps[j]! - mp)
    }
    if (stt < 1) return // all samples within ~1 ms: no usable slope
    let vy = (sty / stt) * 1000
    let vp = (stp / stt) * 1000
    const sp = Math.hypot(vy, vp)
    if (sp > c.maxSpeed) { vy *= c.maxSpeed / sp; vp *= c.maxSpeed / sp }
    if (sp < c.minSpeed) return
    this.vYaw = vy
    this.vPitch = vp
  }

  /** Pinch zoom delta, applied through the same chase. */
  inputZoom(d: number): void {
    this.pendingZoom += d
  }

  /** Stop everything (another animation took over, or a new drag began). */
  clear(): void {
    this.pendingYaw = this.pendingPitch = this.pendingZoom = 0
    this.vYaw = this.vPitch = 0
    this.dragging = false
    this.head = this.count = 0
    this.sumYaw = this.sumPitch = 0
  }

  /** Pitch hit its limit: drop the vertical part. */
  stopPitch(): void {
    this.pendingPitch = 0
    this.vPitch = 0
  }

  /** Pressed on a moving view: stop where it is now (nothing pending is shown). */
  catch(): void {
    if (this.dragging) return
    this.pendingYaw = this.pendingPitch = 0
    this.vYaw = this.vPitch = 0
  }

  /**
   * Room left before the pitch limits (rad, in the moveDelta direction). A
   * glide that would overshoot is slowed so it eases into the limit instead
   * of hitting it.
   */
  limitPitch(roomPos: number, roomNeg: number): void {
    if (this.dragging) return
    const pos = Math.max(0, roomPos), neg = Math.max(0, roomNeg)
    this.pendingPitch = Math.min(pos, Math.max(-neg, this.pendingPitch))
    const tau = this.cfg.tauGlide
    if (tau <= 0) return
    if (this.vPitch > 0) this.vPitch = Math.min(this.vPitch, (pos - this.pendingPitch) / tau)
    else if (this.vPitch < 0) this.vPitch = Math.max(this.vPitch, -(neg + this.pendingPitch) / tau)
  }

  get active(): boolean {
    return this.pendingYaw !== 0 || this.pendingPitch !== 0 || this.pendingZoom !== 0 || this.vYaw !== 0 || this.vPitch !== 0
  }

  /**
   * Advance by dtMs. Writes the rotation/zoom to show this frame into `out`
   * (PSV moveDelta convention) and returns whether anything moved.
   */
  step(dtMs: number, out: { yaw: number; pitch: number; zoom: number }): boolean {
    out.yaw = out.pitch = out.zoom = 0
    if (!this.active) return false
    const c = this.cfg
    const dt = Math.min(MAX_DT, Math.max(0, dtMs / 1000))
    if (dt === 0) return false

    // Glide: exact integral of v·e^(−t/τ) over this frame, fed into the chase.
    if (!this.dragging && (this.vYaw !== 0 || this.vPitch !== 0)) {
      const decay = Math.exp(-dt / c.tauGlide)
      const dist = c.tauGlide * (1 - decay)
      this.pendingYaw += this.vYaw * dist
      this.pendingPitch += this.vPitch * dist
      this.vYaw *= decay
      this.vPitch *= decay
      if (Math.hypot(this.vYaw, this.vPitch) < c.minSpeed) this.vYaw = this.vPitch = 0
    }

    const a = c.tauDrag > 0 ? 1 - Math.exp(-dt / c.tauDrag) : 1
    out.yaw = this.pendingYaw * a
    out.pitch = this.pendingPitch * a
    out.zoom = this.pendingZoom * a
    this.pendingYaw -= out.yaw
    this.pendingPitch -= out.pitch
    this.pendingZoom -= out.zoom
    if (Math.abs(this.pendingYaw) < EPS && this.vYaw === 0) { out.yaw += this.pendingYaw; this.pendingYaw = 0 }
    if (Math.abs(this.pendingPitch) < EPS && this.vPitch === 0) { out.pitch += this.pendingPitch; this.pendingPitch = 0 }
    if (Math.abs(this.pendingZoom) < 1e-3) { out.zoom += this.pendingZoom; this.pendingZoom = 0 }
    return true
  }

  private sample(t: number) {
    this.ts[this.head] = t
    this.ys[this.head] = this.sumYaw
    this.ps[this.head] = this.sumPitch
    this.head = (this.head + 1) % N
    if (this.count < N) this.count++
  }
}

/** `?drag=50,220,1.5` → tauDrag 50 ms, tauGlide 220 ms, follow 1.5×; `?drag=psv` → PSV's own. */
function urlConfig(): Partial<DragFeelConfig> | 'psv' | null {
  try {
    const v = new URLSearchParams(location.search).get('drag')
    if (!v) return null
    if (v === 'psv' || v === 'off' || v === '0') return 'psv'
    const [d, g, f] = v.split(',').map(Number)
    const out: Partial<DragFeelConfig> = {}
    if (Number.isFinite(d)) out.tauDrag = d! / 1000
    if (Number.isFinite(g)) out.tauGlide = g! / 1000
    if (Number.isFinite(f) && f! > 0) out.follow = f!
    return out
  } catch { return null }
}

/**
 * Factors that turn PSV's drag angles (moveSpeed × fov × pixels / size) into
 * `follow` pixels of picture per pixel of hand at the screen centre.
 */
export function followScale(
  st: { size: { width: number; height: number }; hFov: number; vFov: number },
  moveSpeed: number, follow: number, out: { yaw: number; pitch: number },
): void {
  const RAD = Math.PI / 180
  // Radians per pixel at the centre of a flat view.
  const perPx = follow * 2 * Math.tan(Math.min(st.vFov, 120) * RAD / 2) / st.size.height
  out.yaw = perPx * st.size.width / (moveSpeed * st.hFov * RAD)
  out.pitch = perPx * st.size.height / (moveSpeed * st.vFov * RAD)
}

/**
 * Install on a PSV viewer. Works through PSV 5.14 internals
 * (viewer.eventsHandler: __doMove, __doMoveZoom, __stopMove, __applyMoveDelta,
 * __clearMoveDelta, data.moveDelta, step); if they are missing it leaves PSV
 * as it is.
 */
export function installDragFeel(viewer: any, cfg: Partial<DragFeelConfig> = {}): DragFeel | null {
  if (typeof window === 'undefined') return null
  // Tell phone browsers up front that a finger on the panorama never scrolls
  // the page, so they stop waiting on PSV's non-passive touchmove before each
  // frame. Only the canvas layer: markers and our UI keep their own rules, and
  // two-finger mode (embeds) must still let one finger scroll the page.
  try {
    const cc: HTMLElement | undefined = viewer?.renderer?.container
    if (cc && !viewer.config?.touchmoveTwoFingers) { cc.style.touchAction = 'none'; cc.style.userSelect = 'none' }
  } catch { /* noop */ }
  const url = urlConfig()
  if (url === 'psv') return null
  const h = viewer?.eventsHandler
  if (!h || typeof h.__applyMoveDelta !== 'function' || typeof h.__doMove !== 'function'
    || typeof h.__stopMove !== 'function' || !h.data?.moveDelta || !h.step) return null

  const feel = new DragFeel({ ...cfg, ...(url || {}) })
  const md = h.data.moveDelta
  const out = { yaw: 0, pitch: 0, zoom: 0 }
  let evtT = 0 // timeStamp of the input event being handled
  let elapsed = 16.7

  // PSV registers the handler object itself as the listener, so the browser
  // looks up handleEvent on every dispatch: wrap it to see event times and
  // the frame's elapsed time.
  const origHandle = h.handleEvent.bind(h)
  h.handleEvent = (evt: any) => {
    if (evt?.type === 'before-render') elapsed = evt.elapsed || 16.7
    else if (evt && typeof evt.timeStamp === 'number') evtT = evt.timeStamp
    // Pressing on a gliding view catches it, like a hand on a spinning globe.
    if (evt?.type === 'mousedown' || evt?.type === 'touchstart') feel.catch()
    return origHandle(evt)
  }

  // PSV's pixels→degrees, rescaled to `follow`.
  const k = { yaw: 1, pitch: 1 }
  const scale = () => { followScale(viewer.state, viewer.config.moveSpeed, feel.cfg.follow, k); return k }

  const origDoMove = h.__doMove.bind(h)
  h.__doMove = (x: number, y: number) => {
    const wasMoving = h.step.is(2 /* MOVING */)
    const y0 = md.yaw, p0 = md.pitch
    const sx = h.data.startMouseX, sy = h.data.startMouseY // PSV clears these when the drag starts
    origDoMove(x, y)
    // When motion control steers, keep PSV's own instant mapping.
    if (viewer.config.moveInertia === 0) return
    const t = evtT || performance.now()
    if (!wasMoving) {
      if (!h.step.is(2)) return
      feel.start(t)
      // Give back the travel it took to tell a drag from a click. Shown, but
      // not counted as hand speed: it arrives all in one event.
      h.data.mouseX = sx
      h.data.mouseY = sy
      md.yaw = md.pitch = 0
      origDoMove(x, y)
      const s = scale()
      feel.pendingYaw += md.yaw * s.yaw
      feel.pendingPitch += md.pitch * s.pitch
      md.yaw = md.pitch = 0
      return
    }
    const s = scale()
    feel.input((md.yaw - y0) * s.yaw, (md.pitch - p0) * s.pitch, t)
    md.yaw = y0
    md.pitch = p0
  }

  if (typeof h.__doMoveZoom === 'function') {
    const origZoom = h.__doMoveZoom.bind(h)
    h.__doMoveZoom = (evt: any) => {
      const z0 = md.zoom
      origZoom(evt)
      if (viewer.config.moveInertia === 0) return
      feel.inputZoom(md.zoom - z0)
      md.zoom = z0
    }
  }

  const origStop = h.__stopMove.bind(h)
  h.__stopMove = (...a: any[]) => {
    const wasDragging = feel.dragging
    origStop(...a)
    // PSV's long-touch path calls this mid-touch; only a real lift glides.
    if (wasDragging) feel.release(evtT || performance.now())
  }

  const origClear = h.__clearMoveDelta.bind(h)
  h.__clearMoveDelta = () => { origClear(); feel.clear() }

  const origApply = h.__applyMoveDelta.bind(h)
  h.__applyMoveDelta = () => {
    // Leftovers from PSV's own path (motion control on): let PSV apply them.
    if (md.yaw || md.pitch || md.zoom) origApply()
    if (!feel.active) return
    if (!feel.dragging && (feel.vPitch || feel.pendingPitch)) {
      const pd = viewer.dynamics?.position?.dynamics?.pitch
      const pitch = viewer.getPosition().pitch
      feel.limitPitch((pd?.max ?? Math.PI / 2) - pitch, pitch - (pd?.min ?? -Math.PI / 2))
    }
    if (!feel.step(elapsed, out)) return
    if (out.yaw || out.pitch) {
      const pos = viewer.getPosition()
      const wantPitch = pos.pitch + out.pitch
      viewer.rotate({ yaw: pos.yaw - out.yaw, pitch: wantPitch })
      if (out.pitch && Math.abs(viewer.getPosition().pitch - wantPitch) > 1e-6) feel.stopPitch()
    }
    if (out.zoom) viewer.zoom(viewer.getZoomLevel() + out.zoom)
  }

  ;(viewer as any).__dragFeel = feel
  return feel
}
