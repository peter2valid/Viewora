// How wide a tour opens (PSV's maxFov, the view at zoom 0), worked out from
// the screen's shape. PSV's own 90° vertical view is already very wide on a
// laptop (about 120–130° across on 16:9 to 2:1 screens) but narrow on a phone
// held upright (about 58° across), where rooms looked zoomed in.
//
// The view widens until either limit is reached:
//  - 112° tall: about 0.8× of the old view (90 / 0.8);
//  - 120° across: past that a flat view stretches the edges badly.
// Never narrower than PSV's 90°. Wider never costs sharpness: each screen pixel
// then covers more of the photo, and PSV picks tiles by that density.

export const BASE_MAX_FOV = 90
export const WIDEST_VFOV = 112
export const WIDEST_HFOV = 120

const RAD = Math.PI / 180

/** Vertical field of view (degrees) for zoom 0 on a w × h view. */
export function widestFov(w: number, h: number): number {
  if (!(w > 0) || !(h > 0)) return BASE_MAX_FOV
  const aspect = w / h
  const vForMaxH = (2 * Math.atan(Math.tan((WIDEST_HFOV / 2) * RAD) / aspect)) / RAD
  const v = Math.min(WIDEST_VFOV, Math.max(BASE_MAX_FOV, vForMaxH))
  return Math.round(v * 2) / 2
}

/** Horizontal field of view (degrees) a vertical one gives on a w × h view. */
export function horizontalFov(vFov: number, w: number, h: number): number {
  return (2 * Math.atan(Math.tan((vFov / 2) * RAD) * (w / h))) / RAD
}

/** Keeps the viewer's maxFov fitted to its size (resizes, phone turned). */
export function fitStartFov(viewer: any): () => void {
  const apply = () => {
    const size = viewer?.state?.size
    if (!size?.width || !size?.height) return
    const next = widestFov(size.width, size.height)
    if (viewer.config?.maxFov === next) return
    try { viewer.setOption('maxFov', next) } catch { /* destroyed */ }
  }
  apply()
  try { viewer.addEventListener('size-updated', apply) } catch { /* noop */ }
  return () => { try { viewer.removeEventListener('size-updated', apply) } catch { /* destroyed */ } }
}
