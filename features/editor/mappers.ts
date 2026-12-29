import type { Hotspot } from '~/domain/hotspot'
import { linkStyleOf } from '~/shared/utils/doorPortal'

export type EditorHotspot = Hotspot & {
  description?: string
  _pending?: true
}

export function mapDbHotspot(h: any): EditorHotspot {
  return {
    id: String(h?.id ?? ''),
    yaw: Number(h?.yaw ?? 0),
    pitch: Number(h?.pitch ?? 0),
    type: (h?.type ?? 'info') as Hotspot['type'],
    label: h?.label ?? undefined,
    url: h?.content?.url ?? undefined,
    targetSceneId: h?.target_scene_id ?? undefined,
    description: h?.content?.text ?? undefined,
    icon: h?.content?.icon ?? undefined,
    labelColor: h?.content?.label_color ?? undefined,
    labelBold: h?.content?.label_bold ?? undefined,
    navColor: h?.content?.nav_color ?? undefined,
    floorLabel: h?.content?.floor_label ?? undefined,
    scale: h?.content?.scale ?? undefined,
    hoverScale: h?.content?.hoverScale ?? undefined,
    strokeScale: h?.content?.strokeScale ?? undefined,
    corners: h?.content?.corners ?? undefined,
    imageUrl: h?.content?.image_url ?? undefined,
    kind: h?.content?.kind ?? undefined,
    screen: h?.content?.kind === 'screen' && h?.content?.screen ? h.content.screen : undefined,
    points: h?.content?.points ?? undefined,
    plotStatus: h?.content?.plot_status ?? undefined,
    plotPrice: h?.content?.plot_price ?? undefined,
    plotSize: h?.content?.plot_size ?? undefined,
    arrowWidth: h?.content?.arrow_width ?? undefined,
    linkStyle: linkStyleOf(h?.content?.link_style),
    versions: h?.content?.versions ?? undefined,
    cardStyle: h?.content?.card_style ?? undefined,
    cardColor: h?.content?.card_color ?? undefined,
    cardIconColor: h?.content?.card_icon_color ?? undefined,
    videoUrl: h?.content?.video_url ?? undefined,
    display: h?.content?.display ?? undefined,
    tag: h?.content?.tag ?? undefined,
    ask: h?.content?.ask ?? undefined,
    view: h?.content?.view ?? undefined,
    facts: Array.isArray(h?.content?.facts) ? h?.content?.facts : undefined,
    order: Number.isInteger(h?.content?.order) ? h.content.order : undefined,
    hidden: h?.content?.hidden === true ? true : undefined,
  }
}

export function mapDbHotspots(input: any[]): EditorHotspot[] {
  if (!Array.isArray(input)) return []
  return input.map(mapDbHotspot).filter((h) => h.id)
}
