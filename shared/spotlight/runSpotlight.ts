// Object Spotlight, the effect (a lazy chunk: imported by ./index.ts the first
// time a visitor opens an object, so GSAP never weighs on the tour's first load).
//
//   camera eases to the object (PSV animate) → the rest of the scene dims →
//   the outline traces the object → a leader line draws out to a small panel →
//   title and lines type in, finishing with the voice → it closes on ✕, Esc,
//   a tap (on a phone the first tap folds it), a scene change or the tab
//   going hidden. A drag or zoom folds it: the panel steps aside into a small
//   label and a thin outline follows the object, so a visitor can look along
//   something wider than the screen without losing it. The label opens it again.
//
// Phones (under 640 px wide): the panel is a bottom sheet instead of a box
// beside the object, and the camera frames the object in the view above it.
//
// Frame-rate rules (the panorama must not lose a frame):
// - The overlay is built ONCE after the camera lands: the outline is projected
//   to the screen a single time. Only the folded outline (one thin path)
//   follows the view, redrawn at most once a frame.
// - Only opacity and transform are animated, plus stroke-dashoffset on SVGs
//   no bigger than the object (the full-screen dim layer only fades).
// - No SVG filters. The outline's glow is stacked faint strokes; the panel
//   wears the dock buttons' glass (one fixed backdrop blur and shadow).
// - will-change only while something is moving. One timeline per spotlight,
//   killed on close; every listener is removed on close.
import { gsap } from 'gsap'
import { cameraMoveMs } from '~/shared/utils/viewerAdapters/psvAdapter'
import { type SpotlightEndReason, type SpotlightObject, type SpotlightRun, validStyle } from './types'
import { SPOT_TEXT } from './strings'
import { panEnds, startFocus, type FocusSession } from '~/shared/focus/focusMode'
import { focusBox, needsPanning } from '~/shared/focus/geometry'
import { overviewFrame, projectTo, renderOverview, type OverviewFrame } from './overview'
import './spotlight.css'

export interface RunOptions {
  voice: HTMLAudioElement | null
  lite: boolean
  onEnd: (reason: SpotlightEndReason) => void
  /**
   * Pixels at the bottom of the view covered by something that stays up (a
   * guided visit's bar): the object is framed in the view above it, and the
   * panel never goes under it.
   */
  bottomInset?: number
  /** "Ask about this" (WhatsApp to the owner). Absent: no button. */
  ask?: () => void
  /** Editor: opens the highlight's settings. Takes the place of Ask. */
  edit?: () => void
  /** How long to wait for the recording's length (default VOICE_WAIT_MS; a visit waits longer). */
  voiceWaitMs?: number
  /** Seconds the finished panel stays up after the voice (default LINGER_S; a visit moves on sooner). */
  lingerS?: number
  /**
   * A guided visit on a phone shows the words in its own bar: given this, a
   * phone gets no sheet. onText gets the object when its words start, then
   * onProgress how far they have got (0-1, the typing clock).
   */
  onText?: (obj: SpotlightObject) => void
  onProgress?: (frac: number) => void
}

const SVGNS = 'http://www.w3.org/2000/svg'
/** Seconds the finished panel stays up after the voice ends, then it closes itself. */
const LINGER_S = 4
/** Extra seconds when the visitor has folded the panel to look at the object. */
const MINI_LINGER_S = 6
/** Waiting longer than this for the voice's length: go on with a reading time. */
const VOICE_WAIT_MS = 1500
/** Typing never runs faster than this (characters a second). */
const MAX_CPS = 60
/** A drag or zoom smaller than this is PSV settling, not the visitor. */
const MOVE_EPS = 0.002
const ZOOM_EPS = 0.5
/** Narrower than this, the panel is a bottom sheet. */
const SHEET_MAX_W = 640
/** The sheet never covers more than this share of the view's height (it scrolls). */
const SHEET_MAX_SHARE = 0.46
const SHEET_GAP = 12

/**
 * The panel's height from its text (never measured: a read would force a
 * layout in the middle of the effect). Errs on the tall side.
 */
/** The line from the object to the panel (off: the panel sits beside the object). */
const SHOW_LEADER = false

function panelHeight(obj: SpotlightObject, panelW: number, ask: boolean, stripH = 0): number {
  const cpl = (px: number) => Math.max(8, Math.floor((panelW - 38) / px))
  const rows = (t: string, px: number) => Math.max(1, Math.ceil(t.length / cpl(px)))
  // Without a tag the title shares the head row with the close button.
  const titleRows = obj.label ? rows(obj.title, 10.6) : Math.max(1, Math.ceil(obj.title.length / Math.max(8, Math.floor((panelW - 70) / 10.6))))
  return 34 + (obj.label ? 34 : 0) + titleRows * 26 + 8
    + obj.lines.reduce((n, l) => n + rows(l, 7.1) * 21 + 4, 0)
    + (ask ? 58 : 0)
    + (stripH ? stripH + STRIP_GAP : 0)
}

const sheetWidth = (w: number) => Math.min(w - SHEET_GAP * 2, 480)

/** Phones: the gap over the overview strip. */
const STRIP_GAP = 12
/** The sheet's side padding and border: the strip's width is the sheet's less this. */
const STRIP_INNER = 34

/** The object's extent round its centre: yaw unwrapped, relative to obj.yaw. */
function objectSpan(obj: SpotlightObject) {
  let yMin = 0, yMax = 0, pMin = Infinity, pMax = -Infinity
  for (const [yaw, pitch] of obj.polygon) {
    const dy = Math.atan2(Math.sin(yaw - obj.yaw), Math.cos(yaw - obj.yaw))
    yMin = Math.min(yMin, dy); yMax = Math.max(yMax, dy)
    pMin = Math.min(pMin, pitch); pMax = Math.max(pMax, pitch)
  }
  return { yMin, yMax, pMin, pMax }
}

/**
 * Wider than the view can show even at its widest zoom (a phone held upright
 * shows under 50° across): the sheet then carries the whole-object strip.
 */
function overflowsWidth(viewer: any, obj: SpotlightObject, w: number, h: number): boolean {
  const maxFov: number = viewer.config?.maxFov
  if (!w || !h || !Number.isFinite(maxFov) || !obj.polygon?.length) return false
  const { yMin, yMax } = objectSpan(obj)
  const halfH = Math.atan(Math.tan((maxFov * Math.PI) / 360) * (w / h))
  return Math.max(-yMin, yMax) > halfH * 0.95
}


/**
 * The pitch to aim at so obj sits in the middle of the view above a covered
 * band of `inset` px (the camera looks a little lower, the object rides up).
 */
function framedPitch(viewer: any, obj: SpotlightObject, inset: number, zoom: number): number {
  const h: number = viewer.state?.size?.height || viewer.container?.clientHeight || 0
  if (!inset || !h) return obj.pitch
  let vfov = 60
  try { vfov = viewer.dataHelper.zoomLevelToFov(zoom) } catch { /* default */ }
  const shift = ((Math.min(inset, h * 0.6) / 2) / h) * (vfov * Math.PI / 180)
  return Math.max(-Math.PI / 2, Math.min(Math.PI / 2, obj.pitch - shift))
}

