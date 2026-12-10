// Screens in the room: a picture, a video or a live map fitted to 4 corners
// traced on the panorama, redrawn with the camera every frame (geometry.ts).
//
// Visitors look around over a screen as over the rest of the room: a drag on
// it turns the view. A tap uses it: a video plays with sound, a map takes
// touches, a picture opens full size. A tap anywhere else (or Done, or Esc)
// puts it back. Screens too small to use where they are open full screen.
//
// Slow data: nothing loads until its screen comes into view; videos show
// their still until tapped and maps wait for a tap ("lite").

import { Matrix4 } from 'three'
import type { ScreenConfig, ScreenSource, SphericalPoint } from '../../domain/hotspot/index'
import { elementSize, onScreen, pixelSurface, place, surfaceAspect, unitSurface, type Mat3, type Placement, type Vec3 } from './geometry'
import { vimeoEmbed, vimeoOembed, youtubeEmbed, youtubeThumbs } from './sources'
import { SCREEN_TEXT } from './strings'
import { openMediaLightbox } from '../utils/viewerAdapters/mediaLightbox'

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

type Entry = {
  item: ScreenItem
  sig: string
  G: Mat3
  w: number
  h: number
  el: HTMLElement
  media: HTMLElement
  shield: HTMLButtonElement
  mounted: boolean
  /** Its picture or video failed: shown as such until tapped (no retry every frame). */
  broken: boolean
  visible: boolean
  transform: string
  place: Placement | null
}

const TAP_SLOP_PX = 8
const SMALL_W = 260, SMALL_H = 150
const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'
const MUTED_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
const EXPAND_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const CHECK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

const vimeoThumbCache = new Map<string, Promise<string | null>>()

function saveData(): boolean {
  const c = (navigator as any)?.connection
  return !!c && (c.saveData === true || /(^|-)2g$/.test(String(c.effectiveType ?? '')))
}

