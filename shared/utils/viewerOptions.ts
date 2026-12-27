// Viewer options the owner sets in the editor's Tour Settings
// (property_360_settings.viewer_options; backend migration-viewer-options.sql).

import type { SidebarConfig } from './sidebarConfig'
export { sidebarConfigOf } from './sidebarConfig'

export type DockStart = 'open' | 'closed'

export interface ViewerOptions {
  /** The scene dock when a visitor opens the tour. Absent: folded. */
  dock?: DockStart
  /** Opening animation (shared/utils/viewerAdapters/introAnimation.ts). Absent: no camera move on load. */
  intro?: 'planet'
  /** The scene the tour opens on. Absent (or deleted since): the first scene. */
  start_scene_id?: string | null
  /** Scenes for guided visits only: left out when a visitor explores on their own. */
  guided_only_scene_ids?: string[]
  /** Scenes for exploring only: guided visits leave out their steps. */
  explore_only_scene_ids?: string[]
  /** Per scene: how far visitors can look (shared/focus/sceneLimits). */
  scene_limits?: Record<string, { yaw?: [number, number]; pitch?: [number, number] }>
  /** Optional branded navigation sidebar (replaces the bottom scene dock when enabled). */
  sidebar?: SidebarConfig | null
}

export function viewerOptionsOf(tourOrSpace: any): ViewerOptions {
  const space = tourOrSpace?.space ?? tourOrSpace
  const o = space?.property_360_settings?.[0]?.viewer_options
  return o && typeof o === 'object' ? o : {}
}

/** The opening animation the owner chose, if any. */
export function introStyle(tourOrSpace: any): 'planet' | null {
  return viewerOptionsOf(tourOrSpace).intro === 'planet' ? 'planet' : null
}

/** Does the dock start open? Only when the owner chose to show it: every other tour starts folded. */
export function dockStartsOpen(tourOrSpace: any): boolean {
  return viewerOptionsOf(tourOrSpace).dock === 'open'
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

/**
 * Scenes left out of guided visits (their steps are skipped), still open to
 * visitors exploring on their own. A scene in both lists counts as
 * guided-only (the older setting), so it is never hidden from everyone.
 */
export function exploreOnlySceneIds(tourOrSpace: any, sceneIds: string[]): Set<string> {
  const list = viewerOptionsOf(tourOrSpace).explore_only_scene_ids
  if (!Array.isArray(list) || !list.length) return new Set()
  const exists = new Set(sceneIds)
  const guided = guidedOnlySceneIds(tourOrSpace, sceneIds)
  return new Set(list.filter(id => exists.has(id) && !guided.has(id)))
}

/** Who sees a scene: everyone (the default), guided visits only, or explorers only. */
export type SceneAudience = 'both' | 'guided' | 'explore'

export function sceneAudience(tourOrSpace: any, sceneIds: string[], id: string): SceneAudience {
  if (guidedOnlySceneIds(tourOrSpace, sceneIds).has(id)) return 'guided'
  if (exploreOnlySceneIds(tourOrSpace, sceneIds).has(id)) return 'explore'
  return 'both'
}

/** viewer_options with one scene's audience changed (both lists kept apart). */
export function withSceneAudience(opts: ViewerOptions, id: string, audience: SceneAudience): ViewerOptions {
  const guided = new Set(opts.guided_only_scene_ids ?? [])
  const explore = new Set(opts.explore_only_scene_ids ?? [])
  guided.delete(id)
  explore.delete(id)
  if (audience === 'guided') guided.add(id)
  if (audience === 'explore') explore.add(id)
  const next: ViewerOptions = { ...opts, guided_only_scene_ids: [...guided], explore_only_scene_ids: [...explore] }
  // The tour can't open on a scene explorers don't see.
  if (audience === 'guided' && opts.start_scene_id === id) next.start_scene_id = null
  return next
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
