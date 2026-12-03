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

/** Scene id -> its highlights as spotlight objects. */
export function highlightsByScene(byScene: Record<string, Hotspot[]>): Record<string, SpotlightObject[]> {
  const out: Record<string, SpotlightObject[]> = {}
  for (const [id, list] of Object.entries(byScene)) {
    const objs = (list ?? []).map(highlightToSpotlight).filter((o): o is SpotlightObject => !!o)
    if (objs.length) out[id] = objs
  }
  return out
}
