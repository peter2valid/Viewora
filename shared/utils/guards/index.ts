import type { TourScene } from '~/domain/scene'
import type { Space } from '~/domain/space'
import type { Hotspot } from '~/domain/hotspot'
import { IMAGE_LIMITS } from '~/shared/constants'
import { linkStyleOf } from '~/shared/utils/doorPortal'

export function isTourScene(val: unknown): val is TourScene {
  return (
    typeof val === 'object' &&
    val !== null &&
    typeof (val as any).id === 'string' &&
    typeof (val as any).imageUrl === 'string' &&
    Array.isArray((val as any).hotspots)
  )
}

export function isValidHotspot(val: unknown): val is Hotspot {
  return (
    typeof val === 'object' &&
    val !== null &&
    typeof (val as any).id === 'string' &&
    typeof (val as any).yaw === 'number' &&
    typeof (val as any).pitch === 'number'
  )
}

export function isPublishedSpace(space: Space): boolean {
  return space.is_published && !!space.slug
}

export function hasMedia(space: Space & { property_media?: unknown[] }): boolean {
  return Array.isArray(space.property_media) && space.property_media.length > 0
}

/** Returns true when an image file is within the allowed dimensions and format. */
export function isValidImageFile(file: File): { valid: boolean; reason?: string } {
  if (!IMAGE_LIMITS.PREFERRED_FORMATS.includes(file.type as any)) {
    return { valid: false, reason: `Unsupported format: ${file.type}` }
  }
  if (file.size > IMAGE_LIMITS.MAX_FILE_SIZE_BYTES) {
    return { valid: false, reason: `File exceeds ${IMAGE_LIMITS.MAX_FILE_SIZE_BYTES / 1_048_576} MB limit` }
  }
  return { valid: true }
}

/** Checks image element dimensions against the enforced max. */
export function isWithinDimensionLimits(width: number, height: number): boolean {
  return width <= IMAGE_LIMITS.MAX_WIDTH_PX && height <= IMAGE_LIMITS.MAX_HEIGHT_PX
}

/** Normalises a raw DB hotspot (snake_case) to the domain Hotspot shape. */
function normalizeHotspot(h: any): Hotspot {
  return {
    id: h.id,
    yaw: h.yaw,
    pitch: h.pitch,
    type: h.type,
    label: h.label ?? undefined,
    // DB stores URL in content.url; domain type uses top-level url
    url: h.url ?? h.content?.url ?? undefined,
    // DB uses snake_case; domain uses camelCase
    targetSceneId: h.targetSceneId ?? h.target_scene_id ?? undefined,
    // DB stores description in content.text
    description: h.description ?? h.content?.text ?? undefined,
    icon: h.icon ?? h.content?.icon ?? undefined,
    scale: h.scale ?? h.content?.scale ?? undefined,
    hoverScale: h.hoverScale ?? h.content?.hoverScale ?? undefined,
    strokeScale: h.strokeScale ?? h.content?.strokeScale ?? undefined,
    corners: h.corners ?? h.content?.corners ?? undefined,
    imageUrl: h.imageUrl ?? h.content?.image_url ?? undefined,
    // Previously dropped here, so label colour/weight set in the editor never
    // reached the public viewer.
    labelColor: h.labelColor ?? h.content?.label_color ?? undefined,
    labelBold: h.labelBold ?? h.content?.label_bold ?? undefined,
    navColor: h.navColor ?? h.content?.nav_color ?? undefined,
    floorLabel: h.floorLabel ?? h.content?.floor_label ?? undefined,
    cardStyle: h.cardStyle ?? h.content?.card_style ?? undefined,
    cardColor: h.cardColor ?? h.content?.card_color ?? undefined,
    cardIconColor: h.cardIconColor ?? h.content?.card_icon_color ?? undefined,
    videoUrl: h.videoUrl ?? h.content?.video_url ?? undefined,
    kind: h.kind ?? h.content?.kind ?? undefined,
    screen: h.screen ?? ((h.kind ?? h.content?.kind) === 'screen' ? h.content?.screen : undefined) ?? undefined,
    points: h.points ?? h.content?.points ?? undefined,
    plotStatus: h.plotStatus ?? h.content?.plot_status ?? undefined,
    plotPrice: h.plotPrice ?? h.content?.plot_price ?? undefined,
    plotSize: h.plotSize ?? h.content?.plot_size ?? undefined,
    arrowWidth: h.arrowWidth ?? h.content?.arrow_width ?? undefined,
    linkStyle: linkStyleOf(h.linkStyle ?? h.content?.link_style),
    versions: h.versions ?? h.content?.versions ?? undefined,
    display: h.content?.display ?? undefined,
    tag: h.content?.tag ?? undefined,
    ask: h.content?.ask ?? undefined,
    view: h.content?.view ?? undefined,
    facts: Array.isArray(h.content?.facts) ? h.content?.facts : undefined,
    order: Number.isInteger(h.content?.order) ? h.content.order : undefined,
    hidden: h.content?.hidden === true ? true : undefined,
  }
}

/** Safe array filter + normalise: removes invalid entries and maps DB shape to domain shape. */
export function safeHotspots(raw: unknown[]): Hotspot[] {
  return raw.filter(isValidHotspot).map(normalizeHotspot)
}
