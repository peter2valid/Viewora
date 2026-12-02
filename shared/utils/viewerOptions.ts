// Viewer options the owner sets in the editor's Tour Settings
// (property_360_settings.viewer_options; backend migration-viewer-options.sql).

export type DockStart = 'open' | 'closed'

export interface ViewerOptions {
  /** The scene dock when a visitor opens the tour. Absent: the page's own default. */
  dock?: DockStart
  /** The scene the tour opens on. Absent (or deleted since): the first scene. */
  start_scene_id?: string | null
  /** Scenes for guided visits only: left out when a visitor explores on their own. */
  guided_only_scene_ids?: string[]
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

/**
 * Scenes kept for guided visits (people at work, a process): the visit walks
 * through them, but exploring visitors never see them. Only ids of scenes that
 * still exist; and never every scene, or there'd be nothing left to explore.
 */
export function guidedOnlySceneIds(tourOrSpace: any, sceneIds: string[]): Set<string> {
  const list = viewerOptionsOf(tourOrSpace).guided_only_scene_ids
  if (!Array.isArray(list) || !list.length) return new Set()
  const exists = new Set(sceneIds)
  const ids = new Set(list.filter(id => exists.has(id)))
  return ids.size >= exists.size ? new Set() : ids
}

/** Each scene's hotspots without the links into guided-only scenes (what explorers see). */
export function withoutLinksInto<T extends { type?: string; targetSceneId?: string | null }>(
  byScene: Record<string, T[]>, hidden: Set<string>,
): Record<string, T[]> {
  if (!hidden.size) return byScene
  const out: Record<string, T[]> = {}
  for (const [id, list] of Object.entries(byScene)) {
    out[id] = list.filter(h => !(h.type === 'scene_link' && h.targetSceneId && hidden.has(h.targetSceneId)))
  }
  return out
}
