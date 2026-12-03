import { DEFAULT_NAV_COLOR, FLOOR_CHANGE_GLYPHS, navPreview, type FloorGlyph, type NavSymbol } from './navGlyphs'

export interface HotspotIconDef {
  key: string
  label: string
  group: 'info' | 'video' | 'camera' | 'star' | 'marzipano' | 'nav'
  url: string
  /** Kept so saved hotspots still resolve, but no longer offered in the pickers. */
  legacy?: boolean
}

/**
 * Navigation styles: icon key (saved in content.icon), picker label, glyph.
 * Keys never change once shipped. nav-floor-pin is drawn as the beacon.
 */
const NAV_STYLES: Array<[key: string, label: string, glyph: FloorGlyph]> = [
  ['nav-floor-pin', 'Beacon', 'beacon'],
  ['nav-floor-ring', 'Ring', 'ring'],
  ['nav-floor-marker', 'Pin', 'pin'],
  ['nav-floor-door', 'Door', 'door'],
  ['nav-floor-exit', 'Outside', 'exit'],
  ['nav-floor-up', 'Arrow up', 'up'],
  ['nav-floor-down', 'Arrow down', 'down'],
  ['nav-floor-stairs-up', 'Stairs up', 'stairs-up'],
  ['nav-floor-stairs-down', 'Stairs down', 'stairs-down'],
  ['nav-floor-escalator-up', 'Escalator up', 'escalator-up'],
  ['nav-floor-escalator-down', 'Escalator down', 'escalator-down'],
  ['nav-floor-lift', 'Lift', 'lift'],
  ...([
    ['sofa', 'Living room'], ['kitchen', 'Kitchen'], ['bed', 'Bedroom'], ['bath', 'Bathroom'],
    ['dining', 'Dining'], ['balcony', 'Balcony'], ['garden', 'Garden'], ['car', 'Garage'],
    ['reception', 'Reception'], ['bar', 'Bar'], ['pool', 'Pool'], ['spa', 'Spa'], ['gym', 'Gym'],
    ['meeting', 'Meeting room'], ['parking', 'Parking'],
    ['info', 'Information'], ['emergency', 'Emergency'], ['pharmacy', 'Pharmacy'], ['lab', 'Lab'],
    ['xray', 'X-ray'], ['maternity', 'Maternity'], ['toilets', 'Toilets'], ['money', 'Cashier / ATM'],
    ['production', 'Production'], ['stores', 'Stores'], ['loading', 'Loading bay'],
    ['control', 'Control room'], ['ppe', 'PPE zone'], ['office', 'Offices'], ['cafe', 'Café / canteen'],
    ['shops', 'Shops'], ['supermarket', 'Supermarket'], ['library', 'Library'],
  ] as Array<[NavSymbol, string]>).map(([sym, label]): [string, string, FloorGlyph] => [`nav-sign-${sym}`, label, `sign-${sym}`]),
]

function navStyleDefs(): HotspotIconDef[] {
  return NAV_STYLES.map(([key, label, glyph]) => ({ key, label, group: 'nav' as const, url: navPreview(glyph, DEFAULT_NAV_COLOR) }))
}

