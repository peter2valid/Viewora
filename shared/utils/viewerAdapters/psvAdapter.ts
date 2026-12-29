import { fitStartFov, widestFov } from './startFov'
import * as THREE from 'three'
import { isInteriorLink } from '~/shared/utils/interiorLinks'
import { isVersionLink } from '~/shared/utils/sceneVersions'
import { doorPortalsOn, isDoorPortal } from '~/shared/utils/doorPortal'
import { stopIntro } from './introAnimation'
import { Viewer, Cache } from '@photo-sphere-viewer/core'
import { MarkersPlugin } from '@photo-sphere-viewer/markers-plugin'
import '@photo-sphere-viewer/core/index.css'
import '@photo-sphere-viewer/markers-plugin/index.css'
import { AutorotatePlugin } from '@photo-sphere-viewer/autorotate-plugin'
// Focus mode's dim (shared/focus/focusMode.ts): an overlay painted on the sphere.
import { OverlaysPlugin } from '@photo-sphere-viewer/overlays-plugin'
import { SettingsPlugin } from '@photo-sphere-viewer/settings-plugin'
import {
  VieworaGyroscopePlugin as GyroscopePlugin,
  VieworaStereoPlugin as StereoPlugin,
  type MotionError,
} from './motionControls'
import { VirtualTourPlugin } from '@photo-sphere-viewer/virtual-tour-plugin'
import { SceneSafeTilesAdapter } from './SceneSafeTilesAdapter'
import { installDragFeel } from './dragFeel'
import { SingleImageAdapter, singleImageMode } from './singleImageAdapter'
import { installSteadyResize } from '../smoothFullscreen'
import { isEmbedPath } from './tourPath'
import { PanoAdapter, panoEligibility, panoMode, prefetchPanoTiles, usablePano, type PanoTiles } from './panoAdapter'
import { tileLevelSizeScale, tilesInBox } from './tileLevel'
import { buildCardStyleEl, isCardStyle } from './cardStyles'
import { openMediaLightbox, youtubeId, youtubeThumb } from './mediaLightbox'
import { clampWide, routeZoom, wheelAmount, pinchAmount, WIDE_STEP } from './wideZoom'
import {
  KtxEquirectangularTilesAdapter,
  initKtx2Loader,
  detectKtx2GpuSupport,
} from './KtxEquirectangularTilesAdapter'
import '@photo-sphere-viewer/virtual-tour-plugin/index.css'
import '@photo-sphere-viewer/settings-plugin/index.css'

import type { TourScene } from '~/domain/scene'
import type { Hotspot } from '~/domain/hotspot'
import { isScreenHotspot } from '~/shared/screens/index'
import {
  buildLandMarkerEl,
  buildArrowOutline,
  buildShapeMarker,
  sortShapes,
  isLandMarker,
  isHighlightHotspot,
  toHotspotId,
  PLOT_POLY_SUFFIX,
} from './landMarkers'
import { HOTSPOT_ICONS_BY_KEY, TYPE_DEFAULT_ICON, floorGlyph, isFloorIcon } from '~/shared/utils/hotspotIcons'
import { FLOOR_CURSOR_PREFIX, doorwayMarkers, floorDiscMarker, floorPinMarker, glPins, supportsFloorCursor } from './floorCursor'
import { screenFitPass, screenSizeUnits } from './screenSprites'
import { installNadirCover, type NadirCover, type NadirCoverController } from './nadirCover'
import { installPerfRecorder } from './perfRecorder'
import { startWalkMotion, WALK_STEP, type WalkMotion } from './walkMotion'

// Autorotate starts only after the viewer has been left untouched this long.
const AUTOROTATE_IDLE_MS = 10 * 60 * 1000

/** Master Handle: Unified state for a single viewer instance */
export interface PsvViewerHandle {
  viewer: any
  markers: any
  markerSignatures: Map<string, string>
  isEditing: boolean
  /** Resolved at init; loadScene() needs it to pick the same tile levels */
  performanceMode?: 'lite' | 'full'
  /** The tripod cover (logo under the camera), see nadirCover.ts. */
  nadir?: NadirCoverController
  cleanup?: () => void
}

export interface PsvClickPayload {
  yaw: number
  pitch: number
  screenX: number
  screenY: number
}

export type ViewerPerformanceMode = 'auto' | 'full' | 'lite'

/**
 * Pieces around the panorama sphere. The tiles adapter draws each piece on
 * its own, so PSV's default of 64 is 64 × 32 = 2,048 draw calls every frame;
 * 32 is 512, which took a desktop drag from ~38 to ~56 fps. PSV needs at
 * least as many pieces as our widest tile grid (16 × 8). Tiles are unchanged.
 * ?sphere=64 brings back the old sphere for comparison.
 */
function sphereResolution(): number {
  if (typeof window === 'undefined') return 32
  return new URLSearchParams(window.location.search).get('sphere') === '64' ? 64 : 32
}

export function detectViewerPerformanceMode(): Exclude<ViewerPerformanceMode, 'auto'> {
  if (typeof window === 'undefined') return 'full'

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number }
    mozConnection?: { saveData?: boolean; effectiveType?: string; downlink?: number }
    webkitConnection?: { saveData?: boolean; effectiveType?: string; downlink?: number }
  }

  const connection = nav.connection || nav.mozConnection || nav.webkitConnection
  const saveData = !!connection?.saveData
  const effectiveType = connection?.effectiveType || ''
  const slowConnection =
    effectiveType === 'slow-2g' || effectiveType === '2g' ||
    (typeof connection?.downlink === 'number' && connection.downlink < 1.2)

  // Only data-saver mode or a genuinely unusable connection gets lite tiles.
  // Hardware (RAM, cores, GPU) is no longer a factor — full tiles load
  // progressively so even slow devices see something immediately.
  if (saveData || slowConnection) return 'lite'

  return 'full'
}


// ── Tile fetch throttle ───────────────────────────────────────────────────────
// Without throttling, all 32 tile fetches complete at roughly the same time
// and PSV uploads them all to the GPU in one frame — viewer freezes and the
// image flashes from blur to sharp all at once.
// 8 concurrent tile fetches — matches PSV v5.13.2 maintainer default (#1605)
// Original value was 4; raised after confirming safety for 32 × 4096×2048 medium tiles
let _tileThrottleInstalled = false
const CDN_IMAGE_OPS = /\/cdn-cgi\/image\/[^/]+\//

/**
 * Cloudflare sends the WebP only when the request says it accepts WebP. PSV
 * fetches the preview with Accept: *\/* and got a JPEG, so the WebP our
 * preloads had fetched was downloaded a second time (~0.5 s per room change).
 * Every resized preview request asks for WebP, so they all share one cache entry.
 */
function acceptWebp(input: RequestInfo | URL, init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  headers.set('Accept', 'image/webp,*/*')
  return { ...init, headers }
}

/** Fetch a scene preview into the browser cache, the same request PSV makes for it. */
function preloadPreview(url: string): Promise<void> {
  if (!url) return Promise.resolve()
  return fetch(url).then(r => r.blob()).then(() => {}, () => {})
}

function installTileFetchThrottle(): void {
  if (_tileThrottleInstalled || typeof window === 'undefined') return
  _tileThrottleInstalled = true
  // PSV default maxItems=10 can hold ~320 MB of WebP tile textures in VRAM on large tours.
  // Mobile shares GPU/RAM — cap lower to avoid slowdowns when navigating many scenes.
  Cache.maxItems = window.matchMedia('(pointer: coarse)').matches ? 3 : 8
  const orig = window.fetch.bind(window)
  let active = 0
  const queue: Array<() => void> = []
  function next() {
    // ?pano=1 downloads one room's 32 tiles together for the sharp picture (no tiled viewer to protect).
    const limit = panoActive() ? 32 : 8
    while (active < limit && queue.length > 0) { active++; queue.shift()!() }
  }
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url
    if (CDN_IMAGE_OPS.test(url)) {
      // The first room's photo: the page's head already asked for it (PsvViewer.vue).
      const early = (window as any).__vwFirst as { u: string; p: Promise<Response> } | undefined
      if (early?.u === url) {
        delete (window as any).__vwFirst
        return early.p.then(r => (r.ok ? r : window.fetch(input, init)), () => window.fetch(input, init))
      }
      // Resized scene preview (providers/mediaCdn.ts). onerror=redirect already
      // falls back server-side; if the transform still errors, load the original
      // so the scene opens instead of staying black.
      const original = url.replace(CDN_IMAGE_OPS, '/')
      init = acceptWebp(input, init)
      return orig(input, init)
        .then(r => (r.ok ? r : orig(original, init)))
        .catch(() => orig(original, init))
    }
    if (!/\/tiles(?:_medium(?:_ktx2)?)?\/\d+_\d+\.(?:webp|ktx2)/.test(url)) return orig(input, init)
    return new Promise<Response>((resolve, reject) => {
      queue.push(() => orig(input, init)
        .then(r  => { active--; next(); resolve(r) })
        .catch(e => { active--; next(); reject(e) }))
      next()
    })
  }) as typeof fetch
}

/** Centralized Signature: Every visual property must be represented here */
function esc(s: string): string {
  if (!s) return ''
  return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))
}

function hotspotSignature(hs: Hotspot): string {
  return [
    hs.yaw,
    hs.pitch,
    hs.type,
    hs.label ?? '',
    hs.url ?? '',
    hs.targetSceneId ?? '',
    hs.description ?? '',
    hs.icon ?? '',
    Number(hs.scale || 1).toFixed(2),
    Number(hs.hoverScale || 1.3).toFixed(2),
    // Outline thickness: without it, the editor's slider didn't redraw the marker.
    Number(hs.strokeScale || 1).toFixed(2),
    JSON.stringify(hs.corners || []),
    hs.imageUrl ?? '',
    // Previously missing — changing label colour/weight in the editor didn't
    // re-render the marker until something else about it changed.
    hs.labelColor ?? '',
    hs.labelBold ? '1' : '',
    hs.navColor ?? '',
    hs.floorLabel ?? '',
    hs.kind ?? '',
    JSON.stringify(hs.points || []),
    hs.plotStatus ?? '',
    hs.plotPrice ?? '',
    hs.plotSize ?? '',
    hs.arrowWidth ?? '',
    hs.linkStyle ?? '',
    hs.versions?.join('|') ?? '',
    // Card looks: without these, picking a look in the editor didn't redraw it.
    hs.cardStyle ?? '',
    hs.cardColor ?? '',
    hs.cardIconColor ?? '',
    hs.tag ?? '', hs.hidden ? 1 : 0, hs.order ?? '',
    hs.labelBold ? 'b' : '',
    hs.videoUrl ?? '',
    hs.previewOpen ? '1' : '',
  ].join('|')
}

function canUseTiledPanorama(scene: TourScene): boolean {
  return !!scene.tileManifestUrl
    && !!scene.tileCols
    && !!scene.tileRows
    && scene.tilesReady === true
}

function canUseMediumTiles(scene: TourScene): boolean {
  return !!scene.tileMediumManifestUrl
    && !!scene.tileMediumCols
    && !!scene.tileMediumRows
    && scene.tilesReady === true
}

// ── Tile prefetcher ───────────────────────────────────────────────────────
// Warms the browser cache with the medium tiles of rooms the visitor may walk
// into next. These are the tiles shown first on arrival (medium first, then
// full resolution: SceneSafeTilesAdapter), so a warmed room is sharp almost at
// once. One room at a time, a few requests at once, low priority:
//   - 'now' (pointer on an arrow or dock card, a walk starting): that room
//     goes first, interrupting the one being fetched (which is resumed later);
//   - 'later' (the rooms linked from the one on screen, once it is sharp):
//     queued behind, in order.
// Rooms already fetched are skipped. Entering a room drops the 'later' rooms
// of the previous one (resetSceneTilePrefetch).
/** Tile requests in flight for prefetching; the tile throttle allows 8 in total. */
const PREFETCH_CONCURRENCY = 4
/** Rooms ('later') warmed after each arrival, at most. */
const PREFETCH_LATER_ROOMS = 3
type PrefetchRoom = { key: string; urls: string[]; next: number }
let _prefetchRooms: PrefetchRoom[] = []
const _prefetchedRooms = new Set<string>()
let _prefetchController: AbortController | null = null
let _prefetchWorkers = 0

function prefetchAllowed(): boolean {
  // Data-saver / very slow connections: don't spend their bandwidth on rooms they may never open.
  const conn = (navigator as any).connection
  return !(conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType || ''))
}

/** Medium tiles of a scene, centre-out (the equirectangular centre is the default forward view). */
function prefetchRoomOf(scene: TourScene): PrefetchRoom | null {
  if (!scene.tilesReady || !canUseMediumTiles(scene)) return null
  const manifest = scene.tileMediumManifestUrl!
  const cols = scene.tileMediumCols!
  const rows = scene.tileMediumRows!
  const midC = Math.floor(cols / 2)
  const midR = Math.floor(rows / 2)
  const order: Array<[number, number]> = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) order.push([c, r])
  order.sort(([c1, r1], [c2, r2]) =>
    (Math.abs(c1 - midC) + Math.abs(r1 - midR)) - (Math.abs(c2 - midC) + Math.abs(r2 - midR)))
  return { key: manifest, urls: order.map(([c, r]) => `${manifest}/${c}_${r}.webp`), next: 0 }
}

function runPrefetch(): void {
  if (_prefetchWorkers > 0 || !_prefetchRooms.length) return
  const controller = new AbortController()
  _prefetchController = controller
  const worker = async () => {
    _prefetchWorkers++
    try {
      while (!controller.signal.aborted) {
        const room = _prefetchRooms[0]
        if (!room) return
        if (room.next >= room.urls.length) {
          _prefetchRooms.shift()
          continue
        }
        const url = room.urls[room.next++]!
        try {
          const r = await fetch(url, { signal: controller.signal, priority: 'low' as any, credentials: 'omit' })
          await r.blob()
        } catch {
          if (controller.signal.aborted) { room.next = Math.max(0, room.next - PREFETCH_CONCURRENCY); return }
          // Network error: leave this room (the viewer will fetch what it needs itself).
          if (_prefetchRooms[0] === room) _prefetchRooms.shift()
          continue
        }
        if (room.next >= room.urls.length && _prefetchRooms[0] === room) {
          _prefetchedRooms.add(room.key)
          _prefetchRooms.shift()
        }
      }
    } finally {
      _prefetchWorkers--
      if (_prefetchWorkers === 0 && !controller.signal.aborted) _prefetchController = null
    }
  }
  for (let i = 0; i < PREFETCH_CONCURRENCY; i++) void worker()
}

/** Stop fetching: workers finish, then the queue restarts with the new order. */
function restartPrefetch(): void {
  if (_prefetchController && _prefetchWorkers > 0) {
    const c = _prefetchController
    _prefetchController = null
    c.abort()
    // Workers leave on their next await; start fresh ones once they have.
    const wait = () => { if (_prefetchWorkers > 0) setTimeout(wait, 20); else runPrefetch() }
    wait()
    return
  }
  runPrefetch()
}

/**
 * A new room is on screen: forget the rooms queued for the previous one, and
 * stop warming the room just entered (the viewer is fetching it itself). A room
 * part-way through for another target (a hover) is kept.
 */
export function resetSceneTilePrefetch(entered?: TourScene): void {
  const key = entered?.tileMediumManifestUrl
  const wasFirst = _prefetchRooms[0]
  _prefetchRooms = _prefetchRooms.filter(r => r.key !== key && r.next > 0 && r.next < r.urls.length).slice(0, 1)
  if (wasFirst && wasFirst.key === key) restartPrefetch()
}

export function prefetchSceneTiles(scene: TourScene, performanceMode: 'lite' | 'full', when: 'now' | 'later' = 'now'): void {
  if (typeof window === 'undefined') return
  void performanceMode
  if (!prefetchAllowed()) return
  const room = prefetchRoomOf(scene)
  if (!room || _prefetchedRooms.has(room.key)) return
  const existing = _prefetchRooms.find(r => r.key === room.key)
  if (when === 'later') {
    if (!existing) { _prefetchRooms.push(room); runPrefetch() }
    return
  }
  if (_prefetchRooms[0] === existing && existing) return // already first
  _prefetchRooms = [existing ?? room, ..._prefetchRooms.filter(r => r.key !== room.key)]
  restartPrefetch()
}

// The light viewer (panoAdapter.ts): the device is checked once, logged once.
// The page is asked each time: an owner goes from a tour to the editor (tiled)
// without a page load.
let _panoDevice: boolean | null = null
function panoActive(): boolean {
  if (typeof window === 'undefined' || singleImageMode() || panoMode() === 'off') return false
  if (_panoDevice !== null) return _panoDevice
  const e = panoEligibility()
  console.info(`[Viewora] ?pano: ${e.ok ? 'single-image viewer' : `tiled viewer (${e.reason})`}`)
  return (_panoDevice = e.ok)
}

/**
 * In the single-image viewer a room ahead is its tiny preview (≤50 KiB), and,
 * on a fast connection, its tiles too: a pointer over an arrow or dock card (or
 * a finger on it) comes 0.3-0.8 s before the click, so the sharp picture is
 * mostly downloaded by the time the walk starts. Not on data saver or slow links.
 */
function prefetchPanoPreview(scene: TourScene): boolean {
  if (!panoActive()) return false
  preloadPanoRoom(scene, fastLink())
  return true
}

/**
 * A room's first picture, then (if asked) its 32 tiles. In that order: together
 * they shared a slow line, and the visitor waited ~2 s longer to arrive for a
 * 30 KB preview stuck behind 700 KB of tiles (measured at 1.6 Mbit/s).
 */
function preloadPanoRoom(scene: TourScene, tiles: boolean): void {
  void preloadPreview(usablePano(scene)?.preview.url ?? scene.imageUrl)
    .then(() => { if (tiles) prefetchPanoTiles(panoTilesOf(scene)) })
}

