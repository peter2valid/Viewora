// TEST SWITCH `?single=1`: draw each scene the way CloudPano does, as one
// equirectangular image on one sphere (1 draw call, mipmapped), with nothing
// streaming in while the user drags.
//
// It takes the same panorama configs buildPanorama() makes for the tiles
// adapter, fetches every tile of the 4096-wide medium level once, stitches
// them into a single 4096×2048 canvas and hands that to PSV's stock
// EquirectangularAdapter. So the photo is the same; only how it is drawn
// changes. Meant for A/B frame-rate tests against the normal tiled viewer,
// not for production (the first view waits for the whole image).

import { EquirectangularAdapter } from '@photo-sphere-viewer/core'
import { LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, SphereGeometry, Texture } from 'three'

export function singleImageMode(): boolean {
  try { return new URLSearchParams(location.search).get('single') === '1' } catch { return false }
}

type TileConfig = {
  width?: number
  cols?: number
  rows?: number
  baseUrl?: string
  levels?: Array<{ width: number; cols: number; rows: number }>
  tileUrl: (col: number, row: number, level?: number) => string | null
}

const MAX_WIDTH = 4096

async function loadBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' })
  if (!res.ok) throw new Error(`tile ${res.status}: ${url}`)
  return createImageBitmap(await res.blob())
}

export async function stitch(p: TileConfig): Promise<HTMLCanvasElement> {
  const lvl = p.levels?.[0] ?? { width: p.width ?? MAX_WIDTH, cols: p.cols ?? 1, rows: p.rows ?? 1 }
  const fullW = Math.min(MAX_WIDTH, lvl.width)
  const canvas = document.createElement('canvas')
  canvas.width = fullW
  canvas.height = fullW / 2
  const ctx = canvas.getContext('2d')!
  const tw = canvas.width / lvl.cols
  const th = canvas.height / lvl.rows
  const jobs: Promise<void>[] = []
  for (let r = 0; r < lvl.rows; r++) {
    for (let c = 0; c < lvl.cols; c++) {
      const url = p.levels ? p.tileUrl(c, r, 0) : p.tileUrl(c, r)
      if (!url) continue
      jobs.push(loadBitmap(url).then((bmp) => {
        ctx.drawImage(bmp, Math.round(c * tw), Math.round(r * th), Math.ceil(tw), Math.ceil(th))
        bmp.close()
      }))
    }
  }
  await Promise.all(jobs)
  return canvas
}

// TEST SWITCH `&extra=N` (only with ?single=1): draw N extra sphere patches on
// top of the single image, each showing the same pixels as the image under it,
// so the picture looks unchanged but every frame costs N more draws. This finds
// how many "sharp tile" draws a frame can afford before the hitches return.
// `&xtex=shared` makes all patches use the one big texture (draw cost only);
// by default each patch has its own small texture, like real tiles.
function extraConfig(): { n: number; shared: boolean } {
  try {
    const q = new URLSearchParams(location.search)
    const n = Math.max(0, Math.min(512, Math.floor(Number(q.get('extra')) || 0)))
    return { n, shared: q.get('xtex') === 'shared' }
  } catch { return { n: 0, shared: false } }
}

const RADIUS = 10 // PSV's SPHERE_RADIUS

/** Grid cells, rows nearest the horizon first (where people look), all columns. */
function patchCells(n: number): Array<{ col: number; row: number; cols: number; rows: number }> {
  const cols = n <= 128 ? 16 : 32
  const rows = cols / 2
  const order: number[] = []
  for (let d = 0; d < rows / 2; d++) order.push(rows / 2 - 1 - d, rows / 2 + d)
  const out: Array<{ col: number; row: number; cols: number; rows: number }> = []
  for (const row of order) for (let col = 0; col < cols && out.length < n; col++) out.push({ col, row, cols, rows })
  return out
}

function addPatches(mesh: any, canvas: HTMLCanvasElement, baseTexture: Texture, cfg: { n: number; shared: boolean }) {
  const patches: Mesh[] = []
  for (const { col, row, cols, rows } of patchCells(cfg.n)) {
    const hLen = 2 * Math.PI / cols, vLen = Math.PI / rows
    // Same facets as the base sphere (64×32 segments), so the pixels line up exactly.
    const seg = Math.max(1, 64 / cols)
    const geom = new SphereGeometry(RADIUS, seg, seg, -Math.PI / 2 + col * hLen, hLen, row * vLen, vLen).scale(-1, 1, 1)
    let map: Texture
    if (cfg.shared) {
      // Point this patch's UVs at its own region of the big texture.
      const uv = geom.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (col + uv.getX(i)) / cols, 1 - (row + 1 - uv.getY(i)) / rows)
      }
      map = baseTexture
    } else {
      const cw = canvas.width / cols, ch = canvas.height / rows
      const crop = document.createElement('canvas')
      crop.width = cw; crop.height = ch
      crop.getContext('2d')!.drawImage(canvas, col * cw, row * ch, cw, ch, 0, 0, cw, ch)
      map = new Texture(crop)
      map.generateMipmaps = true
      map.minFilter = LinearMipmapLinearFilter
      map.anisotropy = 4
      map.needsUpdate = true
    }
    const patch = new Mesh(geom, new MeshBasicMaterial({ map, depthTest: false, depthWrite: false }))
    patch.frustumCulled = false // always drawn: a fixed number of draws per frame
    patch.raycast = () => {}
    patch.userData.ownMap = !cfg.shared
    patches.push(patch)
  }
  if (patches.length) mesh.add(...patches)
}

export class SingleImageAdapter extends EquirectangularAdapter {
  static override readonly id: string = 'single-image'

  override setTexture(mesh: any, textureData: any): void {
    super.setTexture(mesh, textureData)
    const cfg = extraConfig()
    const canvas = textureData.texture?.image
    if (cfg.n && canvas instanceof HTMLCanvasElement) addPatches(mesh, canvas, textureData.texture, cfg)
  }

  override setTextureOpacity(mesh: any, opacity: number): void {
    super.setTextureOpacity(mesh, opacity)
    for (const child of mesh.children ?? []) {
      child.material.opacity = opacity
      child.material.transparent = opacity < 1
    }
  }

  override disposeMesh(mesh: any): void {
    for (const child of [...(mesh.children ?? [])]) {
      child.geometry.dispose()
      if (child.userData.ownMap) child.material.map?.dispose()
      child.material.dispose()
    }
    super.disposeMesh(mesh)
  }

  override async loadTexture(panorama: any, loader = true, newPanoData?: any, useXmp?: boolean): Promise<any> {
    if (typeof panorama === 'string' || panorama?.path) {
      return super.loadTexture(panorama, loader, newPanoData, useXmp)
    }
    const p = panorama as TileConfig
    if (typeof p?.tileUrl !== 'function') throw new Error('single=1: unknown panorama config')
    const canvas = await stitch(p)
    const texture = new Texture(canvas)
    texture.generateMipmaps = true
    texture.minFilter = LinearMipmapLinearFilter
    texture.anisotropy = 4
    texture.needsUpdate = true
    const w = canvas.width, h = canvas.height
    const panoData = {
      isEquirectangular: true,
      fullWidth: w, fullHeight: h, croppedWidth: w, croppedHeight: h, croppedX: 0, croppedY: 0,
      poseHeading: 0, posePitch: 0, poseRoll: 0,
    }
    return { panorama, texture, panoData, cacheKey: p.levels ? p.tileUrl(0, 0, 0) : p.tileUrl(0, 0) }
  }
}
