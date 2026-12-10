// Screens: pictures, videos and live maps fitted to 4 corners in a scene.
// See controller.ts for how they behave and geometry.ts for the fit.

import type { Hotspot } from '../../domain/hotspot/index'
import { orderCorners } from './geometry'
import { cleanScreen, parseFileLink, parseYouTube } from './sources'
import type { ScreenItem } from './controller'
import './screens.css'

export { attachScreens, type ScreenItem, type ScreensController, type ScreensOptions } from './controller'

/** A hotspot drawn as a screen: kind 'screen', or an older Media hotspot whose video was traced onto 4 corners. */
export function isScreenHotspot(h: Pick<Hotspot, 'kind' | 'type' | 'corners' | 'url'>): boolean {
  if (h.kind === 'screen') return true
  return (h.type === 'video' || h.type === 'youtube') && h.corners?.length === 4 && !!h.url
}

/**
 * The screen a hotspot shows, or null (bad corners, unknown source, hidden).
 * editing: a screen with nothing chosen yet still shows, as a placeholder.
 */
export function screenItemOf(h: Hotspot, editing = false): ScreenItem | null {
  if (!isScreenHotspot(h) || (h.hidden && !editing)) return null
  const corners = h.corners?.length === 4 ? orderCorners(h.corners) : null
  if (!corners) return null
  let config = h.kind === 'screen' ? cleanScreen(h.screen) : null
  if (!config && h.kind !== 'screen' && h.url) {
    // Older Media hotspots played silently on a loop where traced.
    const yt = parseYouTube(h.url)
    const file = parseFileLink(h.url, 'video')
    config = yt.ok ? { source: 'youtube', src: yt.src, play: 'auto', fit: 'cover', frame: 'none' }
      : file.ok ? { source: 'video', src: file.src, play: 'auto', fit: 'cover', frame: 'none' }
      : null
  }
  if (!config && !(editing && h.kind === 'screen')) return null
  return { id: h.id, title: (h.label || '').trim(), corners, config }
}

export function screenItems(list: Hotspot[] | undefined | null, editing = false): ScreenItem[] {
  const out: ScreenItem[] = []
  for (const h of list ?? []) {
    const s = screenItemOf(h, editing)
    if (s) out.push(s)
  }
  return out
}