/**
 * The zoom to land at: the one saved for the object, or wider if the object
 * wouldn't fit the view at it. Studio picks the zoom on a wide screen; a phone
 * held upright shows less than half that width, and the object's edges ended
 * up off screen. Both directions are checked, with some room round it (and
 * only the part of the view above a covered band counts).
 */
function fitZoom(viewer: any, obj: SpotlightObject, inset: number, sheet: boolean): number {
  const size = viewer.state?.size
  const w: number = size?.width || viewer.container?.clientWidth || 0
  const h: number = (size?.height || viewer.container?.clientHeight || 0) - Math.min(inset, (size?.height || 0) * 0.6)
  const minFov: number = viewer.config?.minFov
  const maxFov: number = viewer.config?.maxFov
  if (!w || !h || !Number.isFinite(minFov) || !Number.isFinite(maxFov) || maxFov <= minFov || !obj.polygon?.length) return obj.zoom
  // The object's angular size round its centre (yaw unwrapped).
  let yMin = 0, yMax = 0, pMin = Infinity, pMax = -Infinity
  for (const [yaw, pitch] of obj.polygon) {
    const dy = Math.atan2(Math.sin(yaw - obj.yaw), Math.cos(yaw - obj.yaw))
    yMin = Math.min(yMin, dy); yMax = Math.max(yMax, dy)
    pMin = Math.min(pMin, pitch); pMax = Math.max(pMax, pitch)
  }
  // Half-angles it needs either side of the centre, plus room for the brackets
  // (a panel above or below the object needs more height; a bottom sheet is
  // already left out of h through the inset).
  const ROOM_X = 1.18, ROOM_Y = w < h && !sheet ? 1.9 : 1.3
  const halfX = Math.max(-yMin, yMax) * ROOM_X
  const halfY = Math.max(obj.pitch - pMin, pMax - obj.pitch) * ROOM_Y
  // Vertical fov (degrees) that shows those: PSV's fov is vertical.
  const needX = 2 * Math.atan(Math.tan(Math.min(halfX, 1.45)) * (h / w))
  const needY = 2 * Math.min(halfY, 1.45)
  const need = Math.min(maxFov, Math.max(needX, needY) * 180 / Math.PI)
  const level = ((maxFov - need) / (maxFov - minFov)) * 100
  return Math.max(0, Math.min(obj.zoom, level))
}

// Open spotlights and their listeners, for the leak check (window.__vwSpotlight()).
let liveRuns = 0
let liveListeners = 0
if (typeof window !== 'undefined') {
  ;(window as any).__vwSpotlight = () => ({
    runs: liveRuns,
    listeners: liveListeners,
    gsapChildren: gsap.globalTimeline.getChildren(true, true, true).length,
    overlays: document.querySelectorAll('.vw-spot').length,
  })
}

// GSAP's one-time setup (its CSS and attribute plugins, first-call paths)
// runs soon after this module loads (usually on hover), in an idle moment of
// its own, instead of on the frame the dim starts. A throwaway timeline on
// detached elements, gone at once. (Run inside the module load, it made that
// task twice as long.)
function warmGsap() {
  try {
    const el = document.createElement('div')
    const path = document.createElementNS(SVGNS, 'path')
    const t = gsap.timeline({ paused: true })
    t.fromTo(el, { opacity: 0, x: 1 }, { opacity: 1, x: 0, duration: 1 })
    t.fromTo(path, { attr: { 'stroke-dashoffset': 1 } }, { attr: { 'stroke-dashoffset': 0 }, duration: 1 })
    t.progress(1).kill()
  } catch { /* only a warm-up */ }
}
if (typeof window !== 'undefined') {
  const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => number) | undefined
  if (ric) ric(warmGsap, { timeout: 400 })
  else setTimeout(warmGsap, 60)
}

function readingSeconds(obj: SpotlightObject): number {
  const words = [obj.title, ...obj.lines].join(' ').split(/\s+/).filter(Boolean).length
  return Math.min(16, Math.max(3.5, words / 2.6 + 1))
}

function voiceSeconds(a: HTMLAudioElement | null, waitMs = VOICE_WAIT_MS): Promise<number | null> {
  if (!a) return Promise.resolve(null)
  const ok = () => Number.isFinite(a.duration) && a.duration > 0
  if (ok()) return Promise.resolve(a.duration)
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(t)
      a.removeEventListener('loadedmetadata', done)
      a.removeEventListener('error', done)
      resolve(ok() ? a.duration : null)
    }
    const t = setTimeout(done, waitMs)
    a.addEventListener('loadedmetadata', done)
    a.addEventListener('error', done)
  })
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag)
  for (const k in attrs) el.setAttribute(k, String(attrs[k]))
  return el
}

const fmt = (n: number) => Math.round(n * 10) / 10

/**
 * A closed outline as a smooth curve: each corner becomes a quadratic bend
 * through the midpoints of its two edges, so the polygon's kinks (SAM's ~20-60
 * points round a body) vanish. Few points means Studio's "straight edges"
 * (windows, signs): those keep their corners. Points under 2 px apart are merged.
 */
function smoothClosedD(pts: Array<{ x: number; y: number }>, ox: number, oy: number): string {
  const p: Array<{ x: number; y: number }> = []
  for (const q of pts) {
    const last = p[p.length - 1]
    if (!last || Math.hypot(q.x - last.x, q.y - last.y) >= 2) p.push({ x: q.x - ox, y: q.y - oy })
  }
  if (p.length > 2 && Math.hypot(p[0]!.x - p[p.length - 1]!.x, p[0]!.y - p[p.length - 1]!.y) < 2) p.pop()
  if (p.length <= STRAIGHT_MAX_POINTS) return 'M' + p.map(q => `${fmt(q.x)} ${fmt(q.y)}`).join('L') + 'Z'
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => `${fmt((a.x + b.x) / 2)} ${fmt((a.y + b.y) / 2)}`
  const n = p.length
  let d = 'M' + mid(p[n - 1]!, p[0]!)
  for (let i = 0; i < n; i++) d += `Q${fmt(p[i]!.x)} ${fmt(p[i]!.y)} ${mid(p[i]!, p[(i + 1) % n]!)}`
  return d + 'Z'
}

/** Outlines this small are straight-edged on purpose (Studio's "Straight edges"). */
const STRAIGHT_MAX_POINTS = 8

function perimeter(pts: Array<{ x: number; y: number }>, closed: boolean): number {
  let len = 0
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y)
  if (closed && pts.length > 2) len += Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y)
  return Math.ceil(len) + 2
}

/** A line of text that types in place: the hidden full copy holds the box at its final size. */
function typedLine(cls: string, text: string): { el: HTMLElement; node: Text; text: string } {
  const el = document.createElement('p')
  el.className = cls
  const ghost = document.createElement('span')
  ghost.className = 'vw-spot__ghost'
  ghost.textContent = text
  const typed = document.createElement('span')
  typed.className = 'vw-spot__typed'
  typed.setAttribute('aria-hidden', 'true')
  const node = document.createTextNode('')
  typed.appendChild(node)
  el.append(ghost, typed)
  return { el, node, text }
}

