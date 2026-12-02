// Viewer options the owner sets in the editor's Tour Settings
// (property_360_settings.viewer_options; backend migration-viewer-options.sql).

export type DockStart = 'open' | 'closed'

export interface ViewerOptions {
  /** The scene dock when a visitor opens the tour. Absent: the page's own default. */
  dock?: DockStart
  /** The scene the tour opens on. Absent (or deleted since): the first scene. */
  start_scene_id?: string | null
}

export function viewerOptionsOf(tourOrSpace: any): ViewerOptions {
  const space = tourOrSpace?.space ?? tourOrSpace
  const o = space?.property_360_settings?.[0]?.viewer_options
  return o && typeof o === 'object' ? o : {}
}

/** Does the dock start open? The owner's choice, else `fallback` (the page's default). */
export function dockStartsOpen(tourOrSpace: any, fallback: boolean): boolean {
  const dock = viewerOptionsOf(tourOrSpace).dock
  return dock === 'open' ? true : dock === 'closed' ? false : fallback
}

/**
 * The scene a visitor lands on first: the owner's choice if that scene still
 * exists, else the first in order. `sceneIds` in the tour's order.
 */
export function startSceneId(tourOrSpace: any, sceneIds: string[]): string | null {
  const chosen = viewerOptionsOf(tourOrSpace).start_scene_id
  if (chosen && sceneIds.includes(chosen)) return chosen
  return sceneIds[0] ?? null
}

/**
 * The owner set this scene's direction ("Start facing here"): visitors face it
 * whenever they arrive, by any route. 0°/0° means never set (domain/scene).
 */
export function hasOwnStartView(scene: { initial_yaw?: number | null; initial_pitch?: number | null } | null | undefined): boolean {
  return !!(Number(scene?.initial_yaw ?? 0) || Number(scene?.initial_pitch ?? 0))
}