export const HOTSPOT_ICON_DEFS: HotspotIconDef[] = [
  // ── Info ──────────────────────────────────────────────────
  { key: 'info-outline',       label: 'Info Outline',    group: 'info',   url: '/hotspot-icons/info-outline.png' },
  { key: 'info-solid',         label: 'Info Solid',      group: 'info',   url: '/hotspot-icons/info-solid.png' },
  { key: 'info-bubble-outline',label: 'Info Bubble',     group: 'info',   url: '/hotspot-icons/info-bubble-outline.png' },
  { key: 'info-3d-light',      label: 'Info 3D Light',   group: 'info',   url: '/hotspot-icons/info-3d-light.png' },
  { key: 'info-3d-grey',       label: 'Info 3D Grey',    group: 'info',   url: '/hotspot-icons/info-3d-grey.png' },
  { key: 'info-bubble-3d',     label: 'Bubble 3D',       group: 'info',   url: '/hotspot-icons/info-bubble-3d.png' },

  // ── Video ─────────────────────────────────────────────────
  { key: 'video-solid',        label: 'Video Solid',     group: 'video',  url: '/hotspot-icons/video-solid.png' },
  { key: 'video-outline',      label: 'Video Outline',   group: 'video',  url: '/hotspot-icons/video-outline.png' },
  { key: 'video-3d-grey',      label: 'Video 3D Grey',   group: 'video',  url: '/hotspot-icons/video-3d-grey.png' },
  { key: 'video-3d-light',     label: 'Video 3D Light',  group: 'video',  url: '/hotspot-icons/video-3d-light.png' },

  // ── Camera ────────────────────────────────────────────────
  { key: 'camera-solid',       label: 'Camera Solid',    group: 'camera', url: '/hotspot-icons/camera-solid.png' },
  { key: 'camera-outline',     label: 'Camera Outline',  group: 'camera', url: '/hotspot-icons/camera-outline.png' },
  { key: 'camera-3d-grey',     label: 'Camera 3D Grey',  group: 'camera', url: '/hotspot-icons/camera-3d-grey.png' },
  { key: 'camera-3d-light',    label: 'Camera 3D Light', group: 'camera', url: '/hotspot-icons/camera-3d-light.png' },

  // ── Stars ─────────────────────────────────────────────────
  { key: 'star-red',           label: 'Star Red',        group: 'star',   url: '/hotspot-icons/star-red.png' },
  { key: 'star-yellow',        label: 'Star Yellow',     group: 'star',   url: '/hotspot-icons/star-yellow.png' },
  { key: 'star-blue',          label: 'Star Blue',       group: 'star',   url: '/hotspot-icons/star-blue.png' },
  { key: 'star-green',         label: 'Star Green',      group: 'star',   url: '/hotspot-icons/star-green.png' },

  // Marzipano demo icons (Apache-2.0, Google; see public/hotspot-icons/marzipano/NOTICE.txt)
  { key: 'mz-ring',            label: 'Ring',            group: 'marzipano', url: '/hotspot-icons/marzipano/ring.png' },
  { key: 'mz-ring-shadow',     label: 'Ring (shadow)',   group: 'marzipano', url: '/hotspot-icons/marzipano/ring-shadow.png' },
  { key: 'mz-camera',          label: 'Camera',          group: 'marzipano', url: '/hotspot-icons/marzipano/camera.png' },
  { key: 'mz-person',          label: 'Person',          group: 'marzipano', url: '/hotspot-icons/marzipano/person.png' },
  { key: 'mz-info',            label: 'Info (white)',    group: 'marzipano', url: '/hotspot-icons/marzipano/info.png' },
  { key: 'mz-info-dark',       label: 'Info (dark)',     group: 'marzipano', url: '/hotspot-icons/marzipano/info-dark.png' },

  // ── Navigation (scene links) ──────────────────────────────
  // Generated from NAV_STYLES below; drawn by floorCursor.ts from navGlyphs.ts.
  ...navStyleDefs(),
  // Older nav icons: drawn as the beacon since floor navigation became the default.
  { key: 'nav-up',             label: 'Arrow (White)',   group: 'nav',    url: '/hotspot-icons/nav-floor-white.svg', legacy: true },
  { key: 'nav-up-white',       label: 'Arrow (Black)',   group: 'nav',    url: '/hotspot-icons/nav-floor-black.svg', legacy: true },
  { key: 'nav-sphere',         label: 'Sphere',          group: 'nav',    url: '/hotspot-icons/nav-sphere.png', legacy: true },
  { key: 'nav-portal',         label: 'Portal',          group: 'nav',    url: '/hotspot-icons/nav-portal.svg', legacy: true },
]

/** Icons offered in the pickers. */
export const PICKER_ICON_DEFS = HOTSPOT_ICON_DEFS.filter(d => !d.legacy)

export const FLOOR_PIN_ICON = 'nav-floor-pin'
export const FLOOR_UP_ICON = 'nav-floor-up'
export const FLOOR_DOWN_ICON = 'nav-floor-down'
export const FLOOR_DOOR_ICON = 'nav-floor-door'

export type { FloorGlyph }

/** Icon key → what the public viewer draws. */
const FLOOR_ICON_GLYPH: Record<string, FloorGlyph> = Object.fromEntries(NAV_STYLES.map(([key, , glyph]) => [key, glyph]))

/**
 * Navigation styles grouped by place, for the pickers. A style can sit in
 * several sets (a bed is a bedroom, a hotel room and a ward). Labels in the
 * set lists are what the place calls it; the style keeps one saved key.
 */
