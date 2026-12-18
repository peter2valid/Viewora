// TEST SWITCH `?pano=1` (Phase 2 of the single-image viewer, see Notes/Sol reply.txt).
//
// Draws each scene as one image on one sphere (2 draws a frame instead of ~514,
// which the drag tests showed is what makes the tiled viewer stutter), using the
// files the server now makes per scene (backend utils/panoAssets.ts):
//   1. the tiny preview (≤50 KiB) is the scene's first picture;
//   2. the 4096 image is fetched and decoded off the main thread meanwhile, and
//      swapped in once the room is on screen and the view is still, so its one
//      big GPU upload never lands in the middle of a drag or a room change.
// A scene without those files is stitched from its medium tiles (as ?single=1).
// Devices that ask to save data, report a slow connection, or can't hold a 4096
// texture keep the normal tiled viewer: see panoEligibility().
//
// No sharp full-resolution tiles yet (Phase 3): zoomed in, this is softer than
// the tiled viewer. Not for production as it is.

import { DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, RGBAFormat, Scene, SphereGeometry, Texture, UnsignedByteType, Vector2 } from 'three'
import { decodeBlobInWorker, decodeTileInWorker } from './SceneSafeTilesAdapter'
import { SingleImageAdapter } from './singleImageAdapter'

export interface PanoAsset { url: string; width: number; height: number; bytes?: number; format?: string }
export interface ScenePano { v: number; tiles: string; preview: PanoAsset; base: PanoAsset }

export function panoMode(): 'off' | 'on' | 'force' {
  try {
    const v = new URLSearchParams(location.search).get('pano')
    return v === 'force' ? 'force' : v === '1' ? 'on' : 'off'
  } catch { return 'off' }
}

/** The scene's single-image files, only when they belong to the tiles it names. */
export function usablePano(scene: { tileManifestUrl?: string; pano?: ScenePano | null }): ScenePano | null {
  const p = scene.pano
  if (!p || p.v !== 1 || !scene.tileManifestUrl || p.tiles !== scene.tileManifestUrl) return null
  // https only (local test servers aside).
  const ok = (a: PanoAsset | undefined) => !!a && /^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/.test(a.url) && a.width > 0 && a.height > 0
  return ok(p.preview) && ok(p.base) ? p : null
}

/**
 * Whether this device should use the single-image viewer. Conservative, as the
 * plan asks: anything that says "save data" or "slow" keeps the tiled viewer,
 * which loads only the tiles in view. `?pano=force` skips the checks (testing).
 */
export function panoEligibility(): { ok: boolean; reason: string } {
  const mode = panoMode()
  if (mode === 'off') return { ok: false, reason: 'off' }
  if (mode === 'force') return { ok: true, reason: 'forced' }
  try {
    const c: any = (navigator as any).connection
    if (c?.saveData) return { ok: false, reason: 'save-data' }
    if (c && /(^|-)2g$|^3g$/.test(String(c.effectiveType || ''))) return { ok: false, reason: `slow (${c.effectiveType})` }
    if (c && typeof c.downlink === 'number' && c.downlink > 0 && c.downlink < 2) return { ok: false, reason: `slow (${c.downlink} Mbit/s)` }
  } catch { /* no hints: treat as unknown */ }
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl')
    const max = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 0
    if (max < 4096) return { ok: false, reason: `max texture ${max}` }
  } catch { return { ok: false, reason: 'no webgl' } }
  return { ok: true, reason: 'ok' }
}

const BITMAP_OPTS: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }

