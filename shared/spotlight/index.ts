// Object Spotlight, the part that ships with the tour. It stays small: it
// knows which scenes have spotlight data (the tour data gives each such scene
// a spotlight_url: setSpotlightUrls), fetches a scene's JSON only when that
// scene opens, and listens for the visitor
// opening an object (a tap on it, its hint ring, or zooming in on it). The
// effect itself (GSAP and the overlay) is a separate chunk, imported the first
// time a spotlight opens: ./runSpotlight.ts.
//
// Data and script: scripts/spotlight/README.md. 3D plans: Notes/3d-render-spotlight.md.
import type { PsvViewerHandle } from '~/shared/utils/viewerAdapters/psvAdapter'
import { SPOTLIGHT_SCENES } from './scenes.generated'
import './hint.css'
import { SPOT_TEXT } from './strings'
import type { SpotlightEndReason, SpotlightObject, SpotlightRun, SpotlightScene } from './types'

export type { SpotlightObject, SpotlightScene } from './types'

export interface SpotlightHost {
  /** Something else owns the camera (a scene change, an info card, a guided visit, VR...). */
  isBlocked: () => boolean
  /** A spotlight opened / closed: hold and restore autorotate. */
  onStart: () => void
  onEnd: () => void
  /** Viewer in lite mode (weak device or slow network). */
  lite: () => boolean
  /**
   * A tap (or zoom) is about to open this object (its key). Return true when
   * something else plays it instead (a guided visit's bar on a phone), and
   * nothing opens here.
   */
  redirect?: (key: string) => boolean
  /**
   * The editor: rings can be dragged to a new spot (when a hotspot sits on
   * one, say). Each drop is announced with SPOTLIGHT_RING_EVENT on window.
   */
  editRings?: boolean
  /**
   * "Ask about this": opens WhatsApp to the owner about the object. Absent (or
   * returning false from canAsk) when the tour has no WhatsApp number.
   */
  ask?: (obj: SpotlightObject) => void
  canAsk?: () => boolean
  /** Editor: "Edit this highlight" in the panel of a highlight drawn in the editor (gets the hotspot id). */
  edit?: (hotspotId: string) => void
}

/** Fired on window when a ring is dropped in the editor: { sceneId, key, yaw, pitch } (radians). */
export const SPOTLIGHT_RING_EVENT = 'viewora:spotlight-ring'
export interface SpotlightRingMove { sceneId: string; key: string; yaw: number; pitch: number }

/** How a guided visit plays one: its own audio element (already allowed to play) and progress. */
export interface SpotlightPlayOptions {
  voice?: HTMLAudioElement | null
  /** Pixels covered at the bottom by the visit's bar: framed above it, panel kept clear. */
  bottomInset?: number
  /** Phones: the visit's bar shows the words instead of a sheet (see RunOptions). */
  onText?: (obj: SpotlightObject) => void
  onProgress?: (frac: number) => void
}

export interface SpotlightController {
  /** The open scene changed (closes a spotlight and loads that scene's objects, if it has any). */
  setScene: (sceneId: string) => void
  /** Show the current scene's objects again (after the viewer cleared its markers). */
  reload: () => void
  /** The pointer is over an object, or a spotlight is open: the floor cursor stands aside. */
  claimsPointer: () => boolean
  /** Closes an open spotlight (something else needs the view), keeping the rings. */
  close: () => void
  /**
   * A guided visit opens one of this scene's objects itself (no tap): resolves
   * once it has closed again (read to the end, or stopped). An object that
   * isn't there resolves at once.
   */
  /** Resolves once it has closed, with how (undefined: it never opened). */
  play: (key: string, opts?: SpotlightPlayOptions) => Promise<SpotlightEndReason | undefined>
  /** Starts downloading an object's recording (a visit, a line before it opens). */
  /** Fetch its voice ahead; `onObject` gets the object (e.g. to warm the tiles it will show). */
  preload: (key: string, onObject?: (obj: SpotlightObject) => void) => void
  destroy: () => void
}

/** A hint ring's marker id (viewers ignore these in their own marker handlers). */
export const isSpotlightMarkerId = (id: string): boolean => id.startsWith('vw-spot-')

/** How long a guided visit waits for a spotlight's recording before reading it silently. */
const VISIT_VOICE_WAIT_MS = 8000
/** In a visit the words were just spoken: a short beat after the voice, then on to the next line. */
const VISIT_LINGER_S = 1.5

