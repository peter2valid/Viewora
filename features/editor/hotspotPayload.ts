// Pure hotspot ⇄ API payload helpers, shared by the hotspot editor and the
// "sync hotspots placed before the upload finished" path in useEditorUpload.
// Keeping one builder means a hotspot placed during an upload is saved with
// the same fields (icon, colours, land data…) as one placed afterwards.

import { versionNames } from '~/shared/utils/sceneVersions'
import type { EditorHotspot } from '~/features/editor/mappers'
import { isFloorChangeIcon } from '~/shared/utils/hotspotIcons'
import { cleanFloorLabel } from '~/shared/utils/navGlyphs'
import { isCardStyle } from '~/shared/utils/viewerAdapters/cardStyles'
import { youtubeId } from '~/shared/utils/viewerAdapters/mediaLightbox'
import type { HighlightDisplay, HighlightFact, HighlightKind, LandKind, PlotStatus, ScreenConfig, ScreenKind, SphericalPoint } from '~/domain/hotspot'
import { cleanScreen } from '~/shared/screens/sources'

export type HotspotType = 'info' | 'scene_link' | 'url' | 'video' | 'youtube'

export type EditDraft = {
  label: string
  description: string
  url: string
  targetSceneId: string
  type: HotspotType
  icon: string | null
  /** scene_link colour (NAV_COLORS key); '' = default red. */
  navColor?: string
  /** Floor badge on lift/stairs/escalator styles; '' = none. */
  floorLabel?: string
  labelColor: string
  labelBold: boolean
  scale: number
  hoverScale: number
  strokeScale: number
  corners?: Array<{ yaw: number; pitch: number }>
  imageUrl?: string
  kind?: LandKind | HighlightKind | ScreenKind
  /** kind 'screen': what plays on it (corners: where). */
  screen?: ScreenConfig
  points?: SphericalPoint[]
  plotStatus?: PlotStatus
  plotPrice?: string
  plotSize?: string
  arrowWidth?: number
  linkStyle?: 'interior' | 'door' | 'versions'
  /** linkStyle 'versions': names of this scene and the target. */
  versions?: [string, string]
  /** info only: animated card look; '' = the standard pin. */
  cardStyle?: string
  /** info only: the card's accent (NAV_COLORS key); '' = blue. */
  cardColor?: string
  cardIconColor?: string
  /** info only: a YouTube link; '' = none. */
  videoUrl?: string
  // Highlights (kind object / area) only
  display?: HighlightDisplay
  tag?: string
  ask?: boolean
  facts?: HighlightFact[]
  view?: { yaw: number; pitch: number; zoom: number }
  order?: number
  hidden?: boolean
}

// Must match the backend limits in routes/hotspots.ts — longer values were
// accepted by the inputs and then rejected by the API with a generic error.
export const HOTSPOT_LABEL_MAX = 60
export const HOTSPOT_TEXT_MAX = 500

export const LAND_DEFAULT_LABEL: Record<LandKind | HighlightKind | ScreenKind, string> = {
  screen: 'Screen',
  object: 'Highlight',
  area: 'Area',
  plot: 'Plot',
  beacon: 'Beacon',
  road: 'Access road',
  zone: 'Phase 1',
}

export function emptyDraft(type: HotspotType = 'info'): EditDraft {
  return { label: '', description: '', url: '', targetSceneId: '', type, icon: '', labelColor: '', labelBold: false, scale: 1, hoverScale: 1.3, strokeScale: 1, imageUrl: '' }
}

export function draftFromHotspot(h: EditorHotspot, targetSceneId = h.targetSceneId || ''): EditDraft {
  return {
    label: h.label || '',
    description: h.description || '',
    url: h.url || '',
    targetSceneId,
    type: (h.type as HotspotType) || 'info',
    icon: h.icon || '',
    navColor: h.navColor || '',
    floorLabel: h.floorLabel || '',
    labelColor: h.labelColor || '',
    labelBold: h.labelBold ?? false,
    scale: h.scale || 1,
    hoverScale: h.hoverScale || 1.3,
    strokeScale: h.strokeScale || 1,
    corners: h.corners,
    imageUrl: h.imageUrl || '',
    kind: h.kind,
    screen: h.screen ? { ...h.screen } : undefined,
    points: h.points,
    plotStatus: h.plotStatus,
    plotPrice: h.plotPrice || '',
    plotSize: h.plotSize || '',
    arrowWidth: h.arrowWidth,
    linkStyle: h.linkStyle,
    versions: h.versions,
    cardStyle: h.cardStyle || '',
    cardColor: h.cardColor || '',
    cardIconColor: h.cardIconColor || '',
    videoUrl: h.videoUrl || '',
    display: h.display ?? 'tag',
    tag: h.tag ?? '',
    ask: h.ask ?? true,
    facts: h.facts ?? [],
    view: h.view,
    order: h.order,
    hidden: h.hidden,
  }
}

export function defaultLabel(d: Pick<EditDraft, 'kind' | 'type'> & { linkStyle?: 'interior' | 'door' | 'versions' }): string {
  if (d.kind) return LAND_DEFAULT_LABEL[d.kind]
  if (d.type === 'scene_link') return d.linkStyle === 'interior' ? 'See interior' : d.linkStyle === 'versions' ? 'Two versions' : 'Go to next room'
  return 'Info hotspot'
}