function fastLink(): boolean {
  try {
    const c: any = (navigator as any).connection
    if (!c) return true // not reported (Firefox, Safari): treated as fast, like the ?pano=1 choice itself
    if (c.saveData) return false
    if (c.effectiveType && c.effectiveType !== '4g') return false
    return !(typeof c.downlink === 'number' && c.downlink > 0 && c.downlink < 5)
  } catch { return false }
}

// ── Marker position smoother ──────────────────────────────────────────────────
// PSV recalculates marker positions from spherical coords every RAF. Because RAF
// intervals are not perfectly uniform (15–18ms in practice), the per-frame pixel
// delta varies slightly — that variation is the "shiver". Fix: our RAF fires AFTER
// PSV's (registered later, fires later in the same frame), reads PSV's exact target
// translate, and writes a lerp-smoothed value before the browser paints.
// LERP=0.4 gives a ~2-frame time constant (~33ms), imperceptible as lag but enough
// to average out the per-frame variation. Only active during autorotate; during
// manual drag smoothing is off so markers track instantly.

interface MarkerSmoother {
  disconnect: () => void
  setSmoothing: (on: boolean) => void
}

/**
 * Test switch: ?markersmooth=off leaves markers exactly where PSV puts them
 * during autorotate. Suspected cause of the autorotate "shiver": the smoother
 * rounds to whole pixels and trails by an amount that varies with frame time,
 * while the WebGL floor disc under each pin moves smoothly and exactly.
 */
function markerSmoothingOn(): boolean {
  try { return new URLSearchParams(location.search).get('markersmooth') !== 'off' } catch { return true }
}

function installMarkerSmoother(container: HTMLElement): MarkerSmoother {
  const state = new Map<HTMLElement, { x: number; y: number }>()
  let active = true
  let smoothing = false
  let rafId = 0
  const LERP = 0.4

  function tick() {
    if (smoothing) {
      const markers = container.querySelectorAll<HTMLElement>('.psv-marker')
      for (let i = 0; i < markers.length; i++) {
        const el = markers[i]
        const t = el.style.translate
        if (!t) continue
        const sp = t.indexOf(' ')
        if (sp === -1) continue
        const tx = parseFloat(t)
        const ty = parseFloat(t.slice(sp + 1))
        if (!Number.isFinite(tx) || !Number.isFinite(ty)) continue

        let s = state.get(el)
        if (!s) { state.set(el, { x: tx, y: ty }); continue }

        s.x += (tx - s.x) * LERP
        s.y += (ty - s.y) * LERP
        el.style.translate = `${Math.round(s.x)}px ${Math.round(s.y)}px`
      }
    }
    if (active) rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)

  return {
    disconnect: () => { active = false; cancelAnimationFrame(rafId) },
    setSmoothing: (on: boolean) => { smoothing = on; if (!on) state.clear() },
  }
}

// ── Scene-drawn info badges: keep them screen-sized and upright ──────────────
function installScreenSprites(viewer: any, markers: any): () => void {
  let hovered = ''
  const fitAll = () => {
    const all = Object.values(markers?.markers ?? {}) as any[]
    let pass: ReturnType<typeof screenFitPass> | undefined
    for (const m of all) {
      const d = m?.config?.data
      if (d?.type !== 'screen-sprite' || !m.config.visible) continue
      pass ??= screenFitPass(viewer)
      if (!pass) return
      const mesh = m.threeMesh
      // Only the page marker on top takes clicks and hover.
      if (mesh && !mesh.userData.vwNoHit) { mesh.raycast = () => {}; mesh.userData.vwNoHit = true }
      const grow = d.hover && hovered === d.hotspotId ? d.hover : 1
      pass.fit(m, d.w * grow, d.h * grow)
    }
  }
  const safeFit = () => { try { fitAll() } catch (err) { console.warn('[Viewora] Info badge fit failed', err) } }
  const refit = () => { safeFit(); viewer.needsUpdate() }
  const onEnter = (e: any) => { const id = String(e?.marker?.id ?? ''); if (markers.markers?.[id + INFO_SPRITE_SUFFIX]) { hovered = id; refit() } }
  const onLeave = (e: any) => { if (String(e?.marker?.id ?? '') === hovered) { hovered = ''; refit() } }
  const vt: any = viewer.getPlugin?.(VirtualTourPlugin)
  const onNode = () => { hovered = ''; refit() }
  viewer.addEventListener('position-updated', safeFit)
  viewer.addEventListener('zoom-updated', safeFit)
  viewer.addEventListener('size-updated', safeFit)
  markers.addEventListener('enter-marker', onEnter)
  markers.addEventListener('leave-marker', onLeave)
  markers.addEventListener('set-markers', refit)
  vt?.addEventListener('node-changed', onNode)
  return () => {
    viewer.removeEventListener('position-updated', safeFit)
    viewer.removeEventListener('zoom-updated', safeFit)
    viewer.removeEventListener('size-updated', safeFit)
    markers.removeEventListener('enter-marker', onEnter)
    markers.removeEventListener('leave-marker', onLeave)
    markers.removeEventListener('set-markers', refit)
    vt?.removeEventListener('node-changed', onNode)
  }
}

// ── Arrow direction tracker ───────────────────────────────────────────────────
// HTML markers are billboards — the chevron always points "up on screen" regardless
// of the camera heading. To make it point toward its destination (like the benchmark
// virtual tours), we rotate the SVG every frame by (hotspotYaw - cameraYaw).
// When looking straight at the target: diff=0 → arrow points up = forward. ✓
// When the target is 90° to the right: diff=90° → arrow points right on screen. ✓

function installArrowDirectionTracker(container: HTMLElement, viewer: any): { disconnect: () => void } {
  let active = true
  let rafId = 0
  // A live list: no search through the page on every frame.
  const svgs = container.getElementsByClassName('vhs-nav__floor-arrow') as HTMLCollectionOf<SVGElement>

  function tick() {
    try {
      const pos = svgs.length ? viewer.getPosition?.() : null
      if (pos) {
        const cameraYaw = pos.yaw as number
        for (let i = 0; i < svgs.length; i++) {
          const svg = svgs[i]
          if (!svg.dataset.hotspotYaw) continue
          const hotspotYaw = parseFloat((svg as HTMLElement).dataset.hotspotYaw ?? '0')
          let diff = hotspotYaw - cameraYaw
          // Normalise to [-π, π] so the arrow always takes the shortest turn
          while (diff >  Math.PI) diff -= Math.PI * 2
          while (diff < -Math.PI) diff += Math.PI * 2
          svg.style.rotate = `${(diff * 180 / Math.PI).toFixed(1)}deg`
        }
      }
    } catch { /* noop */ }
    if (active) rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)
  return { disconnect: () => { active = false; cancelAnimationFrame(rafId) } }
}

// ── WebGL Nav Arrows ─────────────────────────────────────────────────────────
// Renders navigation arrows as Three.js PlaneGeometry meshes on the sphere
// surface — they get the exact same equirectangular perspective distortion as
// the panorama image itself. No DOM elements, completely invisible to DevTools.

function _createNavArrowTexture(isBlack: boolean): THREE.CanvasTexture {
  const w = 256, h = 142 // 72:40 → 256:142 scaled
  const canvas = document.createElement('canvas')
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)
  const strokeMain   = isBlack ? 'rgba(0,0,0,0.9)'      : 'rgba(255,255,255,0.95)'
  const strokeShadow = isBlack ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)'
  const drawPath = (stroke: string, lw: number) => {
    ctx.beginPath()
    ctx.moveTo(w * 0.11, h * 0.85)
    ctx.lineTo(w / 2,    h * 0.15)
    ctx.lineTo(w * 0.89, h * 0.85)
    ctx.strokeStyle = stroke; ctx.lineWidth = lw
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.stroke()
  }
  drawPath(strokeShadow, w * 0.155)
  drawPath(strokeMain,   w * 0.097)
  return new THREE.CanvasTexture(canvas)
}

const _WEBGL_LOCAL_Z = new THREE.Vector3(0, 0, 1)

interface NavMeshState {
  mesh: THREE.Mesh
  hotspotId: string
  targetSceneId: string | undefined
  sceneId: string
  hotspotYaw: number
  baseQuaternion: THREE.Quaternion
  isHovered: boolean
  currentScale: number
  breathePhase: number
}

interface WebGLNavArrowsHandle {
  disconnect: () => void
  setCurrentScene: (sceneId: string) => void
}

