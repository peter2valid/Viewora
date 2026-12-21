// How hard the 3D map may push the device. Based on the app's device tier
// (composables/useDeviceTier.ts), the GPU's limits and Save-Data, so a budget
// Android phone gets a light, steady map instead of a stuttering pretty one.

import type { DeviceTier } from '~/composables/useDeviceTier'

export interface MapQuality {
  level: 'high' | 'mid' | 'low'
  /** Upper bound for renderer pixel ratio. */
  maxPixelRatio: number
  antialias: boolean
  shadows: boolean
  /** Image-based lighting (RoomEnvironment) for PBR materials. */
  environment: boolean
  /** Above this, the viewer offers the 2D fallback first instead of loading the model. */
  maxTriangles: number
  /** Above this many bytes, wait for a tap before downloading on a slow link. */
  autoLoadBytes: number
}

export function pickMapQuality(input: {
  tier: DeviceTier
  saveData?: boolean
  maxTextureSize?: number
  devicePixelRatio?: number
  slowNetwork?: boolean
}): MapQuality {
  const dpr = input.devicePixelRatio ?? 1
  const smallGpu = (input.maxTextureSize ?? 4096) < 4096
  let level: MapQuality['level'] = input.tier
  if (smallGpu && level === 'high') level = 'mid'
  if (input.saveData) level = 'low'
  const base: Record<MapQuality['level'], MapQuality> = {
    high: { level: 'high', maxPixelRatio: Math.min(dpr, 2), antialias: true, shadows: true, environment: true, maxTriangles: 3_000_000, autoLoadBytes: 40 * 1048576 },
    mid: { level: 'mid', maxPixelRatio: Math.min(dpr, 1.5), antialias: true, shadows: false, environment: true, maxTriangles: 1_200_000, autoLoadBytes: 15 * 1048576 },
    low: { level: 'low', maxPixelRatio: 1, antialias: false, shadows: false, environment: false, maxTriangles: 500_000, autoLoadBytes: 6 * 1048576 },
  }
  const q = { ...base[level] }
  if (input.slowNetwork) q.autoLoadBytes = Math.min(q.autoLoadBytes, 4 * 1048576)
  return q
}

export interface WebglSupport { ok: boolean; webgl2: boolean; maxTextureSize: number; reason?: string }

/** Probe WebGL without keeping a context alive (the probe context is released). */
export function probeWebgl(): WebglSupport {
  if (typeof document === 'undefined') return { ok: false, webgl2: false, maxTextureSize: 0, reason: 'no-dom' }
  try {
    const canvas = document.createElement('canvas')
    const gl = (canvas.getContext('webgl2') as WebGL2RenderingContext | null)
      ?? (canvas.getContext('webgl') as WebGLRenderingContext | null)
    if (!gl) return { ok: false, webgl2: false, maxTextureSize: 0, reason: 'unavailable' }
    const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return { ok: true, webgl2, maxTextureSize }
  } catch {
    return { ok: false, webgl2: false, maxTextureSize: 0, reason: 'error' }
  }
}

export function isSlowNetwork(): boolean {
  if (typeof navigator === 'undefined') return false
  const c = (navigator as any).connection
  if (!c) return false
  return !!c.saveData || ['slow-2g', '2g', '3g'].includes(c.effectiveType)
}

export function saveDataOn(): boolean {
  if (typeof navigator === 'undefined') return false
  return !!(navigator as any).connection?.saveData
}