export function buildContent(d: EditDraft): Record<string, any> {
  const content: Record<string, any> = {}
  if (d.type === 'info' && d.kind !== 'screen') content.text = d.description.trim().slice(0, HOTSPOT_TEXT_MAX)
  else if (d.type === 'url') { content.url = d.url.trim(); content.button_label = 'Open link' }
  else if (d.type === 'video' || d.type === 'youtube') content.url = d.url.trim()

  if (d.kind) {
    content.kind = d.kind
    if (d.kind === 'road' && d.url.trim()) content.url = d.url.trim()
    if (d.kind === 'road' && d.points && d.points.length >= 2) {
      content.points = d.points
      content.arrow_width = Math.round((d.arrowWidth ?? 1) * 100) / 100
    }
    if (d.kind === 'zone') content.points = d.points
    if (d.kind === 'screen') {
      // Only a source the viewer can show is saved (the API checks the same).
      const sc = cleanScreen(d.screen)
      if (sc) content.screen = { source: sc.source, src: sc.src, fit: sc.fit, frame: sc.frame, play: sc.source === 'image' || sc.source === 'maps' ? undefined : sc.play }
    }
    if (d.kind === 'object' || d.kind === 'area') {
      content.points = d.points
      content.display = d.display || 'tag'
      content.tag = d.tag?.trim().slice(0, 30) || undefined
      content.ask = d.ask === false ? false : undefined
      const facts = (d.facts ?? []).map(f => ({ label: f.label.trim().slice(0, 40), value: f.value.trim().slice(0, 60) })).filter(f => f.label && f.value).slice(0, 8)
      content.facts = facts.length ? facts : undefined
      content.view = d.view ? { yaw: d.view.yaw, pitch: d.view.pitch, zoom: Math.max(0, Math.min(100, Math.round(d.view.zoom))) } : undefined
      content.order = Number.isInteger(d.order) && d.order! >= 0 ? Math.min(999, d.order!) : undefined
      content.hidden = d.hidden ? true : undefined
    }
    if (d.kind === 'plot') {
      content.points = d.points
      content.plot_status = d.plotStatus || 'available'
      content.plot_price = d.plotPrice?.trim() || undefined
      content.plot_size = d.plotSize?.trim() || undefined
    }
  }

  // Door portal: where visitors arrive facing in the next room (absent = worked out from the tour).
  // Two versions: the view that faces, in the other photo, what the link sits on in this one.
  if (d.type === 'scene_link' && d.view && ((d.linkStyle === 'door' && d.corners?.length === 4) || d.linkStyle === 'versions')) {
    content.view = { yaw: d.view.yaw, pitch: d.view.pitch, zoom: Math.max(0, Math.min(100, Math.round(d.view.zoom))) }
  }

  return {
    ...content,
    icon: d.icon || undefined,
    label_color: d.labelColor || undefined,
    label_bold: d.labelBold || undefined,
    nav_color: d.type === 'scene_link' && d.navColor ? d.navColor : undefined,
    floor_label: d.type === 'scene_link' && isFloorChangeIcon(d.icon) ? cleanFloorLabel(d.floorLabel) || undefined : undefined,
    scale: Number(d.scale || 1),
    hoverScale: Number(d.hoverScale || 1.3),
    strokeScale: Number(d.strokeScale || 1),
    corners: d.corners?.length === 4 ? d.corners : undefined,
    image_url: d.imageUrl || undefined,
    link_style: d.type === 'scene_link' && (d.linkStyle === 'interior' || d.linkStyle === 'versions') ? d.linkStyle
      // A door needs its traced doorway (the API checks the same); without one it saves as a plain link.
      : d.type === 'scene_link' && d.linkStyle === 'door' && d.corners?.length === 4 ? 'door' : undefined,
    versions: d.type === 'scene_link' && d.linkStyle === 'versions' ? versionNames(d.versions) ?? undefined : undefined,
    card_style: d.type === 'info' && !d.kind && isCardStyle(d.cardStyle) ? d.cardStyle : undefined,
    card_color: d.type === 'info' && !d.kind && isCardStyle(d.cardStyle) && d.cardColor ? d.cardColor : undefined,
    card_icon_color: d.type === 'info' && !d.kind && isCardStyle(d.cardStyle) && d.cardIconColor ? d.cardIconColor : undefined,
    video_url: d.type === 'info' && !d.kind && youtubeId(d.videoUrl?.trim()) ? d.videoUrl!.trim() : undefined,
  }
}

export function buildHotspotPayload(d: EditDraft, pos: { yaw: number; pitch: number }) {
  const payload: any = {
    type: d.type,
    yaw: pos.yaw,
    pitch: pos.pitch,
    label: d.label.trim().slice(0, HOTSPOT_LABEL_MAX) || defaultLabel(d),
    content: buildContent(d),
  }
  if (d.type === 'scene_link') payload.target_scene_id = d.targetSceneId
  return payload
}

/** Full create payload for an editor hotspot (used for pending-upload sync). */
export function hotspotToPayload(h: EditorHotspot) {
  return buildHotspotPayload(draftFromHotspot(h), { yaw: h.yaw, pitch: h.pitch })
}