function installWebGLNavArrows(
  viewer: any,
  container: HTMLElement,
  navHotspotsByScene: Record<string, Hotspot[]>,
  onNavClick: (hotspotId: string, type: string, url: string) => void,
): WebGLNavArrowsHandle {
  const texWhite = _createNavArrowTexture(false)
  const texBlack = _createNavArrowTexture(true)
  const scene3d: THREE.Scene   = viewer.renderer.scene
  const camera:  THREE.Camera  = viewer.renderer.camera
  const states: NavMeshState[] = []

  // Measure PSV sphere radius via dataHelper so plane sizes scale correctly
  let sphereR = 1
  try {
    const v = viewer.dataHelper.sphericalCoordsToVector3({ yaw: 0, pitch: 0 })
    sphereR = (v as THREE.Vector3).length() || 1
  } catch { /* noop */ }

  // Build one mesh per nav hotspot (all scenes, initially hidden)
  for (const [sceneId, hotspots] of Object.entries(navHotspotsByScene)) {
    for (const h of hotspots) {
      if (h.type !== 'scene_link') continue
      if (typeof h.yaw !== 'number' || typeof h.pitch !== 'number') continue

      const arrowScale = Number(h.scale || 1)
      const isBlack    = h.icon === 'nav-up-white'

      // Plane geometry: 0.10 × 0.10 world-units (square canvas, floor foreshortening
      // naturally compresses the vertical dimension — no extra rotation needed)
      const geo = new THREE.PlaneGeometry(sphereR * 0.10 * arrowScale, sphereR * 0.10 * arrowScale)
      const mat = new THREE.MeshBasicMaterial({
        map: isBlack ? texBlack : texWhite,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 999

      // Position on sphere surface, slightly inside
      let pos: THREE.Vector3
      try {
        pos = viewer.dataHelper.sphericalCoordsToVector3({ yaw: h.yaw, pitch: h.pitch }) as THREE.Vector3
      } catch {
        // PSV convention: forward is +Z, right is -X
        pos = new THREE.Vector3(
          -Math.cos(h.pitch) * Math.sin(h.yaw),
           Math.sin(h.pitch),
           Math.cos(h.pitch) * Math.cos(h.yaw)
        ).multiplyScalar(sphereR)
      }
      mesh.position.copy(pos.clone().multiplyScalar(0.995))

      // lookAt(pos * 2): mesh -Z axis points outward → front face (+Z) faces camera at origin
      mesh.lookAt(pos.x * 2, pos.y * 2, pos.z * 2)

      mesh.visible = false
      mesh.userData.hotspotId = h.id
      mesh.userData.sceneId   = sceneId
      scene3d.add(mesh)

      states.push({
        mesh,
        hotspotId: h.id,
        targetSceneId: h.targetSceneId,
        sceneId,
        hotspotYaw: h.yaw,
        baseQuaternion: mesh.quaternion.clone(),
        isHovered: false,
        currentScale: 1,
        breathePhase: Math.random() * Math.PI * 2,
      })
    }
  }

  // ── RAF: direction, breathe, hover scale ──────────────────────────────────
  let active = true
  let rafId  = 0

  function tick() {
    const now = performance.now() * 0.001
    let cameraYaw = 0
    try { cameraYaw = viewer.getPosition?.()?.yaw ?? 0 } catch { /* noop */ }

    for (const s of states) {
      if (!s.mesh.visible) continue

      // Arrow direction: rotate around local Z to point toward destination yaw
      let diff = s.hotspotYaw - cameraYaw
      while (diff >  Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      s.mesh.quaternion.copy(s.baseQuaternion)
      s.mesh.rotateOnAxis(_WEBGL_LOCAL_Z, diff)

      // Breathe: slow opacity pulse
      const breathe   = 0.5 - 0.5 * Math.cos((now + s.breathePhase) * (2 * Math.PI / 2.8))
      const targetOp  = s.isHovered ? 1.0 : 0.18 + breathe * (0.92 - 0.18)
      ;(s.mesh.material as THREE.MeshBasicMaterial).opacity = targetOp

      // Scale: lerp toward hover target
      const targetSc  = s.isHovered ? 1.25 : 1.0
      s.currentScale += (targetSc - s.currentScale) * 0.12
      s.mesh.scale.setScalar(s.currentScale)
    }

    if (active) rafId = requestAnimationFrame(tick)
  }
  rafId = requestAnimationFrame(tick)

  // ── Pointer events ────────────────────────────────────────────────────────
  const raycaster = new THREE.Raycaster()
  const mouse     = new THREE.Vector2()
  let lastMoveMs  = 0
  let pdX = 0, pdY = 0

  function toNDC(clientX: number, clientY: number) {
    const r = container.getBoundingClientRect()
    mouse.x =  ((clientX - r.left) / r.width)  * 2 - 1
    mouse.y = -((clientY - r.top)  / r.height) * 2 + 1
  }
  function visibleMeshes() { return states.filter(s => s.mesh.visible).map(s => s.mesh) }

  function onMove(e: PointerEvent) {
    const now = performance.now()
    if (now - lastMoveMs < 16) return
    lastMoveMs = now
    toNDC(e.clientX, e.clientY)
    raycaster.setFromCamera(mouse, camera)
    const hits = new Set(raycaster.intersectObjects(visibleMeshes()).map(i => i.object))
    let anyhovered = false
    for (const s of states) {
      s.isHovered = s.mesh.visible && hits.has(s.mesh)
      if (s.isHovered) anyhovered = true
    }
    container.style.cursor = anyhovered ? 'pointer' : ''
  }

  function onDown(e: PointerEvent) { pdX = e.clientX; pdY = e.clientY }

  // Capture phase — fires before PSV's bubble-phase listeners on the canvas
  function onUp(e: PointerEvent) {
    const dx = e.clientX - pdX, dy = e.clientY - pdY
    if (dx * dx + dy * dy > 25) return  // drag
    toNDC(e.clientX, e.clientY)
    raycaster.setFromCamera(mouse, camera)
    const hits = raycaster.intersectObjects(visibleMeshes())
    if (hits.length > 0) {
      e.stopImmediatePropagation()
      onNavClick(hits[0].object.userData.hotspotId as string, 'scene_link', '')
    }
  }

  // Listen on the canvas (PSV's actual event target) in capture so we intercept
  // before PSV's own pointerup handler fires and treats it as a background click
  const canvas = container.querySelector('canvas') as HTMLElement | null ?? container
  container.addEventListener('pointermove', onMove, { passive: true })
  container.addEventListener('pointerdown', onDown, { passive: true })
  canvas.addEventListener('pointerup', onUp, { capture: true })

  // ── setCurrentScene: show/hide meshes per scene ───────────────────────────
  function setCurrentScene(sceneId: string) {
    for (const s of states) {
      s.mesh.visible = s.sceneId === sceneId
      if (!s.mesh.visible) {
        s.isHovered = false; s.currentScale = 1
        s.mesh.scale.setScalar(1)
        ;(s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9
      }
    }
  }

  function disconnect() {
    active = false
    cancelAnimationFrame(rafId)
    container.removeEventListener('pointermove', onMove)
    container.removeEventListener('pointerdown', onDown)
    canvas.removeEventListener('pointerup', onUp, { capture: true })
    container.style.cursor = ''
    for (const s of states) {
      scene3d.remove(s.mesh)
      s.mesh.geometry.dispose()
      ;(s.mesh.material as THREE.MeshBasicMaterial).dispose()
    }
    texWhite.dispose(); texBlack.dispose()
  }

  return { disconnect, setCurrentScene }
}

// ─── Plain-DOM Hotspot Builders (no Shadow DOM / no Custom Elements) ────────
// These create standard divs that PSV MarkersPlugin handles reliably
// across all browsers without any WebComponent registration fragility.

function buildNavMarkerEl(hotspot: Hotspot): HTMLElement {
  const label = esc(hotspot.label || 'Move to next scene')
  const scale = Number(hotspot.scale || 1)
  const strokeScale = Number(hotspot.strokeScale || 1)
  const isBlack = hotspot.icon === 'nav-up-white' // 'nav-up-white' key now maps to the black arrow
  const chevronStroke = isBlack ? 'rgba(0,0,0,0.9)' : 'rgba(255,255,255,0.95)'
  const shadowStroke  = isBlack ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.35)'
  const sw  = (10 * strokeScale).toFixed(1)
  const ssw = (15 * strokeScale).toFixed(1)
  const wrap = document.createElement('div')
  wrap.className = 'vhs-nav'
  wrap.setAttribute('data-vhs-type', 'scene_link')
  wrap.setAttribute('data-vhs-id', hotspot.id)
  const scaleStr = scale !== 1 ? ` scale(${scale})` : ''
  wrap.style.transform = `perspective(120px) rotateX(52deg)${scaleStr}`
  wrap.style.transformOrigin = 'center bottom'
  wrap.innerHTML = `
    <svg class="vhs-nav__floor-arrow" data-hotspot-yaw="${hotspot.yaw}" viewBox="0 0 72 40" fill="none" aria-label="${label}" role="img">
      <path d="M8 34 L36 6 L64 34" stroke="${shadowStroke}" stroke-width="${ssw}" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M8 34 L36 6 L64 34" stroke="${chevronStroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `
  return wrap
}

// ── "See interior" badge ─────────────────────────────────────────────────────
// A scene link with linkStyle 'interior' leads inside an object (a car in a
// showroom). It sits on the object as a small pill instead of a floor chevron,
// so a row of cars doesn't fill the floor with arrows. Styles are injected
// once here so the editor and the public viewer draw the same badge.

export { isInteriorLink }

/** Scene links drawn as a pill on the photo, not on the floor. A version link shows only in the editor. */
export function isBadgeLink(h: Hotspot | null | undefined): boolean {
  return isInteriorLink(h) || isVersionLink(h)
}

const VERSIONS_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/><circle cx="12" cy="12" r="9"/></svg>`

const CAR_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 17H3v-5l2.2-5.1A2 2 0 0 1 7 5.7h10a2 2 0 0 1 1.8 1.2L21 12v5h-2"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/></svg>`

function ensureInteriorBadgeStyles(): void {
  if (typeof document === 'undefined' || document.getElementById('vhs-interior-styles')) return
  const style = document.createElement('style')
  style.id = 'vhs-interior-styles'
  style.textContent = `
.vhs-interior { display: flex; flex-direction: column; align-items: center; cursor: pointer; pointer-events: auto; user-select: none; -webkit-tap-highlight-color: transparent; }
.vhs-interior__pill {
  display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
  padding: 6px 12px 6px 7px; border-radius: 999px;
  background: rgba(14, 14, 18, 0.62); color: #fff;
  -webkit-backdrop-filter: blur(10px) saturate(1.4); backdrop-filter: blur(10px) saturate(1.4);
  border: 1px solid rgba(255, 255, 255, 0.28);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
  font: 600 12.5px/1.1 system-ui, -apple-system, 'Segoe UI', sans-serif; letter-spacing: 0.01em;
  transform-origin: 50% 100%;
  transition: transform 160ms ease, background 160ms ease, border-color 160ms ease;
}
.vhs-interior__icon {
  position: relative; display: grid; place-items: center; flex: none;
  width: 24px; height: 24px; border-radius: 50%; background: #fff; color: #111;
}
.vhs-interior__icon svg { width: 15px; height: 15px; }
.vhs-interior__icon::after {
  content: ''; position: absolute; inset: -3px; border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.7);
  animation: vhs-interior-pulse 2.4s ease-out infinite;
}
.vhs-interior__stem { width: 2px; height: 10px; background: linear-gradient(rgba(255,255,255,0.75), rgba(255,255,255,0)); }
.vhs-interior:hover .vhs-interior__pill, .vhs-interior:focus-visible .vhs-interior__pill {
  background: rgba(14, 14, 18, 0.8); border-color: rgba(255, 255, 255, 0.55);
}
/* Editor: the badge keeps its hover zoom while its action menu is open. */
.psv-marker.vhs-menu-open { scale: var(--vhs-menu-scale, 1) !important; }
@keyframes vhs-interior-pulse { 0% { transform: scale(0.9); opacity: 0.9 } 70%, 100% { transform: scale(1.45); opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .vhs-interior__icon::after { animation: none; opacity: 0 } }
`
  document.head.appendChild(style)
}

function buildInteriorBadgeEl(hotspot: Hotspot): HTMLElement {
  ensureInteriorBadgeStyles()
  const versions = isVersionLink(hotspot)
  const label = esc(versions ? (hotspot.versions ?? []).map(n => n.trim()).filter(Boolean).join(' | ') || 'Two versions' : hotspot.label || 'See interior')
  const scale = Number(hotspot.scale || 1)
  const wrap = document.createElement('div')
  wrap.className = 'vhs-interior'
  wrap.setAttribute('data-vhs-type', 'scene_link')
  wrap.setAttribute('data-vhs-id', hotspot.id)
  wrap.setAttribute('role', 'button')
  wrap.setAttribute('aria-label', label)
  if (scale !== 1) {
    wrap.style.transform = `scale(${scale})`
    wrap.style.transformOrigin = '50% 100%'
  }
  wrap.innerHTML = `
    <span class="vhs-interior__pill"><span class="vhs-interior__icon">${versions ? VERSIONS_ICON_SVG : CAR_ICON_SVG}</span><span>${label}</span></span>
    <span class="vhs-interior__stem"></span>
  `
  return wrap
}

/**
 * Marker config for an interior badge; the stem's foot stands on the hotspot
 * point. Hover grows it by the hotspot's own "Hover zoom", like the floor pins
 * (floorPinMarker), from that foot upwards.
 */
function interiorBadgeMarker(hotspot: Hotspot): Record<string, any> {
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches
  return {
    id: hotspot.id,
    position: { yaw: hotspot.yaw, pitch: hotspot.pitch },
    element: buildInteriorBadgeEl(hotspot),
    anchor: 'bottom center',
    ...(touch ? {} : { hoverScale: { amount: Number(hotspot.hoverScale || 1.3), duration: 150 } }),
    zIndex: 5,
    data: { type: 'scene_link', targetSceneId: hotspot.targetSceneId, linkStyle: hotspot.linkStyle },
  }
}

/** Red of the info badge's "i" (same family as the navigation pins). */
const INFO_RED = '#e5252a'

/** The info badge: a red "i" outlined in white (viewBox 0 0 26 42; shown ≈20×32 px in its trigger slot). */
function infoBadgeInner(): string {
  return `<g stroke="#fff" fill="#fff" stroke-linecap="round" stroke-linejoin="round"><circle cx="16" cy="8" r="4.2" stroke-width="5"/><path d="M16.2 17.5 L11.6 32 Q10.6 35.6 14.6 33.8" fill="none" stroke-width="11.5"/></g><g stroke="${INFO_RED}" fill="${INFO_RED}" stroke-linecap="round" stroke-linejoin="round"><circle cx="16" cy="8" r="4.2" stroke="none"/><path d="M16.2 17.5 L11.6 32 Q10.6 35.6 14.6 33.8" fill="none" stroke-width="6.5"/></g>`
}

/** Info hotspots shown with the badge (no custom icon, info or unknown type). */
function usesInfoBadge(hotspot: Hotspot): boolean {
  if (hotspot.type === 'info' && isCardStyle(hotspot.cardStyle)) return false // its own animated card
  const iconUrl = HOTSPOT_ICONS_BY_KEY[hotspot.icon || ''] || ''
  return !iconUrl && !['url', 'video', 'youtube', 'scene_link'].includes(hotspot.type)
}

// ── Info badge drawn in the scene (public viewer) ────────────────────────────
// Like the floor pins (floorCursor.ts): the visible "i" and its name label are
// imageLayer markers fitted to the screen every frame (screenSprites.ts), so
// they can't shiver during autorotate. The page marker stays on top, invisible
// (.vhs-info--gl), for click, hover and the info card; while the card is open
// the page badge shows instead (the camera is still then, and the scene one
// would be blurred with the background).
export const INFO_SPRITE_SUFFIX = '::gl-i'
export const INFO_LABEL_SUFFIX = '::gl-label'
/** Badge on screen as the page shows it: its 20 px-wide trigger slot fits the
 *  26×42 drawing to 20 px wide (≈20×32 px), + room for its shadow (px at scale 1). */
const BADGE_PAD = 6
const BADGE_GLYPH_W = 20
const BADGE_GLYPH_H = (20 * 42) / 26
const BADGE_W = BADGE_GLYPH_W + 2 * BADGE_PAD
const BADGE_H = BADGE_GLYPH_H + 2 * BADGE_PAD
/** Label's top edge below the hotspot point (px at scale 1), as on the page marker. */
const LABEL_OFFSET = 28
const SPRITE_RES = 4

let badgeImageUrl = ''
function infoBadgeImage(): string {
  if (badgeImageUrl) return badgeImageUrl
  const k = 26 / BADGE_GLYPH_W // viewBox units per px
  const pad = BADGE_PAD * k
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(BADGE_W * SPRITE_RES)}" height="${Math.round(BADGE_H * SPRITE_RES)}" viewBox="${-pad} ${-pad} ${26 + 2 * pad} ${42 + 2 * pad}" preserveAspectRatio="none">`
    // Shadow region = the whole image. The default is a margin around the shape's
    // centre line (strokes not counted), which clipped the thick white outline
    // where the tail curls out, bottom-left.
    + `<defs><filter id="s" filterUnits="userSpaceOnUse" x="${-pad}" y="${-pad}" width="${26 + 2 * pad}" height="${42 + 2 * pad}">`
    + '<feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.55"/><feDropShadow dx="0" dy="0" stdDeviation="3" flood-color="#000" flood-opacity="0.25"/></filter></defs>'
    + `<g filter="url(#s)">${infoBadgeInner()}</g></svg>`
  badgeImageUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  return badgeImageUrl
}

/** Name label as an image: same font, colour and shadow as the page label. */
function infoLabelImage(text: string, color: string, bold: boolean): { url: string; w: number; h: number; pad: number } | null {
  if (typeof document === 'undefined' || !text) return null
  const pad = 10
  const family = (() => { try { return getComputedStyle(document.body).fontFamily || 'sans-serif' } catch { return 'sans-serif' } })()
  const font = `${bold ? 800 : 600} ${11 * SPRITE_RES}px ${family}`
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.font = font
  const textW = Math.ceil(ctx.measureText(text).width / SPRITE_RES + 0.22 * text.length) // + letter-spacing 0.02em
  const lineH = 14
  const w = textW + 2 * pad, h = lineH + 2 * pad
  c.width = w * SPRITE_RES; c.height = h * SPRITE_RES
  ctx.font = font
  ctx.textBaseline = 'top'
  ctx.textAlign = 'center'
  try { (ctx as any).letterSpacing = `${0.02 * 11 * SPRITE_RES}px` } catch { /* older browsers */ }
  ctx.fillStyle = color
  const x = c.width / 2, y = (pad + 1) * SPRITE_RES
  const dark = color.toLowerCase() === '#000000'
  const shadows: Array<[string, number, number]> = dark
    ? [['rgba(255,255,255,0.5)', 4, 1]]
    : [['rgba(0,0,0,0.8)', 4, 1], ['rgba(0,0,0,0.5)', 8, 0]]
  for (const [col, blur, dy] of shadows) {
    ctx.shadowColor = col; ctx.shadowBlur = blur * SPRITE_RES; ctx.shadowOffsetY = dy * SPRITE_RES
    ctx.fillText(text, x, y)
  }
  ctx.shadowColor = 'transparent'
  ctx.fillText(text, x, y)
  return { url: c.toDataURL('image/png'), w, h, pad }
}

/** Scene markers for one info hotspot's badge and label (public viewer). */
function infoSpriteMarkers(h: Hotspot, viewer?: any): any[] {
  const scale = Number(h.scale || 1)
  const position = { yaw: h.yaw, pitch: h.pitch }
  const out: any[] = [{
    id: h.id + INFO_SPRITE_SUFFIX,
    imageLayer: infoBadgeImage(),
    position,
    size: screenSizeUnits(viewer, BADGE_W * scale, BADGE_H * scale),
    anchor: 'center center',
    zIndex: 6,
    data: { type: 'screen-sprite', hotspotId: h.id, w: BADGE_W * scale, h: BADGE_H * scale, hover: 1.25 },
  }]
  const label = infoLabelImage(h.label || 'Point of Interest', h.labelColor || '#ffffff', !!h.labelBold)
  if (label) {
    out.push({
      id: h.id + INFO_LABEL_SUFFIX,
      imageLayer: label.url,
      position,
      size: screenSizeUnits(viewer, label.w * scale, label.h * scale),
      // The hotspot point sits LABEL_OFFSET px above the text's top edge.
      anchor: { x: 0.5, y: (label.pad - LABEL_OFFSET) / label.h },
      zIndex: 6,
      data: { type: 'screen-sprite', hotspotId: h.id, w: label.w * scale, h: label.h * scale },
    })
  }
  return out
}

function buildInfoMarkerEl(hotspot: Hotspot): HTMLElement {
  if (hotspot.type === 'info' && !hotspot.kind && isCardStyle(hotspot.cardStyle)) return buildCardStyleEl(hotspot)
  const iconUrl = HOTSPOT_ICONS_BY_KEY[hotspot.icon || ''] || ''
  const label = esc(hotspot.label || 'Point of Interest')
  const desc = esc(hotspot.description || '')
  const imageUrl = hotspot.imageUrl ? esc(hotspot.imageUrl) : ''
  const url = hotspot.url ? esc(hotspot.url) : ''
  const scale = Number(hotspot.scale || 1)
  const labelColor = hotspot.labelColor || '#ffffff'
  const labelFontWeight = hotspot.labelBold ? '800' : '600'
  const stdYt = hotspot.type === 'info' ? youtubeId(hotspot.videoUrl) : null
  const stdShot = stdYt ? esc(youtubeThumb(stdYt)) : imageUrl

  const typeMap: Record<string, { tag: string; color: string }> = {
    info:    { tag: 'Info',    color: INFO_RED },
    url:     { tag: 'Link',   color: '#10b981' },
    video:   { tag: 'Video',  color: '#ef4444' },
    youtube: { tag: 'YouTube',color: '#ef4444' },
  }
  const meta = typeMap[hotspot.type] ?? typeMap['info']
  // Info hotspots without a custom icon: a red "i" outlined in white, like the red-and-white navigation pins.
  const badge = !iconUrl && (hotspot.type === 'info' || !typeMap[hotspot.type])

  const wrap = document.createElement('div')
  wrap.className = 'vhs-info'
  wrap.setAttribute('data-vhs-type', hotspot.type)
  wrap.setAttribute('data-vhs-id', hotspot.id)
  if (url) wrap.setAttribute('data-vhs-url', url)
  if (scale !== 1) {
    wrap.style.transform = `scale(${scale})`
    wrap.style.transformOrigin = 'center center'
  }

  const labelShadow = labelColor === '#000000'
    ? '0 1px 4px rgba(255,255,255,0.5)'
    : '0 1px 4px rgba(0,0,0,0.8), 0 0 8px rgba(0,0,0,0.5)'

  wrap.innerHTML = `
    <div class="vhs-info__trigger">
      ${badge ? '' : `<div class="vhs-info__pin-ring" style="--vhs-color:${meta.color}"></div>`}
      ${iconUrl
        ? `<img class="vhs-info__trigger-icon" src="${iconUrl}" alt="" draggable="false" />`
        : badge
          ? `<svg class="vhs-info__badge" viewBox="0 0 26 42" aria-hidden="true">${infoBadgeInner()}</svg>`
          : `<div class="vhs-info__pin-dot" style="background:${meta.color}"></div>`
      }
    </div>
    <span class="vhs-info__hover-label" style="color:${labelColor};font-weight:${labelFontWeight};text-shadow:${labelShadow}">${label}</span>
    <div class="vhs-info__card">
      ${stdShot ? `<button type="button" class="vhs-info__img vhs-card__media" style="background-image:url('${stdShot}')" aria-label="${stdYt ? 'Play the video' : 'See the picture full screen'}">${stdYt ? '<span class="vhs-card__play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>' : ''}</button>` : ''}
      <div class="vhs-info__body">
        <div class="vhs-info__header">
          ${iconUrl ? `<img class="vhs-info__icon" src="${iconUrl}" alt="" />` : ''}
          <span class="vhs-info__tag" style="color:${meta.color}">${meta.tag}</span>
        </div>
        <p class="vhs-info__title" style="font-weight:${labelFontWeight}">${label}</p>
        ${desc ? `<p class="vhs-info__desc">${desc}</p>` : ''}
        ${url ? `<a class="vhs-info__link" href="${url}" target="_blank" rel="noopener noreferrer" style="color:${meta.color}">Open link ↗</a>` : ''}
      </div>
    </div>
  `

  // Prevent touches/clicks on the card body from reaching PSV's event system.
  // PSV uses mousedown/touchstart on its container to detect "did the user press
  // here?" — if the card receives those events first and we stop propagation, PSV
  // never marks a press as started, so it never fires a ClickEvent or
  // select-marker for card interactions. This keeps the card visible while the
  // user reads it; only clicking the trigger pin or the panorama background
  // (outside the marker) dismisses the card.
  // Stop native 'click' from bubbling out of the marker on mouse devices.
  // PSV calls preventDefault() on touchend which suppresses the synthetic click on
  // touch — so this is only needed for mouse. Without it, every mouse click on the
  // marker (trigger or card) bubbles to the root @click handler and dismisses the card.
  wrap.addEventListener('click', (e: Event) => e.stopPropagation())

  wrap.querySelector('.vhs-card__media')?.addEventListener('click', (e) => {
    e.stopPropagation()
    openMediaLightbox(stdYt ? { youtube: hotspot.videoUrl } : { image: hotspot.imageUrl }, hotspot.label || 'Point of interest')
  })

  const card = wrap.querySelector('.vhs-info__card') as HTMLElement | null
  if (card) {
    const stop = (e: Event) => e.stopPropagation()
    card.addEventListener('mousedown', stop)
    card.addEventListener('touchstart', stop, { passive: true })
  }

  return wrap
}



/** Editor floor disc under a scene link's pin. */
const FLOOR_DISC_SUFFIX = '__floor'

/** Editor outline of a scene link's traced doorway (and the dark edge under it). */
const DOOR_SUFFIX = '__door'
const DOOR_EDGE_SUFFIX = '__door-edge'

/** Extra marker ids (plot polygons, floor discs, doorways) map back to the hotspot that owns them. */
function toMarkerHotspotId(markerId: string): string {
  for (const suffix of [FLOOR_DISC_SUFFIX, DOOR_SUFFIX, DOOR_EDGE_SUFFIX]) {
    if (markerId.endsWith(suffix)) return markerId.slice(0, -suffix.length)
  }
  return toHotspotId(markerId)
}

/** Where a hotspot is drawn (a scene link's pin tip stands exactly on it). */
export function hotspotDrawPosition(hs: Hotspot): { yaw: number; pitch: number } {
  return { yaw: hs.yaw, pitch: hs.pitch }
}

/** Moves a hotspot's markers while it is dragged in the editor. */
export function moveHotspotMarkers(handle: PsvViewerHandle | null, hs: Hotspot, position: { yaw: number; pitch: number }): void {
  if (!handle?.markers) return
  const moved = { ...hs, ...position }
  handle.markers.updateMarker({ id: hs.id, position: hotspotDrawPosition(moved) })
  if (hs.type !== 'scene_link' || isBadgeLink(hs)) return
  const disc = floorDiscMarker(`${hs.id}${FLOOR_DISC_SUFFIX}`, { ...moved, scale: Number(hs.scale || 1), glyph: floorGlyph(hs.icon) })
  // The disc hides while the pin is above the floor line and comes back below it.
  try { handle.markers.updateMarker({ id: disc.id, position: disc.position, size: disc.size, visible: disc.visible }) } catch { /* noop */ }
}

export function getHotspotScreenPos(
  handle: PsvViewerHandle | null,
  yaw: number,
  pitch: number,
): { x: number; y: number } | null {
  if (!handle?.viewer) return null
  try {
    return handle.viewer.dataHelper.sphericalCoordsToViewerCoords({ yaw, pitch })
  } catch {
    return null
  }
}

export interface InitViewerOptions {
  onReady?: () => void
  onError?: (err: Error) => void
  onClick?: (payload: PsvClickPayload) => void
  onMarkerClick?: (id: string) => void
  isEditing?: boolean
  /** false: never autorotate, not on load and not when idle (the editor). */
  autorotate?: boolean
  onMarkerEnter?: (id: string) => void
  onMarkerLeave?: (id: string) => void
  performanceMode?: ViewerPerformanceMode
  loadingImg?: string
}

const MEDIUM_TILE_WIDTH = 4096

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
}

/**
 * Mipmaps (+ anisotropic filtering) on the full-resolution tile level. Desktops
 * show that level at the default zoom, where the centre of the view is shrunk
 * several times; without mipmaps fine detail (gates, railings, paving) shimmers.
 * Costs ~33% more GPU memory per full-res tile, so phones/tablets stay off.
 */
function wantsTileMipmaps(): boolean {
  return !isCoarsePointer()
}

/**
 * Render at a lower resolution while the user drags or zooms, sharp again 200 ms
 * after the view settles (maps and games do the same). Fewer pixels to shade and
 * present per frame matters most on integrated GPUs and phones. It only starts
 * once the view actually moves under a pressed pointer (a plain click never
 * resizes the canvas), and the tile level keeps using the base ratio.
 * ?dynres=off turns it off for A/B tests.
 */
const DRAG_RES_SCALE = 0.75
const DRAG_RES_FLOOR = 0.6
const DRAG_RES_SETTLE_MS = 200

function installDynamicResolution(viewer: any, baseRatio: number): () => void {
  viewer.__baseRatio = baseRatio
  if (typeof window === 'undefined') return () => {}
  try { if (new URLSearchParams(location.search).get('dynres') === 'off') return () => {} } catch { /* ignore */ }
  // One image, 2 draws (?pano=1): nothing to save, and each resize costs a frame.
  if (panoActive()) return () => {}
  const gl = viewer.renderer?.renderer
  const low = Math.max(DRAG_RES_FLOOR, baseRatio * DRAG_RES_SCALE)
  if (!gl || low >= baseRatio - 0.05) return () => {}
  const el: HTMLElement | null = viewer.container ?? null
  if (!el) return () => {}
  let down = false
  let lowered = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const set = (ratio: number) => {
    gl.setPixelRatio(ratio)
    // The resize clears the canvas: draw again right away so no empty frame is shown.
    try { viewer.renderer.renderer.render(viewer.renderer.scene, viewer.renderer.camera) } catch { /* next frame draws */ }
    viewer.needsUpdate()
  }
  const lower = () => { if (!lowered) { lowered = true; set(low) } }
  const arm = () => {
    clearTimeout(timer)
    timer = setTimeout(() => { if (!down && lowered) { lowered = false; set(baseRatio) } }, DRAG_RES_SETTLE_MS)
  }
  const onDown = () => { down = true }
  const onUp = () => { down = false; if (lowered) arm() }
  const onMove = () => { if (down) lower(); if (lowered) arm() }
  const onWheel = () => { lower(); arm() }
  el.addEventListener('pointerdown', onDown, true)
  window.addEventListener('pointerup', onUp, true)
  window.addEventListener('pointercancel', onUp, true)
  el.addEventListener('wheel', onWheel, { passive: true, capture: true })
  viewer.addEventListener('position-updated', onMove)
  const stop = () => {
    clearTimeout(timer)
    el.removeEventListener('pointerdown', onDown, true)
    window.removeEventListener('pointerup', onUp, true)
    window.removeEventListener('pointercancel', onUp, true)
    el.removeEventListener('wheel', onWheel, true)
    try { viewer.removeEventListener('position-updated', onMove) } catch { /* viewer destroyed */ }
    if (lowered) { lowered = false; try { gl.setPixelRatio(baseRatio) } catch { /* destroyed */ } }
  }
  const destroy = viewer.destroy?.bind(viewer)
  if (destroy) viewer.destroy = (...a: any[]) => { stop(); return destroy(...a) }
  return stop
}

/**
 * PSV picks the tile level by comparing it with the viewer size in CSS pixels,
 * but the canvas renders at up to 2× that (setPixelRatio), so on Retina screens
 * the default view stayed on medium tiles stretched ~2×. On desktop/laptop this
 * makes the level check count real pixels plus headroom for the stretched edges
 * of the view (tileLevel.ts), so the full-res level is used at the default zoom.
 * Phones/tablets keep the CSS-pixel check (full-res only once zoomed in): PSV
 * never unloads tiles within a scene, and panning the whole sphere at full-res
 * would hold the entire panorama (~280 MB at 12K) in shared GPU memory.
 * Except while a guided visit or a spotlight holds the camera
 * (phoneGuidedScale): a few chosen views, so only their tiles load.
 */
function useDevicePixelsForTileLevels(viewer: any): void {
  const coarse = isCoarsePointer()
  const adapter = viewer.adapter
  // __refresh is a PSV implementation detail (computes visible tiles + level)
  const refresh = adapter?.__refresh
  if (typeof refresh !== 'function') return
  adapter.__refresh = function (this: any) {
    const size = viewer.state.size
    // Base ratio: the drag-time resolution drop (installDynamicResolution) must not change the tile level.
    const ratio = viewer.__baseRatio ?? viewer.renderer.renderer.getPixelRatio()
    const guided = coarse && cameraGuided(viewer)
    const scale = tileLevelSizeScale(ratio, coarse, guided)
    if (!size || scale <= 1) return refresh.call(this)
    viewer.state.size = { width: size.width * scale, height: size.height * scale }
    try { return refresh.call(this) } finally { viewer.state.size = size }
  }
}

/** A guided visit (the host sets viewer.__vwGuided) or a spotlight has the camera. */
function cameraGuided(viewer: any): boolean {
  try {
    if (typeof viewer.__vwGuided === 'function' && viewer.__vwGuided()) return true
    return !!(viewer.container as HTMLElement | undefined)?.classList?.contains('vw-spot-on')
  } catch { return false }
}

/** Tile requests in flight for warming a spotlight's view. */
const VIEW_PREFETCH_CONCURRENCY = 4
/**
 * Warm the browser cache with the full-resolution tiles around a spotlight's
 * object (its outline's box plus a margin) while the line before it is said,
 * so the close-up is sharp when the camera lands. Only where that level would
 * be shown: phones only while guided (the spotlight then counts real pixels).
 */
export function prefetchViewTiles(
  handle: PsvViewerHandle | null,
  polygon: Array<[number, number]>,
  marginRad = 0.12,
): void {
  const viewer = handle?.viewer
  const pano = viewer?.config?.panorama
  const full = Array.isArray(pano?.levels) ? pano.levels[pano.levels.length - 1] : null
  if (!viewer || !full?.cols || !full?.rows || typeof pano.tileUrl !== 'function' || !polygon?.length) return
  if (!prefetchAllowed()) return
  // Yaw box around the object, unwrapped about its first point.
  const y0 = polygon[0]![0]
  const rel = polygon.map(([y]) => Math.atan2(Math.sin(y - y0), Math.cos(y - y0)))
  const pitches = polygon.map(([, p]) => p)
  const box = {
    yawMin: y0 + Math.min(...rel) - marginRad, yawMax: y0 + Math.max(...rel) + marginRad,
    pitchMin: Math.max(-Math.PI / 2, Math.min(...pitches) - marginRad), pitchMax: Math.min(Math.PI / 2, Math.max(...pitches) + marginRad),
  }
  const level = pano.levels.length - 1
  const urls = tilesInBox(box, full.cols, full.rows, 24).map(([c, r]) => pano.tileUrl(c, r, level)).filter((u: unknown) => typeof u === 'string' && u)
  _viewWarm?.abort()
  const ctl = new AbortController()
  _viewWarm = ctl
  let next = 0
  const worker = async () => {
    while (next < urls.length && !ctl.signal.aborted) {
      const url = urls[next++]!
      try { const r = await fetch(url, { credentials: 'omit', signal: ctl.signal }); await r.blob() } catch { return }
    }
  }
  for (let i = 0; i < VIEW_PREFETCH_CONCURRENCY; i++) void worker()
}
/** The spotlight warm-up running now; a walk out of the room stops it. */
let _viewWarm: AbortController | null = null

/** The "0.5×" camera pull-back past the widest zoom (wideZoom.ts). */
const WIDE_ZOOM_ON = false

type WideZoom = { value: () => number; step: (amount: number) => void; reset: () => void }

/**
 * "0.5×" zoom-out past PSV's widest view (see wideZoom.ts). Wheel, pinch, the
 * −/PageDown keys and the dock's − button continue into a camera pull-back
 * once the zoom level is at its minimum; zooming in undoes it first. Reset on a
 * new panorama, in VR, and when code zooms the view (journeys, spotlights).
 */
function installWideZoom(viewer: any): WideZoom {
  // Off everywhere (2026-12-02): on laptops and tablets the pull-back only bent
  // the view, and on phones wide spotlights get the glide and the whole-object
  // strip instead. WIDE_ZOOM_ON brings it back.
  if (!WIDE_ZOOM_ON) {
    const off: WideZoom = { value: () => 0, step: () => {}, reset: () => {} }
    viewer.__wideZoom = off
    return off
  }
  let wide = 0
  let gestureUntil = 0
  const apply = (v: number) => {
    const next = clampWide(v)
    if (next === wide) return
    wide = next
    try { viewer.setOption('fisheye', wide) } catch { /* destroyed */ }
  }
  const ctl: WideZoom = { value: () => wide, step: (a: number) => { gestureUntil = Date.now() + 400; apply(wide + a) }, reset: () => apply(0) }
  viewer.__wideZoom = ctl
  if (typeof window === 'undefined') return ctl
  const el: HTMLElement | null = viewer.container ?? null
  const inside = (t: EventTarget | null) => !!el && t instanceof Node && el.contains(t)
  const level = () => { try { return viewer.getZoomLevel() as number } catch { return 100 } }

  // Wheel: window capture runs before PSV's own listener on the container.
  const onWheel = (e: WheelEvent) => {
    if (!inside(e.target) || e.ctrlKey) return
    const r = routeZoom(level(), wide, wheelAmount(e.deltaY, e.deltaMode))
    if (!r.consumed) return
    e.preventDefault()
    e.stopImmediatePropagation()
    gestureUntil = Date.now() + 400
    apply(r.wide)
  }
  // Pinch: PSV keeps handling the gesture (swallowing moves would make its own
  // pinch jump); at its widest its zoom-out is a no-op, so only ours changes.
  let pinchDist = 0
  const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length !== 2 || !inside(e.target)) { pinchDist = 0; return }
    const d = dist(e.touches)
    if (pinchDist) {
      const r = routeZoom(level(), wide, pinchAmount(pinchDist, d))
      if (r.consumed) { gestureUntil = Date.now() + 400; apply(r.wide) }
    }
    pinchDist = d
  }
  const onTouchEnd = () => { pinchDist = 0 }
  const onKey = (e: any) => {
    const k = e?.key
    const out = k === '-' || k === 'PageDown'
    const inn = k === '+' || k === '=' || k === 'PageUp'
    if (!out && !inn) return
    const ae = document.activeElement as HTMLElement | null
    if (e?.defaultPrevented || (ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)))) return
    const r = routeZoom(level(), wide, out ? WIDE_STEP : -WIDE_STEP)
    if (!r.consumed) return
    try { e.preventDefault() } catch { /* not cancellable */ }
    gestureUntil = Date.now() + 400
    apply(r.wide)
  }
  // Code zooming in (journey step, spotlight) while pulled back: drop the pull-back.
  const onZoom = (e: any) => { if (wide > 0 && Date.now() > gestureUntil && (e?.zoomLevel ?? level()) > 1) apply(0) }
  const onPano = () => apply(0)
  const stereo: any = viewer.getPlugin?.(StereoPlugin)
  const onStereo = (e: any) => { if (e?.stereoEnabled) apply(0) }

  window.addEventListener('wheel', onWheel, { capture: true, passive: false })
  window.addEventListener('touchmove', onTouchMove, { capture: true, passive: true })
  window.addEventListener('touchend', onTouchEnd, true)
  window.addEventListener('touchcancel', onTouchEnd, true)
  viewer.addEventListener('key-press', onKey)
  viewer.addEventListener('zoom-updated', onZoom)
  viewer.addEventListener('panorama-loaded', onPano)
  stereo?.addEventListener?.('stereo-updated', onStereo)
  const stop = () => {
    window.removeEventListener('wheel', onWheel, true)
    window.removeEventListener('touchmove', onTouchMove, true)
    window.removeEventListener('touchend', onTouchEnd, true)
    window.removeEventListener('touchcancel', onTouchEnd, true)
    try {
      viewer.removeEventListener('key-press', onKey)
      viewer.removeEventListener('zoom-updated', onZoom)
      viewer.removeEventListener('panorama-loaded', onPano)
      stereo?.removeEventListener?.('stereo-updated', onStereo)
    } catch { /* destroyed */ }
  }
  const destroy = viewer.destroy?.bind(viewer)
  if (destroy) viewer.destroy = (...a: any[]) => { stop(); return destroy(...a) }
  return ctl
}

