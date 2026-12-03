// Copy a hotspot's look and paste it onto others, like "Copy style" in Canva.
//
// Only the look travels: icon, colours, sizes, outline. Never what a hotspot
// says or does (name, text, link, target room, traced outline, floor badge).
// An icon only pastes between hotspots of the same kind: a navigation style
// means nothing on an info pin, and land markers draw their own shapes.

import type { EditDraft } from './hotspotPayload'

/** The kind of hotspot, for deciding which style fields fit it. */
export type StyleFamily = 'nav' | 'pin' | `land:${string}`

export interface HotspotStyle {
  family: StyleFamily
  icon: string | null
  navColor?: string
  labelColor: string
  labelBold: boolean
  scale: number
  hoverScale: number
  strokeScale: number
  arrowWidth?: number
  cardStyle?: string
  cardColor?: string
  cardIconColor?: string
}

export function styleFamily(d: Pick<EditDraft, 'type' | 'kind'>): StyleFamily {
  if (d.kind) return `land:${d.kind}`
  return d.type === 'scene_link' ? 'nav' : 'pin'
}

export function copyStyle(d: EditDraft): HotspotStyle {
  const family = styleFamily(d)
  return {
    family,
    icon: d.icon || null,
    navColor: family === 'nav' ? (d.navColor || '') : undefined,
    labelColor: d.labelColor || '',
    labelBold: !!d.labelBold,
    scale: Number(d.scale) || 1,
    hoverScale: Number(d.hoverScale) || 1.3,
    strokeScale: Number(d.strokeScale) || 1,
    arrowWidth: d.kind === 'road' ? d.arrowWidth : undefined,
    cardStyle: family === 'pin' ? (d.cardStyle || '') : undefined,
    cardColor: family === 'pin' ? (d.cardColor || '') : undefined,
    cardIconColor: family === 'pin' ? (d.cardIconColor || '') : undefined,
  }
}

/** True when the style's icon (and colour, for navigation) fits this hotspot. */
export function sameFamily(style: HotspotStyle, d: Pick<EditDraft, 'type' | 'kind'>): boolean {
  return style.family === styleFamily(d)
}

/** The draft with the style applied. Content is never touched. */
export function pasteStyle(d: EditDraft, style: HotspotStyle): EditDraft {
  const next: EditDraft = {
    ...d,
    labelColor: style.labelColor,
    labelBold: style.labelBold,
    scale: style.scale,
    hoverScale: style.hoverScale,
    strokeScale: style.strokeScale,
  }
  if (sameFamily(style, d)) {
    next.icon = style.icon ?? ''
    if (style.family === 'nav') next.navColor = style.navColor ?? ''
    if (style.family === 'pin' && d.type === 'info') { next.cardStyle = style.cardStyle ?? ''; next.cardColor = style.cardColor ?? ''; next.cardIconColor = style.cardIconColor ?? '' }
    if (d.kind === 'road' && style.arrowWidth !== undefined) next.arrowWidth = style.arrowWidth
  }
  return next
}

/** "Green arrow, 120%": a short name for the copied style, for the paste button. */
export function describeStyle(style: HotspotStyle, labels: { icon?: string; color?: string } = {}): string {
  const parts = [labels.color, labels.icon].filter(Boolean)
  const size = Math.round(style.scale * 100)
  if (size !== 100) parts.push(`${size}%`)
  return parts.join(' ') || 'Copied style'
}

const STORAGE_KEY = 'vo-hotspot-style'

/** Kept in the browser so a style copied in one tour can be pasted in another. */
export function saveCopiedStyle(style: HotspotStyle): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(style)) } catch { /* private mode: this tab only */ }
}

export function loadCopiedStyle(): HotspotStyle | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw)
    if (!s || typeof s !== 'object' || typeof s.family !== 'string' || typeof s.scale !== 'number') return null
    return s as HotspotStyle
  } catch {
    return null
  }
}