export function runSpotlight(viewer: any, obj: SpotlightObject, opts: RunOptions): SpotlightRun {
  const reduce = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const lite = opts.lite
  const container: HTMLElement = viewer.container
  const adapter: any = viewer.adapter
  const voice = opts.voice
  const look = validStyle(obj.style)
  /** The outline's core: white by default, else the chosen colour. */
  const lineStops: ReadonlyArray<readonly [string, string]> = look
    ? [['0', look.color], ['1', look.color]]
    : [['0', '#ffffff'], ['0.5', '#f4f4f5'], ['1', '#e4e4e7']]
  const zoom0: number = viewer.getZoomLevel?.() ?? 50

  let state: 'moving' | 'open' | 'closed' = 'moving'
  let root: HTMLElement | null = null
  let tl: gsap.core.Timeline | null = null
  let linger: gsap.core.Tween | null = null
  let starter = 0
  let landed = { yaw: obj.yaw, pitch: obj.pitch, zoom: obj.zoom }
  /** Folded to a small label by a tap (phones): the outline stays, the panel waits. */
  let mini = false
  /**
   * Wider than the view: the camera lands on its left end and glides once to
   * the right end while the text and voice run (`gliding`); the outline then
   * follows the view, redrawn each frame (`live`), since it never sits still.
   */
  let live = false
  let gliding = false
  let fold: ((on: boolean) => void) | null = null
  let small = false
  /** Folded: redraw the following outline (after the view moved). */
  let trackRedraw: (() => void) | null = null
  /** When the folded view was last looked around (the auto close waits for a pause). */
  let lastLook = 0
  const awayFromLanding = () => {
    const p = viewer.getPosition?.()
    const z = viewer.getZoomLevel?.() ?? landed.zoom
    if (!p) return false
    const dy = Math.abs(Math.atan2(Math.sin(p.yaw - landed.yaw), Math.cos(p.yaw - landed.yaw)))
    return dy > MOVE_EPS || Math.abs(p.pitch - landed.pitch) > MOVE_EPS || Math.abs(z - landed.zoom) > ZOOM_EPS
  }
  const offs: Array<() => void> = []
  liveRuns++

  const on = (target: any, type: string, fn: (e: any) => void, o?: AddEventListenerOptions) => {
    target.addEventListener(type, fn, o)
    liveListeners++
    offs.push(() => { try { target.removeEventListener(type, fn, o) } catch { /* viewer gone */ } liveListeners-- })
  }

  // ── 1. Camera: PSV's own animate. Tiles swept past aren't worth loading,
  // and the sharper tiles for the zoomed view wait until the outline is drawn:
  // their uploads made the landing frames 40-150 ms at 4x CPU throttle. ──
  const inset = Math.max(0, opts.bottomInset ?? 0)
  // Phones: the sheet's estimated height is covered too, so the object is
  // framed in the view above it.
  const size0 = viewer.state?.size
  const w0: number = size0?.width || container.clientWidth || 0
  const h0: number = size0?.height || container.clientHeight || 0
  const sheet0 = w0 > 0 && w0 < SHEET_MAX_W
  // The visit's bar has the words (phones): no sheet, no strip, no label.
  const external = sheet0 && !!opts.onText
  // Too wide for the phone's view: the sheet shows the whole object in a strip.
  const stripSrc: string = sheet0 && !external && overflowsWidth(viewer, obj, w0, h0) ? (viewer.config?.panorama?.baseUrl || '') : ''
  const overview: OverviewFrame | null = stripSrc ? overviewFrame(obj.polygon, obj.yaw) : null
  const stripHeight = (sheetW: number) => (overview ? Math.round((sheetW - STRIP_INNER) / overview.aspect) : 0)
  const frameInset = sheet0 && !external
    ? inset + SHEET_GAP + Math.min(Math.round(h0 * SHEET_MAX_SHARE), panelHeight(obj, sheetWidth(w0), !!opts.ask, stripHeight(sheetWidth(w0)))) + 8
    : inset
  const zoomTo = fitZoom(viewer, obj, frameInset, sheet0)
  const shape = obj.polygon.map(([yaw, pitch]) => ({ yaw, pitch }))
  const toPitch = framedPitch(viewer, obj, frameInset, zoomTo)
  // Too wide to see at once: start at its left end (the glide goes right).
  const ends = reduce ? null : panEnds(viewer, [shape], zoomTo, toPitch)
  const to = ends ? ends.left : { yaw: obj.yaw, pitch: toPitch }
  let tilesHeld = true
  const releaseTiles = () => { if (tilesHeld) { tilesHeld = false; adapter?.vwHoldTiles?.(false) } }
  adapter?.vwHoldTiles?.(true)
  let anim: any = null
  try {
    anim = viewer.animate({ ...to, zoom: zoomTo, speed: cameraMoveMs({ viewer } as any, to) })
  } catch { anim = null }
  const voiceLen = voiceSeconds(voice, opts.voiceWaitMs)
  /** Focus mode (shared/focus): the dim painted on the sphere and the camera hold. */
  let focus: FocusSession | null = null

  Promise.resolve(anim).then(async (ok: unknown) => {
    if (state !== 'moving') return
    // Cancelled: the visitor took the camera (or PSV couldn't animate).
    if (ok !== true) { dismiss('cancelled'); return }
    // Focus for an object that doesn't fit the screen (or one marked focus):
    // the rest dims and stays dimmed while the visitor looks along it, the
    // camera can't wander off, and one sweep shows it end to end first.
    if (ends || wantsFocus()) {
      focus = startFocus(viewer, [shape], { lite })
      if (ends) live = true // the glide runs with the text (see open)
      else if (focus.wide && !reduce) {
        releaseTiles() // the sweep shows the whole object: its tiles are worth loading
        await focus.sweep()
        if (state !== 'moving') return
      }
    }
    const p = viewer.getPosition?.()
    landed = { yaw: p?.yaw ?? obj.yaw, pitch: p?.pitch ?? obj.pitch, zoom: viewer.getZoomLevel?.() ?? obj.zoom }
    const secs = (await voiceLen) ?? readingSeconds(obj)
    // Build in a task of its own just after a frame, not inside PSV's last
    // camera frame (which is where animate() resolves).
    await new Promise<void>(r => requestAnimationFrame(() => setTimeout(r, 0)))
    if (state !== 'moving') return
    open(secs, voice && Number.isFinite(voice.duration) ? voice : null)
  })

  /** Left end → right end, once, timed to the narration; it stays at the right end. */
  function startGlide(totalS: number) {
    if (!ends || !focus || state !== 'open') return
    releaseTiles() // everything along the way is shown: its tiles are worth loading
    gliding = true
    const ms = Math.min(14000, Math.max(3000, totalS * 1000 * 0.9))
    focus.glide(ends.right, ms).then(() => {
      gliding = false
      if (state !== 'open') return
      const p = viewer.getPosition?.()
      landed = { yaw: p?.yaw ?? landed.yaw, pitch: p?.pitch ?? landed.pitch, zoom: viewer.getZoomLevel?.() ?? landed.zoom }
      trackRedraw?.()
    })
  }

  /** The object is bigger than the view at the landed zoom, or marked focus. */
  function wantsFocus(): boolean {
    if (obj.focus) return true
    const box = focusBox([obj.polygon.map(([yaw, pitch]) => ({ yaw, pitch }))])
    if (!box) return false
    try {
      const v = viewer.dataHelper.zoomLevelToFov(viewer.getZoomLevel())
      const hv = viewer.dataHelper.vFovToHFov(v)
      return needsPanning(box, (hv * Math.PI) / 180, (v * Math.PI) / 180)
    } catch { return false }
  }

  // ── 2. Build the overlay once, then play it. ──
  function open(totalS: number, playVoice: HTMLAudioElement | null) {
    // PSV's own record of its size: reading clientWidth here would force a layout.
    const size = viewer.state?.size
    const w: number = size?.width || container.clientWidth
    const h: number = size?.height || container.clientHeight
    // The part of the view not covered at the bottom (the panel stays inside it).
    const hv = Math.max(h * 0.4, h - inset)
    const pts = obj.polygon
      .map(([yaw, pitch]) => { try { return viewer.dataHelper.sphericalCoordsToViewerCoords({ yaw, pitch }) } catch { return null } })
      .filter((q: any): q is { x: number; y: number } => !!q && Number.isFinite(q.x) && Number.isFinite(q.y))
    if (pts.length < 3 || !w || !h) { dismiss('cancelled'); return }

    const xs = pts.map(q => q.x)
    const ys = pts.map(q => q.y)
    const bx0 = Math.min(...xs); const bx1 = Math.max(...xs)
    const by0 = Math.min(...ys); const by1 = Math.max(...ys)
    const cy = (by0 + by1) / 2
    // Smoothed (the curve is no longer than the polygon, so its perimeter
    // still covers the dash that draws it on).
    const pathD = (ox: number, oy: number) => smoothClosedD(pts, ox, oy)

    root = document.createElement('div')
    root.className = 'vw-spot' + (lite ? ' vw-spot--lite' : '')
    // The owner's chosen look (editor): the outline's colour and its glow.
    if (look) {
      root.classList.add(`vw-spot--glow-${look.glow}`)
      root.style.setProperty('--vw-spot-hl', look.color)
      root.style.setProperty('--vw-spot-ink', look.color)
    }
    small = w < SHEET_MAX_W
    const useSheet = small && !external
    // Phones: the sheet follows the line being read, like lyrics, until the
    // visitor scrolls it themselves; a fade at its foot while there's more.
    let sheetPanel: HTMLElement | null = null
    let sheetFollow = true
    const markMore = () => {
      const p = sheetPanel
      if (!p) return
      p.classList.toggle('vw-spot__panel--more', p.scrollTop + p.clientHeight < p.scrollHeight - 6)
    }
    const followLine = (el: HTMLElement) => {
      const p = sheetPanel
      if (!p || !sheetFollow || p.scrollHeight <= p.clientHeight + 2) return
      const top = el.getBoundingClientRect().top - p.getBoundingClientRect().top + p.scrollTop
      // The new line near the top third, so the reader sees it and what follows.
      const to = Math.max(0, Math.min(p.scrollHeight - p.clientHeight, top - p.clientHeight * 0.3))
      if (Math.abs(to - p.scrollTop) < 4) return
      p.scrollTo({ top: to, behavior: reduce ? 'auto' : 'smooth' })
    }

    // Dim layer: the whole view with the object cut out. Static; only fades.
    const dim = svg('svg', { class: 'vw-spot__dim', width: w, height: h, viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' })
    dim.appendChild(svg('path', { d: `M0 0H${w}V${h}H0Z` + pathD(0, 0), 'fill-rule': 'evenodd' }))

    // Outline: an SVG the size of the object (+ room for the brackets).
    // Room round the object for the aura (it spreads ~20 px out) and the brackets.
    const pad = 24
    const ow = Math.ceil(bx1 - bx0) + pad * 2
    const oh = Math.ceil(by1 - by0) + pad * 2
    const ox = bx0 - pad
    const oy = by0 - pad
    const outline = svg('svg', { class: 'vw-spot__outline', width: ow, height: oh, viewBox: `0 0 ${ow} ${oh}`, 'aria-hidden': 'true' })
    outline.style.transform = `translate(${fmt(ox)}px, ${fmt(oy)}px)`
    const d = pathD(ox, oy)
    const len = perimeter(pts, true)
    // A soft dark shadow outside the object (stacked strokes, widest and
    // faintest first: a blur's look without a filter), then a thin white
    // core on top. Neutral, so it reads on any wall.
    const defs = svg('defs', {})
    outline.appendChild(defs)
    const gradId = `vw-spot-grad-${obj.id}`.replace(/[^\w-]/g, '')
    const grad = svg('linearGradient', { id: gradId, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: ow, y2: oh })
    for (const [offset, color] of lineStops) {
      grad.appendChild(svg('stop', { offset, 'stop-color': color }))
    }
    defs.appendChild(grad)
    // An aura: the halos are clipped to outside the object (the box minus the
    // shape, even-odd), so the glow spreads outward and the object stays clean.
    const auraId = `vw-spot-aura-${obj.id}`.replace(/[^\w-]/g, '')
    const auraClip = svg('clipPath', { id: auraId })
    auraClip.appendChild(svg('path', { d: `M0 0H${ow}V${oh}H0Z` + d, 'clip-rule': 'evenodd' }))
    defs.appendChild(auraClip)
    const aura = svg('g', { 'clip-path': `url(#${auraId})` })
    const strokes: SVGPathElement[] = []
    for (const n of lite ? [2, 4, 6] : [1, 2, 3, 4, 5, 6]) {
      const halo = svg('path', { d, class: `vw-spot__halo vw-spot__halo--${n}`, 'stroke-dasharray': len, 'stroke-dashoffset': len })
      aura.appendChild(halo)
      strokes.push(halo)
    }
    const line = svg('path', { d, class: 'vw-spot__line', 'stroke-dasharray': len, 'stroke-dashoffset': len })
    line.style.stroke = `url(#${gradId})` // inline: the class's stroke would win over an attribute
    strokes.push(line)
    let scan: SVGRectElement | null = null
    outline.append(aura, line)
    // Corner brackets round the object: drawn once, fade in.
    const k = Math.min(14, (ow - pad) / 4, (oh - pad) / 4)
    const e = pad - 10 // brackets 10 px out from the object, as before
    const L = e; const R = ow - e; const T = e; const B = oh - e
    const corners = svg('path', {
      class: 'vw-spot__corners',
      d: `M${L} ${T + k}V${T}H${L + k}M${R - k} ${T}H${R}V${T + k}M${R} ${B - k}V${B}H${R - k}M${L + k} ${B}H${L}V${B - k}`,
    })
    outline.appendChild(corners)
    if (!lite) {
      // Scan line: a bar sweeping down inside the outline, once.
      const clipId = `vw-spot-clip-${obj.id}`.replace(/[^\w-]/g, '')
      const clip = svg('clipPath', { id: clipId })
      clip.appendChild(svg('path', { d }))
      defs.appendChild(clip)
      const g = svg('g', { 'clip-path': `url(#${clipId})` })
      scan = svg('rect', { class: 'vw-spot__scan', x: 0, y: pad - 3, width: ow, height: 3 })
      g.appendChild(scan)
      outline.appendChild(g)
    }

    // Panel: fixed width. Its box is placed by a static wrapper; GSAP only
    // moves the panel inside it (so it never has to read the wrapper's position).
    const wrapEl = document.createElement('div')
    wrapEl.className = 'vw-spot__wrap'
    const panel = document.createElement('div')
    panel.className = 'vw-spot__panel'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-label', obj.title)
    const head = document.createElement('div')
    head.className = 'vw-spot__head'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'vw-spot__x'
    close.setAttribute('aria-label', SPOT_TEXT.close)
    close.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
    const sr = document.createElement('p')
    sr.className = 'vw-spot__sr'
    sr.textContent = [obj.title, ...obj.lines].join(' ')
    const title = typedLine('vw-spot__title', obj.title)
    const lines = obj.lines.map(t => typedLine('vw-spot__ln', t))
    // The tag (Studio's optional small word) sits over the title; without
    // one, the title leads the panel, beside the close button.
    if (obj.label) {
      const label = document.createElement('span')
      label.className = 'vw-spot__label'
      label.textContent = obj.label
      head.append(label, close)
      panel.append(head, sr, title.el, ...lines.map(l => l.el))
    } else {
      head.classList.add('vw-spot__head--title')
      head.append(title.el, close)
      panel.append(head, sr, ...lines.map(l => l.el))
    }
    // Phones, an object wider than the view: the whole of it at a glance.
    let stripH = 0
    if (useSheet && overview) {
      stripH = stripHeight(sheetWidth(w))
      panel.append(buildStrip(overview, sheetWidth(w) - STRIP_INNER, stripH))
    }
    if (opts.edit && !opts.ask) {
      const ed = document.createElement('button')
      ed.type = 'button'
      ed.className = 'vw-spot__ask vw-spot__ask--edit'
      ed.textContent = SPOT_TEXT.edit
      on(ed, 'click', (e: Event) => { e.stopPropagation(); opts.edit?.() })
      panel.append(ed)
    }
    // "Ask about this": not typed, it's there with the panel.
    if (opts.ask) {
      const ask = document.createElement('button')
      ask.type = 'button'
      ask.className = 'vw-spot__ask'
      ask.setAttribute('aria-label', SPOT_TEXT.askAria(obj.title))
      ask.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'
      const askText = document.createElement('span')
      askText.textContent = SPOT_TEXT.ask
      ask.append(askText)
      on(ask, 'click', (e: Event) => { e.stopPropagation(); opts.ask?.() })
      panel.append(ask)
    }
    const panelW = useSheet ? sheetWidth(w) : Math.min(320, w - 32)
    wrapEl.style.width = `${panelW}px`
    wrapEl.appendChild(panel)
    const ph = panelHeight(obj, panelW, !!(opts.ask || opts.edit), stripH)

    const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
    let px: number; let py: number
    let dir = 1
    let leader: SVGSVGElement | null = null
    let lpath: SVGPathElement | null = null
    let dot: SVGCircleElement | null = null
    let llen = 0
    if (useSheet) {
      // A bottom sheet, the full text always readable (it scrolls past its cap).
      // The box is the cap's height with the panel pinned to its bottom, so
      // nothing needs measuring.
      const maxH = Math.round(h * SHEET_MAX_SHARE)
      px = (w - panelW) / 2
      py = h - inset - SHEET_GAP - maxH
      wrapEl.style.height = `${maxH}px`
      wrapEl.classList.add('vw-spot__wrap--up', 'vw-spot__wrap--sheet')
      panel.style.maxHeight = `${maxH}px`
      // Longer than the sheet: a fade (with a chevron) at its foot says there's
      // more, until the visitor has reached the end.
      const fade = document.createElement('div')
      fade.className = 'vw-spot__fade'
      fade.setAttribute('aria-hidden', 'true')
      fade.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      panel.append(fade)
      sheetPanel = panel
      on(panel, 'scroll', markMore, { passive: true })
      // The visitor scrolls the text themselves: stop following the voice.
      const mine = () => { sheetFollow = false }
      on(panel, 'touchstart', mine, { passive: true })
      on(panel, 'wheel', mine, { passive: true })
      requestAnimationFrame(markMore)
    } else {
      // Where the panel goes: beside the object if there's room, else under or over it.
      const gap = SHOW_LEADER ? 56 : 32
      const margin = 16
      let side: 'right' | 'left' | 'below' | 'above'
      if (bx1 + gap + panelW <= w - margin) side = 'right'
      else if (bx0 - gap - panelW >= margin) side = 'left'
      else side = (hv - by1 >= by0) ? 'below' : 'above'
      let anchor: { x: number; y: number }
      let attach: { x: number; y: number }
      const pick = (score: (q: { x: number; y: number }) => number) => pts.reduce((best, q) => (score(q) > score(best) ? q : best), pts[0]!)
      if (side === 'right' || side === 'left') {
        px = side === 'right' ? bx1 + gap : bx0 - gap - panelW
        py = clamp(cy - ph / 2 - 24, margin, hv - ph - margin)
        anchor = side === 'right' ? pick(q => q.x - (q.y - by0) * 0.6) : pick(q => -q.x - (q.y - by0) * 0.6)
        attach = { x: side === 'right' ? px : px + panelW, y: py + 30 }
      } else {
        px = clamp((bx0 + bx1) / 2 - panelW / 2, margin, w - panelW - margin)
        py = side === 'below' ? Math.min(by1 + gap, hv - ph - margin) : Math.max(by0 - gap - ph, margin)
        anchor = side === 'below' ? pick(q => q.y) : pick(q => -q.y)
        attach = { x: clamp(anchor.x, px + 20, px + panelW - 20), y: side === 'below' ? py : py + ph }
      }
      dir = side === 'left' ? -1 : 1
      // Over the object, the leader meets the panel's bottom edge: pin the panel
      // to the bottom of a box of the estimated height so that edge is exact.
      if (side === 'above') { wrapEl.style.height = `${ph}px`; wrapEl.classList.add('vw-spot__wrap--up') }

      // Leader line: anchor → elbow → panel, in its own small SVG. Off for
      // now (the outline and the panel beside it read as one without it);
      // SHOW_LEADER brings it back.
      if (SHOW_LEADER) {
      const elbow = side === 'right' || side === 'left'
        ? { x: attach.x - dir * 22, y: attach.y }
        : { x: attach.x, y: attach.y }
      const lp = [anchor, elbow, attach]
      const lx0 = Math.min(...lp.map(q => q.x)) - 6
      const ly0 = Math.min(...lp.map(q => q.y)) - 6
      const lw = Math.ceil(Math.max(...lp.map(q => q.x)) - lx0) + 6
      const lh = Math.ceil(Math.max(...lp.map(q => q.y)) - ly0) + 6
      leader = svg('svg', { class: 'vw-spot__leader', width: lw, height: lh, viewBox: `0 0 ${lw} ${lh}`, 'aria-hidden': 'true' })
      leader.style.transform = `translate(${fmt(lx0)}px, ${fmt(ly0)}px)`
      llen = perimeter(lp, false)
      lpath = svg('path', {
        d: 'M' + lp.map(q => `${fmt(q.x - lx0)} ${fmt(q.y - ly0)}`).join('L'),
        'stroke-dasharray': llen, 'stroke-dashoffset': llen,
      })
      dot = svg('circle', { cx: fmt(anchor.x - lx0), cy: fmt(anchor.y - ly0), r: 3, opacity: 0 })
      leader.append(lpath, dot)
      }
    }
    wrapEl.style.transform = `translate(${fmt(px)}px, ${fmt(py)}px)`
    // Focused, the dim is painted on the sphere (it follows the view); the
    // screen one would only be right until the first drag.
    root.append(...(focus ? [] : [dim]), outline, ...(leader ? [leader] : []), ...(external ? [] : [wrapEl]))
    /** What steps aside when it folds: the panel and its leader. */
    const aside: Element[] = leader ? [panel, leader] : [panel]

    // The small label the panel folds into (a drag or zoom anywhere, or a
    // tap on a phone). Tapping it opens the panel again; the outline stays
    // up the whole time and follows the view while folded.
    {
      const pill = document.createElement('button')
      pill.type = 'button'
      pill.className = 'vw-spot__pill'
      pill.style.bottom = `${Math.round(inset) + 14}px`
      pill.innerHTML = '<span class="vw-spot__pill-dot" aria-hidden="true"></span>'
      const name = document.createElement('span')
      name.className = 'vw-spot__pill-name'
      name.textContent = obj.title
      // Wider than the screen (a car park on a phone): say it can be looked along.
      if (bx0 < -4 || bx1 > w + 4) {
        const hint = document.createElement('small')
        hint.textContent = SPOT_TEXT.dragHint
        name.append(hint)
      }
      pill.append(name)
      const more = document.createElement('span')
      more.className = 'vw-spot__pill-more'
      more.textContent = SPOT_TEXT.read
      pill.append(more)
      if (external) pill.hidden = true // the words stay in the visit's bar
      pill.setAttribute('aria-label', SPOT_TEXT.showDescription(obj.title))
      for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) on(pill, t, (e: Event) => e.stopPropagation(), t === 'touchstart' || t === 'wheel' ? { passive: true } : undefined)
      on(pill, 'click', (e: Event) => { e.stopPropagation(); fold?.(false) })
      root.append(pill)
      // Folded, the view can be dragged and zoomed: a full-view outline then
      // follows the object (redrawn on the next frame after each move; only a
      // thin path, the dim is hidden while folded).
      // The same aura as the outline: halos clipped to outside the shape (the
      // clip's path is redrawn with it), a bright edge on top.
      const track = svg('svg', { class: 'vw-spot__track', width: w, height: h, viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' })
      const tDefs = svg('defs', {})
      const tClipId = `vw-spot-taura-${obj.id}`.replace(/[^\w-]/g, '')
      const tClip = svg('clipPath', { id: tClipId })
      const tClipPath = svg('path', { d: '', 'clip-rule': 'evenodd' })
      tClip.appendChild(tClipPath)
      const tGrad = svg('linearGradient', { id: `${tClipId}-g`, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: w, y2: h })
      for (const [offset, color] of lineStops) tGrad.appendChild(svg('stop', { offset, 'stop-color': color }))
      tDefs.append(tClip, tGrad)
      const tAura = svg('g', { 'clip-path': `url(#${tClipId})` })
      const trackHalos = (lite ? [2, 4, 6] : [1, 2, 3, 4, 5, 6]).map(n => svg('path', { class: `vw-spot__halo vw-spot__halo--${n}`, d: '' }))
      tAura.append(...trackHalos)
      const trackPath = svg('path', { class: 'vw-spot__line', d: '' })
      trackPath.style.stroke = `url(#${tClipId}-g)`
      track.append(tDefs, tAura, trackPath)
      const setTrack = (d: string, closed: boolean) => {
        trackPath.setAttribute('d', d)
        for (const p of trackHalos) p.setAttribute('d', d)
        // Clip only round a whole shape (a broken one has no inside).
        tClipPath.setAttribute('d', closed ? `M0 0H${w}V${h}H0Z` + d : `M0 0H${w}V${h}H0Z`)
      }
      let trackFrame = 0
      const drawTrack = () => {
        trackFrame = 0
        if (!mini && !live) return
        const cam = viewer.getPosition?.()
        if (!cam) return
        const dir = [Math.cos(cam.pitch) * Math.sin(cam.yaw), Math.sin(cam.pitch), Math.cos(cam.pitch) * Math.cos(cam.yaw)]
        const n = obj.polygon.length
        const pts2 = obj.polygon.map(([yaw, pitch]) => {
          const v = [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)]
          // Points behind (or far to the side of) the camera project badly: skipped.
          if (v[0]! * dir[0]! + v[1]! * dir[1]! + v[2]! * dir[2]! < 0.15) return null
          try { const q = viewer.dataHelper.sphericalCoordsToViewerCoords({ yaw, pitch }); return Number.isFinite(q?.x) && Number.isFinite(q?.y) ? q : null } catch { return null }
        })
        if (pts2.every(Boolean)) {
          setTrack(smoothClosedD(pts2 as Array<{ x: number; y: number }>, 0, 0), true)
          return
        }
        let d = ''
        let at = -1
        for (let i = 0; i < n; i++) {
          const a = pts2[i], b = pts2[(i + 1) % n]
          if (!a || !b) continue
          if (at !== i) d += `M${fmt(a.x)} ${fmt(a.y)}`
          d += `L${fmt(b.x)} ${fmt(b.y)}`
          at = (i + 1) % n
        }
        setTrack(d, false)
      }
      trackRedraw = () => { if ((mini || live) && !trackFrame) trackFrame = requestAnimationFrame(drawTrack) }
      // Live: the moving outline stands in for the still one from the start.
      if (live) {
        root.insertBefore(track, outline)
        drawTrack()
        gsap.set(outline, { autoAlpha: 0 })
        gsap.fromTo(track, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, delay: 0.1 })
      }
      offs.push(() => { if (trackFrame) cancelAnimationFrame(trackFrame) })
      let returning = false
      fold = (on: boolean) => {
        if (state !== 'open' || on === mini || returning) return
        if (on) {
          // A drag during the intro: finish it at once, or its tweens would
          // bring the panel back over the fold (the text is all there on Read).
          if (tl?.isActive()) tl.progress(1)
          mini = true
          lastLook = performance.now()
          root?.classList.add('vw-spot--mini')
          if (!track.parentNode) root?.insertBefore(track, outline)
          drawTrack()
          gsap.set(outline, { autoAlpha: 0 })
          gsap.set(track, { autoAlpha: 1 })
          // The panel, its leader and the dim step aside; the outline stays.
          gsap.to(aside, { autoAlpha: 0, duration: 0.2, overwrite: 'auto' })
          gsap.to(dim, { opacity: 0, duration: 0.25, overwrite: 'auto' })
          gsap.fromTo(pill, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.2 })
          pill.focus({ preventScroll: true })
          return
        }
        // Back to the panel: first back to where it was drawn, if the view moved.
        const unfold = () => {
          returning = false
          if (state !== 'open') return
          mini = false
          root?.classList.remove('vw-spot--mini')
          if (!live) {
            gsap.set(track, { autoAlpha: 0 })
            gsap.set(outline, { autoAlpha: 1 })
          }
          gsap.to(aside, { autoAlpha: 1, duration: 0.2, overwrite: 'auto' })
          gsap.to(dim, { opacity: 1, duration: 0.25, overwrite: 'auto' })
          gsap.to(pill, { autoAlpha: 0, y: 8, duration: 0.2 })
        }
        if (awayFromLanding()) {
          returning = true
          gsap.to(pill, { autoAlpha: 0, duration: 0.15 })
          let back: any = null
          try { back = viewer.animate({ yaw: landed.yaw, pitch: landed.pitch, zoom: landed.zoom, speed: reduce ? 250 : 500 }) } catch { back = null }
          Promise.resolve(back).then(unfold, unfold)
        } else unfold()
      }
    }
    container.appendChild(root)

    // Text: one counter drives the typing (the title goes three times faster).
    const titleW = obj.title.length / 3
    const linesN = lines.reduce((n, l) => n + l.text.length, 0)
    const weight = titleW + linesN
    let shown = -1
    const showUpTo = (n: number) => {
      const c = Math.floor(n * 100) / 100
      if (c === shown) return
      shown = c
      if (external) opts.onProgress?.(weight > 0 ? Math.min(1, n / weight) : 1)
      const tc = Math.min(obj.title.length, Math.floor(Math.min(n, titleW) * 3))
      if (title.node.data.length !== tc) title.node.data = obj.title.slice(0, tc)
      let rest = Math.max(0, Math.floor(n - titleW))
      let typing = -1
      lines.forEach((l, i) => {
        const c2 = Math.min(l.text.length, rest)
        if (l.node.data.length !== c2) l.node.data = l.text.slice(0, c2)
        if (typing < 0 && c2 > 0 && c2 < l.text.length) typing = i
        rest -= c2
      })
      if (typing >= 0 && typing !== followed) { followed = typing; followLine(lines[typing]!.el) }
    }
    let followed = -1

    // Close controls (the panel must not turn the panorama under it).
    const stop = (e: Event) => e.stopPropagation()
    on(panel, 'pointerdown', stop)
    on(panel, 'mousedown', stop)
    on(panel, 'touchstart', stop, { passive: true })
    on(panel, 'wheel', stop, { passive: true })
    on(close, 'click', (e: Event) => { e.stopPropagation(); dismiss('close') })

    state = 'open'
    const D = lite ? 0.6 : 1
    const lingerS = opts.lingerS ?? LINGER_S
    // Done reading: it closes by itself, a little later if the visitor folded
    // it to look at the object.
    const autoClose = () => {
      if (closeLightbox) { linger = gsap.delayedCall(2, autoClose); return }
      if (mini) {
        const idle = (performance.now() - lastLook) / 1000
        if (idle < MINI_LINGER_S) { linger = gsap.delayedCall(MINI_LINGER_S - idle + 0.1, autoClose); return }
      }
      dismiss('done')
    }

    // The overlay goes in now (invisible) and starts moving two frames later:
    // the next frame lays it out as part of its normal rendering, and only
    // then does GSAP touch it, so its first reads find nothing to recompute
    // and the insert and the first tween never share a frame. Every tween
    // gives its start value (fromTo), so GSAP doesn't need to read them anyway.
    starter = requestAnimationFrame(() => { starter = requestAnimationFrame(start) })
    const start = () => {
      starter = 0
      if (state !== 'open') return
      // The glide starts with the text and the voice: it shows the object
      // end to end while it's being described.
      if (live) startGlide(totalS)
      if (external) opts.onText?.(obj)
      if (reduce) {
        // No tracing, no typing: it's simply there, with the voice.
        gsap.set(leader ? [dim, corners, leader] : [dim, corners], { opacity: 1 })
        gsap.set(panel, { opacity: 1, x: 0, y: 0 })
        gsap.set(lpath ? [...strokes, lpath] : strokes, { attr: { 'stroke-dashoffset': 0 } })
        dot?.setAttribute('opacity', '1')
        showUpTo(weight)
        releaseTiles()
        playVoice?.play().catch(() => {})
        linger = gsap.delayedCall(totalS + lingerS, autoClose)
        return
      }
      const typeStart = 1.15 * D
      const textEnd = Math.max(typeStart + weight / MAX_CPS, totalS)
      dim.style.willChange = 'opacity'
      panel.style.willChange = 'opacity, transform'
      tl = gsap.timeline({ onComplete: () => { linger = gsap.delayedCall(lingerS, autoClose) } })
      tl.fromTo(dim, { opacity: 0 }, { opacity: 1, duration: 0.45 * D, ease: 'power2.out' }, 0)
      tl.fromTo(strokes, { attr: { 'stroke-dashoffset': len } }, { attr: { 'stroke-dashoffset': 0 }, duration: 0.9 * D, ease: 'power2.inOut' }, 0.1 * D)
      tl.fromTo(corners, { opacity: 0 }, { opacity: 1, duration: 0.3 * D }, 0.25 * D)
      if (scan) {
        // A bar sweeping down the outline (its y attribute: no SVG transform to parse).
        tl.fromTo(scan, { opacity: 0.9, attr: { y: pad - 3 } }, { attr: { y: oh - pad }, duration: 0.9, ease: 'none', immediateRender: false }, 0.3)
        tl.to(scan, { opacity: 0, duration: 0.2 }, 1.1)
      }
      if (leader && lpath && dot) {
        tl.fromTo(leader, { opacity: 0 }, { opacity: 1, duration: 0.01, immediateRender: false }, 0.8 * D)
        tl.fromTo(lpath, { attr: { 'stroke-dashoffset': llen } }, { attr: { 'stroke-dashoffset': 0 }, duration: 0.35 * D, ease: 'power1.out' }, 0.8 * D)
        tl.fromTo(dot, { attr: { opacity: 0 } }, { attr: { opacity: 1 }, duration: 0.2 * D }, 0.8 * D)
      }
      // The sheet rises a little; the side panel slides in from the object.
      if (useSheet) tl.fromTo(panel, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.2 * D, ease: 'power2.out' }, 0.8 * D)
      else tl.fromTo(panel, { opacity: 0, x: dir * 10 }, { opacity: 1, x: 0, duration: 0.3 * D, ease: 'power2.out' }, 1.05 * D)
      tl.call(releaseTiles, undefined, 1.2 * D)
      tl.call(() => { dim.style.willChange = ''; panel.style.willChange = '' }, undefined, 1.4 * D)
      const counter = { n: 0 }
      tl.fromTo(counter, { n: 0 }, { n: weight, duration: textEnd - typeStart, ease: 'none', onUpdate: () => showUpTo(counter.n) }, typeStart)
      playVoice?.play().catch(() => { /* no sound allowed: the text still runs */ })
    }

    // Looking around folds it (it doesn't close): the panel steps aside and the
    // outline follows the object, so something wider than the screen can be
    // looked along. The label brings the panel back.
    const moved = () => {
      if (gliding) { trackRedraw?.(); return }
      if (live && !mini && !awayFromLanding()) { trackRedraw?.(); return }
      if (mini) { lastLook = performance.now(); trackRedraw?.(); return }
      if (!awayFromLanding()) return
      if (fold) fold(true)
      else dismiss('moved')
    }
    on(viewer, 'position-updated', moved)
    on(viewer, 'zoom-updated', moved)
    on(viewer, 'size-updated', () => dismiss('moved'))
    on(document, 'visibilitychange', () => { if (document.hidden) dismiss('hidden') })
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (closeLightbox) closeLightbox()
      else dismiss('close')
    })
  }

  // ── Phones, an object wider than the view: the whole of it at a glance. ──
  /** The drawn picture (shared by the strip and the full-screen view). */
  let overviewCanvas: HTMLCanvasElement | null = null
  let closeLightbox: (() => void) | null = null
  /** Keeps a touch, click or wheel on our own UI from reaching the panorama. */
  const shield = (el: HTMLElement) => {
    const stop = (e: Event) => e.stopPropagation()
    for (const t of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) on(el, t, stop)
    for (const t of ['touchstart', 'touchmove', 'touchend', 'wheel']) on(el, t, stop, { passive: true })
  }

  /** The picture with the outline glowing on it and the rest dimmed, W × H CSS px. */
  function overviewArt(frame: OverviewFrame, W: number, H: number): SVGSVGElement {
    const pr = projectTo(frame, W, H)
    const pts = obj.polygon.map(([yaw, pitch]) => pr(yaw, pitch)).filter((q): q is { x: number; y: number } => !!q)
    const art = svg('svg', { viewBox: `0 0 ${fmt(W)} ${fmt(H)}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' })
    if (pts.length < 3) return art
    const d = smoothClosedD(pts, 0, 0)
    art.appendChild(svg('path', { d: `M0 0H${fmt(W)}V${fmt(H)}H0Z` + d, 'fill-rule': 'evenodd', class: 'vw-spot__strip-dim' }))
    art.appendChild(svg('path', { d, class: 'vw-spot__strip-glow' }))
    art.appendChild(svg('path', { d, class: 'vw-spot__strip-line' }))
    return art
  }

  function buildStrip(frame: OverviewFrame, W: number, H: number): HTMLElement {
    const el = document.createElement('button')
    el.type = 'button'
    el.className = 'vw-spot__strip is-loading'
    el.style.height = `${H}px`
    el.setAttribute('aria-label', SPOT_TEXT.overview(obj.title))
    const zoomIcon = document.createElement('span')
    zoomIcon.className = 'vw-spot__strip-expand'
    zoomIcon.setAttribute('aria-hidden', 'true')
    zoomIcon.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    el.append(overviewArt(frame, W, H), zoomIcon)
    shield(el)
    on(el, 'click', () => { if (overviewCanvas) openLightbox(frame) })
    // Drawn after the panel is in (sliced between frames); 2× for sharp phones.
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    renderOverview(stripSrc, frame, Math.round(Math.max(W * dpr, 1400)), () => state === 'closed').then(c => {
      if (!c || state === 'closed') { if (!c) el.remove(); return }
      overviewCanvas = c
      const shown = document.createElement('canvas')
      shown.width = c.width; shown.height = c.height
      shown.getContext('2d')?.drawImage(c, 0, 0)
      el.insertBefore(shown, el.firstChild)
      el.classList.remove('is-loading')
    })
    return el
  }

  /** Full screen, like a photo: the picture at the screen's height, dragged along. */
  function openLightbox(frame: OverviewFrame) {
    if (closeLightbox || !overviewCanvas) return
    const vw = container.clientWidth, vh = container.clientHeight
    const H = Math.round(Math.min(vh - 150, Math.max(vw / frame.aspect, Math.min(420, vh * 0.55))))
    const W = Math.round(H * frame.aspect)
    const box = document.createElement('div')
    box.className = 'vw-spot-lb'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', SPOT_TEXT.overview(obj.title))
    const bar = document.createElement('div')
    bar.className = 'vw-spot-lb__bar'
    const name = document.createElement('p')
    name.className = 'vw-spot-lb__title'
    name.textContent = obj.title
    const x = document.createElement('button')
    x.type = 'button'
    x.className = 'vw-spot-lb__x'
    x.setAttribute('aria-label', SPOT_TEXT.close)
    x.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
    bar.append(name, x)
    const scroller = document.createElement('div')
    scroller.className = 'vw-spot-lb__scroll'
    const pic = document.createElement('div')
    pic.className = 'vw-spot-lb__pic'
    pic.style.width = `${W}px`
    pic.style.height = `${H}px`
    const cv = document.createElement('canvas')
    cv.width = overviewCanvas.width; cv.height = overviewCanvas.height
    cv.getContext('2d')?.drawImage(overviewCanvas, 0, 0)
    pic.append(cv, overviewArt(frame, W, H))
    scroller.append(pic)
    box.append(bar, scroller)
    if (W > vw) {
      const hint = document.createElement('p')
      hint.className = 'vw-spot-lb__hint'
      hint.textContent = SPOT_TEXT.dragAlong
      box.append(hint)
    }
    shield(box)
    container.appendChild(box)
    scroller.scrollLeft = Math.max(0, (W - vw) / 2)
    const close = () => {
      if (!closeLightbox) return
      closeLightbox = null
      box.remove()
    }
    on(x, 'click', close)
    // A tap on the dark round the picture closes it too.
    on(box, 'click', (e: Event) => { if (e.target === box || e.target === scroller) close() })
    closeLightbox = close
    x.focus({ preventScroll: true })
  }

  // ── 3. Close: kill the timeline, fade out, hand the camera back. ──
  function dismiss(reason: SpotlightEndReason) {
    if (state === 'closed') return
    const wasOpen = state === 'open'
    if (state === 'moving') {
      try { anim?.cancel?.() } catch { /* finished */ }
    }
    releaseTiles()
    // Free the camera before anything moves it (the zoom back out below, a walk).
    focus?.release(); focus = null
    state = 'closed'
    liveRuns--
    closeLightbox?.()
    for (const off of offs.splice(0)) off()
    if (starter) { cancelAnimationFrame(starter); starter = 0 }
    tl?.kill(); tl = null
    linger?.kill(); linger = null
    if (voice) { voice.pause(); voice.removeAttribute('src'); voice.load() }

    const el = root
    root = null
    if (el) {
      const instant = reduce || reason === 'hidden' || reason === 'scene' || reason === 'cancelled'
      if (instant) el.remove()
      else {
        el.style.willChange = 'opacity'
        gsap.to(el, { opacity: 0, duration: 0.25, ease: 'power1.out', onComplete: () => el.remove() })
      }
    }
    // Back out to the zoom the visitor had, still facing the object.
    if (wasOpen && (reason === 'close' || reason === 'tap' || reason === 'done') && zoom0 < landed.zoom - ZOOM_EPS) {
      try { viewer.animate({ yaw: landed.yaw, pitch: landed.pitch, zoom: zoom0, speed: reduce ? 250 : 600 }) } catch { /* noop */ }
    }
    opts.onEnd(reason)
  }

  /** A tap on the view: on a phone, fold first, close on the next one. */
  function tap() {
    if (state === 'open' && small && fold && !mini) { fold(true); return }
    dismiss('tap')
  }

  return { dismiss, tap }
}