/**
 * Whether to add the full-resolution tiles as a zoom level above the medium set.
 * PSV only loads tiles of that level when the zoom actually needs more pixels than
 * 4096 wide gives, and only the ones on screen — so the cost scales with the
 * viewport, not with the panorama. Skipped for data-saver / slow connections and
 * on devices reporting ≤2 GB RAM, since tiles of a level stay in VRAM until the
 * scene changes.
 */
function canUseFullResLevel(scene: TourScene, performanceMode: 'lite' | 'full'): boolean {
  if (performanceMode !== 'full' || !canUseTiledPanorama(scene)) return false
  if (!scene.width || scene.width <= MEDIUM_TILE_WIDTH) return false
  const ram = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return !(typeof ram === 'number' && ram < 4)
}

/**
 * Returns the PSV EquirectangularTilesAdapter panorama config.
 *   - medium tiles (4096×2048, KTX2 or WebP) are the base level for every device;
 *   - in 'full' mode the full-resolution tiles are added as a second level, which
 *     PSV switches to when zoomed in (sharp text/signage, like Street View);
 *   - 'lite' mode stays on the medium tiles.
 * In all cases the baseUrl (thumbnail) is shown instantly while tiles stream in.
 */
function buildPanorama(scene: TourScene, performanceMode: 'lite' | 'full' = 'full', useKtx2 = false) {
  const tiles: any = buildTilePanorama(scene, performanceMode, useKtx2)
  // The single-image viewer reads the scene's files from here; without them it starts from the thumbnail.
  if (panoActive() && tiles && typeof tiles === 'object') {
    const pano = usablePano(scene)
    // The medium tiles are the same 4096 image in 32 pieces: the sharp image is built from them (panoAdapter.ts).
    return { ...tiles, vwPano: pano, vwTiles: panoTilesOf(scene) }
  }
  return tiles
}

function panoTilesOf(scene: TourScene): PanoTiles | null {
  return canUseMediumTiles(scene)
    ? { cols: scene.tileMediumCols!, rows: scene.tileMediumRows!, url: (c: number, r: number) => `${scene.tileMediumManifestUrl}/${c}_${r}.webp` }
    : null
}

function buildTilePanorama(scene: TourScene, performanceMode: 'lite' | 'full' = 'full', useKtx2 = false) {
  // Priority 1: medium tiles. KTX2 when the GPU supports compressed textures AND
  // KTX2 tiles were generated (stays compressed in VRAM), WebP otherwise.
  if (canUseMediumTiles(scene)) {
    const mediumTileUrl = useKtx2 && scene.tileMediumKtx2ManifestUrl
      ? (col: number, row: number) => `${scene.tileMediumKtx2ManifestUrl}/${col}_${row}.ktx2`
      : (col: number, row: number) => `${scene.tileMediumManifestUrl}/${col}_${row}.webp`

    if (canUseFullResLevel(scene, performanceMode)) {
      // Full-res tiles are WebP only — KtxEquirectangularTilesAdapter hands
      // non-.ktx2 URLs to the stock loader, so the two levels can mix formats.
      return {
        baseUrl: scene.imageUrl,
        levels: [
          { width: MEDIUM_TILE_WIDTH, cols: scene.tileMediumCols!, rows: scene.tileMediumRows! },
          { width: scene.width!,      cols: scene.tileCols!,       rows: scene.tileRows! },
        ],
        tileUrl: (col: number, row: number, level: number) => level === 0
          ? mediumTileUrl(col, row)
          : `${scene.tileManifestUrl}/${col}_${row}.webp`,
      }
    }

    return {
      width:   MEDIUM_TILE_WIDTH,
      cols:    scene.tileMediumCols!,
      rows:    scene.tileMediumRows!,
      baseUrl: scene.imageUrl,
      tileUrl: mediumTileUrl,
    }
  }

  // Priority 2: legacy full tiles — only reached for old scenes processed before
  // the medium tile pipeline existed. These scenes have no medium tiles yet.
  // Only served in full mode (desktop); phones stay on thumbnail to avoid
  // the 288-tile GPU flood risk on older scene data.
  if (performanceMode === 'full' && canUseTiledPanorama(scene)) {
    return {
      width:   scene.width || 12288,
      cols:    scene.tileCols!,
      rows:    scene.tileRows!,
      baseUrl: scene.imageUrl,
      tileUrl: (col: number, row: number) =>
        `${scene.tileManifestUrl}/${col}_${row}.webp`,
    }
  }

  // Priority 3: thumbnail only — scene not yet processed, or phone with no
  // medium tiles. Instant render, no bandwidth waste.
  return {
    width:   2048,
    cols:    1,
    rows:    1,
    baseUrl: scene.imageUrl,
    tileUrl: () => scene.imageUrl,
  }
}