export function attachScreens(viewer: any, opts: ScreensOptions = {}): ScreensController {
  const container: HTMLElement | null = viewer?.container ?? null
  const layer = document.createElement('div')
  layer.className = 'vo-screens'
  const canvas = container?.querySelector(':scope > .psv-canvas-container')
  if (canvas) canvas.insertAdjacentElement('afterend', layer)
  else container?.prepend(layer)

  // Full screen / Done, above the screen in use. Its own class keeps the
  // viewer from turning when they are pressed.
  const bar = document.createElement('div')
  bar.className = 'vo-screens__bar psv--capture-event'
  bar.hidden = true
  const fullBtn = document.createElement('button')
  fullBtn.type = 'button'
  fullBtn.className = 'vo-screens__btn'
  fullBtn.innerHTML = `${EXPAND_SVG}<span>${SCREEN_TEXT.fullScreen}</span>`
  const doneBtn = document.createElement('button')
  doneBtn.type = 'button'
  doneBtn.className = 'vo-screens__btn vo-screens__btn--done'
  doneBtn.innerHTML = `${CHECK_SVG}<span>${SCREEN_TEXT.done}</span>`
  bar.append(fullBtn, doneBtn)
  container?.append(bar)

  const entries = new Map<string, Entry>()
  const camMatrix = new Matrix4()
  let activeId: string | null = null
  let hidden = false
  let claimedAt = -Infinity
  let down: { x: number; y: number; id: string } | null = null
  let destroyed = false

  const isLite = () => saveData() || !!opts.lite?.()
  const editing = () => !!opts.editing?.()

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

    const el = document.createElement('div')
    el.className = `vo-screen vo-screen--${item.config?.source ?? 'empty'} vo-screen--frame-${item.config?.frame ?? 'none'}`
    el.style.width = `${w}px`
    el.style.height = `${h}px`
    el.style.display = 'none'
    el.setAttribute('data-vhs-id', item.id)
    const media = document.createElement('div')
    media.className = 'vo-screen__media'
    const shield = document.createElement('button')
    shield.type = 'button'
    shield.className = 'vo-screen__shield'
    shield.setAttribute('aria-label', label(item))
    el.append(media, shield)
    layer.append(el)

    const entry: Entry = { item, sig: signature(item), G, w, h, el, media, shield, mounted: false, broken: false, visible: false, transform: '', place: null }
    shield.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, id: item.id } })
    shield.addEventListener('pointerup', (e) => {
      if (down?.id === item.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= TAP_SLOP_PX) claimedAt = performance.now()
    })
    shield.addEventListener('click', (e) => {
      // A drag that turned the view ends in a click too: only a tap (or a key) counts.
      const keyboard = e.detail === 0
      const tap = keyboard || (down?.id === item.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= TAP_SLOP_PX)
      down = null
      if (!tap || opts.blocked?.()) return
      e.stopPropagation()
      claimedAt = performance.now()
      if (editing()) { opts.onEdit?.(item.id); return }
      use(entry)
    })
    return entry
  }

  function label(item: ScreenItem): string {
    const t = item.title || SCREEN_TEXT.untitled
    if (editing() || !item.config) return SCREEN_TEXT.editAria(t)
    switch (item.config.source) {
      case 'image': return SCREEN_TEXT.seePicture(t)
      case 'maps': return SCREEN_TEXT.useMap(t)
      default: return item.config.play === 'auto' && !isLite() ? SCREEN_TEXT.sound(t) : SCREEN_TEXT.play(t)
    }
  }

  // ── What a screen shows ────────────────────────────────────

  function iframe(src: string, title: string, map = false): HTMLIFrameElement {
    const f = document.createElement('iframe')
    f.src = src
    f.title = title
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    f.allowFullscreen = true
    f.loading = 'lazy'
    f.referrerPolicy = map ? 'no-referrer-when-downgrade' : 'strict-origin-when-cross-origin'
    f.tabIndex = -1
    return f
  }

  function badge(html: string, kind: 'play' | 'corner' | 'pill'): HTMLElement {
    const b = document.createElement('span')
    b.className = `vo-screen__badge vo-screen__badge--${kind}`
    b.innerHTML = html
    return b
  }

  function failed(e: Entry) {
    e.media.replaceChildren()
    const p = document.createElement('p')
    p.className = 'vo-screen__failed'
    p.textContent = SCREEN_TEXT.failed
    e.media.append(p)
    e.shield.replaceChildren()
    e.broken = true // a tap tries again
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

  function mountIdle(e: Entry) {
    const { config, title } = e.item
    if (!config) {
      e.media.replaceChildren()
      const p = document.createElement('p')
      p.className = 'vo-screen__empty'
      p.textContent = SCREEN_TEXT.empty
      e.media.append(p)
      e.mounted = true
      return
    }
    const lite = isLite()
    const auto = config.play === 'auto' && !lite
    e.media.replaceChildren()
    e.shield.replaceChildren()
    e.el.classList.remove('vo-screen--active')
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
      case 'youtube': {
        if (auto) e.media.append(iframe(youtubeEmbed(config.src, { auto: true })!, title))
        else stillImage(e, youtubeThumbs(config.src))
        e.shield.append(auto ? badge(MUTED_SVG, 'corner') : badge(PLAY_SVG, 'play'))
        break
      }
      case 'vimeo': {
        if (auto) e.media.append(iframe(vimeoEmbed(config.src, { auto: true })!, title))
        else {
          const url = vimeoOembed(config.src)
          if (url) {
            let p = vimeoThumbCache.get(url)
            if (!p) {
              p = fetch(url).then(r => (r.ok ? r.json() : null)).then(j => (typeof j?.thumbnail_url === 'string' ? j.thumbnail_url : null)).catch(() => null)
              vimeoThumbCache.set(url, p)
            }
            void p.then(src => { if (src && e.mounted && !e.el.classList.contains('vo-screen--active')) stillImage(e, [src]) })
          }
        }
        e.shield.append(auto ? badge(MUTED_SVG, 'corner') : badge(PLAY_SVG, 'play'))
        break
      }
      case 'video': {
        const v = document.createElement('video')
        v.className = 'vo-screen__fill'
        v.muted = true
        v.playsInline = true
        v.setAttribute('playsinline', '')
        v.loop = true
        v.preload = auto ? 'auto' : 'metadata'
        // #t: Safari shows the first frame instead of black until played.
        v.src = auto ? config.src : `${config.src}#t=0.1`
        v.autoplay = auto
        v.onerror = () => failed(e)
        e.media.append(v)
        if (auto) void v.play?.().catch(() => {})
        e.shield.append(auto ? badge(MUTED_SVG, 'corner') : badge(PLAY_SVG, 'play'))
        break
      }
      case 'maps': {
        if (lite) {
          const ph = document.createElement('div')
          ph.className = 'vo-screen__placeholder'
          e.media.append(ph)
          e.shield.append(badge(SCREEN_TEXT.loadMap, 'pill'))
        } else {
          e.media.append(iframe(config.src, title, true))
          e.shield.append(badge(SCREEN_TEXT.useMapBadge, 'pill'))
        }
        break
      }
    }
    e.shield.setAttribute('aria-label', label(e.item))
    e.mounted = true
    e.broken = false
  }

  function unmount(e: Entry) {
    e.media.replaceChildren()
    e.shield.replaceChildren()
    e.mounted = false
  }

  // ── Using a screen ─────────────────────────────────────────

  function tooSmall(e: Entry): boolean {
    const p = e.place
    if (!p?.box || !p.allInFront) return false
    return p.box.right - p.box.left < SMALL_W || p.box.bottom - p.box.top < SMALL_H
  }

  function use(e: Entry) {
    if (!e.item.config) return
    if (e.broken || !e.mounted) { e.broken = false; mountIdle(e); return }
    if (e.item.config.source === 'image' || tooSmall(e)) { openFull(e); return }
    activate(e)
  }

  function activate(e: Entry) {
    if (activeId && activeId !== e.item.id) deactivate()
    const { title } = e.item
    const config = e.item.config!
    e.media.replaceChildren()
    switch (config.source) {
      case 'youtube': e.media.append(iframe(youtubeEmbed(config.src, { auto: false })!, title)); break
      case 'vimeo': e.media.append(iframe(vimeoEmbed(config.src, { auto: false })!, title)); break
      case 'maps': e.media.append(iframe(config.src, title, true)); break
      case 'video': {
        const v = document.createElement('video')
        v.className = 'vo-screen__fill'
        v.src = config.src
        v.controls = true
        v.playsInline = true
        v.setAttribute('playsinline', '')
        v.onerror = () => failed(e)
        e.media.append(v)
        void v.play?.().catch(() => {})
        break
      }
    }
    e.el.classList.add('vo-screen--active')
    activeId = e.item.id
    bar.hidden = false
    fullBtn.setAttribute('aria-label', `${SCREEN_TEXT.fullScreen}: ${title || SCREEN_TEXT.untitled}`)
    doneBtn.setAttribute('aria-label', SCREEN_TEXT.doneAria(title || SCREEN_TEXT.untitled))
    positionBar()
    doneBtn.focus({ preventScroll: true })
    document.addEventListener('keydown', onKey, true)
    opts.onUse?.({ id: e.item.id, source: config.source, how: 'inline' })
  }

  function deactivate() {
    const e = activeId ? entries.get(activeId) : null
    activeId = null
    bar.hidden = true
    document.removeEventListener('keydown', onKey, true)
    if (e) mountIdle(e) // stops the sound: the idle state is silent
  }

  function openFull(e: Entry) {
    if (activeId) deactivate()
    const { title } = e.item
    const config = e.item.config!
    const name = title || SCREEN_TEXT.untitled
    if (config.source === 'image') openMediaLightbox({ image: config.src }, name)
    else if (config.source === 'youtube') openMediaLightbox({ youtube: config.src }, name)
    else if (config.source === 'vimeo') openMediaLightbox({ iframe: vimeoEmbed(config.src, { auto: false })! }, name)
    else if (config.source === 'video') openMediaLightbox({ video: config.src }, name)
    else openMediaLightbox({ iframe: config.src, map: true }, name)
    opts.onUse?.({ id: e.item.id, source: config.source, how: 'full' })
  }

  function onKey(ev: KeyboardEvent) {
    if (ev.key === 'Escape' && activeId) { ev.stopPropagation(); deactivate() }
  }

  fullBtn.addEventListener('click', (ev) => {
    ev.stopPropagation()
    const e = activeId ? entries.get(activeId) : null
    if (e) openFull(e)
  })
  doneBtn.addEventListener('click', (ev) => { ev.stopPropagation(); deactivate() })

  // A tap on the panorama outside the screen puts it back.
  const onViewerClick = () => { if (activeId && !claimsTap()) deactivate() }
  viewer.addEventListener?.('click', onViewerClick)

  function positionBar() {
    const e = activeId ? entries.get(activeId) : null
    const box = e?.place?.box
    if (!e || !box || !e.visible) { bar.style.visibility = 'hidden'; return }
    const W = viewer.state?.size?.width ?? 0, H = viewer.state?.size?.height ?? 0
    const bw = bar.offsetWidth || 220, bh = bar.offsetHeight || 44
    const x = Math.max(8, Math.min(W - bw - 8, (box.left + box.right) / 2 - bw / 2))
    let y = box.top - bh - 10
    if (y < 8) y = Math.min(H - bh - 8, box.bottom + 10)
    if (y > H - bh - 8) y = 8
    bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
    bar.style.visibility = ''
  }

  // ── Every frame ────────────────────────────────────────────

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
      const vis = onScreen(p, W, H)
      if (vis !== e.visible) {
        e.visible = vis
        e.el.style.display = vis ? '' : 'none'
        if (!vis) {
          if (activeId === e.item.id) deactivate()
          // Playing media costs data and battery out of sight; pictures and maps stay.
          const src = e.item.config?.source
          if (e.mounted && (src === 'youtube' || src === 'vimeo' || src === 'video')) unmount(e)
        }
      }
      if (!vis) continue
      if (!e.mounted) mountIdle(e)
      if (p.transform !== e.transform) { e.el.style.transform = p.transform; e.transform = p.transform }
    }
    if (activeId) positionBar()
  }

  function refresh() {
    layer.classList.toggle('vo-screens--edit', editing())
    layer.classList.toggle('vo-screens--inert', !!opts.blocked?.())
    for (const e of entries.values()) e.shield.setAttribute('aria-label', label(e.item))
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
      layer.remove()
      bar.remove()
      entries.clear()
    },
  }
}

/** Rebuild a screen only when what it shows, or where, changed. */
function signature(i: ScreenItem): string {
  const c = i.config
  return [c?.source, c?.src, c?.fit, c?.frame, c?.play, ...i.corners.map(p => `${p.yaw.toFixed(5)},${p.pitch.toFixed(5)}`)].join('|')
}
