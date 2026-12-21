// Tile-level rule for the 360 viewer. Kept free of PSV/three imports so it can be unit-tested.

/**
 * A flat screen shows a 360 photo through a rectilinear projection, which
 * enlarges the edges of the view: at the default ~128° wide view on a laptop the
 * sides are stretched ~2.6× more than the centre. PSV picks the tile level from
 * the average pixel density, so the medium (4096 px) set "fitted" the screen and
 * the edges came out soft. Asking for 1.5× the screen's pixels makes desktops
 * switch to the full-resolution tiles at the default zoom; mipmaps on those
 * tiles keep the shrunk centre from shimmering.
 */
export const EDGE_HEADROOM = 1.5

/** Anisotropic filtering wanted on full-resolution tiles (floors and ceilings seen at a slant). */
export const TILE_ANISOTROPY = 8

/**
 * How much to scale the viewer size before PSV compares it with each tile level.
 * Phones/tablets keep CSS pixels: PSV never unloads tiles within a scene, and
 * holding the full panorama (~280 MB at 12K) in shared GPU memory is too much there.
 */
export function tileLevelSizeScale(pixelRatio: number, coarsePointer: boolean, guided = false): number {
  if (coarsePointer) return guided ? phoneGuidedScale(pixelRatio) : 1
  return Math.max(1, pixelRatio) * EDGE_HEADROOM
}

/**
 * Phones while a guided visit or a spotlight holds the camera: count the
 * canvas's real pixels (capped at 2×), so a close-up gets the full-resolution
 * tiles of what is on screen instead of the medium set stretched 2-3× on a
 * sharp phone screen. Only then: the camera visits a few chosen views, so just
 * those tiles load, not the whole sphere a free look-around would pile up.
 */
export const PHONE_GUIDED_MAX_SCALE = 2
export function phoneGuidedScale(pixelRatio: number): number {
  return Math.min(PHONE_GUIDED_MAX_SCALE, Math.max(1, pixelRatio))
}

/**
 * Full-resolution tiles (col, row) covering a box of the panorama, for warming
 * the cache before the camera gets there. Yaw/pitch in radians, PSV's mapping
 * (x = (yaw / 2π + 0.5) · width). Wraps across the seam; at most `max` tiles,
 * nearest the box's centre first.
 */
export function tilesInBox(
  box: { yawMin: number; yawMax: number; pitchMin: number; pitchMax: number },
  cols: number, rows: number, max = 40,
): Array<[number, number]> {
  const TAU = Math.PI * 2
  const colOf = (yaw: number) => (((yaw / TAU + 0.5) % 1) + 1) % 1 * cols
  const rowOf = (pitch: number) => Math.min(rows - 1e-9, Math.max(0, (0.5 - pitch / Math.PI) * rows))
  let span = box.yawMax - box.yawMin
  if (span < 0) span += TAU
  const nCols = Math.min(cols, Math.floor(span / TAU * cols) + 2)
  const c0 = Math.floor(colOf(box.yawMin))
  const r0 = Math.floor(rowOf(box.pitchMax)), r1 = Math.floor(rowOf(box.pitchMin))
  const midI = (nCols - 1) / 2, midR = (r0 + r1) / 2
  // i = column offset across the box (before wrapping), so "nearest the centre" is measured in the box.
  const cells: Array<{ i: number; r: number }> = []
  for (let i = 0; i < nCols; i++) for (let r = r0; r <= r1; r++) cells.push({ i, r })
  cells.sort((a, b) => (Math.abs(a.i - midI) + Math.abs(a.r - midR)) - (Math.abs(b.i - midI) + Math.abs(b.r - midR)))
  return cells.slice(0, max).map(({ i, r }) => [(c0 + i) % cols, r] as [number, number])
}

/** PSV 5.14's level choice (equirectangular-tiles-adapter getTileConfig), for tests. */
export function pickTileLevel(
  levelWidths: number[],
  hFov: number,
  vFov: number,
  size: { width: number; height: number },
): number {
  const i = levelWidths.findIndex(w => w / 360 * hFov >= size.width && w / 2 / 180 * vFov >= size.height)
  return i === -1 ? levelWidths.length - 1 : i
}
