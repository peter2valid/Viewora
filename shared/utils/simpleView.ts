/**
 * Simple view: phones whose graphics can't run the 3D tour.
 *
 * The 3D viewer (three.js) needs WebGL2. Older, low-end phones (e.g. a Tecno
 * Pop 2 Plus on Android 8.1 Go) only have WebGL1, so the tour could never
 * start and showed "This view didn't load / check your connection", which
 * was untrue. Those phones get a light drag-to-look view of each room
 * instead (components/viewer/SimpleRoomView.vue). Phones and computers with
 * WebGL2 never see it.
 *
 * ?simple=1 shows it anywhere (to test); ?simple=0 never.
 */

export type SimpleViewReason = 'forced' | 'no-webgl2' | 'viewer-failed'

let cached: boolean | null = null

/** True when this browser can draw the 3D tour (WebGL2). Checked once. */
export function canRun3d(): boolean {
  if (cached !== null) return cached
  if (typeof document === 'undefined') return true
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2') as WebGL2RenderingContext | null
    cached = !!gl
    // Free it straight away: the viewer makes its own.
    try { gl?.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* fine */ }
  } catch {
    cached = false
  }
  return cached
}

/** Why the simple view should be shown instead of the 3D tour, or null. */
export function simpleViewReason(): SimpleViewReason | null {
  if (typeof window === 'undefined') return null
  let q: string | null = null
  try { q = new URLSearchParams(window.location.search).get('simple') } catch { /* none */ }
  if (q === '0') return null
  if (q === '1') return 'forced'
  return canRun3d() ? null : 'no-webgl2'
}
