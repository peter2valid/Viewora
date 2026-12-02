// Viewer options the owner sets in the editor's Tour Settings
// (property_360_settings.viewer_options; backend migration-viewer-options.sql).

export type DockStart = 'open' | 'closed'

export interface ViewerOptions {
  /** The scene dock when a visitor opens the tour. Absent: the page's own default. */
  dock?: DockStart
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
