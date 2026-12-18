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
import { LinearMipmapLinearFilter, Texture } from 'three'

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

async function stitch(p: TileConfig): Promise<HTMLCanvasElement> {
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

export class SingleImageAdapter extends EquirectangularAdapter {
  static override readonly id: string = 'single-image'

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