/**
 * PSV listens for keys on the whole window. Cancel its handling when the keys
 * clearly aren't meant for the 360:
 *  - typing in a field (arrows must move the caret in the lead form, labels…);
 *  - the viewer is hidden (editor on the Aerial Map / Details tab keeps it
 *    mounted with display:none);
 *  - something covers the viewer (share dialog, lead form, aerial plot map) —
 *    checked by hit-testing the viewer's centre.
 * Returns a cleanup function.
 */
function installKeyboardGuard(viewer: any, container: HTMLElement): () => void {
  const onKeyPress = (e: any) => {
    const ae = document.activeElement as HTMLElement | null
    const typing = !!ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName))
    if (typing) { e.preventDefault(); return }
    const r = container.getBoundingClientRect()
    if (!r.width || !r.height || container.offsetParent === null) { e.preventDefault(); return }
    const cx = Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2))
    const cy = Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height / 2))
    const top = document.elementFromPoint(cx, cy)
    if (top && !container.contains(top)) {
      // Our own floating chrome over the centre (dock, hint, hotspot card) is fine;
      // a dialog/overlay is not.
      const overlay = top.closest('[role="dialog"], .amv, .share-modal, .lead-modal, .post-tour')
      if (overlay) e.preventDefault()
    }
  }
  viewer.addEventListener('key-press', onKeyPress)
  return () => { try { viewer.removeEventListener('key-press', onKeyPress) } catch { /* noop */ } }
}

// PSV_FIX_1524: canvas pixel-read stall on Firefox strict mode — covered by PSV v5.11.5.
// Viewora does not read canvas pixels in the loading pipeline; captureScreenshot() calls
// canvas.toDataURL() only on explicit user action, not during viewer init or tile loading.
export async function initViewer(
  container: HTMLElement,
  scene: TourScene,
  options: InitViewerOptions = {},
): Promise<PsvViewerHandle> {
  const {
    onReady,
    onError, 
    onClick, 
    onMarkerClick, 
    isEditing = false, 
    autorotate = true,
    onMarkerEnter, 
    onMarkerLeave, 
    performanceMode = 'auto',
    loadingImg = '/images/viewora-logo.png'
  } = options

  installTileFetchThrottle()

  const hasTiles =
    canUseTiledPanorama(scene)

  const resolvedPerformanceMode = performanceMode === 'auto' ? detectViewerPerformanceMode() : performanceMode
  const isLiteMode = resolvedPerformanceMode === 'lite'

  const plugins: any[] = [
    [MarkersPlugin, { clickEventOnMarker: false }],
    // Cleared on every panorama change, so a focus never outlives its scene.
    [OverlaysPlugin, { autoclear: true }],
  ]

  plugins.push([SettingsPlugin, {}])
  // Relative heading (starts from the current view); drags re-aim while on.
  plugins.push([GyroscopePlugin, { touchmove: true }])
  plugins.push([AutorotatePlugin, {
    autorotateSpeed: '0.5rpm',
    autorotatePitch: scene.settings.pitch_default ?? 0,
    // A delay alone starts it once after load; null keeps it off.
    autostartDelay: autorotate ? AUTOROTATE_IDLE_MS : null,
    // Off in the editor (autorotate: false). Idle autorotate there kept the view turning for as
    // long as the editor stayed open: a WebGL frame every vsync plus a stream of
    // new tiles as the view swept round. On Firefox with an integrated GPU every
    // presented frame and texture upload goes through shared memory, which grew
    // ~120 MB/s until the laptop ran out of RAM (memory audit, 12 Nov 2026).
    autostartOnIdle: autorotate,
  }])
  plugins.push([StereoPlugin, {}])

  const viewer: any = new Viewer({
    container,
    // ?single=1: one image, one draw call (CloudPano-style A/B test).
    adapter: (singleImageMode()
      ? [SingleImageAdapter, { resolution: 64 }]
      : panoActive()
        ? [PanoAdapter, { resolution: 64 }]
        : [SceneSafeTilesAdapter, { resolution: sphereResolution(), baseBlur: false, antialias: wantsTileMipmaps() }]) as any,
    panorama: buildPanorama(scene, resolvedPerformanceMode),
    defaultYaw: scene.settings.yaw_default,
    defaultPitch: scene.settings.pitch_default,
    defaultZoomLvl: 0,
    // Opens a little wider on narrow screens (startFov.ts).
    maxFov: widestFov(container.clientWidth, container.clientHeight),
    loadingTxt: 'Loading...',
    loadingImg,
    navbar: false,
    lang: {
      stereoNotification: 'Look at a doorway to walk through it · tap to exit VR',
      pleaseRotate: 'Turn your phone sideways',
      tapToContinue: 'Tap to continue',
    } as any,
    // Arrow keys rotate, +/- and PageUp/Down zoom — PSV's default only enables
    // them in its own fullscreen mode, which our UI never uses, so the keyboard
    // did nothing. installKeyboardGuard() keeps them out of text fields etc.
    keyboard: 'always',
    touchmoveTwoFingers: false,
    fisheye: false,
    plugins,
    rendererParameters: {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      precision: 'highp',
    },
    moveInertia: 0.6,
  })

  // Cap at 2× for all devices — matches native Retina resolution without
  // the 4× pixel count of 3× DPR screens. Previous 1.5 cap caused visible
  // softness on Retina laptops (2× DPR rendered at only 75% of native).
  const baseRatio = Math.min(window.devicePixelRatio, 2)
  viewer.renderer.renderer.setPixelRatio(baseRatio)
  installDynamicResolution(viewer, baseRatio)
  installSteadyResize(viewer)
  installDragFeel(viewer)
  installPerfRecorder(viewer)
  useDevicePixelsForTileLevels(viewer)
  installWideZoom(viewer)
  fitStartFov(viewer)

  // Warn if device MAX_TEXTURE_SIZE < 4096 — medium tiles would render black.
  // 99% of devices support 4096 but rare low-end Android GPUs may not.
  const gl = viewer.renderer.renderer.getContext()
  const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  if (maxTexSize < 4096) {
    console.warn(`[Viewora] MAX_TEXTURE_SIZE=${maxTexSize} — medium tiles (4096px) may render black on this device`)
  }

  const markers: any = viewer.getPlugin(MarkersPlugin)

  viewer.addEventListener('ready', () => {
    onReady?.()
    // Never starts turning on load; autorotate waits for AUTOROTATE_IDLE_MS idle.
  }, { once: true })

  viewer.addEventListener('panorama-error', (e: any) => {
    onError?.(e.error instanceof Error ? e.error : new Error('Panorama load failed'))
  })

  const cleanupFns: Array<() => void> = []

  const handleClick = (e: any) => {
    if (e.data?.rightclick) return
    let screenX = 0
    let screenY = 0
    try {
      const pos = viewer.dataHelper.sphericalCoordsToViewerCoords({ yaw: e.data.yaw, pitch: e.data.pitch })
      if (pos) { screenX = pos.x; screenY = pos.y }
    } catch { /* noop */ }
    onClick?.({ yaw: e.data.yaw, pitch: e.data.pitch, screenX, screenY })
  }
  viewer.addEventListener('click', handleClick)
  cleanupFns.push(() => viewer.removeEventListener('click', handleClick))

  const handleMarkerSelect = (e: any) => onMarkerClick?.(toMarkerHotspotId(String(e.marker.id)))
  markers.addEventListener('select-marker', handleMarkerSelect)
  cleanupFns.push(() => markers.removeEventListener('select-marker', handleMarkerSelect))

  if (onMarkerEnter) {
    const handleEnter = (e: any) => onMarkerEnter(toMarkerHotspotId(String(e.marker.id)))
    markers.addEventListener('enter-marker', handleEnter)
    cleanupFns.push(() => markers.removeEventListener('enter-marker', handleEnter))
  }

  if (onMarkerLeave) {
    const handleLeave = (e: any) => onMarkerLeave(toMarkerHotspotId(String(e.marker.id)))
    markers.addEventListener('leave-marker', handleLeave)
    cleanupFns.push(() => markers.removeEventListener('leave-marker', handleLeave))
  }

  const arrowTracker = installArrowDirectionTracker(container, viewer)
  cleanupFns.push(() => arrowTracker.disconnect())
  cleanupFns.push(installKeyboardGuard(viewer, container))

  // Tripod cover: shown once the first room is up; loadScene() shows it for each next room.
  const nadir = installNadirCover(viewer)
  const hideNadir = () => nadir.hide()
  viewer.addEventListener('panorama-load', hideNadir)
  viewer.addEventListener('ready', () => nadir.show(scene.nadirCover ?? null), { once: true })
  cleanupFns.push(() => { viewer.removeEventListener('panorama-load', hideNadir); nadir.dispose() })

  return {
    viewer,
    markers,
    markerSignatures: new Map<string, string>(),
    isEditing,
    performanceMode: resolvedPerformanceMode,
    nadir,
    cleanup: () => { for (const fn of cleanupFns) fn() },
  }
}

/** `keepView`: the same scene with a new version of its photo. Swapped in place: the camera and markers stay. */
export async function loadScene(handle: PsvViewerHandle | null, scene: TourScene, hotspots?: Hotspot[], keepView = false): Promise<void> {
  if (!handle?.viewer) throw new Error('Viewer handle is invalid')
  if (!scene?.imageUrl) throw new Error('Scene image URL is required')

  try {
    if (keepView) {
      await handle.viewer.setPanorama(buildPanorama(scene, handle.performanceMode), { showLoader: false, transition: false })
      handle.nadir?.show(scene.nadirCover ?? null)
      syncHotspots(handle, hotspots ?? [])
      return
    }
    handle.markers.clearMarkers()
    handle.markerSignatures.clear()

    await handle.viewer.setPanorama(buildPanorama(scene, handle.performanceMode), {
      showLoader: false,
      position: { yaw: scene.settings.yaw_default, pitch: scene.settings.pitch_default },
      zoom: 0,
      transition: { speed: 800, rotation: false, effect: 'fade' },
    })
    handle.nadir?.show(scene.nadirCover ?? null)

    // Enforce hotspots after panorama is set
    if (hotspots?.length) {
      syncHotspots(handle, hotspots, true)
    }
  } catch (err) {
    // Clean up on error
    try { handle.markers.clearMarkers() } catch { /* noop */ }
    throw err
  }
}

export function addHotspot(handle: PsvViewerHandle | null, hotspot: Hotspot): void {
  if (!handle?.markers || !hotspot || !hotspot.id) return

  try {
    // Validate hotspot data
    if (typeof hotspot.yaw !== 'number' || typeof hotspot.pitch !== 'number') {
      console.error('Invalid hotspot coordinates:', hotspot)
      return
    }

    // Highlights: an editable outline while editing; otherwise the spotlight shows them.
    if (isHighlightHotspot(hotspot) && !handle.isEditing) return
    if (isLandMarker(hotspot) || isHighlightHotspot(hotspot)) {
      // Polygon first so the label pill always draws on top of it.
      const shape = buildShapeMarker(hotspot)
      if (shape) handle.markers.addMarker(shape)
      handle.markers.addMarker({
        id: hotspot.id,
        position: { yaw: hotspot.yaw, pitch: hotspot.pitch },
        element: buildLandMarkerEl(hotspot, handle.isEditing),
        size: { width: 40, height: 40 },
        anchor: 'center center',
      })
      return
    }

    // Screens are drawn by shared/screens (fitted to their corners every frame), not as markers.
    if (isScreenHotspot(hotspot)) return
    const isLayerType = hotspot.type === 'video' || hotspot.type === 'youtube'
    const hasCorners = Array.isArray(hotspot.corners) && hotspot.corners.length === 4

    const scale       = Number(hotspot.scale || 1)
    const hoverAmount = Number(hotspot.hoverScale || 1.3)

    if (isBadgeLink(hotspot)) {
      handle.markers.addMarker(interiorBadgeMarker(hotspot))
      return
    }

    if (hotspot.type === 'scene_link') {
      // Same disc + pin as the public viewer (floorCursor.ts), so owners see
      // what visitors will. The pin carries the hotspot id and data-vhs-id
      // (click, hover menu, drag); the disc maps back via toMarkerHotspotId().
      const spot = {
        yaw: hotspot.yaw,
        pitch: hotspot.pitch,
        glyph: floorGlyph(hotspot.icon),
        color: hotspot.navColor,
        floorLabel: hotspot.floorLabel,
        scale,
        hoverScale: hoverAmount,
      }
      handle.markers.addMarker(floorDiscMarker(`${hotspot.id}${FLOOR_DISC_SUFFIX}`, spot))
      // Traced doorway: the same outline visitors see (no name plate: the pin's tooltip names it).
      if (hotspot.corners?.length === 4) {
        const ids = { edge: `${hotspot.id}${DOOR_EDGE_SUFFIX}`, outline: `${hotspot.id}${DOOR_SUFFIX}` }
        for (const m of doorwayMarkers(ids, { corners: hotspot.corners, color: hotspot.navColor })) handle.markers.addMarker(m)
      }
      const pin = floorPinMarker(hotspot.id, spot, !supportsFloorCursor())
      const el = document.createElement('div')
      el.innerHTML = pin.html
      el.style.width = el.style.height = '100%'
      el.setAttribute('data-vhs-type', 'scene_link')
      el.setAttribute('data-vhs-id', hotspot.id)
      const { html: _html, ...config } = pin
      handle.markers.addMarker({
        ...config,
        element: el,
        tooltip: { content: hotspot.label || 'Go to scene', position: 'top center', trigger: 'hover' },
      })
      return
    }

    if (!isLayerType) {
      handle.markers.addMarker({
        id: hotspot.id,
        position: { yaw: hotspot.yaw, pitch: hotspot.pitch },
        element: buildInfoMarkerEl(hotspot),
        size: { width: 40, height: 40 },
        anchor: 'center center',
        hoverScale: 1,
      })
      return
    }

    if (isLayerType && hotspot.url) {
      const videoBaseSize = scale * 640
      const ratio         = 360 / 640
      const position      = hasCorners ? hotspot.corners : { yaw: hotspot.yaw, pitch: hotspot.pitch }
      const size          = hasCorners ? undefined : { width: videoBaseSize, height: videoBaseSize * ratio }

      const container = document.createElement('div')
      container.className = `psv-hs-spatial-container ${handle.isEditing ? 'psv-hs-spatial--editable' : ''}`
      container.setAttribute('data-vhs-id', hotspot.id)
      container.style.width    = '100%'
      container.style.height   = '100%'
      container.style.position = 'relative'

      let contentElement: HTMLElement

      if (hotspot.type === 'video') {
        const video      = document.createElement('video')
        video.src        = hotspot.url
        video.autoplay   = true
        video.muted      = true
        video.loop       = true
        video.style.width      = '100%'
        video.style.height     = '100%'
        video.style.objectFit  = 'cover'
        contentElement = video
      } else {
        const videoId = hotspot.url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([^&?]{11})/)?.[1] ?? hotspot.url

        const iframe        = document.createElement('iframe')
        iframe.src          = `https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&loop=1&playlist=${videoId}&controls=0`
        iframe.frameBorder  = '0'
        iframe.allow        = 'autoplay; encrypted-media'
        iframe.style.width          = '100%'
        iframe.style.height         = '100%'
        iframe.style.pointerEvents  = handle.isEditing ? 'none' : 'auto'
        contentElement = iframe
      }

      container.appendChild(contentElement)

      if (handle.isEditing) {
        const overlay       = document.createElement('div')
        overlay.className   = 'psv-hs-spatial-overlay'
        // Show a simple label in the spatial overlay for video markers while editing
        const labelText = esc(hotspot.label || hotspot.type || '3D Element')
        overlay.innerHTML = `<span style="font-size:11px;font-weight:700;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,0.9);background:rgba(0,0,0,0.5);padding:3px 8px;border-radius:6px;">${labelText}</span>`
        if (hasCorners) overlay.classList.add('psv-hs-spatial-overlay--mapped')
        container.appendChild(overlay)
      }

      handle.markers.addMarker({
        id: hotspot.id,
        elementLayer: container,
        position,
        size,
        anchor: 'center center',
        tooltip: handle.isEditing ? { content: hotspot.label || '3D Element', position: 'top center', trigger: 'hover' } : undefined,
      })
    }
  } catch (err) {
    console.error(`Error adding hotspot ${hotspot?.id}:`, err)
  }
}

export function removeHotspot(handle: PsvViewerHandle | null, id: string): void {
  if (!handle?.markers) return
  try { handle.markers.removeMarker(id) } catch { /* noop */ }
  try { handle.markers.removeMarker(`${id}${PLOT_POLY_SUFFIX}`) } catch { /* noop: not a plot */ }
  try { handle.markers.removeMarker(`${id}${FLOOR_DISC_SUFFIX}`) } catch { /* noop: not a scene link */ }
  try { handle.markers.removeMarker(`${id}${DOOR_SUFFIX}`) } catch { /* noop: no doorway */ }
  try { handle.markers.removeMarker(`${id}${DOOR_EDGE_SUFFIX}`) } catch { /* noop: no doorway */ }
  handle.markerSignatures?.delete(id)
}