export interface NavSet { key: string; label: string; icons: Array<{ key: string; label: string }> }
const s = (key: string, label?: string) => ({ key, label: label ?? NAV_STYLES.find(n => n[0] === key)![1] })
export const NAV_SETS: NavSet[] = [
  { key: 'move', label: 'Walk', icons: [s('nav-floor-pin'), s('nav-floor-ring'), s('nav-floor-marker'), s('nav-floor-door'), s('nav-floor-exit')] },
  { key: 'floors', label: 'Floors', icons: [
    s('nav-floor-lift'), s('nav-floor-stairs-up'), s('nav-floor-stairs-down'), s('nav-floor-escalator-up'),
    s('nav-floor-escalator-down'), s('nav-floor-up'), s('nav-floor-down')] },
  { key: 'home', label: 'Home', icons: [
    s('nav-sign-sofa'), s('nav-sign-kitchen'), s('nav-sign-bed'), s('nav-sign-bath'), s('nav-sign-dining'),
    s('nav-sign-balcony'), s('nav-sign-garden'), s('nav-sign-car')] },
  { key: 'hotel', label: 'Hotel', icons: [
    s('nav-sign-reception'), s('nav-sign-bed', 'Rooms'), s('nav-sign-dining', 'Restaurant'), s('nav-sign-bar'),
    s('nav-sign-pool'), s('nav-sign-spa'), s('nav-sign-gym'), s('nav-sign-meeting', 'Conference'), s('nav-sign-parking')] },
  { key: 'health', label: 'Hospital', icons: [
    s('nav-sign-info', 'Reception'), s('nav-sign-emergency'), s('nav-sign-bed', 'Wards'), s('nav-sign-pharmacy'),
    s('nav-sign-lab'), s('nav-sign-xray'), s('nav-sign-maternity'), s('nav-sign-money', 'Cashier'), s('nav-sign-toilets')] },
  { key: 'industry', label: 'Industrial', icons: [
    s('nav-sign-info', 'Gatehouse'), s('nav-sign-production'), s('nav-sign-stores'), s('nav-sign-loading'),
    s('nav-sign-control'), s('nav-sign-ppe'), s('nav-sign-office'), s('nav-sign-cafe', 'Canteen')] },
  { key: 'public', label: 'Mall & office', icons: [
    s('nav-sign-shops'), s('nav-sign-supermarket'), s('nav-sign-dining', 'Food court'), s('nav-sign-cafe', 'Café'),
    s('nav-sign-money', 'ATM'), s('nav-sign-toilets'), s('nav-sign-parking'), s('nav-sign-info'),
    s('nav-sign-office'), s('nav-sign-meeting'), s('nav-sign-library')] },
]

/** The set a saved icon is first found in (opens the picker on the right tab). */
export function navSetOf(icon: string | null | undefined): string {
  const k = navPickerIcon(icon)
  return NAV_SETS.find(set => set.icons.some(i => i.key === k))?.key ?? 'move'
}

/** The style can carry a floor badge (lifts, stairs, escalators, arrows). */
export function isFloorChangeIcon(icon: string | null | undefined): boolean {
  return FLOOR_CHANGE_GLYPHS.has(floorGlyph(icon))
}

export function isFloorIcon(icon: string | null | undefined): boolean {
  return !!icon && icon in FLOOR_ICON_GLYPH
}

/** Older and missing nav icons get the beacon. */
export function floorGlyph(icon: string | null | undefined): FloorGlyph {
  return (icon && FLOOR_ICON_GLYPH[icon]) || 'beacon'
}

/** The picker entry a navigation hotspot shows as selected. */
export function navPickerIcon(icon: string | null | undefined): string {
  return isFloorIcon(icon) ? icon! : FLOOR_PIN_ICON
}

/** Preview of a navigation hotspot's icon in its colour (pickers, hotspot list). */
export function navIconPreview(icon: string | null | undefined, color: string | null | undefined): string {
  return navPreview(floorGlyph(icon), color)
}

export const HOTSPOT_ICONS_BY_KEY: Record<string, string> = Object.fromEntries(
  HOTSPOT_ICON_DEFS.map((d) => [d.key, d.url])
)

export const TYPE_DEFAULT_ICON: Record<string, string> = {
  info:       'info-3d-light',
  scene_link: FLOOR_PIN_ICON,
  url:        'info-3d-light',
  video:      'video-3d-light',
  youtube:    'video-3d-light',
}

export const ICON_GROUPS: Array<{ label: string; key: HotspotIconDef['group'] }> = [
  { label: 'Info',       key: 'info' },
  { label: 'Video',      key: 'video' },
  { label: 'Camera',     key: 'camera' },
  { label: 'Stars',      key: 'star' },
  { label: 'Marzipano',  key: 'marzipano' },
  { label: 'Navigation', key: 'nav' },
]