const HINT_PREFIX = 'vw-spot-'
/** Zooming in to within this many zoom levels of an object's own zoom opens it. */
const ZOOM_SLACK = 15
/** Wait for the zoom to stop before deciding. */
const ZOOM_SETTLE_MS = 320
/** A zoom opens an object only if the visitor zoomed (wheel, pinch, keys) this recently. */
const USER_ZOOM_MS = 1500
/** Tags show their name within this share of the view's width from its centre. */
const LABEL_FOV_SHARE = 0.42

/** Parsed scene files by URL, kept for the visit (a revisit costs nothing). */
const sceneCache = new Map<string, Promise<SpotlightScene | null>>()

/**
 * Where each scene's file is: published spotlights live on the media domain
 * (backend utils/spotlights.ts), and the tour data / the editor's list says
 * which scenes have one. Viewers fill this; open controllers pick up changes.
 */
const sceneUrls = new Map<string, string>()
const controllers = new Set<{ refresh: () => void }>()

/** Scene id → file URL. A null / empty URL removes that scene's entry. */
export function setSpotlightUrls(entries: Iterable<readonly [string, string | null | undefined]>): void {
  let changed = false
  for (const [id, url] of entries) {
    if (!id) continue
    if (url) { if (sceneUrls.get(id) !== url) { sceneUrls.set(id, url); changed = true } }
    else if (sceneUrls.delete(id)) changed = true
  }
  if (changed) for (const c of controllers) c.refresh()
}

/**
 * The scene's file. Until the first spotlights are moved to the backend, the
 * ones that shipped with the app (public/spotlight/, scenes.generated.ts)
 * still count.
 */
function sceneUrl(sceneId: string): string | null {
  return sceneUrls.get(sceneId) ?? (SPOTLIGHT_SCENES.has(sceneId) ? `/spotlight/${encodeURIComponent(sceneId)}.json` : null)
}

/**
 * Lite spotlight (no scan line or glow, shorter): few cores or little memory.
 * ?spotlight=lite / ?spotlight=full overrides, for testing.
 */
export function spotlightWeakDevice(): boolean {
  if (typeof window === 'undefined') return false
  const force = new URLSearchParams(window.location.search).get('spotlight')
  if (force === 'lite') return true
  if (force === 'full') return false
  const nav = navigator as Navigator & { deviceMemory?: number }
  const cores = nav.hardwareConcurrency || 0
  const mem = nav.deviceMemory ?? 8
  return (cores > 0 && cores <= 4) || mem <= 4 || document.documentElement.classList.contains('device-tier-low')
}

/**
 * Highlights drawn in the editor (object / area hotspots, see fromHotspot.ts)
 * show and open exactly like the studio's spotlights. Scene id -> objects.
 */
const sceneExtras = new Map<string, SpotlightObject[]>()
const extrasKey = (id: string) => JSON.stringify(sceneExtras.get(id) ?? [])

/** Replaces every scene's highlights; open viewers redraw the scene on screen if its set changed. */
export function setSpotlightHighlights(byScene: Record<string, SpotlightObject[]>): void {
  const before = new Map([...sceneExtras.keys()].map(id => [id, extrasKey(id)]))
  sceneExtras.clear()
  for (const [id, objs] of Object.entries(byScene)) if (id && objs?.length) sceneExtras.set(id, objs)
  const ids = new Set([...before.keys(), ...sceneExtras.keys()])
  if ([...ids].some(id => (before.get(id) ?? '[]') !== extrasKey(id))) for (const c of controllers) c.refresh()
}

export function hasSpotlights(sceneId: string): boolean {
  return !!sceneUrl(sceneId) || !!sceneExtras.get(sceneId)?.length
}

/**
 * The effect's code: fetched on the first open, or a moment earlier when the
 * pointer reaches an object or its ring (so the click doesn't wait for it).
 */
let effect: Promise<typeof import('./runSpotlight')> | null = null
function loadEffect() {
  if (!effect) {
    effect = import('./runSpotlight')
    effect.catch(() => { effect = null }) // offline: try again next time
  }
  return effect
}

