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
export function tileLevelSizeScale(pixelRatio: number, coarsePointer: boolean): number {
  if (coarsePointer) return 1
  return Math.max(1, pixelRatio) * EDGE_HEADROOM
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
