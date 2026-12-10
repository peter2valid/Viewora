// Screens in the room: a picture, a video or a live map fitted to 4 corners
// traced on the panorama, redrawn with the camera every frame (geometry.ts).
//
// A video plays silently on the wall as soon as its scene opens. A tap turns
// the sound on and it carries on from where it is: the same player keeps
// running, the page only tells it to unmute. Its controls (pause, sound, full
// screen, close) sit inside the screen, sized for a finger wherever the
// screen is. A map takes touches after a tap. Full screen grows the same
// element over the tour, so nothing reloads and nothing restarts.
//
// Visitors look around over an idle screen as over the rest of the room: a
// drag on it turns the view. A tap elsewhere, Close or Esc puts it back.
//
// Slow data: nothing loads until its screen comes into view; videos show
// their still until tapped and maps wait for a tap ("lite").

import { Matrix4 } from 'three'
import type { ScreenConfig, ScreenSource, SphericalPoint } from '../../domain/hotspot/index'
import { elementSize, onScreen, pixelSurface, place, surfaceAspect, unitSurface, type Mat3, type Placement, type Vec3 } from './geometry'
import { vimeoEmbed, vimeoOembed, youtubeEmbed, youtubeThumbs } from './sources'
import { SCREEN_TEXT } from './strings'

export interface ScreenItem {
  id: string
  title: string
  /** TL, TR, BR, BL (orderCorners). */
  corners: SphericalPoint[]
  /** Null: traced but nothing chosen yet (editor only). */
  config: ScreenConfig | null
}

export interface ScreensOptions {
  /** Editor: a click edits the screen instead of using it. */
  editing?: () => boolean
  /** Screens ignore the pointer (drawing, placing a hotspot, a transition). */
  blocked?: () => boolean
  /** Save data: no silent loops, maps wait for a tap. */
  lite?: () => boolean
  onEdit?: (id: string) => void
  /** A visitor used a screen (analytics: no personal data). */
  onUse?: (info: { id: string; source: ScreenSource; how: 'inline' | 'full' }) => void
}

export interface ScreensController {
  set(items: ScreenItem[]): void
  /** Hide every screen (scene change, VR mode). */
  setHidden(hidden: boolean): void
  /** Re-read editing / blocked (call when they change). */
  refresh(): void
  deactivate(): void
  /** A tap just went to a screen: the viewer's own click should ignore it. */
  claimsTap(): boolean
  destroy(): void
}

/** A video the page drives: an uploaded file, or a YouTube / Vimeo player in a frame. */
interface Player {
  frame: HTMLIFrameElement | null
  /** The frame has answered at least once (its state below is real). */
  known: boolean
  paused: boolean
  muted: boolean
  time: number
  play(): void
  pause(): void
  setMuted(m: boolean): void
  /** A message from its frame. */
  receive(data: any): void
}

type State = 'idle' | 'active' | 'full'

type Entry = {
  item: ScreenItem
  sig: string
  G: Mat3
  w: number
  h: number
  el: HTMLElement
  media: HTMLElement
  shield: HTMLButtonElement
  controls: HTMLElement
  btn: Record<'toggle' | 'sound' | 'full' | 'close', HTMLButtonElement>
  player: Player | null
  state: State
  /** The player's own controls took over (a phone refused sound from the page). */
  native: boolean
  mounted: boolean
  /** Its picture or video failed: shown as such until tapped (no retry every frame). */
  broken: boolean
  visible: boolean
  transform: string
  ui: number
  place: Placement | null
  uiTimer: ReturnType<typeof setTimeout> | null
}