export function syncHotspots(handle: PsvViewerHandle | null, hotspots: Hotspot[], force = false): void {
  if (!handle?.markers) return

  try {
    // Validate input
    if (!Array.isArray(hotspots)) return
    
    const nextById = new Map<string, Hotspot>()
    hotspots.forEach(hs => { 
      if (hs && typeof hs === 'object' && hs.id) {
        nextById.set(hs.id, hs)
      }
    })

    // If forced, clear signatures to ensure all markers are re-added
    if (force) {
      handle.markerSignatures.clear()
    }

    // Remove hotspots that are no longer in the list
    for (const existingId of Array.from(handle.markerSignatures.keys())) {
      if (!nextById.has(existingId)) {
        removeHotspot(handle, existingId)
      }
    }

    // Add or update hotspots
    for (const [id, hs] of nextById) {
      try {
        const nextSig = hotspotSignature(hs)
        const prevSig = handle.markerSignatures.get(id)
        
        if (prevSig !== nextSig) {
          removeHotspot(handle, id)
          addHotspot(handle, hs)
          handle.markerSignatures.set(id, nextSig)
        }
      } catch (err) {
        console.error(`Error syncing hotspot ${id}:`, err)
        // Continue with next hotspot
      }
    }
  } catch (err) {
    console.error('Hotspot sync error:', err)
  }
}

const TRACE_DOT_PREFIX = 'trace-dot-'
const TRACE_SHAPE_ID = 'trace-poly'
const traceMarkerIds = new WeakMap<PsvViewerHandle, Set<string>>()

export { sphericalMidpoint, traceMidHandles } from './traceGeometry'
import { traceMidHandles } from './traceGeometry'

export function isTraceMarkerId(id: string): boolean {
  return id.startsWith('trace-')
}

export function clearTrace(handle: PsvViewerHandle | null): void {
  if (!handle?.markers) return
  const ids = traceMarkerIds.get(handle)
  if (!ids) return
  for (const id of ids) {
    try { handle.markers.removeMarker(id) } catch { /* noop */ }
  }
  ids.clear()
}

/**
 * Draws the in-progress boundary: a dot per point (the first one is larger and
 * clickable to close the shape), an open line for 2 points and a filled
 * polygon from 3. Redrawn from scratch on every change — previously each update
 * re-added dots that already existed, which PSV rejects with a duplicate-id error.
 */
/** corners: a screen's 4 corners (numbered dots, no "+" handles). */
export function renderTrace(handle: PsvViewerHandle | null, points: Array<{ yaw: number; pitch: number }>, closable = false, open = false, corners = false): void {
  if (!handle?.markers) return
  clearTrace(handle)
  if (!points.length) return
  let ids = traceMarkerIds.get(handle)
  if (!ids) { ids = new Set(); traceMarkerIds.set(handle, ids) }

  if (points.length >= 2) {
    const shape: any = {
      id: TRACE_SHAPE_ID,
      svgStyle: {
        fill: points.length >= 3 && !open ? 'rgba(59, 130, 246, 0.22)' : 'none',
        stroke: 'rgba(96, 165, 250, 0.95)',
        strokeWidth: '2.5px',
        strokeDasharray: '7 5',
        strokeLinejoin: 'round',
      },
    }
    if (points.length >= 3 && !open) shape.polygon = points
    else shape.polyline = points
    handle.markers.addMarker(shape)
    ids.add(TRACE_SHAPE_ID)

    // Road mode: live preview of the arrow that will be painted on the ground.
    const arrow = open ? buildArrowOutline(points) : null
    if (arrow) {
      handle.markers.addMarker({
        id: 'trace-arrow',
        polygon: arrow,
        svgStyle: { fill: 'rgba(17, 17, 22, 0.6)', stroke: 'rgba(255, 255, 255, 0.8)', strokeWidth: '2px', strokeLinejoin: 'round' },
      })
      ids.add('trace-arrow')
    }
  }

  points.forEach((p, i) => {
    const id = `${TRACE_DOT_PREFIX}${i}`
    const first = i === 0
    handle.markers.addMarker({
      id,
      position: p,
      html: `<div class="psv-hs-trace-dot${first ? ' psv-hs-trace-dot--first' : ''}${first && closable ? ' psv-hs-trace-dot--closable' : ''}" data-trace-i="${i}"></div>`,
      size: first ? { width: 24, height: 24 } : { width: 20, height: 20 },
      className: first ? 'psv-marker--trace-dot psv-marker--trace-first' : 'psv-marker--trace-dot',
      anchor: 'center center',
      tooltip: { content: first && closable ? 'Click to close the shape · drag to move' : 'Drag to move · click to remove', position: 'top center' },
    })
    ids!.add(id)
  })

  // "+" halfway along each edge: click to add a point there, then drag it.
  for (const m of corners ? [] : traceMidHandles(points, open)) {
    const id = `trace-mid-${m.at}`
    handle.markers.addMarker({
      id,
      position: m.p,
      html: `<div class="psv-hs-trace-mid" data-trace-mid="${m.at}" aria-hidden="true">+</div>`,
      size: { width: 18, height: 18 },
      className: 'psv-marker--trace-dot psv-marker--trace-mid',
      anchor: 'center center',
      tooltip: { content: 'Add a point here', position: 'top center' },
    })
    ids.add(id)
  }
}

export function toggleHotspotActive(handle: PsvViewerHandle | null, id: string, active: boolean): void {
  if (!handle?.markers) return
  try {
    const marker = handle.markers.getMarker(id)
    if (!marker?.element) return
    // Works for both plain-DOM .vhs-info elements and any fallback
    const el: HTMLElement = marker.element.querySelector?.('[data-vhs-type]') || marker.element
    if (active) {
      el.classList.add('vhs-info--active')
    } else {
      el.classList.remove('vhs-info--active')
    }
  } catch { /* marker not in scene — safe to ignore */ }
}

/**
 * How long a camera move to `to` should take (ms). A fixed rotation speed made
 * a hotspot at the screen edge take ~2.5 s to reach while a centred one took a
 * fraction of a second; a short move with a mild stretch for the angle feels
 * the same wherever the hotspot is.
 */
export function cameraMoveMs(handle: PsvViewerHandle | null, to: { yaw: number; pitch: number }): number {
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduce) return 250
  const pos = handle?.viewer?.getPosition?.() ?? to
  let dy = to.yaw - pos.yaw
  dy = Math.atan2(Math.sin(dy), Math.cos(dy))
  const angle = Math.hypot(dy, to.pitch - pos.pitch) // radians
  return Math.round(Math.min(900, 450 + angle * 320))
}

export async function focusHotspot(handle: PsvViewerHandle | null, id: string): Promise<void> {
  if (!handle?.viewer || !handle?.markers) return
  const marker = handle.markers.getMarker(id)
  if (!marker) return
  const to = { yaw: marker.config.position.yaw, pitch: marker.config.position.pitch }
  // Areas swept past during the move aren't worth sharp tiles; load once we land.
  const adapter: any = (handle.viewer as any).adapter
  adapter?.vwHoldTiles?.(true)
  try {
    await handle.viewer.animate({ ...to, zoom: 70, speed: cameraMoveMs(handle, to) })
  } finally {
    adapter?.vwHoldTiles?.(false)
  }
}

export function nudgeRender(handle: PsvViewerHandle | null): void {
  const v = handle?.viewer
  if (!v) return
  try {
    const pos = v.getPosition?.()
    if (pos) v.rotate({ yaw: pos.yaw + 0.0001, pitch: pos.pitch })
  } catch { /* noop */ }
}

/**
 * Resolves once the room on screen has its tiles: the queue has had work and
 * has none left (medium and full-resolution stages both done). Unlike
 * waitForTileQueueIdle, an empty queue before the first refresh doesn't count.
 */
function waitForRoomSharp(viewer: any, isCancelled: () => boolean): Promise<void> {
  return new Promise(resolve => {
    const t0 = performance.now()
    const busy = () => {
      const queue = viewer.adapter?.queue
      const running = Object.keys(queue?.runningTasks ?? {}).length
      const pending = (Object.values(queue?.tasks ?? {}) as Array<{ status: number }>).some(t => t.status === 1)
      // Held (opening animation, a walk), decoded but not drawn yet, or between
      // the medium and full-resolution stages: the queue is empty, the room isn't sharp.
      return running > 0 || pending || viewer.adapter?.vwBusy?.() === true
    }
    let started = false
    let idleSince = 0
    const check = () => {
      if (isCancelled()) return resolve()
      const now = performance.now()
      if (busy()) { started = true; idleSince = 0 }
      else if (started || now - t0 > 1500) {
        // Idle for 300 ms: the medium stage hands over to full resolution in between.
        if (!idleSince) idleSince = now
        else if (now - idleSince > 300) return resolve()
      }
      setTimeout(check, 100)
    }
    check()
  })
}

/**
 * What the opening screen waits for before it lifts.
 *
 * PSV's 'ready' means the room's preview photo is up: the whole room, but
 * soft. Shown as it is, the first thing a client sees is a blurry room that
 * sharpens patch by patch. What makes the first look right is the medium
 * tiles of the view on screen (8-24 tiles, 0.4-1 MB): with those the room
 * reads as sharp, and the full-resolution tiles (1.5-2.4 MB on desktop) only
 * add detail afterwards. So the screen waits for those, and nothing else:
 * - not the full-resolution tiles (11-19 s measured on a slow link),
 * - not the other rooms (prefetched after the first room is in),
 * - not the dock pictures, floor map or spotlights (they arrive with the controls).
 * Capped, so a slow or stuck download never keeps a client waiting: past the
 * cap the room opens soft and keeps sharpening. The cap was 2.5 s; most of the
 * loader's time went there with the room already up behind it (2026-12-24), so
 * now it is a short grace. Shorter still on Save-Data / 2G, where the tiles
 * won't make it anyway.
 */
export const OPENING_SHARP_WAIT_MS = 600
export const OPENING_SHARP_WAIT_SLOW_MS = 200

export interface OpeningInfo {
  /** The view's medium tiles were in when the screen lifted. */
  sharp: boolean
  /** Time waited after the preview photo was up. */
  waitedMs: number
}

function waitForOpeningView(viewer: any, isCancelled: () => boolean): Promise<OpeningInfo> {
  const adapter = viewer.adapter
  const t0 = performance.now()
  // Adapters without staged tiles (?single): the preview is the room. Embeds open
  // on the preview too: their page already shows the poster until the tour is up.
  if (typeof adapter?.vwViewCovered !== 'function' || (panoActive() && isEmbedPath(location.pathname))) return Promise.resolve({ sharp: true, waitedMs: 0 })
  const conn = (navigator as any).connection
  const slow = !!conn?.saveData || /(^|-)2g$/.test(String(conn?.effectiveType ?? ''))
  const cap = slow ? OPENING_SHARP_WAIT_SLOW_MS : OPENING_SHARP_WAIT_MS
  return new Promise(resolve => {
    const check = () => {
      const waitedMs = Math.round(performance.now() - t0)
      if (isCancelled()) return resolve({ sharp: false, waitedMs })
      let covered = true
      try { covered = adapter.vwViewCovered() === true } catch { /* adapter gone */ }
      if (covered) return resolve({ sharp: true, waitedMs })
      if (waitedMs >= cap) return resolve({ sharp: false, waitedMs })
      setTimeout(check, 50)
    }
    check()
  })
}

/** Resolves once PSV has no tile download pending or running. */
function waitForTileQueueIdle(viewer: any, isCancelled: () => boolean): Promise<void> {
  return new Promise(resolve => {
    const check = () => {
      if (isCancelled()) return resolve()
      const queue = viewer.adapter?.queue
      const tasks = Object.values(queue?.tasks ?? {}) as Array<{ status: number }>
      // Pending = status 1 (shared/Queue.ts in PSV). Running downloads are in
      // runningTasks: every view refresh sets all statuses to 0 ("disabled"),
      // running ones included, so status alone can't tell.
      const running = Object.keys(queue?.runningTasks ?? {}).length
      if (!running && !tasks.some(t => t.status === 1)) return resolve()
      setTimeout(check, 100)
    }
    check()
  })
}

export function destroy(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try { handle.cleanup?.() } catch { /* noop */ }
  try { handle.viewer.destroy() } catch { /* noop */ }
}

// ── VirtualTourPlugin integration ─────────────────────────────────────────────
// Used by the public viewer to get stable native multi-scene navigation.
// The editor keeps the MarkersPlugin-only approach for per-hotspot editing.

/** Build VirtualTourNode[] from all scenes + their resolved hotspots */
function buildTourNodes(
  scenes: TourScene[],
  hotspotsByScene: Record<string, Hotspot[]>,
  performanceMode: 'lite' | 'full' = 'full',
  useKtx2 = false,
): any[] {
  // Info badges drawn in the scene, like the floor pins (?pins=dom: page markers).
  const infoSprites = glPins()
  const infoSpritesFor = (list: Hotspot[]): { markers: any[]; ids: Set<string> } => {
    const out = { markers: [] as any[], ids: new Set<string>() }
    if (!infoSprites) return out
    for (const h of list) {
      if (h.type === 'scene_link' || isLandMarker(h) || !usesInfoBadge(h)) continue
      // On failure the page badge simply stays visible.
      try { out.markers.push(...infoSpriteMarkers(h)); out.ids.add(h.id) } catch { /* noop */ }
    }
    return out
  }
  // Door portals are walked through by the door itself (floorCursor.ts), so no floor arrow.
  const doors = doorPortalsOn()
  const nodes = scenes.map(scene => {
    const hotspots = hotspotsByScene[scene.id] ?? []

    // Deduplicate scene_link targets — VT Plugin uses these for its 3D floor arrows.
    const uniqueLinksMap = new Map<string, any>()
    hotspots.forEach(h => {
      // Interior badges aren't walkable doorways: no VT link (and no floor arrow).
      if (h.type === 'scene_link' && h.targetSceneId && !isInteriorLink(h) && !(doors && isDoorPortal(h))) {
        if (!uniqueLinksMap.has(h.targetSceneId)) {
          const targetScene = scenes.find(s => s.id === h.targetSceneId)
          uniqueLinksMap.set(h.targetSceneId, {
            nodeId: h.targetSceneId,
            label: targetScene?.title || 'Next Scene',
            position: { yaw: h.yaw, pitch: -1.3 }, // Forced to floor level (≈-75°) for painted-on-floor look
          })
        }
      }
    })
    const links = Array.from(uniqueLinksMap.values())

    // Render ALL hotspots as MarkersPlugin markers using plain-DOM builders.
    // scene_link → floor nav arrow, others → info card.
    // Highlights open through the spotlight (shared/spotlight/fromHotspot.ts), not as markers.
    // Screens are drawn by shared/screens, fitted to their corners.
    const valid = hotspots.filter(h => typeof h.yaw === 'number' && typeof h.pitch === 'number' && !isHighlightHotspot(h) && !isScreenHotspot(h))
    // Plot polygons go first so every pin/label renders above the shaded areas.
    const plotPolygons = sortShapes(valid.map(buildShapeMarker).filter(Boolean))
    const sprites = infoSpritesFor(valid)
    const pinMarkers = valid
      .map(h => {
        if (isLandMarker(h)) {
          return {
            id: h.id,
            position: { yaw: h.yaw, pitch: h.pitch },
            element: buildLandMarkerEl(h),
            size: { width: 40, height: 40 },
            anchor: 'center center',
            data: { type: 'info', kind: h.kind, url: h.url },
          }
        }
        if (isInteriorLink(h)) return interiorBadgeMarker(h)
        const isNav = h.type === 'scene_link'
        const el = isNav ? buildNavMarkerEl(h) : buildInfoMarkerEl(h)
        if (sprites.ids.has(h.id)) el.classList.add('vhs-info--gl')
        const hMarkerSize = isNav ? { width: 120, height: 80 } : { width: 40, height: 40 }
        return {
          id: h.id,
          position: { yaw: h.yaw, pitch: h.pitch },
          element: el,
          size: hMarkerSize,
          anchor: 'center center',
          hoverScale: isNav ? Number(h.hoverScale || 1.3) : 1,
          // Floor pins are drawn by floorCursor.ts instead of the chevron
          ...(isNav && isFloorIcon(h.icon) ? { visible: false } : {}),
          data: { type: h.type, targetSceneId: h.targetSceneId, url: h.url },
        }
      })

    return {
      id: scene.id,
      panorama: buildPanorama(scene, performanceMode, useKtx2),
      name: scene.title,
      thumbnail: scene.imageUrl,
      links,
      markers: [...plotPolygons, ...pinMarkers, ...sprites.markers],
    }
  })

  return nodes
}

export interface VirtualTourInitOptions {
  /** The first room is ready to show (see waitForOpeningView). */
  onReady?: (info: OpeningInfo) => void
  /** `failedNodeId`: the scene being opened when the load failed (for a retry). */
  onError?: (err: Error, failedNodeId?: string | null) => void
  onNodeChanged?: (nodeId: string) => void
  onMarkerClick?: (hotspotId: string, type: string, url?: string) => void
  onBackgroundClick?: () => void
  onAutorotateChange?: (enabled: boolean) => void
  autoRotate?: boolean
  performanceMode?: ViewerPerformanceMode
  loadingImg?: string
  /** When true (embed context), require two fingers to rotate — lets users scroll past the iframe. */
  twoFingerTouch?: boolean
  /**
   * Floor-plan minimap (tours with scenes placed on a floor plan only).
   * Loads the MapPlugin; floorPlanMap.ts then drives its image/hotspots.
   */
  floorMap?: { imageUrl: string; config: Record<string, any> }
  /** A click on the plugin's own floor arrow: the host walks there (vtWalkToNode). */
  onLinkClick?: (nodeId: string, yaw: number | null) => void
}

/**
 * Initialize a PSV viewer with VirtualTourPlugin for the public viewer.
 * Scene navigation is handled natively by VT; info/url hotspots fire onMarkerClick.
 */
