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

import { LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, Scene, SphereGeometry, Texture } from 'three'
import { decodeTileInWorker } from './SceneSafeTilesAdapter'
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
const MAX_DEFER_MS = 4000  // never hold the sharp image back longer than this
const GIVE_UP_MS = 30000   // a room that never comes on screen: drop its sharp image

interface Upgrade { base: PanoAsset; started?: Promise<ImageBitmap | null> }

export class PanoAdapter extends SingleImageAdapter {
  static override readonly id: string = 'pano-single'

  /** textureData returned for a preview → the 4096 image still to swap in. */
  private pending = new WeakMap<object, Upgrade>()
  private lastMove = 0
  private destroyed = false
  private onMove = () => { this.lastMove = performance.now() }
  private onLoaded = (e: any) => {
    // The renderer exists only once PSV has built it (after this adapter): hook in at the first room.
    // @ts-ignore PSV internals
    if (!this.warmed) { this.warmed = true; this.warmTransitions(this.viewer) }
    const td = e?.data; if (td && this.pending.has(td)) void this.upgrade(td)
  }
  private warmed = false

  // @ts-ignore PSV's constructor signature is internal
  constructor(viewer: any, config: any) {
    // @ts-ignore
    super(viewer, config)
    try {
      viewer.addEventListener('position-updated', this.onMove)
      viewer.addEventListener('zoom-updated', this.onMove)
      viewer.addEventListener('panorama-loaded', this.onLoaded)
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
  private keeper: { scene: any; mesh: any; tex: Texture } | null = null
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
      const mat = new MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, opacity: 0.5 })
      const mesh = new Mesh(new SphereGeometry(1, 4, 2).scale(-1, 1, 1), mat)
      const scene = new Scene(); scene.add(mesh)
      gl.compile(scene, camera)
      this.keeper = { scene, mesh, tex }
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
    if (this.keeper) {
      try { this.keeper.mesh.geometry.dispose(); this.keeper.mesh.material.dispose(); this.keeper.tex.dispose() } catch { /* gone */ }
      this.keeper = null
    }
    // @ts-ignore
    const v = this.viewer
    try {
      v?.removeEventListener('position-updated', this.onMove)
      v?.removeEventListener('zoom-updated', this.onMove)
      v?.removeEventListener('panorama-loaded', this.onLoaded)
    } catch { /* ignore */ }
    super.destroy()
  }

  override async loadTexture(panorama: any, loader = true, newPanoData?: any, useXmp?: boolean): Promise<any> {
    const pano: ScenePano | null = panorama?.vwPano ?? null
    if (!pano) return super.loadTexture(panorama, loader, newPanoData, useXmp) // stitch from tiles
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

  /** Resolves true once `td` is the room on screen and the view has been still a moment; false if it never will be. */
  private whenStill(td: any): Promise<boolean> {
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
        if (viewer.state?.transitionAnimation || now - this.lastMove < IDLE_MS) { setTimeout(check, 100); return }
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
    job.started = this.whenStill(td).then(ok => ok ? loadBitmap(job.base.url).catch(() => null) : null)
    const bitmap = await job.started
    if (!bitmap) { this.pending.delete(td); return } // keep the preview; nothing breaks
    const since = performance.now()
    const tryCommit = () => {
      if (this.destroyed) { bitmap.close(); this.pending.delete(td); return }
      if (!viewer || viewer.state?.textureData !== td) {
        // Still fading in: wait (not forever). Replaced by another room (or viewer gone): drop it.
        const waiting = performance.now() - since < GIVE_UP_MS
        if (waiting && viewer?.state?.transitionAnimation) { setTimeout(tryCommit, 100); return }
        if (waiting && viewer?.config?.panorama === td.panorama) { setTimeout(tryCommit, 100); return }
        bitmap.close(); this.pending.delete(td); return
      }
      const now = performance.now()
      const still = now - this.lastMove > IDLE_MS && !viewer.state?.transitionAnimation
      if (!still && now - since < MAX_DEFER_MS) { setTimeout(tryCommit, 100); return }
      const mesh = viewer.renderer?.mesh
      if (!mesh?.material) { bitmap.close(); this.pending.delete(td); return }
      const sharp = bitmapTexture(bitmap)
      const old = mesh.material.map
      mesh.material.map = sharp
      mesh.material.needsUpdate = true
      td.texture = sharp // PSV disposes textureData.texture when the room changes
      this.pending.delete(td)
      if (old && old !== sharp) old.dispose()
      viewer.needsUpdate()
    }
    // Not straight away: after a long decode, movement events queued meanwhile
    // must land first, or a busy moment would look like a still view.
    requestAnimationFrame(() => setTimeout(tryCommit, 50))
  }
}