function loadScene(url: string): Promise<SpotlightScene | null> {
  let p = sceneCache.get(url)
  if (!p) {
    p = fetch(url)
      .then(r => (r.ok ? r.json() : null))
      .then((d: any) => (d && Array.isArray(d.objects) ? (d as SpotlightScene) : null))
      .catch(() => null)
    // A failed fetch may be a blip: try again next time the scene opens.
    p.then(d => { if (!d) sceneCache.delete(url) })
    sceneCache.set(url, p)
  }
  return p
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** An object's outline relative to its own yaw, so the 180° seam never splits it. */
interface Prepared {
  obj: SpotlightObject
  pts: Array<[number, number]>
  minX: number; maxX: number; minY: number; maxY: number
}

function prepare(obj: SpotlightObject): Prepared | null {
  if (!Array.isArray(obj.polygon) || obj.polygon.length < 3) return null
  const pts = obj.polygon.map(([y, p]) => [wrap(y - obj.yaw), p] as [number, number])
  const xs = pts.map(p => p[0])
  const ys = pts.map(p => p[1])
  return { obj, pts, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

function hits(o: Prepared, yaw: number, pitch: number): boolean {
  const x = wrap(yaw - o.obj.yaw)
  const y = pitch
  if (x < o.minX || x > o.maxX || y < o.minY || y > o.maxY) return false
  let inside = false
  const pts = o.pts
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]!
    const [xj, yj] = pts[j]!
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * Starts loading the voice inside the tap, and plays + pauses it at once:
 * iOS only lets an element play sound if it was first played from a tap, and
 * the real start comes later, after the effect's code has loaded.
 */
function primeVoice(src: string | undefined): HTMLAudioElement | null {
  if (!src || typeof Audio === 'undefined') return null
  const a = new Audio()
  a.preload = 'auto'
  a.setAttribute('playsinline', '')
  a.src = src
  try {
    const p = a.play()
    a.pause()
    p?.catch(() => { /* paused before it began, or not allowed without a tap */ })
  } catch { /* noop */ }
  return a
}

export function attachSpotlights(handle: PsvViewerHandle, host: SpotlightHost): SpotlightController {
  const viewer: any = handle.viewer
  const markers: any = handle.markers
  const container: HTMLElement = viewer.container

  let sceneId = ''
  /** The file the current scene's objects came from (null: none). */
  let loadedUrl: string | null = null
  /** The highlights (from hotspots) the current scene was shown with. */
  let loadedExtras = '[]'
  let objects: Prepared[] = []
  /** The current scene's objects, once loaded (a visit may ask before they are). */
  let ready: Promise<void> = Promise.resolve()
  /** Objects that may open by zooming: re-armed once the view zooms back out past them. */
  const armed = new Set<string>()
  let hintIds: string[] = []
  const hintCleanups: Array<() => void> = []
  let run: SpotlightRun | null = null
  /** The spotlight being opened (its code may still be loading). */
  let opening: object | null = null
  let zoomTimer = 0
  let pointer: { x: number; y: number } | null = null
  let destroyed = false
  /** When the visitor last zoomed by hand. The tour's own camera moves
   *  (a card flying in, a visit's step) must not open objects. */
  let userZoomAt = -Infinity
  /** The tags on screen, for showing names near the centre only. */
  let hintEls: Array<{ el: HTMLElement; o: Prepared }> = []
  let labelFrame = 0

  const blocked = () => destroyed || !!opening || host.isBlocked()
  /** Recordings being fetched ahead of a visit's spotlight (kept so they aren't collected). */
  const warmed = new Map<string, HTMLAudioElement>()

  const warm = () => { void loadEffect() }

  function removeHints() {
    for (const c of hintCleanups.splice(0)) c()
    for (const id of hintIds) { try { markers.removeMarker(id) } catch { /* scene already cleared it */ } }
    hintIds = []
    hintEls = []
  }

  function addHints() {
    for (const o of objects) {
      if (o.obj.hint === false) continue
      const id = HINT_PREFIX + o.obj.id
      // A label tag: a dot on the object and its name beside it, so visitors
      // know what they'd open. The marker is the dot's box; the name hangs out of it.
      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'vw-spot-hint' + (host.editRings ? ' vw-spot-hint--edit' : '')
      el.setAttribute('aria-label', SPOT_TEXT.tagAria(o.obj.title))
      const name = document.createElement('span')
      name.className = 'vw-spot-hint__name'
      name.setAttribute('aria-hidden', 'true')
      name.textContent = o.obj.title
      const dot = document.createElement('span')
      dot.className = 'vw-spot-hint__dot'
      dot.setAttribute('aria-hidden', 'true')
      el.append(name, dot)
      const isEditorHighlight = o.obj.id.startsWith('hs-')
      if (host.editRings) el.title = isEditorHighlight ? SPOT_TEXT.editHighlightTag(o.obj.title) : SPOT_TEXT.editTag(o.obj.title)
      // The panorama must not turn or click under the ring.
      const stop = (e: Event) => e.stopPropagation()
      let dragged = false
      const open = (e: Event) => { e.stopPropagation(); if (dragged) { dragged = false; return } trigger(o) }
      // Editor: drag the ring off whatever covers it (a hotspot, say).
      let drag: { x: number; y: number; id: number; moved: boolean } | null = null
      const down = (e: PointerEvent) => {
        e.stopPropagation()
        // Highlights from the editor sit on their outline: not dragged.
        if (!host.editRings || isEditorHighlight || e.button !== 0) return
        e.preventDefault() // no mouse events after it: the view must not turn
        drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false }
        dragged = false
        try { el.setPointerCapture(e.pointerId) } catch { /* noop */ }
      }
      const move = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return
        if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) <= 4) return
        drag.moved = true
        el.classList.add('is-dragging')
        const p = sphereAt(e.clientX, e.clientY)
        if (p) { try { markers.updateMarker({ id, position: p }) } catch { /* scene changing */ } }
      }
      const up = (e: PointerEvent) => {
        if (!drag || e.pointerId !== drag.id) return
        const moved = drag.moved
        drag = null
        el.classList.remove('is-dragging')
        try { el.releasePointerCapture(e.pointerId) } catch { /* noop */ }
        if (!moved || e.type === 'pointercancel') return
        dragged = true // the click that follows a drag doesn't open it
        const p = sphereAt(e.clientX, e.clientY)
        if (!p) return
        o.obj.ring = { yaw: p.yaw, pitch: p.pitch }
        window.dispatchEvent(new CustomEvent<SpotlightRingMove>(SPOTLIGHT_RING_EVENT, { detail: { sceneId, key: o.obj.id, yaw: p.yaw, pitch: p.pitch } }))
      }
      el.addEventListener('pointerenter', warm)
      el.addEventListener('pointerdown', down)
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      el.addEventListener('pointercancel', up)
      el.addEventListener('mousedown', stop)
      el.addEventListener('touchstart', stop, { passive: true })
      el.addEventListener('click', open)
      hintCleanups.push(() => {
        el.removeEventListener('pointerenter', warm)
        el.removeEventListener('pointerdown', down)
        el.removeEventListener('pointermove', move)
        el.removeEventListener('pointerup', up)
        el.removeEventListener('pointercancel', up)
        el.removeEventListener('mousedown', stop)
        el.removeEventListener('touchstart', stop)
        el.removeEventListener('click', open)
      })
      const at = o.obj.ring ?? { yaw: o.obj.yaw, pitch: o.obj.pitch }
      try {
        markers.addMarker({ id, position: { yaw: at.yaw, pitch: at.pitch }, element: el, size: { width: 34, height: 34 }, anchor: 'center center', hoverScale: 1 })
        hintIds.push(id)
        hintEls.push({ el, o })
      } catch { /* a marker with this id is already there */ }
    }
  }

  function sphereAt(x: number, y: number): { yaw: number; pitch: number } | null {
    try {
      const r = container.getBoundingClientRect()
      const p = viewer.dataHelper.viewerCoordsToSphericalCoords({ x: x - r.left, y: y - r.top })
      return p && typeof p.yaw === 'number' ? { yaw: wrap(p.yaw), pitch: p.pitch } : null
    } catch { return null }
  }

  /**
   * Opens o. A tap checks host.isBlocked; a guided visit (forced) opens it
   * whatever the tour is doing, with its own audio element. done() runs once
   * it has closed, however that happened.
   */
  function trigger(o: Prepared, forced?: { voice: HTMLAudioElement | null; done: (reason: SpotlightEndReason) => void } & Omit<SpotlightPlayOptions, 'voice'>) {
    if (run || (forced ? destroyed || !!opening : blocked())) { forced?.done('cancelled'); return }
    if (!forced && host.redirect?.(o.obj.id)) { armed.delete(o.obj.id); return }
    const token = {}
    opening = token
    armed.delete(o.obj.id)
    let voice: HTMLAudioElement | null
    if (forced) {
      voice = forced.voice && o.obj.voiceSrc ? forced.voice : null
      if (voice) voice.src = o.obj.voiceSrc!
    } else voice = primeVoice(o.obj.voiceSrc)
    container.classList.add('vw-spot-on')
    host.onStart()
    let ended = false
    const end = (_reason: SpotlightEndReason) => {
      if (ended) return
      ended = true
      if (opening === token) opening = null
      run = null
      container.classList.remove('vw-spot-on')
      host.onEnd()
      forced?.done(_reason)
    }
    loadEffect()
      .then(({ runSpotlight }) => {
        if (opening !== token || destroyed) { voice?.removeAttribute('src'); end('cancelled'); return }
        opening = null
        const ask = host.ask && o.obj.ask !== false && (host.canAsk?.() ?? true) ? () => host.ask!(o.obj) : undefined
        const edit = host.edit && o.obj.id.startsWith('hs-') ? () => { const id = o.obj.id.slice(3); close('close'); host.edit!(id) } : undefined
        // A visit waits longer for the recording (slow mobile data): a silent
        // spotlight there was followed by a replay with sound, which sounded
        // like the visit repeating itself.
        run = runSpotlight(viewer, o.obj, { voice, lite: host.lite(), onEnd: end, bottomInset: forced?.bottomInset, ask, edit, voiceWaitMs: forced ? VISIT_VOICE_WAIT_MS : undefined, lingerS: forced ? VISIT_LINGER_S : undefined, onText: forced?.onText, onProgress: forced?.onProgress })
      })
      .catch(() => {
        // The chunk didn't load (offline): nothing opened, nothing to undo.
        voice?.removeAttribute('src')
        end('cancelled')
      })
  }

  /** The pending open, so closing before its code has loaded still ends it. */
  function close(reason: SpotlightEndReason) {
    if (run) { run.dismiss(reason); return }
    if (opening) { opening = null }
  }

  // A tap on the panorama: closes an open spotlight, or opens the object under it.
  // MarkersPlugin stops this event for taps on markers, so hotspots keep theirs.
  const onClick = (e: any) => {
    if (run) { run.tap(); return }
    if (!objects.length || e?.data?.rightclick || blocked()) return
    const { yaw, pitch } = e?.data ?? {}
    if (typeof yaw !== 'number' || typeof pitch !== 'number') return
    const o = objects.find(p => hits(p, yaw, pitch))
    if (o) trigger(o)
  }

  // Zooming in on an object opens it, once the zoom stops.
  const checkZoom = () => {
    zoomTimer = 0
    if (run || !objects.length || blocked()) return
    const z = viewer.getZoomLevel?.() ?? 0
    const pos = viewer.getPosition?.()
    if (!pos) return
    for (const o of objects) {
      if (z < o.obj.zoom - ZOOM_SLACK) { armed.add(o.obj.id); continue }
      if (armed.has(o.obj.id) && hits(o, pos.yaw, pos.pitch)) { trigger(o); return }
    }
  }
  const onZoom = () => {
    queueLabels()
    if (run || opening || !objects.length) return
    if (performance.now() - userZoomAt > USER_ZOOM_MS) return
    if (zoomTimer) clearTimeout(zoomTimer)
    zoomTimer = window.setTimeout(checkZoom, ZOOM_SETTLE_MS)
  }

  // Mouse position only (numbers), read lazily by claimsPointer().
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    pointer = { x: e.clientX, y: e.clientY }
  }
  const onPointerLeave = () => { pointer = null }

  // Names only on the tags near the middle of the view: a wall of labels
  // reads as clutter, and the far ones are a turn of the head away.
  function updateLabels() {
    labelFrame = 0
    if (!hintEls.length) return
    const pos = viewer.getPosition?.()
    if (!pos) return
    const hFov = Number(viewer.state?.hFov) || 90
    const limit = Math.max(18, hFov * LABEL_FOV_SHARE) * Math.PI / 180
    const cosLimit = Math.cos(limit)
    for (const { el, o } of hintEls) {
      const at = o.obj.ring ?? { yaw: o.obj.yaw, pitch: o.obj.pitch }
      const cos = Math.sin(pos.pitch) * Math.sin(at.pitch) + Math.cos(pos.pitch) * Math.cos(at.pitch) * Math.cos(at.yaw - pos.yaw)
      el.classList.toggle('is-far', !host.editRings && cos < cosLimit)
    }
  }
  function queueLabels() {
    if (!labelFrame && hintEls.length) labelFrame = requestAnimationFrame(updateLabels)
  }
  const onUserZoom = () => { userZoomAt = performance.now() }
  const onZoomKey = (e: KeyboardEvent) => { if (/^(\+|-|=|PageUp|PageDown)$/.test(e.key)) onUserZoom() }
  const onTouchMove = (e: TouchEvent) => { if (e.touches.length > 1) onUserZoom() }

  viewer.addEventListener('click', onClick)
  viewer.addEventListener('zoom-updated', onZoom)
  viewer.addEventListener('position-updated', queueLabels)
  container.addEventListener('wheel', onUserZoom, { passive: true, capture: true })
  container.addEventListener('touchmove', onTouchMove, { passive: true, capture: true })
  window.addEventListener('keydown', onZoomKey, true)
  container.addEventListener('pointermove', onPointerMove, { passive: true })
  container.addEventListener('pointerleave', onPointerLeave)

  function show(id: string) {
    close('scene')
    removeHints()
    if (zoomTimer) { clearTimeout(zoomTimer); zoomTimer = 0 }
    sceneId = id
    objects = []
    armed.clear()
    const url = id ? sceneUrl(id) : null
    loadedUrl = url
    loadedExtras = id ? extrasKey(id) : '[]'
    const extras = id ? sceneExtras.get(id) ?? [] : []
    if (!url && !extras.length) { ready = Promise.resolve(); return }
    const extrasNow = loadedExtras
    ready = (url ? loadScene(url) : Promise.resolve(null)).then((data) => {
      if (destroyed || sceneId !== id || loadedUrl !== url || loadedExtras !== extrasNow) return
      if (!data && !extras.length) return
      // Copies: a ring moved in the editor changes its object, never the cached file.
      objects = [...(data?.objects ?? []), ...extras].map(o => prepare({ ...o })).filter((p): p is Prepared => !!p)
      const z = viewer.getZoomLevel?.() ?? 0
      for (const o of objects) if (z < o.obj.zoom - ZOOM_SLACK) armed.add(o.obj.id)
      addHints()
      updateLabels()
    })
  }

  // A scene's file changed (published or deleted meanwhile): show the new one.
  const live = { refresh: () => { if (!destroyed && sceneId && (sceneUrl(sceneId) !== loadedUrl || extrasKey(sceneId) !== loadedExtras)) show(sceneId) } }
  controllers.add(live)

  return {
    setScene(id: string) {
      if (id === sceneId) return
      show(id)
    },
    reload() {
      if (!destroyed) show(sceneId)
    },
    claimsPointer() {
      if (run || opening) return true
      if (!pointer || !objects.length) return false
      try {
        const r = container.getBoundingClientRect()
        const p = viewer.dataHelper.viewerCoordsToSphericalCoords({ x: pointer.x - r.left, y: pointer.y - r.top })
        const over = !!p && objects.some(o => hits(o, p.yaw, p.pitch))
        if (over) warm()
        return over
      } catch {
        return false
      }
    },
    close() {
      close('scene')
    },
    preload(key: string, onObject?: (obj: SpotlightObject) => void) {
      const scene = sceneId
      void ready.then(() => {
        if (destroyed || sceneId !== scene) return
        const found = objects.find(p => p.obj.id === key)?.obj
        if (found) try { onObject?.(found) } catch { /* the host's warming is best-effort */ }
        const src = found?.voiceSrc
        if (!src || warmed.has(src) || typeof Audio === 'undefined') return
        const a = new Audio()
        a.preload = 'auto'
        a.src = src
        warmed.set(src, a)
        if (warmed.size > 6) { const first = warmed.keys().next().value!; warmed.get(first)?.removeAttribute('src'); warmed.delete(first) }
      })
    },
    async play(key: string, opts?: SpotlightPlayOptions): Promise<SpotlightEndReason | undefined> {
      const scene = sceneId
      await ready
      if (destroyed || sceneId !== scene) return undefined
      const o = objects.find(p => p.obj.id === key)
      if (!o) return undefined
      if (run || opening) close('scene')
      return new Promise<SpotlightEndReason>(resolve => trigger(o, { ...opts, voice: opts?.voice ?? null, done: resolve }))
    },
    destroy() {
      if (destroyed) return
      close('scene')
      destroyed = true
      controllers.delete(live)
      removeHints()
      if (zoomTimer) clearTimeout(zoomTimer)
      try { viewer.removeEventListener('click', onClick) } catch { /* viewer gone */ }
      try { viewer.removeEventListener('zoom-updated', onZoom) } catch { /* viewer gone */ }
      try { viewer.removeEventListener('position-updated', queueLabels) } catch { /* viewer gone */ }
      if (labelFrame) cancelAnimationFrame(labelFrame)
      container.removeEventListener('wheel', onUserZoom, true)
      container.removeEventListener('touchmove', onTouchMove, true)
      window.removeEventListener('keydown', onZoomKey, true)
      container.removeEventListener('pointermove', onPointerMove)
      container.removeEventListener('pointerleave', onPointerLeave)
    },
  }
}