const TAP_SLOP_PX = 8
// Smaller than this on the page, a screen opens full screen: its controls wouldn't fit.
const SMALL_W = 200, SMALL_H = 112
const UI_HIDE_MS = 2800
const SVG = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const ICON = {
  play: SVG('<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>'),
  pause: SVG('<path d="M7.5 5h3v14h-3zM13.5 5h3v14h-3z" fill="currentColor"/>'),
  muted: SVG('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  sound: SVG('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  expand: SVG('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  shrink: SVG('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  close: SVG('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
}

const vimeoThumbCache = new Map<string, Promise<string | null>>()

function saveData(): boolean {
  const c = (navigator as any)?.connection
  return !!c && (c.saveData === true || /(^|-)2g$/.test(String(c.effectiveType ?? '')))
}

function parseMessage(data: any): any {
  if (typeof data === 'string') { try { return JSON.parse(data) } catch { return null } }
  return data && typeof data === 'object' ? data : null
}

// ── Players ─────────────────────────────────────────────────────────────

function filePlayer(v: HTMLVideoElement): Player {
  return {
    frame: null,
    known: true,
    get paused() { return v.paused },
    get muted() { return v.muted },
    get time() { return v.currentTime },
    play() { void v.play?.().catch(() => {}) },
    pause() { v.pause() },
    setMuted(m) { v.muted = m; if (!m) v.volume = 1 },
    receive() {},
  } as Player
}

function youtubePlayer(f: HTMLIFrameElement, muted: boolean, onChange: () => void): Player {
  const p: Player = {
    frame: f, known: false, paused: false, muted, time: 0,
    play() { send('playVideo'); p.paused = false },
    pause() { send('pauseVideo'); p.paused = true },
    setMuted(m) {
      if (m) send('mute')
      else { send('unMute'); send('setVolume', [100]) }
      p.muted = m
    },
    receive(raw) {
      const d = parseMessage(raw)
      const info = d?.info
      if (!info || typeof info !== 'object') return
      p.known = true
      // 1 playing, 3 buffering: both count as playing. -1/5 (not started) don't change it.
      if (typeof info.playerState === 'number' && info.playerState !== -1 && info.playerState !== 5) p.paused = !(info.playerState === 1 || info.playerState === 3)
      if (typeof info.muted === 'boolean') p.muted = info.muted
      if (typeof info.currentTime === 'number') p.time = info.currentTime
      onChange()
    },
  }
  const send = (func: string, args: unknown[] = []) => f.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
  // The player only reports its state to a page that says it is listening.
  let tries = 0
  const listen = () => {
    if (p.known || tries++ > 20 || !f.isConnected) return
    f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*')
    setTimeout(listen, 300)
  }
  f.addEventListener('load', listen)
  return p
}

function vimeoPlayer(f: HTMLIFrameElement, muted: boolean, onChange: () => void): Player {
  const send = (method: string, value?: unknown) => f.contentWindow?.postMessage(JSON.stringify(value === undefined ? { method } : { method, value }), 'https://player.vimeo.com')
  const p: Player = {
    frame: f, known: false, paused: false, muted, time: 0,
    play() { send('play'); p.paused = false },
    pause() { send('pause'); p.paused = true },
    setMuted(m) { send('setMuted', m); send('setVolume', m ? 0 : 1); p.muted = m },
    receive(raw) {
      const d = parseMessage(raw)
      if (!d?.event) return
      if (d.event === 'ready') {
        for (const ev of ['play', 'pause', 'volumechange', 'timeupdate']) send('addEventListener', ev)
        return
      }
      p.known = true
      if (d.event === 'play') p.paused = false
      else if (d.event === 'pause') p.paused = true
      else if (d.event === 'volumechange' && typeof d.data?.volume === 'number') p.muted = d.data.volume === 0
      else if (d.event === 'timeupdate' && typeof d.data?.seconds === 'number') { p.time = d.data.seconds; return }
      onChange()
    },
  }
  return p
}

// ── The controller ──────────────────────────────────────────────────────

export function attachScreens(viewer: any, opts: ScreensOptions = {}): ScreensController {
  const container: HTMLElement | null = viewer?.container ?? null
  const layer = document.createElement('div')
  layer.className = 'vo-screens'
  const canvas = container?.querySelector(':scope > .psv-canvas-container')
  if (canvas) canvas.insertAdjacentElement('afterend', layer)
  else container?.prepend(layer)

  const entries = new Map<string, Entry>()
  const camMatrix = new Matrix4()
  let activeId: string | null = null
  let hidden = false
  let claimedAt = -Infinity
  let down: { x: number; y: number; id: string } | null = null
  let destroyed = false
  const origin = typeof location !== 'undefined' ? location.origin : undefined

  const isLite = () => saveData() || !!opts.lite?.()
  const editing = () => !!opts.editing?.()
  const nameOf = (item: ScreenItem) => item.title || SCREEN_TEXT.untitled
  const playable = (s?: ScreenSource) => s === 'youtube' || s === 'vimeo' || s === 'video'
  const autoPlays = (e: Entry) => playable(e.item.config?.source) && e.item.config?.play !== 'tap' && !isLite()

  // ── Building ───────────────────────────────────────────────

  function build(item: ScreenItem): Entry | null {
    if (item.corners.length !== 4) return null
    const dirs = item.corners.map(p => {
      const v = viewer.dataHelper.sphericalCoordsToVector3({ yaw: p.yaw, pitch: p.pitch })
      return [v.x, v.y, v.z] as Vec3
    })
    const unit = unitSurface(dirs)
    if (!unit) return null
    const { w, h } = elementSize(surfaceAspect(unit))
    const r = Math.hypot(...dirs[0]!)
    const G = pixelSurface(unit, w, h, r)

    const source = item.config?.source
    const el = document.createElement('div')
    el.className = `vo-screen vo-screen--${source ?? 'empty'} vo-screen--frame-${item.config?.frame ?? 'none'}`
    el.style.width = `${w}px`
    el.style.height = `${h}px`
    el.style.display = 'none'
    el.setAttribute('data-vhs-id', item.id)
    const media = document.createElement('div')
    media.className = 'vo-screen__media'
    const shield = document.createElement('button')
    shield.type = 'button'
    shield.className = 'vo-screen__shield'

    // Controls inside the screen. Their class keeps the viewer from turning when pressed.
    const controls = document.createElement('div')
    controls.className = 'vo-screen__controls psv--capture-event'
    const mk = (act: string) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = `vo-screen__btn vo-screen__btn--${act}`
      b.dataset.act = act
      controls.append(b)
      return b
    }
    const btn = { toggle: mk('toggle'), sound: mk('sound'), full: mk('full'), close: mk('close') }
    if (!playable(source)) { btn.toggle.hidden = true; btn.sound.hidden = true }
    btn.close.innerHTML = ICON.close
    btn.close.setAttribute('aria-label', SCREEN_TEXT.close(nameOf(item)))
    btn.close.title = 'Close'

    el.append(media, shield, controls)
    layer.append(el)

    const entry: Entry = {
      item, sig: signature(item), G, w, h, el, media, shield, controls, btn, player: null, state: 'idle', native: false,
      mounted: false, broken: false, visible: false, transform: '', ui: 1, place: null, uiTimer: null,
    }

    // A tap is a press and lift without moving: a drag over the screen turns the
    // view instead. Taken on the lift, because the tour cancels the browser's
    // own click after a touch; the click is left to keyboards (Enter, Space).
    const onTap = () => {
      if (opts.blocked?.()) return
      claimedAt = performance.now()
      if (editing()) { opts.onEdit?.(item.id); return }
      tapped(entry)
    }
    shield.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return
      down = { x: ev.clientX, y: ev.clientY, id: item.id }
    })
    shield.addEventListener('pointercancel', () => { down = null })
    shield.addEventListener('pointerup', (ev) => {
      const tap = down?.id === item.id && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) <= TAP_SLOP_PX
      down = null
      if (tap) onTap()
    })
    shield.addEventListener('click', (ev) => {
      ev.stopPropagation()
      if (ev.detail === 0) onTap() // keyboard
    })
    el.addEventListener('pointermove', (ev) => { if (entry.state !== 'idle' && ev.pointerType === 'mouse') showUi(entry) })

    const press = (b: HTMLButtonElement) => {
      claimedAt = performance.now()
      const p = entry.player
      switch (b.dataset.act) {
        case 'toggle': if (p) { p.paused ? p.play() : p.pause() } break
        case 'sound': if (p) { p.setMuted(!p.muted); if (!p.muted) { p.play(); checkSound(entry) } } break
        case 'full': entry.state === 'full' ? exitFull(entry) : enterFull(entry); break
        case 'close': deactivate(); return
      }
      syncControls(entry)
      showUi(entry)
    }
    // Buttons answer the lift of a finger too (the tour cancels clicks after a touch);
    // lastTouch keeps the click that may still follow from pressing twice.
    let lastTouch = 0
    const buttonOf = (t: EventTarget | null) => (t as HTMLElement | null)?.closest?.<HTMLButtonElement>('.vo-screen__btn') ?? null
    controls.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); claimedAt = performance.now() })
    controls.addEventListener('pointerup', (ev) => {
      ev.stopPropagation()
      if (ev.pointerType === 'mouse') return
      const b = buttonOf(ev.target)
      if (b) { lastTouch = performance.now(); press(b) }
    })
    controls.addEventListener('click', (ev) => {
      ev.stopPropagation()
      const b = buttonOf(ev.target)
      if (b && performance.now() - lastTouch > 600) press(b)
    })
    return entry
  }

  function label(e: Entry): string {
    const t = nameOf(e.item)
    const config = e.item.config
    if (editing() || !config) return SCREEN_TEXT.editAria(t)
    if (e.state !== 'idle') return SCREEN_TEXT.playing(t)
    switch (config.source) {
      case 'image': return SCREEN_TEXT.seePicture(t)
      case 'maps': return SCREEN_TEXT.useMap(t)
      default: return autoPlays(e) ? SCREEN_TEXT.sound(t) : SCREEN_TEXT.play(t)
    }
  }

  // ── What a screen shows ────────────────────────────────────

  function iframe(src: string, title: string, map = false): HTMLIFrameElement {
    const f = document.createElement('iframe')
    f.src = src
    f.title = title
    // autoplay is handed to the player so a tap on the page may turn its sound on.
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    f.allowFullscreen = true
    f.referrerPolicy = map ? 'no-referrer-when-downgrade' : 'strict-origin-when-cross-origin'
    f.tabIndex = -1
    return f
  }

  function badge(html: string, kind: 'play' | 'hint' | 'pill'): HTMLElement {
    const b = document.createElement('span')
    b.className = `vo-screen__badge vo-screen__badge--${kind}`
    b.innerHTML = html
    return b
  }

  function failed(e: Entry) {
    e.player = null
    e.media.replaceChildren()
    const p = document.createElement('p')
    p.className = 'vo-screen__failed'
    p.textContent = SCREEN_TEXT.failed
    e.media.append(p)
    e.shield.replaceChildren()
    e.broken = true // a tap tries again
    if (e.state !== 'idle') setState(e, 'idle')
  }

  function stillImage(e: Entry, urls: string[]) {
    const img = document.createElement('img')
    img.alt = ''
    img.decoding = 'async'
    img.draggable = false
    img.className = 'vo-screen__fill'
    let i = 0
    img.onload = () => {
      // YouTube serves a 120 px grey card where a size is missing.
      if (img.naturalWidth <= 120 && i < urls.length - 1) img.src = urls[++i]!
    }
    img.onerror = () => { if (i < urls.length - 1) img.src = urls[++i]! }
    img.src = urls[0]!
    e.media.append(img)
  }

  /** Puts a running player on the screen (silent when `muted`). */
  function mountPlayer(e: Entry, muted: boolean, o: { controls?: boolean; start?: number } = {}) {
    const config = e.item.config!
    const title = nameOf(e.item)
    e.media.replaceChildren()
    const onChange = () => syncControls(e)
    if (config.source === 'video') {
      const v = document.createElement('video')
      v.className = 'vo-screen__fill'
      v.muted = muted
      v.playsInline = true
      v.setAttribute('playsinline', '')
      v.loop = true
      v.autoplay = true
      v.preload = 'auto'
      v.src = config.src
      if (o.start) v.currentTime = o.start
      v.onerror = () => failed(e)
      for (const ev of ['play', 'pause', 'volumechange']) v.addEventListener(ev, onChange)
      e.media.append(v)
      e.player = filePlayer(v)
      e.player.play()
      return
    }
    const opt = { auto: muted, controls: o.controls, start: o.start, origin }
    const src = config.source === 'youtube' ? youtubeEmbed(config.src, opt) : vimeoEmbed(config.src, opt)
    if (!src) { failed(e); return }
    const f = iframe(src, title)
    e.media.append(f)
    e.player = config.source === 'youtube' ? youtubePlayer(f, muted, onChange) : vimeoPlayer(f, muted, onChange)
  }

  function mountIdle(e: Entry) {
    const { config } = e.item
    e.player = null
    e.native = false
    e.media.replaceChildren()
    e.shield.replaceChildren()
    e.el.classList.remove('vo-screen--native')
    if (!config) {
      const p = document.createElement('p')
      p.className = 'vo-screen__empty'
      p.textContent = SCREEN_TEXT.empty
      e.media.append(p)
      e.mounted = true
      return
    }
    const lite = isLite()
    e.media.style.setProperty('--vo-fit', config.fit === 'contain' ? 'contain' : 'cover')
    switch (config.source) {
      case 'image': {
        const img = document.createElement('img')
        img.src = config.src
        img.alt = ''
        img.decoding = 'async'
        img.draggable = false
        img.className = 'vo-screen__fill'
        img.onerror = () => failed(e)
        e.media.append(img)
        break
      }
      case 'youtube':
      case 'vimeo':
      case 'video': {
        if (autoPlays(e)) {
          mountPlayer(e, true)
          e.shield.append(badge(`${ICON.muted}<span>${SCREEN_TEXT.tapForSound}</span>`, 'hint'))
        } else {
          if (config.source === 'youtube') stillImage(e, youtubeThumbs(config.src))
          else if (config.source === 'video') {
            const v = document.createElement('video')
            v.className = 'vo-screen__fill'
            v.muted = true
            v.preload = 'metadata'
            v.playsInline = true
            v.setAttribute('playsinline', '')
            // #t: Safari shows the first frame instead of black until played.
            v.src = `${config.src}#t=0.1`
            v.onerror = () => failed(e)
            e.media.append(v)
          } else {
            const url = vimeoOembed(config.src)
            if (url) {
              let p = vimeoThumbCache.get(url)
              if (!p) {
                p = fetch(url).then(r => (r.ok ? r.json() : null)).then(j => (typeof j?.thumbnail_url === 'string' ? j.thumbnail_url : null)).catch(() => null)
                vimeoThumbCache.set(url, p)
              }
              void p.then(src => { if (src && e.mounted && !e.player && e.state === 'idle') stillImage(e, [src]) })
            }
          }
          e.shield.append(badge(ICON.play, 'play'))
        }
        break
      }
      case 'maps': {
        if (lite) {
          const ph = document.createElement('div')
          ph.className = 'vo-screen__placeholder'
          e.media.append(ph)
          e.shield.append(badge(SCREEN_TEXT.loadMap, 'pill'))
        } else {
          e.media.append(iframe(config.src, nameOf(e.item), true))
          e.shield.append(badge(SCREEN_TEXT.useMapBadge, 'pill'))
        }
        break
      }
    }
    e.shield.setAttribute('aria-label', label(e))
    e.mounted = true
    e.broken = false
  }

  // ── Using a screen ─────────────────────────────────────────

  function tooSmall(e: Entry): boolean {
    const p = e.place
    if (!p?.box || !p.allInFront) return false
    return p.box.right - p.box.left < SMALL_W || p.box.bottom - p.box.top < SMALL_H
  }

  function tapped(e: Entry) {
    const config = e.item.config
    if (!config) return
    if (e.broken || !e.mounted) { e.broken = false; mountIdle(e); return }
    if (e.state !== 'idle') {
      // A video in use: the first tap shows the controls, the next pauses or plays.
      if (e.player && !e.native) {
        if (e.el.classList.contains('vo-screen--ui')) { e.player.paused ? e.player.play() : e.player.pause(); syncControls(e) }
        showUi(e)
      }
      return
    }
    activate(e)
    if (config.source === 'image' || tooSmall(e)) enterFull(e)
    else opts.onUse?.({ id: e.item.id, source: config.source, how: 'inline' })
  }

  function activate(e: Entry) {
    if (activeId && activeId !== e.item.id) deactivate()
    const config = e.item.config!
    if (playable(config.source)) {
      if (e.player) {
        // Already playing silently: same player, sound on, carries on from here.
        e.player.setMuted(false)
        e.player.play()
      } else {
        mountPlayer(e, false)
      }
      e.shield.replaceChildren()
      checkSound(e)
    } else if (config.source === 'maps' && !e.media.querySelector('iframe')) {
      e.media.replaceChildren(iframe(config.src, nameOf(e.item), true))
    }
    if (config.source === 'maps') e.shield.replaceChildren()
    activeId = e.item.id
    setState(e, 'active')
    document.addEventListener('keydown', onKey, true)
    ;(playable(config.source) ? e.btn.sound : e.btn.close).focus({ preventScroll: true })
  }

  /**
   * Some phones (iPhone Safari) won't let a page turn on a framed player's
   * sound. If it is still silent or stopped a moment after the tap, the
   * player's own controls take over from where it got to: one more tap on
   * its play button.
   */
  function checkSound(e: Entry) {
    const p = e.player
    if (!p?.frame) return
    setTimeout(() => {
      if (e.player !== p || e.state === 'idle' || !p.known) return
      if (!p.muted && !p.paused) return
      e.native = true
      mountPlayer(e, false, { controls: true, start: p.time })
      e.el.classList.add('vo-screen--native')
      syncControls(e)
    }, 1500)
  }

  function setState(e: Entry, s: State) {
    e.state = s
    e.el.classList.toggle('vo-screen--active', s !== 'idle')
    e.el.classList.toggle('vo-screen--full', s === 'full')
    // Full screen: a drag on it must not turn the tour hidden behind it.
    e.el.classList.toggle('psv--capture-event', s === 'full')
    layer.classList.toggle('vo-screens--full', s === 'full')
    e.shield.setAttribute('aria-label', label(e))
    syncControls(e)
    if (s === 'idle') { e.el.classList.remove('vo-screen--ui'); if (e.uiTimer) clearTimeout(e.uiTimer) }
    else showUi(e)
  }

  function syncControls(e: Entry) {
    const p = e.player
    const { toggle, sound, full } = e.btn
    if (p) {
      toggle.innerHTML = p.paused ? ICON.play : ICON.pause
      toggle.setAttribute('aria-label', p.paused ? SCREEN_TEXT.resume : SCREEN_TEXT.pause)
      toggle.title = p.paused ? SCREEN_TEXT.resume : SCREEN_TEXT.pause
      sound.innerHTML = p.muted ? ICON.muted : ICON.sound
      sound.setAttribute('aria-label', p.muted ? SCREEN_TEXT.soundOn : SCREEN_TEXT.soundOff)
      sound.title = p.muted ? SCREEN_TEXT.soundOn : SCREEN_TEXT.soundOff
      e.el.classList.toggle('vo-screen--paused', p.paused)
    }
    const isFull = e.state === 'full'
    full.innerHTML = isFull ? ICON.shrink : ICON.expand
    full.setAttribute('aria-label', isFull ? SCREEN_TEXT.exitFullScreen : SCREEN_TEXT.fullScreen)
    full.title = isFull ? SCREEN_TEXT.exitFullScreen : SCREEN_TEXT.fullScreen
    // A picture is only ever used full screen: Close is the way out.
    full.hidden = e.item.config?.source === 'image'
  }

  /** Controls show while a video is in use, then fade until the next tap or move. */
  function showUi(e: Entry) {
    e.el.classList.add('vo-screen--ui')
    if (e.uiTimer) clearTimeout(e.uiTimer)
    e.uiTimer = setTimeout(() => {
      // Paused videos, maps and pictures keep their controls.
      if (e.state !== 'idle' && e.player && !e.player.paused && !e.native && !e.controls.contains(document.activeElement)) e.el.classList.remove('vo-screen--ui')
    }, UI_HIDE_MS)
  }

  function enterFull(e: Entry) {
    if (e.state === 'idle') return
    setState(e, 'full')
    opts.onUse?.({ id: e.item.id, source: e.item.config!.source, how: 'full' })
    // The real full screen where the browser allows it; otherwise it fills the tour.
    const req = (e.el as any).requestFullscreen ?? (e.el as any).webkitRequestFullscreen
    if (req && !document.fullscreenElement) {
      try { void Promise.resolve(req.call(e.el)).catch(() => {}) } catch { /* fills the tour instead */ }
    }
  }

  function exitFull(e: Entry) {
    if (document.fullscreenElement === e.el) void document.exitFullscreen?.().catch(() => {})
    // A picture has no place on the wall to go back to in use.
    if (e.item.config?.source === 'image') { deactivate(); return }
    setState(e, 'active')
    e.el.style.transform = e.transform
  }

  const onFullscreenChange = () => {
    const e = activeId ? entries.get(activeId) : null
    if (e?.state === 'full' && document.fullscreenElement !== e.el && !document.fullscreenElement) exitFull(e)
  }
  document.addEventListener('fullscreenchange', onFullscreenChange)

  function deactivate() {
    const e = activeId ? entries.get(activeId) : null
    activeId = null
    document.removeEventListener('keydown', onKey, true)
    if (!e) return
    if (document.fullscreenElement === e.el) void document.exitFullscreen?.().catch(() => {})
    const source = e.item.config?.source
    const silent = playable(source) && autoPlays(e) && !!e.player && !e.native
    if (silent) e.player!.setMuted(true)
    setState(e, 'idle')
    e.el.style.transform = e.transform
    if (silent && e.player) {
      // Back to playing silently on the wall, from where it is.
      e.player.play()
      e.shield.replaceChildren(badge(`${ICON.muted}<span>${SCREEN_TEXT.tapForSound}</span>`, 'hint'))
      e.shield.setAttribute('aria-label', label(e))
    } else if (source === 'maps') {
      // The map stays where the visitor left it; it just stops taking touches.
      e.shield.replaceChildren(badge(SCREEN_TEXT.useMapBadge, 'pill'))
    } else {
      mountIdle(e)
    }
  }

  function onKey(ev: KeyboardEvent) {
    const e = activeId ? entries.get(activeId) : null
    if (!e) return
    if (ev.key === 'Escape') {
      ev.stopPropagation()
      if (e.state === 'full') exitFull(e)
      else deactivate()
    } else if ((ev.key === ' ' || ev.key === 'k') && e.player && !e.native && e.el.contains(document.activeElement)) {
      ev.preventDefault()
      e.player.paused ? e.player.play() : e.player.pause()
      syncControls(e)
      showUi(e)
    }
  }

  // A tap on the panorama outside the screen puts it back.
  // The tour reports a tap late (it waits to rule out a double tap), so where
  // it landed decides, not when.
  const onViewerClick = (ev: any) => {
    const e = activeId ? entries.get(activeId) : null
    if (!e || e.state === 'full' || claimsTap()) return
    const x = ev?.data?.clientX, y = ev?.data?.clientY
    if (typeof x === 'number' && typeof y === 'number' && e.el.contains(document.elementFromPoint(x, y))) return
    deactivate()
  }
  viewer.addEventListener?.('click', onViewerClick)

  // Players report their state to the page.
  const onMessage = (ev: MessageEvent) => {
    if (!/^https:\/\/(www\.youtube-nocookie\.com|www\.youtube\.com|player\.vimeo\.com)$/.test(ev.origin)) return
    for (const e of entries.values()) {
      if (e.player?.frame && e.player.frame.contentWindow === ev.source) { e.player.receive(ev.data); return }
    }
  }
  window.addEventListener('message', onMessage)

  // ── Every frame ────────────────────────────────────────────

  /** Element pixels per page pixel at the controls, so they stay finger-sized however far the screen is. */
  function uiScale(e: Entry, p: Placement): number {
    const maps = e.item.config?.source === 'maps'
    const u = e.w * 0.85, v = maps ? e.h * 0.12 : e.h * 0.85
    const a = p.project?.(u, v), b = p.project?.(u + 20, v), c = p.project?.(u, v + 20)
    if (!a || !b || !c) return e.ui
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    const s = Math.sqrt(area) / 20
    if (!(s > 0)) return e.ui
    // Never wider than most of the screen (a map keeps most of itself free to use).
    const n = Object.values(e.btn).filter(b => !b.hidden).length
    const row = n * 48 + (n - 1) * 8 + 14
    return Math.min(1 / s, (e.w * (maps ? 0.4 : 0.92)) / row, 12)
  }

  function update() {
    if (destroyed || hidden || !entries.size) return
    const cam = viewer.renderer?.camera
    const W = viewer.state?.size?.width, H = viewer.state?.size?.height
    if (!cam || !W || !H) return
    cam.updateMatrixWorld()
    camMatrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    const m = camMatrix.elements
    for (const e of entries.values()) {
      const p = place(m, e.G, e.w, e.h, W, H)
      e.place = p
      if (e.state === 'full') continue // over the tour, wherever the camera is
      const vis = onScreen(p, W, H)
      if (vis !== e.visible) {
        e.visible = vis
        e.el.style.display = vis ? '' : 'none'
        if (!vis) {
          if (activeId === e.item.id) deactivate()
          // Out of sight it waits (data and battery) and carries on when seen again.
          if (e.player && !e.player.paused) e.player.pause()
        } else if (e.player && e.state === 'idle' && autoPlays(e)) {
          e.player.play()
        }
      }
      if (!vis) continue
      if (!e.mounted) mountIdle(e)
      if (p.transform !== e.transform) { e.el.style.transform = p.transform; e.transform = p.transform }
      const ui = uiScale(e, p)
      if (Math.abs(ui - e.ui) / e.ui > 0.03) { e.ui = ui; e.el.style.setProperty('--ui', ui.toFixed(3)) }
    }
  }

  function refresh() {
    layer.classList.toggle('vo-screens--edit', editing())
    layer.classList.toggle('vo-screens--inert', !!opts.blocked?.())
    for (const e of entries.values()) e.shield.setAttribute('aria-label', label(e))
    update()
  }

  const onSize = () => update()
  viewer.addEventListener?.('render', update)
  viewer.addEventListener?.('size-updated', onSize)

  function claimsTap(): boolean { return performance.now() - claimedAt < 450 }

  return {
    set(items: ScreenItem[]) {
      if (destroyed) return
      const next = new Map(items.map(i => [i.id, i]))
      for (const [id, e] of entries) {
        const it = next.get(id)
        if (!it || signature(it) !== e.sig) {
          if (activeId === id) deactivate()
          if (e.uiTimer) clearTimeout(e.uiTimer)
          e.el.remove()
          entries.delete(id)
        }
      }
      for (const it of items) {
        if (entries.has(it.id)) { entries.get(it.id)!.item = it; continue }
        try {
          const e = build(it)
          if (e) entries.set(it.id, e)
        } catch (err) {
          console.warn('[Viewora] Screen could not be placed', err)
        }
      }
      refresh()
      viewer.needsUpdate?.()
    },
    setHidden(h: boolean) {
      if (hidden === h) return
      hidden = h
      if (h && activeId) deactivate()
      layer.style.visibility = h ? 'hidden' : ''
      for (const e of entries.values()) {
        if (h && e.player && !e.player.paused) e.player.pause()
        else if (!h && e.player && e.visible && autoPlays(e)) e.player.play()
      }
      if (!h) update()
    },
    refresh,
    deactivate,
    claimsTap,
    destroy() {
      if (destroyed) return
      deactivate()
      destroyed = true
      viewer.removeEventListener?.('render', update)
      viewer.removeEventListener?.('size-updated', onSize)
      viewer.removeEventListener?.('click', onViewerClick)
      window.removeEventListener('message', onMessage)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      for (const e of entries.values()) if (e.uiTimer) clearTimeout(e.uiTimer)
      layer.remove()
      entries.clear()
    },
  }
}

/** Rebuild a screen only when what it shows, or where, changed. */
function signature(i: ScreenItem): string {
  const c = i.config
  return [c?.source, c?.src, c?.fit, c?.frame, c?.play, ...i.corners.map(p => `${p.yaw.toFixed(5)},${p.pitch.toFixed(5)}`)].join('|')
}