export async function initVirtualTourViewer(
  container: HTMLElement,
  scenes: TourScene[],
  hotspotsByScene: Record<string, Hotspot[]>,
  startNodeId: string,
  options: VirtualTourInitOptions = {},
): Promise<PsvViewerHandle> {
  const {
    onReady,
    onError,
    onNodeChanged,
    onMarkerClick,
    onBackgroundClick,
    onAutorotateChange,
    autoRotate,
    performanceMode = 'auto',
    loadingImg = '/images/viewora-logo.png',
    twoFingerTouch = false,
    floorMap,
    onLinkClick,
  } = options

  installTileFetchThrottle()
  const startScene = scenes.find(s => s.id === startNodeId) || scenes[0]
  if (!startScene) throw new Error('No scenes to display')

  const resolvedPerformanceMode = performanceMode === 'auto' ? detectViewerPerformanceMode() : performanceMode
  const isLiteMode = resolvedPerformanceMode === 'lite'

  // KTX2 tiles can't be stitched into one canvas, so ?single=1 uses the WebP tiles.
  const ktx2Available = !singleImageMode() && !panoActive() && detectKtx2GpuSupport() && scenes.some(s => !!s.tileMediumKtx2ManifestUrl)
  if (ktx2Available) {
    console.debug('[Viewora] KTX2 tiles available and GPU support detected — using compressed path')
  }

  const nodes = buildTourNodes(scenes, hotspotsByScene, resolvedPerformanceMode, ktx2Available)
  if (panoActive()) for (const sc of scenes) _panoSceneByNode.set(sc.id, sc)

  // Floor-plan minimap. VirtualTourPlugin takes over any loaded MapPlugin and
  // needs a map config when one is present; its single-image hotspots can't
  // express several floors, so nodes opt out (map: false) and floorPlanMap.ts
  // manages the floor image, hotspots and position itself. Loaded on demand
  // so tours without a floor plan are unchanged.
  // A failed download just means no minimap — never a broken tour.
  let FloorMapPlugin: any = null
  if (floorMap) {
    try {
      const mod = await import('@photo-sphere-viewer/map-plugin')
      await import('@photo-sphere-viewer/map-plugin/index.css')
      FloorMapPlugin = mod.MapPlugin
      for (const node of nodes as any[]) node.map = false
    } catch (err) {
      console.warn('[Viewora] Floor-plan minimap unavailable', err)
      FloorMapPlugin = null
    }
  }

  // Plugin order matters — VirtualTour must be last (depends on MarkersPlugin)
  const plugins: any[] = [
    [MarkersPlugin, { clickEventOnMarker: false }],
    // Cleared on every panorama change, so a focus never outlives its scene.
    [OverlaysPlugin, { autoclear: true }],
  ]

  plugins.push([AutorotatePlugin, {
    autorotateSpeed: '0.5rpm',
    autorotatePitch: 0,
    autostartDelay: AUTOROTATE_IDLE_MS,
    autostartOnIdle: true,
  }])

  // Motion control (see motionControls.ts). Required by StereoPlugin (VR).
  // Off until the buyer taps the button; a drag while it's on re-aims the
  // heading instead of switching it off.
  plugins.push([GyroscopePlugin, { touchmove: true }])
  plugins.push([StereoPlugin])

  // Small tours (≤6 scenes) benefit from preload:true — panorama configs are pre-built
  // so navigation has zero setup overhead. Larger tours skip this to avoid a slow
  // initial load while all nodes are initialised simultaneously.
  // Not with ?pano=1: it would download every room's images up front.
  const usePreload = scenes.length <= 6 && !panoActive()

  // On lite mode or low-DPR devices, skip the fade — compositing two WebGL frames at
  // different opacities doubles GPU work and causes jitter on budget phones.
  // Full mode and higher-end devices keep the fade for a polished aesthetic.
  const useFade = !isLiteMode && window.devicePixelRatio >= 2

  if (FloorMapPlugin) plugins.push([FloorMapPlugin, floorMap!.config])

  // VirtualTourPlugin must be added last — it depends on MarkersPlugin being registered
  plugins.push([VirtualTourPlugin, {
    dataMode: 'client',
    positionMode: 'manual',
    renderMode: '3d',
    nodes,
    startNodeId,
    preload: usePreload,
    // Room-to-room moves crossfade with no loader spinner: the current room
    // stays on screen while the next loads (vtWalkToNode adds the "step
    // forward" motion for our own arrows and the scene dock). rotation:false —
    // PSV's own rotation dived toward the floor arrow before fading.
    transitionOptions: () => ({
      showLoader: false,
      speed: 550,
      effect: 'fade',
      rotation: false,
    }),
    // Show scene thumbnail card when the user hovers a floor arrow
    showLinkTooltip: true,
    getLinkTooltip: (_content: string, link: any) => {
      const target = scenes.find(s => s.id === link.nodeId)
      if (!target) return ''
      const thumb = target.imageUrl || ''
      const name  = target.title  || ''
      return `<div class="vt-link-card">${
        thumb
          ? `<img class="vt-link-card__img" src="${thumb}" alt="${name}" />`
          : ''
      }${name
          ? `<p class="vt-link-card__name">${name}</p>`
          : ''
      }</div>`
    },
    ...(FloorMapPlugin ? { map: { imageUrl: floorMap!.imageUrl, recenter: true } } : {}),
  }])

  const adapterClass = ktx2Available ? KtxEquirectangularTilesAdapter : SceneSafeTilesAdapter
  const viewer: any = new Viewer({
    container,
    adapter: (singleImageMode()
      ? [SingleImageAdapter, { resolution: 64 }]
      : panoActive()
        ? [PanoAdapter, { resolution: 64 }]
        : [adapterClass, { resolution: sphereResolution(), baseBlur: false, antialias: wantsTileMipmaps() }]) as any,
    defaultYaw: startScene.settings.yaw_default,
    defaultPitch: startScene.settings.pitch_default,
    defaultZoomLvl: 0,
    // Opens a little wider on narrow screens (startFov.ts).
    maxFov: widestFov(container.clientWidth, container.clientHeight),
    loadingTxt: 'Loading...',
    loadingImg,
    navbar: false,
    lang: {
      stereoNotification: 'Look at a doorway to walk through it · tap to exit VR',
      pleaseRotate: 'Turn your phone sideways',
      tapToContinue: 'Tap to continue',
    } as any,
    // Arrow keys rotate, +/- and PageUp/Down zoom — PSV's default only enables
    // them in its own fullscreen mode, which our UI never uses, so the keyboard
    // did nothing. installKeyboardGuard() keeps them out of text fields etc.
    keyboard: 'always',
    touchmoveTwoFingers: twoFingerTouch,
    fisheye: false,
    // 1.5× speed makes a full 360° orbit achievable in ~2.5 finger-swipes on mobile.
    moveSpeed: 1.5,
    // Reduced to 0.6 per RC-3 (was 0.72)
    moveInertia: 0.6,
    plugins,
    rendererParameters: {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      precision: 'highp',
    },
  })

  // Cap at 2× for all devices — matches native Retina resolution without
  // the 4× pixel count of 3× DPR screens.
  const baseRatio = Math.min(window.devicePixelRatio, 2)
  viewer.renderer.renderer.setPixelRatio(baseRatio)
  installDynamicResolution(viewer, baseRatio)
  installSteadyResize(viewer)
  installDragFeel(viewer)
  installPerfRecorder(viewer)
  useDevicePixelsForTileLevels(viewer)
  installWideZoom(viewer)
  fitStartFov(viewer)

  // Warn if device MAX_TEXTURE_SIZE < 4096 — medium tiles would render black.
  const gl = viewer.renderer.renderer.getContext()
  const maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE)
  if (maxTexSize < 4096) {
    console.warn(`[Viewora] MAX_TEXTURE_SIZE=${maxTexSize} — medium tiles (4096px) may render black on this device`)
  }

  if (ktx2Available) {
    initKtx2Loader(viewer.renderer.renderer)
  }

  const markers: any = viewer.getPlugin(MarkersPlugin)
  const virtualTour: any = viewer.getPlugin(VirtualTourPlugin)

  // A scene that fails to load (offline, flaky link) is reported through onError
  // and the host shows its own message; PSV's built-in full-screen error panel
  // (oversized icon, raw browser error text) never appears.
  const showErrorOrig = viewer.showError.bind(viewer)
  viewer.showError = (message: string) => {
    if (message === viewer.config?.lang?.loadError) return
    showErrorOrig(message)
  }
  // Remember which scene was asked for, so "Try again" goes there.
  let requestedNodeId: string | null = null
  const setCurrentNodeOrig = virtualTour.setCurrentNode.bind(virtualTour)
  virtualTour.setCurrentNode = (nodeId: string, ...rest: unknown[]) => {
    // The plugin's own floor arrows pass the link they came from. Hand those
    // to the host so they get the same walk (turn, step, arrive facing the
    // right way) as our arrows, instead of a plain jump to the start view.
    const fromLink = rest[1] as { nodeId?: string; position?: { yaw?: number } } | undefined
    if (onLinkClick && fromLink?.nodeId === nodeId) {
      onLinkClick(nodeId, typeof fromLink.position?.yaw === 'number' ? fromLink.position.yaw : null)
      return Promise.resolve(true)
    }
    requestedNodeId = nodeId
    return setCurrentNodeOrig(nodeId, ...rest)
  }

  const cleanupFns: Array<() => void> = []
  let destroyed = false
  cleanupFns.push(() => { destroyed = true })

  // Settles once the first room's on-screen tiles are in (or after 3 s). The
  // first room's next-room preload waits for it (handleNodeChanged), so its
  // downloads don't compete with the tiles the visitor is looking at.
  let finishFirstRoom: () => void = () => {}
  const firstRoomSettled = new Promise<void>(resolve => { finishFirstRoom = resolve })

  viewer.addEventListener('ready', () => {
    // The opening screen stays up until the room looks right (or the wait cap).
    void waitForOpeningView(viewer, () => destroyed).then((info) => { if (!destroyed) onReady?.(info) })

    // No camera moves on load: the room opens where it was set to face and
    // stays put until the visitor moves it. (A "Smart Focus" turn toward the
    // first hotspot used to run here and couldn't be interrupted; autorotate
    // now only starts after AUTOROTATE_IDLE_MS untouched.)
    const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
    void Promise.race([waitForTileQueueIdle(viewer, () => destroyed), delay(3000)]).then(() => finishFirstRoom())
  }, { once: true })
  viewer.addEventListener('panorama-error', (e: any) => {
    onError?.(e.error instanceof Error ? e.error : new Error('Panorama load failed'), requestedNodeId)
  })

  const smoother = installMarkerSmoother(container)
  cleanupFns.push(() => smoother.disconnect())
  cleanupFns.push(installScreenSprites(viewer, markers))

  const arrowTracker = installArrowDirectionTracker(container, viewer)
  cleanupFns.push(() => arrowTracker.disconnect())
  cleanupFns.push(installKeyboardGuard(viewer, container))

  const autorotatePl = viewer.getPlugin(AutorotatePlugin)
  if (autorotatePl) {
    const handleAutorotateEv = (e: any) => {
      const isActive = e.autorotateEnabled ?? false
      container.classList.toggle('psv--autorotating', isActive)
      smoother.setSmoothing(isActive && markerSmoothingOn())
      onAutorotateChange?.(isActive)
    }
    autorotatePl.addEventListener('autorotate', handleAutorotateEv)
    cleanupFns.push(() => {
      autorotatePl.removeEventListener('autorotate', handleAutorotateEv)
      container.classList.remove('psv--autorotating')
      smoother.setSmoothing(false)
    })
  }

  // Tripod cover: out while the next room loads, back (that room's own) once it is up.
  const nadir = installNadirCover(viewer)
  const nadirByScene = new Map(scenes.map(s => [s.id, s.nadirCover ?? null]))
  const hideNadir = () => nadir.hide()
  viewer.addEventListener('panorama-load', hideNadir)
  cleanupFns.push(() => { viewer.removeEventListener('panorama-load', hideNadir); nadir.dispose() })

  let firstNodeChange = true
  const handleNodeChanged = (e: any) => {
    onNodeChanged?.(e.node.id)
    nadir.show(nadirByScene.get(e.node.id) ?? null)

    // Warm the rooms reachable from here once this one is sharp, so their
    // downloads don't compete with the tiles the visitor is looking at (they
    // used to start 1.5 s after arrival, or with the first room's own tiles).
    // Capped so a room that never goes idle still gets its neighbours warmed.
    resetSceneTilePrefetch(scenes.find(s => s.id === e.node.id))
    const nodeId = e.node.id
    const delay = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
    const settled = (firstNodeChange ? firstRoomSettled : Promise.resolve())
      .then(() => Promise.race([waitForRoomSharp(viewer, () => destroyed || currentNodeId() !== nodeId), delay(8000)]))
    firstNodeChange = false
    void settled.then(() => {
      if (destroyed || currentNodeId() !== nodeId) return
      const currentScene = scenes.find(s => s.id === e.node.id)
      if (!currentScene) return
      const hotspots = hotspotsByScene[currentScene.id] ?? []
      const linkedIds = [...new Set(
        hotspots
          .filter(h => h.type === 'scene_link' && h.targetSceneId)
          .map(h => h.targetSceneId!)
      )].slice(0, PREFETCH_LATER_ROOMS)
      for (const id of linkedIds) {
        const target = scenes.find(s => s.id === id)
        if (target && panoActive()) {
          // Light viewer: only the first picture (≤50 KiB with the light files),
          // so an arrow answers at once on a slow line. Its tiles wait for the click.
          if (prefetchAllowed()) preloadPanoRoom(target, false)
        } else if (target) {
          // Preview into the browser cache, so PSV has it the moment we walk there.
          void preloadPreview(target.imageUrl)
          prefetchSceneTiles(target, resolvedPerformanceMode, 'later')
        }
      }
    })
  }
  const currentNodeId = (): string | undefined => (virtualTour as any).state?.currentNode?.id
  virtualTour.addEventListener('node-changed', handleNodeChanged)
  cleanupFns.push(() => virtualTour.removeEventListener('node-changed', handleNodeChanged))

  // Attach pointerenter (desktop) + touchstart (mobile) to nav hotspot elements
  // for an earlier prefetch trigger — fires as soon as the user moves toward or
  // touches a hotspot, giving a head start before the click/tap is confirmed.
  const attachHotspotPrefetch = (node: any) => {
    for (const marker of (node.markers || [])) {
      const el: HTMLElement | undefined = marker.element
      if (!el || marker.data?.type !== 'scene_link') continue
      const targetId = marker.data?.targetSceneId
      const target = targetId ? scenes.find(s => s.id === targetId) : null
      if (!target) continue
      const prefetch = () => {
        if (prefetchPanoPreview(target)) return
        // Preview into the browser cache as soon as the pointer heads for it.
        void preloadPreview(target.imageUrl)
        prefetchSceneTiles(target, resolvedPerformanceMode)
      }
      el.addEventListener('pointerenter', prefetch, { passive: true })
      el.addEventListener('touchstart',   prefetch, { passive: true })
    }
  }

  // Also attach to VirtualTourPlugin's native floor arrow links (.psv-virtual-tour-link).
  // PSV stores the link data on the element as element.tourLink = { nodeId, ... }.
  // These arrows render after node-changed so we query the DOM after a short delay.
  const attachArrowPrefetch = () => {
    const container = viewer.container as HTMLElement
    container.querySelectorAll<HTMLElement>('.psv-virtual-tour-link').forEach(el => {
      if ((el as any).__prefetchAttached) return
      ;(el as any).__prefetchAttached = true
      const nodeId: string | undefined = (el as any).tourLink?.nodeId
      const target = nodeId ? scenes.find(s => s.id === nodeId) : null
      if (!target) return
      const prefetch = () => { if (!prefetchPanoPreview(target)) prefetchSceneTiles(target, resolvedPerformanceMode) }
      el.addEventListener('pointerenter', prefetch, { passive: true })
      el.addEventListener('touchstart',   prefetch, { passive: true })
    })
  }

  // Wire up the initial node and each subsequent node as the user navigates
  if (nodes[0]) attachHotspotPrefetch(nodes[0])
  virtualTour.addEventListener('node-changed', (e: any) => {
    const node = nodes.find((n: any) => n.id === e.node.id)
    if (node) attachHotspotPrefetch(node)
    // Arrow links render slightly after node-changed fires
    setTimeout(attachArrowPrefetch, 300)
  })
  // Also wire up arrows on initial load
  viewer.addEventListener('ready', () => setTimeout(attachArrowPrefetch, 300), { once: true })

  const handleMarkerSelect = (e: any) => {
    // The floor cursor handles its own clicks (floorCursor.ts).
    if (String(e.marker?.id ?? '').startsWith(FLOOR_CURSOR_PREFIX)) return
    // Read type from data attribute (plain-DOM builders) or fallback to marker.data
    const el: HTMLElement | null = e.marker?.element?.querySelector?.('[data-vhs-type]') || null
    const type = el?.getAttribute('data-vhs-type') || e.marker?.config?.data?.type || 'info'
    const url = el?.getAttribute('data-vhs-url') || e.marker?.config?.data?.url || ''
    onMarkerClick?.(toHotspotId(String(e.marker.id)), type, url)
  }
  markers.addEventListener('select-marker', handleMarkerSelect)
  cleanupFns.push(() => markers.removeEventListener('select-marker', handleMarkerSelect))

  // PSV fires its internal 'click' event only for background clicks (not marker clicks,
  // since clickEventOnMarker:false causes PSV to stopImmediatePropagation on marker hits).
  // This is the correct hook for dismissing the info card on canvas background clicks.
  if (onBackgroundClick) {
    const handleBgClick = () => onBackgroundClick()
    viewer.addEventListener('click', handleBgClick)
    cleanupFns.push(() => viewer.removeEventListener('click', handleBgClick))
  }

  return {
    viewer,
    markers,
    markerSignatures: new Map(),
    isEditing: false,
    performanceMode: resolvedPerformanceMode,
    nadir,
    cleanup: () => { for (const fn of cleanupFns) fn() },
  }
}

