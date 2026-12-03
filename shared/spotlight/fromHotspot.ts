// Highlights drawn in the editor are ordinary `info` hotspots with
// content.kind 'object' | 'area' and an outline (`points`, radians). The
// viewer shows them through the spotlight effect, the same as the studio's
// spotlights: a label tag, a tap opens the outline and the panel, Ask about
// this, and Focus (dims the rest) when the owner chose it.

import type { Hotspot } from '~/domain/hotspot'
import type { SpotlightObject } from './types'
import { angularDistance, sphericalCentroid } from '~/shared/utils/viewerAdapters/landMarkers'

export function isHighlight(h: Pick<Hotspot, 'kind' | 'points'> | null | undefined): boolean {
  return !!h && (h.kind === 'object' || h.kind === 'area') && Array.isArray(h.points) && h.points.length >= 3
}

/** How far to zoom in so the outline fills the view (0 = wide, 100 = close). */
export function zoomForOutline(points: Array<{ yaw: number; pitch: number }>): number {
  const c = sphericalCentroid(points)
  const span = Math.max(...points.map(p => angularDistance(c, p))) * 2 * 180 / Math.PI
  if (span < 15) return 60
  if (span < 30) return 45
  if (span < 60) return 25
  return 5
}

export function highlightToSpotlight(h: Hotspot): SpotlightObject | null {
  if (!isHighlight(h)) return null
  const pts = h.points!
  const c = sphericalCentroid(pts)
  const facts = (h.facts ?? []).filter(f => f.label?.trim() && f.value?.trim()).map(f => `${f.label.trim()}: ${f.value.trim()}`)
  const text = (h.description ?? '').split(/\n+/).map(l => l.trim()).filter(Boolean)
  return {
    id: `hs-${h.id}`,
    label: (h.tag || '').trim() || (h.kind === 'area' ? 'Area' : 'Highlight'),
    yaw: h.view?.yaw ?? c.yaw,
    pitch: h.view?.pitch ?? c.pitch,
    zoom: h.view?.zoom ?? zoomForOutline(pts),
    polygon: pts.map(p => [p.yaw, p.pitch] as [number, number]),
    title: (h.label || '').trim() || 'Highlight',
    lines: [...text, ...facts],
    focus: h.display === 'focus',
    ...(h.ask === false ? { ask: false } : {}),
  }
}

// PSV's default field of view: 90° wide open (zoom 0) to 30° (zoom 100).
const MAX_FOV = 90, MIN_FOV = 30
/** A portrait phone's viewer: 360 × 640 css px. */
const PHONE_ASPECT = 360 / 640

/**
 * Wider than a portrait phone shows at the zoom it opens with: visitors on
 * phones have to drag to see all of it.
 */
export function widerThanPhone(h: Hotspot): boolean {
  if (!isHighlight(h)) return false
  const pts = h.points!
  const c = sphericalCentroid(pts)
  const rel = pts.map(p => Math.atan2(Math.sin(p.yaw - c.yaw), Math.cos(p.yaw - c.yaw)))
  const width = (Math.max(...rel) - Math.min(...rel)) * Math.cos(Math.min(Math.abs(c.pitch), 1.3))
  const zoom = h.view?.zoom ?? zoomForOutline(pts)
  const vFov = (MAX_FOV - (zoom / 100) * (MAX_FOV - MIN_FOV)) * Math.PI / 180
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * PHONE_ASPECT)
  return width > hFov * 0.9
}

/** A scene's highlights in the owner's order (then oldest first). */
export function orderedHighlights<T extends Pick<Hotspot, 'kind' | 'points' | 'order'>>(list: T[]): T[] {
  return list
    .map((h, i) => ({ h, i }))
    .filter(x => isHighlight(x.h))
    .sort((a, b) => (a.h.order ?? 1e6 + a.i) - (b.h.order ?? 1e6 + b.i))
    .map(x => x.h)
}

/**
 * Scene id -> its highlights as spotlight objects, in order. Hidden ones are
 * left out unless `withHidden` (the editor still shows them to the owner).
 */
export function highlightsByScene(byScene: Record<string, Hotspot[]>, withHidden = false): Record<string, SpotlightObject[]> {
  const out: Record<string, SpotlightObject[]> = {}
  for (const [id, list] of Object.entries(byScene)) {
    const objs = orderedHighlights(list ?? []).filter(h => withHidden || !h.hidden).map(highlightToSpotlight).filter((o): o is SpotlightObject => !!o)
    if (objs.length) out[id] = objs
  }
  return out
}
