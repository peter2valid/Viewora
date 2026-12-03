// Scene viewing limits: the owner hides part of a scene (a messy corner, the
// tripod, a neighbour's plot). Stored per scene in the tour's viewer options
// (viewer_options.scene_limits[sceneId] = { yaw?: [from, to], pitch?: [bottom, top] },
// radians; yaw runs left to right and may cross ±180°).
//
// The visitor's own drags and zooms are kept inside, with the same rule as
// Focus (geometry.clampToBox). Camera moves the viewer makes itself between
// scenes (walks) are left alone: the caller pauses the clamp while a scene
// changes, then attaches the next scene's limits.
import { clampToBox, wrapAngle, type FocusBox, type SpherePoint } from './geometry'

export interface SceneLimit {
  yaw?: [number, number]
  pitch?: [number, number]
}

const TWO_PI = 2 * Math.PI
const EPS = 1e-4

/** A usable limit, or null: unknown shape, a range too small to look at, or nothing limited. */
export function normalizeLimit(raw: any): SceneLimit | null {
  if (!raw || typeof raw !== 'object') return null
  const out: SceneLimit = {}
  const pair = (v: any) => Array.isArray(v) && v.length === 2 && v.every((n: any) => Number.isFinite(n)) ? [Number(v[0]), Number(v[1])] as [number, number] : null
  const y = pair(raw.yaw)
  if (y && yawWidth(y) >= (20 * Math.PI) / 180 && yawWidth(y) < TWO_PI - EPS) out.yaw = [wrapAngle(y[0]), wrapAngle(y[1])]
  const p = pair(raw.pitch)
  if (p && p[1] - p[0] >= (15 * Math.PI) / 180) out.pitch = [Math.max(-Math.PI / 2, p[0]), Math.min(Math.PI / 2, p[1])]
  return out.yaw || out.pitch ? out : null
}

/** How wide a yaw range is, going left to right from `from` to `to` (0, 2π]. */
export function yawWidth([from, to]: [number, number]): number {
  const w = ((to - from) % TWO_PI + TWO_PI) % TWO_PI
  return w === 0 ? TWO_PI : w
}

export function limitBox(l: SceneLimit): FocusBox {
  const w = l.yaw ? yawWidth(l.yaw) : TWO_PI
  return {
    centerYaw: l.yaw ? wrapAngle(l.yaw[0] + w / 2) : 0,
    minYaw: -w / 2,
    maxYaw: w / 2,
    minPitch: l.pitch?.[0] ?? -Math.PI / 2,
    maxPitch: l.pitch?.[1] ?? Math.PI / 2,
  }
}

/** The nearest camera position whose view (hFov × vFov, radians) stays inside the limit. */
export function clampToLimit(pos: SpherePoint, l: SceneLimit, hFov: number, vFov: number): SpherePoint {
  const c = clampToBox(pos, limitBox(l), hFov, vFov)
  return {
    yaw: l.yaw ? c.yaw : pos.yaw,
    // No pitch limit: PSV's own ±90° applies.
    pitch: l.pitch ? c.pitch : pos.pitch,
  }
}

/** True when `p` is inside the limit (to warn the owner about a start view or a highlight outside it). */
export function insideLimit(p: SpherePoint, l: SceneLimit): boolean {
  if (l.yaw) {
    const d = ((p.yaw - l.yaw[0]) % TWO_PI + TWO_PI) % TWO_PI
    if (d > yawWidth(l.yaw) + EPS) return false
  }
  if (l.pitch && (p.pitch < l.pitch[0] - EPS || p.pitch > l.pitch[1] + EPS)) return false
  return true
}

/**
 * Keeps the visitor's view inside `limit`. Returns detach. `paused()` true
 * while the viewer moves the camera itself (a walk to another scene).
 */
export function attachSceneLimit(viewer: any, limit: SceneLimit, paused: () => boolean = () => false): () => void {
  if (!viewer?.addEventListener) return () => {}
  let done = false
  const hold = () => {
    if (done || paused()) return
    const pos = viewer.getPosition?.()
    if (!pos) return
    let h = Math.PI / 2, v = Math.PI / 3
    try {
      const vd = viewer.dataHelper.zoomLevelToFov(viewer.getZoomLevel())
      v = (vd * Math.PI) / 180
      h = (viewer.dataHelper.vFovToHFov(vd) * Math.PI) / 180
    } catch { /* defaults */ }
    const to = clampToLimit(pos, limit, h, v)
    if (Math.abs(wrapAngle(to.yaw - pos.yaw)) > EPS || Math.abs(to.pitch - pos.pitch) > EPS) {
      try { viewer.dynamics.position.setValue(to) } catch { try { viewer.rotate(to) } catch { /* noop */ } }
    }
  }
  viewer.addEventListener('position-updated', hold)
  viewer.addEventListener('zoom-updated', hold)
  viewer.addEventListener('size-updated', hold)
  hold()
  return () => {
    done = true
    viewer.removeEventListener?.('position-updated', hold)
    viewer.removeEventListener?.('zoom-updated', hold)
    viewer.removeEventListener?.('size-updated', hold)
  }
}

/** viewer_options.scene_limits[sceneId], usable, or null. */
export function sceneLimitOf(viewerOptions: any, sceneId: string | null | undefined): SceneLimit | null {
  if (!sceneId) return null
  return normalizeLimit(viewerOptions?.scene_limits?.[sceneId])
}