async function loadBitmap(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
  const viaWorker = await decodeTileInWorker(url)
  if (viaWorker) return viaWorker
  const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`)
  return createImageBitmap(await res.blob(), BITMAP_OPTS)
}

/** The medium tiles of a scene: the same picture as the 4096 base, in pieces. */
export interface PanoTiles { cols: number; rows: number; url: (col: number, row: number) => string }

const nextFrame = () => new Promise<number>(r => requestAnimationFrame(t => r(t)))

// Tile downloads, shared between the prefetch at the click and the build on
// arrival, so a tile is never fetched twice. Kept until the build takes it
// (bounded, oldest dropped first).
const tileBlobs = new Map<string, Promise<Blob | null>>()
const TILE_BLOBS_MAX = 160
function tileBlob(url: string): Promise<Blob | null> {
  let p = tileBlobs.get(url)
  if (!p) {
    p = fetch(url, { mode: 'cors', credentials: 'omit' }).then(r => (r.ok ? r.blob() : null), () => null)
    tileBlobs.set(url, p)
    while (tileBlobs.size > TILE_BLOBS_MAX) tileBlobs.delete(tileBlobs.keys().next().value!)
  }
  return p
}
function takeTileBlob(url: string): Promise<Blob | null> {
  const p = tileBlob(url)
  tileBlobs.delete(url)
  return p
}

/** Tiles in the order they are wanted: rows nearest the horizon first. */
function tileOrder(tiles: PanoTiles): Array<[number, number]> {
  const order: Array<[number, number]> = []
  for (let r = 0; r < tiles.rows; r++) for (let c = 0; c < tiles.cols; c++) order.push([c, r])
  const mid = (tiles.rows - 1) / 2
  return order.sort((a, b) => Math.abs(a[1] - mid) - Math.abs(b[1] - mid))
}

/**
 * Start downloading a room's tiles now (the visitor has clicked to go there):
 * the 1.2 s walk hides the download. Downloading costs no frames; decoding
 * waits for the arrival.
 */
export function prefetchPanoTiles(tiles: PanoTiles | null | undefined): void {
  if (!tiles) return
  for (const [c, r] of tileOrder(tiles)) void tileBlob(tiles.url(c, r))
}

async function decodeTile(url: string): Promise<ImageBitmap | null> {
  const blob = await takeTileBlob(url)
  if (blob) {
    const bm = await decodeBlobInWorker(blob)
    if (bm) return bm
    try { return await createImageBitmap(blob, BITMAP_OPTS) } catch { return null }
  }
  return loadBitmap(url).catch(() => null)
}

function bitmapTexture(bitmap: ImageBitmap): Texture {
  const t = new Texture(bitmap as any)
  t.flipY = false // flipped when decoded (WebGL ignores UNPACK_FLIP_Y for bitmaps)
  t.generateMipmaps = true
  t.minFilter = LinearMipmapLinearFilter
  t.anisotropy = 4
  t.needsUpdate = true
  t.addEventListener('dispose', () => { try { bitmap.close() } catch { /* closed */ } })
  return t
}

const IDLE_MS = 250        // the view counts as still after this long without moving
const USER_IDLE_MS = 200   // the visitor counts as done after this long without touching (drag glide is ~160 ms)
const IN_FLIGHT = 4        // tiles decoding at once (in the worker pool)
const MAX_DEFER_MS = 4000  // never hold the sharp image back longer than this
const GIVE_UP_MS = 30000   // a room that never comes on screen: drop its sharp image

interface Upgrade { base: PanoAsset; started?: Promise<Texture | null> }

export class PanoAdapter extends SingleImageAdapter {
  static override readonly id: string = 'pano-single'

  /** textureData returned for a preview → the 4096 image still to swap in. */
  private pending = new WeakMap<object, Upgrade>()
  private lastMove = 0
  private destroyed = false
  private onMove = () => { this.lastMove = performance.now() }
  /**
   * The visitor's own input (drag, wheel, pinch, keys), not any movement: the
   * opening spin, auto-rotate and phone motion move the view too, but evenly,
   * and the sharp picture's small copies fit in those frames. Waiting for a
   * fully still view kept the first room soft for as long as auto-rotate ran.
   */
  private lastUserMove = 0
  private pointerDown = false
  private onUserInput = (e: Event) => {
    // @ts-ignore PSV internals
    const box: HTMLElement | undefined = this.viewer?.container
    const t = e.target as Node | null
    if (e.type === 'keydown') {
      if (!/^(Arrow|Page|\+|-|=)/.test((e as KeyboardEvent).key)) return
    } else if (box && t && !box.contains(t)) return
    if (e.type === 'pointerdown') this.pointerDown = true
    if (e.type === 'pointermove' && !(e as PointerEvent).buttons) return
    this.lastUserMove = performance.now()
  }
  private onPointerUp = () => { if (this.pointerDown) { this.pointerDown = false; this.lastUserMove = performance.now() } }
  private userBusy(): boolean { return this.pointerDown || performance.now() - this.lastUserMove < USER_IDLE_MS }
  private onLoaded = (e: any) => {
    // The renderer exists only once PSV has built it (after this adapter): hook in at the first room.
    // @ts-ignore PSV internals
    if (!this.warmed) { this.warmed = true; this.warmTransitions(this.viewer) }
    const td = e?.data; if (td && this.pending.has(td)) void this.upgrade(td)
  }
  private warmed = false

  /**
   * Sharp pictures of the last rooms, kept on the GPU (~42 MB each): walking
   * back shows the room sharp at once, with nothing to download or build.
   * 3 rooms on computers, 1 on phones (shared memory).
   */
  private sharpKept = new Map<string, Texture>()
  private keepMax = (() => { try { return matchMedia('(pointer: coarse)').matches ? 1 : 3 } catch { return 1 } })()
  private keepSharp(key: string, tex: Texture): void {
    tex.userData.vwKept = key
    this.sharpKept.delete(key)
    this.sharpKept.set(key, tex)
    // @ts-ignore PSV internals
    const inUse = (t: Texture) => this.viewer?.renderer?.mesh?.material?.map === t
    while (this.sharpKept.size > this.keepMax + 1) {   // + the room on screen
      const [k, old] = this.sharpKept.entries().next().value as [string, Texture]
      this.sharpKept.delete(k)
      if (!inUse(old)) old.dispose()
    }
  }

  /** A kept sharp picture stays on the GPU when PSV lets go of its room. */
  override disposeTexture(textureData: any): void {
    const t = textureData?.texture
    const k = t?.userData?.vwKept
    if (k && this.sharpKept.get(k) === t) return
    super.disposeTexture(textureData)
  }

  // @ts-ignore PSV's constructor signature is internal
  constructor(viewer: any, config: any) {
    // @ts-ignore
    super(viewer, config)
    try {
      viewer.addEventListener('position-updated', this.onMove)
      viewer.addEventListener('zoom-updated', this.onMove)
      viewer.addEventListener('panorama-loaded', this.onLoaded)
      for (const t of ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown']) window.addEventListener(t, this.onUserInput, { capture: true, passive: true })
      for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, this.onPointerUp, { capture: true, passive: true })
    } catch { /* ignore */ }
  }

  /**
   * Room changes without a shader rebuild. Measured on every walk: the fading
   * room is see-through, which needs its own shader program; three.js frees it
   * when the fade ends and links it again next time (one long frame at the
   * start of every crossfade). PSV's warm-up before the fade draws into an
   * off-screen target, which builds yet other variants, not the one the screen
   * needs.
   *  - A hidden see-through material, never drawn, keeps that program alive.
   *  - PSV's off-screen warm-up becomes a warm-up for the screen: the programs
   *    the fade will use, and the next room's picture sent to the GPU.
   */
  private keeper: { scene: any; meshes: any[]; tex: Texture } | null = null
  private warmTransitions(viewer: any): void {
    const R = viewer?.renderer
    const orig = R?.transition
    if (!R || typeof orig !== 'function') return
    const self = this
    R.transition = function (this: any, ...args: any[]) {
      const gl = R.renderer
      if (!gl) return orig.apply(this, args)
      self.keepProgram(gl, R.camera)
      const setRT = gl.setRenderTarget, render = gl.render
      let offscreen = false
      gl.setRenderTarget = function (target: any, ...rest: any[]) {
        if (target) { offscreen = true; try { target.dispose?.() } catch { /* unused */ } return }
        offscreen = false
        return setRT.call(gl, target, ...rest)
      }
      gl.render = function (scene: any, camera: any) {
        if (!offscreen) return render.call(gl, scene, camera)
        try {
          gl.compile(scene, camera)
          scene.traverse((o: any) => { const m = o.material; if (m?.map && m.opacity === 0) gl.initTexture(m.map) })
        } catch { render.call(gl, scene, camera) }
      }
      try { return orig.apply(this, args) } finally { gl.setRenderTarget = setRT; gl.render = render }
    }
  }
  private keepProgram(gl: any, camera: any): void {
    if (this.keeper || typeof gl?.compile !== 'function') return
    try {
      const c = document.createElement('canvas'); c.width = c.height = 2
      const tex = new Texture(c); tex.needsUpdate = true
      // See-through (fading room) and solid (settled room): both stay built.
      const geo = new SphereGeometry(1, 4, 2).scale(-1, 1, 1)
      const scene = new Scene()
      const meshes = [true, false].map(transparent => new Mesh(geo, new MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, transparent, opacity: transparent ? 0.5 : 1 })))
      scene.add(...meshes)
      gl.compile(scene, camera)
      this.keeper = { scene, meshes, tex }
    } catch { /* fine: the fade still works, with a rebuild */ }
  }

  /**
   * The crossfade's double image, shorter: PSV raises the new room's opacity
   * over the whole step; here it goes 0 → 1 between 5% and 80% of that (eased),
   * so both photos overlap mid-step, not while the camera settles.
   */
  override setTextureOpacity(mesh: any, opacity: number): void {
    const k = Math.min(1, Math.max(0, (opacity - 0.05) / 0.75))
    super.setTextureOpacity(mesh, opacity >= 1 ? 1 : k * k * (3 - 2 * k))
  }

  override destroy(): void {
    this.destroyed = true
    for (const t of this.sharpKept.values()) { try { t.dispose() } catch { /* gone */ } }
    this.sharpKept.clear()
    if (this.keeper) {
      try { for (const m of this.keeper.meshes) { m.geometry.dispose(); m.material.dispose() } this.keeper.tex.dispose() } catch { /* gone */ }
      this.keeper = null
    }
    // @ts-ignore
    const v = this.viewer
    try {
      v?.removeEventListener('position-updated', this.onMove)
      v?.removeEventListener('zoom-updated', this.onMove)
      v?.removeEventListener('panorama-loaded', this.onLoaded)
      for (const t of ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown']) window.removeEventListener(t, this.onUserInput, { capture: true } as any)
      for (const t of ['pointerup', 'pointercancel']) window.removeEventListener(t, this.onPointerUp, { capture: true } as any)
    } catch { /* ignore */ }
    super.destroy()
  }

  override async loadTexture(panorama: any, loader = true, newPanoData?: any, useXmp?: boolean): Promise<any> {
    const pano: ScenePano | null = panorama?.vwPano ?? null
    if (!pano) return super.loadTexture(panorama, loader, newPanoData, useXmp) // stitch from tiles
    const kept = this.sharpKept.get(pano.base.url)
    if (kept) {
      // Been here recently: the sharp picture is still on the GPU.
      this.sharpKept.delete(pano.base.url); this.sharpKept.set(pano.base.url, kept)
      const w0 = pano.base.width, h0 = pano.base.height
      return {
        panorama, texture: kept, cacheKey: pano.base.url,
        panoData: { isEquirectangular: true, fullWidth: w0, fullHeight: h0, croppedWidth: w0, croppedHeight: h0, croppedX: 0, croppedY: 0, poseHeading: 0, posePitch: 0, poseRoll: 0 },
      }
    }
    let bitmap: ImageBitmap
    try {
      bitmap = await loadBitmap(pano.preview.url)
    } catch (err) {
      console.warn('[Viewora] ?pano preview failed, stitching tiles instead:', err)
      return super.loadTexture(panorama, loader, newPanoData, useXmp) // preview missing: tiles
    }
    const texture = bitmapTexture(bitmap)
    // Geometry follows the full image's size; the preview is the same 2:1 picture.
    const w = pano.base.width, h = pano.base.height
    const textureData = {
      panorama, texture,
      panoData: { isEquirectangular: true, fullWidth: w, fullHeight: h, croppedWidth: w, croppedHeight: h, croppedX: 0, croppedY: 0, poseHeading: 0, posePitch: 0, poseRoll: 0 },
      cacheKey: pano.preview.url,
    }
    this.pending.set(textureData, { base: pano.base })
    return textureData
  }

  /**
   * The sharp picture, put together on the GPU from the medium tiles.
   * Decoding the whole 4096 image at once froze the page for 170-270 ms in
   * Firefox (worker or not, WebP or JPEG alike); 32 tiles of ~9 ms each, two at
   * a time with a frame between copies, never went over 17 ms. Each tile is
   * copied straight into its place (texSubImage2D); mipmaps are made once, with
   * the last tile. Pauses while the view moves. 'fallback': it couldn't (the
   * base file is used instead); 'gone': the room was left, nothing to do.
   */
  private async buildFromTiles(td: any, tiles: PanoTiles, base: PanoAsset): Promise<Texture | 'fallback' | 'gone'> {
    // @ts-ignore PSV internals
    const viewer: any = this.viewer
    const gl = viewer?.renderer?.renderer
    if (!gl?.copyTextureToTexture || !gl?.initTexture) return 'fallback'
    const W = base.width, H = base.height
    const tileW = Math.ceil(W / tiles.cols), tileH = Math.ceil(H / tiles.rows)
    const order = tileOrder(tiles)
    // All downloads at once (shared with the click-time prefetch).
    for (const [c, r] of order) void tileBlob(tiles.url(c, r))

    const gone = () => this.destroyed || !(viewer.state?.textureData === td || viewer.config?.panorama === td.panorama)
    const at = new Vector2()
    let next = 0, failed = false
    let target: DataTexture | null = null
    const decoded: Array<Promise<ImageBitmap | null> | undefined> = []
    const done: Array<ImageBitmap | null | undefined> = []   // decoded and not yet copied
    const want = (i: number) => {
      if (i >= order.length || decoded[i] !== undefined) return
      const [c, r] = order[i]!
      decoded[i] = decodeTile(tiles.url(c, r))
      void decoded[i]!.then(b => { done[i] = b })
    }
    for (let i = 0; i < IN_FLIGHT; i++) want(i)
    // The picture is made once the room is on screen (not mid-walk) and the visitor isn't dragging.
    if (!(await this.whenStill(td, 'user'))) { for (const p of decoded) void p?.then(b => b?.close()); return 'gone' }
    target = this.emptyPicture(gl, W, H)
    if (!target) { for (const p of decoded) void p?.then(b => b?.close()); return 'fallback' }
    let lastFrame = 0
    while (next < order.length) {
      const first = await decoded[next]
      if (!first) { failed = true; break }
      // Pause while the visitor drags or a walk is under way; then on a fresh frame.
      while (!gone() && (this.userBusy() || viewer.state?.transitionAnimation)) await new Promise(r => setTimeout(r, 100))
      const t = await nextFrame()
      if (gone()) break
      // One copy per frame, more while they stay under ~4 ms in all and the
      // last frame was on time (a copy is ~1-2 ms on a real graphics chip).
      const onTime = !!lastFrame && t - lastFrame < 20
      lastFrame = t
      const t0 = performance.now()
      let copies = 0
      while (next < order.length && (copies === 0 || (onTime && copies < 4 && performance.now() - t0 < 4))) {
        copies++
        const bm = done[next]
        if (!bm) { if (bm === null) failed = true; break }
        const [c, r] = order[next]!
        const src = new Texture(bm as any)
        at.set(c * tileW, H - r * tileH - bm.height)
        if (next === order.length - 1) target!.generateMipmaps = true
        try { gl.copyTextureToTexture(src, target!, null, at) } catch { failed = true }
        bm.close(); done[next] = undefined
        want(next + IN_FLIGHT)
        next++
        if (failed) break
      }
      if (failed) break
    }
    if (failed || next < order.length) {
      // Close what was still decoding, free the half-built picture.
      for (const p of decoded.slice(next)) void p?.then(b => b?.close())
      target?.dispose()
      return gone() ? 'gone' : 'fallback'
    }
    return target!
  }

  /**
   * An empty W×H picture on the GPU with room for all its mipmap levels, its
   * main level cleared on the GPU. (Letting three.js make mipmaps of a picture
   * with nothing in it made Firefox fill it in slowly first, with a warning.)
   */
  private emptyPicture(gl: any, W: number, H: number): DataTexture | null {
    try {
      const target = new DataTexture(null as any, W, H, RGBAFormat, UnsignedByteType)
      target.flipY = false     // tiles arrive bottom-up (flipped when decoded)
      target.minFilter = LinearMipmapLinearFilter
      target.magFilter = LinearFilter
      target.anisotropy = 4
      // One entry per mipmap level: three.js allocates them all, sends nothing (dataReady=false),
      // and makes no mipmaps yet; they are made once, with the last tile.
      const levels = Math.floor(Math.log2(Math.max(W, H))) + 1
      target.mipmaps = Array.from({ length: levels }, (_, i) => ({ data: null, width: Math.max(1, W >> i), height: Math.max(1, H >> i) })) as any
      target.generateMipmaps = false
      ;(target as any).source.dataReady = false
      target.needsUpdate = true
      gl.initTexture(target)
      const ctx: WebGL2RenderingContext = gl.getContext()
      const tex = gl.properties.get(target).__webglTexture
      if (tex) {
        const fb = ctx.createFramebuffer()
        gl.state.bindFramebuffer(ctx.FRAMEBUFFER, fb)
        ctx.framebufferTexture2D(ctx.FRAMEBUFFER, ctx.COLOR_ATTACHMENT0, ctx.TEXTURE_2D, tex, 0)
        if (ctx.checkFramebufferStatus(ctx.FRAMEBUFFER) === ctx.FRAMEBUFFER_COMPLETE) {
          const scissor = ctx.isEnabled(ctx.SCISSOR_TEST)
          if (scissor) ctx.disable(ctx.SCISSOR_TEST)
          ctx.clearBufferfv(ctx.COLOR, 0, [0, 0, 0, 1])
          if (scissor) ctx.enable(ctx.SCISSOR_TEST)
        }
        gl.state.bindFramebuffer(ctx.FRAMEBUFFER, null)
        ctx.deleteFramebuffer(fb)
      }
      return target
    } catch { return null }
  }

  /** Resolves true once `td` is the room on screen and the view has been still a moment; false if it never will be. */
  private whenStill(td: any, mode: 'any' | 'user' = 'any'): Promise<boolean> {
    // @ts-ignore PSV internals
    const viewer: any = this.viewer
    const since = performance.now()
    return new Promise(resolve => {
      const check = () => {
        if (this.destroyed || !viewer) return resolve(false)
        const now = performance.now()
        if (viewer.state?.textureData !== td) {
          const coming = viewer.state?.transitionAnimation || viewer.config?.panorama === td.panorama
          if (coming && now - since < GIVE_UP_MS) { setTimeout(check, 100); return }
          return resolve(false)
        }
        const moving = mode === 'user' ? this.userBusy() : now - this.lastMove < IDLE_MS
        if (viewer.state?.transitionAnimation || moving) { setTimeout(check, 100); return }
        resolve(true)
      }
      check()
    })
  }

  /** Fetch + decode the 4096 image now; put it on the sphere when the room is up and the view is still. */
  private async upgrade(td: any): Promise<void> {
    const job = this.pending.get(td)
    if (!job || job.started) return
    // @ts-ignore PSV internals (state, renderer.mesh) are not in its public types
    const viewer: any = this.viewer
    // Not during the walk in: decoding a 4096 image while the crossfade runs
    // froze one frame for 200-250 ms in the walk tests (gone with no decode).
    // Start once the room is on screen and the view is still.
    // Built from the medium tiles, a piece at a time; the single base file if that can't work.
    // From the tiles: downloads start now (most are already on their way since
    // the click); each copy onto the GPU waits for the room on screen and a
    // still view. The single base file is the fallback, decoded only when still.
    job.started = (async () => {
      const tiles: PanoTiles | null = td.panorama?.vwTiles ?? null
      if (tiles) {
        const built = await this.buildFromTiles(td, tiles, job.base).catch(() => 'fallback' as const)
        if (built === 'gone') return null
        if (built !== 'fallback') return built
      }
      if (!(await this.whenStill(td))) return null
      const bm = await loadBitmap(job.base.url).catch(() => null)
      return bm ? bitmapTexture(bm) : null
    })()
    const sharp = await job.started
    if (!sharp) { this.pending.delete(td); return } // keep the preview; nothing breaks
    const since = performance.now()
    const tryCommit = () => {
      if (this.destroyed) { sharp.dispose(); this.pending.delete(td); return }
      if (!viewer || viewer.state?.textureData !== td) {
        // Still fading in: wait (not forever). Replaced by another room (or viewer gone): drop it.
        const waiting = performance.now() - since < GIVE_UP_MS
        if (waiting && viewer?.state?.transitionAnimation) { setTimeout(tryCommit, 100); return }
        if (waiting && viewer?.config?.panorama === td.panorama) { setTimeout(tryCommit, 100); return }
        sharp.dispose(); this.pending.delete(td); return
      }
      const now = performance.now()
      const still = !this.userBusy() && !viewer.state?.transitionAnimation
      if (!still && now - since < MAX_DEFER_MS) { setTimeout(tryCommit, 100); return }
      const mesh = viewer.renderer?.mesh
      if (!mesh?.material) { sharp.dispose(); this.pending.delete(td); return }
      const old = mesh.material.map
      mesh.material.map = sharp
      mesh.material.needsUpdate = true
      td.texture = sharp // PSV disposes textureData.texture when the room changes
      this.pending.delete(td)
      this.keepSharp(job.base.url, sharp)
      if (old && old !== sharp) old.dispose()
      viewer.needsUpdate()
    }
    // Not straight away: after a long decode, movement events queued meanwhile
    // must land first, or a busy moment would look like a still view.
    requestAnimationFrame(() => setTimeout(tryCommit, 50))
  }
}