/** Fetch a room ahead of a walk into it: its preview into the browser cache, then its tiles. */
export function vtPrefetchScene(handle: PsvViewerHandle | null, scene: TourScene | null | undefined): void {
  if (!handle || !scene) return
  if (prefetchPanoPreview(scene)) return
  void preloadPreview(scene.imageUrl)
  prefetchSceneTiles(scene, handle.performanceMode === 'lite' ? 'lite' : 'full')
}

/** Navigate VirtualTour to a specific node (public viewer GlassDock) */
export async function vtGoToNode(handle: PsvViewerHandle | null, nodeId: string): Promise<boolean> {
  if (!handle?.viewer) return false
  try {
    const vt = handle.viewer.getPlugin(VirtualTourPlugin)
    if (!vt) return false
    return await vt.setCurrentNode(nodeId)
  } catch { return false }
}

/** Viewers that have walked to another room: the opening turn never starts after that. */
const walkingViewers = new WeakSet<object>()
/** ?pano=1: each room by id, filled when the tour viewer starts. */
const _panoSceneByNode = new Map<string, TourScene>()

/**
 * Walk into another room, so moving through a tour feels like walking rather
 * than loading pages (see walkMotion.ts and shared/utils/walkHeading.ts):
 *  1. turn toward the way you're going (`towardYaw`), level with the horizon;
 *  2. step forward through the room while the next one downloads, and keep
 *     stepping as it fades in on a sphere centred where the step ends;
 *  3. arrive facing `arrive`: the same way you were walking, worked out from
 *     the tour itself, so the view never swings round afterwards.
 * Zoom is left as it was. Respects prefers-reduced-motion (plain crossfade,
 * still facing the right way).
 */
export async function vtWalkToNode(
  handle: PsvViewerHandle | null,
  nodeId: string,
  opts: {
    towardYaw?: number | null
    arrive?: { yaw: number; pitch: number } | null
    previewUrl?: string | null
    /** Step length relative to a typical one (walkHeading's stepScale). */
    stepScale?: number
    /** false: no turn and no step, just the crossfade onto `arrive` as given. */
    step?: boolean
    /** Zoom to arrive at (a door portal's chosen view); default: keep the current zoom. */
    arriveZoom?: number
    /**
     * Only passing through on the way somewhere (a guided visit's route): a
     * quicker turn and crossfade, and the room stays on its preview (no tiles
     * for a view seen for a second). The hold lasts until a walk that isn't a
     * pass arrives, or vtEndPassHold.
     */
    pass?: boolean
  } = {},
): Promise<boolean> {
  if (!handle?.viewer) return false
  const viewer = handle.viewer
  const vt = viewer.getPlugin(VirtualTourPlugin) as any
  if (!vt) return false
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const zoom: number = viewer.getZoomLevel?.() ?? 50
  const pos = viewer.getPosition?.() ?? { yaw: 0, pitch: 0 }
  const gyro = viewer.getPlugin(GyroscopePlugin) as GyroscopePlugin | undefined
  const motion = !!gyro?.isEnabled()

  // Next room's preview in the browser cache (PSV's own request is then a cache hit).
  if (!panoActive()) void preloadPreview(opts.previewUrl ?? '')
  // Pano mode: the next room's small preview, fetched during the turn so the
  // crossfade can start as soon as the turn ends.
  // and its tiles (for the sharp picture), all downloading during the walk.
  else {
    const sc = _panoSceneByNode.get(nodeId)
    if (sc) preloadPanoRoom(sc, !opts.pass)
  }
  // Leaving: the room's tiles that haven't started downloading are dropped
  // (and the spotlight warm-up stopped), so the next room's picture doesn't
  // queue behind them. A slow phone line otherwise kept a close-up's sharp
  // tiles coming for ~10 s after it closed, and the next room waited
  // (phone test 2026-12-21). Rooms only passed through stay held.
  _viewWarm?.abort(); _viewWarm = null
  holdPassTiles(viewer, true)

  // The walk owns the camera: stop the opening turn, auto-rotate or any other
  // camera animation, or it would carry on turning the view mid-step.
  try { stopIntro(viewer, true) } catch { /* noop */ }
  try { viewer.getPlugin(AutorotatePlugin)?.stop?.() } catch { /* noop */ }
  try { viewer.stopAnimation?.() } catch { /* noop */ }
  walkingViewers.add(viewer)

  let step: WalkMotion | null = null
  try {
    const heading = typeof opts.towardYaw === 'number' && Number.isFinite(opts.towardYaw) ? opts.towardYaw : pos.yaw
    const stepping = !reduce && !motion && opts.step !== false
    if (stepping) {
      // Turn to face the way we're going. Quicker for small turns, never a long sweep.
      const turn = Math.abs(Math.atan2(Math.sin(heading - pos.yaw), Math.cos(heading - pos.yaw)))
      const depth = WALK_STEP * Math.min(1.35, Math.max(0.7, opts.stepScale ?? 1))
      if (panoActive()) {
        // One continuous movement (walkMotion.ts startContinuousWalk): the step
        // starts from rest while the turn is finishing, instead of after a stop.
        const turnMs = turnSpeedMs(turn, !!opts.pass)
        let stepTimer: ReturnType<typeof setTimeout> | undefined
        if (turn > 0.02 || Math.abs(pos.pitch) > 0.02) {
          stepTimer = setTimeout(() => { step = startWalkMotion(viewer, heading, depth, { continuous: true }) }, Math.round(turnMs * 0.55))
          await Promise.race([
            Promise.resolve(viewer.animate({ yaw: heading, pitch: 0, speed: turnMs })).catch(() => {}),
            new Promise(r => setTimeout(r, 900)),
          ])
        }
        clearTimeout(stepTimer)
        if (!step) step = startWalkMotion(viewer, heading, depth, { continuous: true })
      } else {
        if (turn > 0.02 || Math.abs(pos.pitch) > 0.02) {
          await Promise.race([
            Promise.resolve(viewer.animate({ yaw: heading, pitch: 0, speed: turnSpeedMs(turn, !!opts.pass) })).catch(() => {}),
            new Promise(r => setTimeout(r, 900)),
          ])
        }
        step = startWalkMotion(viewer, heading, depth)
      }
    }

    // With phone motion on, the heading belongs to the phone: turn it into the
    // room during the crossfade instead of jumping the camera.
    if (motion && opts.arrive) gyro!.alignYaw(opts.arrive.yaw, reduce ? 300 : 700)
    const arrive = opts.arrive
      ? { yaw: opts.arrive.yaw, pitch: stepping ? 0 : opts.arrive.pitch }
      : null
    // The room the walk stops in loads its tiles during the crossfade, as any
    // walk does (its new sphere refreshes itself; the room left needs none).
    if (!opts.pass) holdPassTiles(viewer, false, false)
    const ok = await vt.setCurrentNode(nodeId, {
      showLoader: false,
      effect: 'fade',
      speed: reduce ? 300 : opts.pass ? PASS_FADE_MS : 700,
      rotation: false,
      ...(arrive && !motion ? { rotateTo: arrive } : {}),
      zoomTo: typeof opts.arriveZoom === 'number' && Number.isFinite(opts.arriveZoom) ? opts.arriveZoom : zoom,
    })
    step?.stop()
    // Didn't get there: the room still on screen loads its tiles again.
    if (!ok && !opts.pass) { try { viewer.adapter?.__refresh?.() } catch { /* viewer gone */ } }
    return !!ok
  } catch {
    step?.stop()
    if (!opts.pass) holdPassTiles(viewer, false)
    return false
  }
}

/** Crossfade into a room only passed through (vs 700 ms into one you stop in). */
const PASS_FADE_MS = 400

/** How long the turn toward the next arrow takes; quicker when only passing through. */
function turnSpeedMs(turn: number, pass: boolean): number {
  return Math.round(pass ? 200 + 250 * (turn / Math.PI) : 250 + 400 * (turn / Math.PI))
}

/** Hold tiles while walking (see vtWalkToNode); `refresh: false` releases without loading the room being left. */
function holdPassTiles(viewer: any, on: boolean, refresh = true): void {
  if (!!viewer.__vwPassHold === on) return
  viewer.__vwPassHold = on
  try { viewer.adapter?.vwHoldTiles?.(on, refresh) } catch { /* viewer gone */ }
}

/** A route that was passing through rooms stopped early (visit paused or ended): load tiles again. */
export function vtEndPassHold(handle: PsvViewerHandle | null): void {
  if (handle?.viewer) holdPassTiles(handle.viewer, false)
}

/** Get the currently displayed VirtualTour node id */
export function vtCurrentNodeId(handle: PsvViewerHandle | null): string | null {
  if (!handle?.viewer) return null
  try {
    const vt = handle.viewer.getPlugin(VirtualTourPlugin)
    return vt?.getCurrentNode()?.id ?? null
  } catch { return null }
}

/** Toggle active state on a VT node's marker (info card show/hide) */
export function vtToggleMarkerActive(handle: PsvViewerHandle | null, markerId: string, active: boolean): void {
  if (!handle?.markers) return
  try {
    const marker = handle.markers.getMarker(markerId)
    if (!marker?.element) return
    const el: HTMLElement = marker.element.querySelector?.('[data-vhs-type]') || marker.element
    if (active) {
      el.classList.add('vhs-info--active')
    } else {
      el.classList.remove('vhs-info--active')
    }
    // Card open: the page badge shows (sharp above the blur), the scene one hides.
    for (const suffix of [INFO_SPRITE_SUFFIX, INFO_LABEL_SUFFIX]) {
      try {
        const sprite = handle.markers.getMarker(markerId + suffix)
        if (sprite && sprite.config.visible === active) handle.markers.updateMarker({ id: sprite.id, visible: !active })
      } catch { /* no scene badge for this hotspot */ }
    }
  } catch { /* noop */ }
}

/** Open/close the Settings panel (public viewer gear button) */
export function openSettings(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try {
    handle.viewer.getPlugin(SettingsPlugin)?.toggleSettings()
  } catch { /* noop */ }
}

export function toggleStereo(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try {
    handle.viewer.getPlugin(StereoPlugin)?.toggle()
  } catch { /* noop */ }
}

export function isStereoEnabled(handle: PsvViewerHandle | null): boolean {
  if (!handle?.viewer) return false
  try {
    return !!handle.viewer.getPlugin(StereoPlugin)?.isEnabled?.()
  } catch {
    return false
  }
}

export function toggleAutorotate(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try {
    handle.viewer.getPlugin(AutorotatePlugin)?.toggle()
  } catch { /* noop */ }
}

export function isAutorotateEnabled(handle: PsvViewerHandle | null): boolean {
  if (!handle?.viewer) return false
  try {
    return !!handle.viewer.getPlugin(AutorotatePlugin)?.isEnabled?.()
  } catch {
    return false
  }
}

export interface LiveViewerSettings {
  /** Horizontal field of view in degrees (30–120) */
  hfov?: number
  /** Starting yaw in degrees (-180 to 180) */
  yaw?: number
  /** Starting pitch in degrees (-90 to 90) */
  pitch?: number
}

/**
 * Apply viewer settings immediately to a live PSV instance without requiring a page reload.
 * Called by the editor after saving tour settings to the backend.
 * `animate` controls whether the camera smoothly moves to the new yaw/pitch (default: true).
 */
export function applyLiveSettings(
  handle: PsvViewerHandle | null,
  settings: LiveViewerSettings,
  animate = true,
): void {
  if (!handle?.viewer) return
  try {
    const { hfov, yaw, pitch } = settings

    // Map hfov (horizontal field of view degrees) → PSV zoom level (0–100)
    // PSV default zoom 50 ≈ 90° HFOV. We use a simple linear approximation:
    // zoom = clamp(100 - (hfov - 30) * (100 / 90), 0, 100)
    if (typeof hfov === 'number') {
      const zoom = Math.round(Math.max(0, Math.min(100, 100 - (hfov - 30) * (100 / 90))))
      handle.viewer.zoom(zoom)
    }

    // yaw/pitch arrive in DEGREES from the settings sliders; PSV reads numbers as radians.
    const targetYaw   = typeof yaw   === 'number' ? (yaw * Math.PI) / 180   : undefined
    const targetPitch = typeof pitch === 'number' ? (pitch * Math.PI) / 180 : undefined

    if (targetYaw !== undefined || targetPitch !== undefined) {
      const currentPos = handle.viewer.getPosition?.()
      if (animate) {
        handle.viewer.animate({
          yaw:   targetYaw   ?? currentPos?.yaw   ?? 0,
          pitch: targetPitch ?? currentPos?.pitch ?? 0,
          speed: '3rpm',
        })
      } else {
        handle.viewer.rotate({
          yaw:   targetYaw   ?? currentPos?.yaw   ?? 0,
          pitch: targetPitch ?? currentPos?.pitch ?? 0,
        })
      }
    }
  } catch (err) {
    console.warn('[psvAdapter] applyLiveSettings failed:', err)
  }
}

/** Change the tripod cover of the room on screen (the editor's live preview). */
export function setNadirCover(handle: PsvViewerHandle | null, cover: NadirCover | null): void {
  handle?.nadir?.show(cover)
}

export function toggleGyroscope(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try { handle.viewer.getPlugin(GyroscopePlugin)?.toggle() } catch { /* noop */ }
}

/**
 * Turn phone-motion control on. Call straight from the tap handler, with no
 * await before it (iOS only shows its permission prompt inside the tap).
 * Resolves null on success, or why it couldn't start.
 */
export function startGyroscope(handle: PsvViewerHandle | null): Promise<MotionError | null> {
  const g = handle?.viewer?.getPlugin(GyroscopePlugin) as GyroscopePlugin | undefined
  if (!g) return Promise.resolve('unavailable')
  return g.start().then(() => null, () => g.lastError ?? 'unavailable')
}

export function stopGyroscope(handle: PsvViewerHandle | null): void {
  try { (handle?.viewer?.getPlugin(GyroscopePlugin) as GyroscopePlugin | undefined)?.stop() } catch { /* noop */ }
}

/** VR split-screen. Same tap rule as startGyroscope. */
export function startStereo(handle: PsvViewerHandle | null): Promise<MotionError | null> {
  const st = handle?.viewer?.getPlugin(StereoPlugin) as StereoPlugin | undefined
  const g = handle?.viewer?.getPlugin(GyroscopePlugin) as GyroscopePlugin | undefined
  if (!st || !g) return Promise.resolve('unavailable')
  return st.start().then(() => null, () => g.lastError ?? 'unavailable')
}

export function stopStereo(handle: PsvViewerHandle | null): void {
  try { (handle?.viewer?.getPlugin(StereoPlugin) as StereoPlugin | undefined)?.stop() } catch { /* noop */ }
}

/**
 * VR setup: `onTap` decides what a tap does (return true when used, e.g. to
 * walk through the door being looked at; otherwise the tap exits VR), and
 * `fullscreenTarget` is the element to fullscreen (so overlays stay visible).
 */
export function configureStereo(
  handle: PsvViewerHandle | null,
  opts: { onTap?: (() => boolean) | null; fullscreenTarget?: HTMLElement | null },
): void {
  const st = handle?.viewer?.getPlugin(StereoPlugin) as StereoPlugin | undefined
  if (!st) return
  if (opts.onTap !== undefined) st.onTap = opts.onTap
  if (opts.fullscreenTarget !== undefined) st.fullscreenTarget = opts.fullscreenTarget
}

/** Keeps UI state in sync however motion/VR turn on or off. Returns an unsubscribe. */
export function onMotionStateChange(
  handle: PsvViewerHandle | null,
  cb: (s: { gyroscope: boolean; stereo: boolean }) => void,
): () => void {
  const g = handle?.viewer?.getPlugin(GyroscopePlugin) as any
  const st = handle?.viewer?.getPlugin(StereoPlugin) as any
  if (!g || !st) return () => {}
  const fire = () => cb({ gyroscope: !!g.isEnabled(), stereo: !!st.isEnabled() })
  g.addEventListener('gyroscope-updated', fire)
  st.addEventListener('stereo-updated', fire)
  return () => {
    try { g.removeEventListener('gyroscope-updated', fire) } catch { /* noop */ }
    try { st.removeEventListener('stereo-updated', fire) } catch { /* noop */ }
  }
}

export function isGyroscopeEnabled(handle: PsvViewerHandle | null): boolean {
  if (!handle?.viewer) return false
  try { return !!handle.viewer.getPlugin(GyroscopePlugin)?.isEnabled?.() } catch { return false }
}

export function resetView(handle: PsvViewerHandle | null, yaw = 0, pitch = 0): void {
  if (!handle?.viewer) return
  try { handle.viewer.animate({ yaw, pitch, zoom: 50, speed: '1.5rpm' }) } catch { /* noop */ }
}

export function zoomIn(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try {
    const wide: WideZoom | undefined = handle.viewer.__wideZoom
    if (wide && wide.value() > 0) { wide.step(-WIDE_STEP); return }
    const lvl = handle.viewer.getZoomLevel() as number
    handle.viewer.zoom(Math.min(100, lvl + 15))
  } catch { /* noop */ }
}

export function zoomOut(handle: PsvViewerHandle | null): void {
  if (!handle?.viewer) return
  try {
    const lvl = handle.viewer.getZoomLevel() as number
    const wide: WideZoom | undefined = handle.viewer.__wideZoom
    const r = wide ? routeZoom(lvl, wide.value(), WIDE_STEP) : null
    if (r?.consumed) { wide!.step(WIDE_STEP); return }
    handle.viewer.zoom(Math.max(0, lvl - 15))
  } catch { /* noop */ }
}

export function captureScreenshot(handle: PsvViewerHandle | null): string | null {
  if (!handle?.viewer) return null
  try {
    const canvas: HTMLCanvasElement | undefined =
      handle.viewer.renderer?.renderer?.domElement ??
      handle.viewer.getContainer?.()?.querySelector?.('canvas')
    if (!canvas) return null
    return canvas.toDataURL('image/jpeg', 0.92)
  } catch { return null }
}
