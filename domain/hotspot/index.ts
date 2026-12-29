export type LandKind = 'plot' | 'beacon' | 'road' | 'zone'
/** Highlights: an outlined object or area that opens as a spotlight. */
export type HighlightKind = 'object' | 'area'
export type HighlightDisplay = 'tag' | 'outline' | 'focus'
export interface HighlightFact { label: string; value: string }
export type PlotStatus = 'available' | 'reserved' | 'sold'
export type SphericalPoint = { yaw: number; pitch: number }

/** A screen: a picture, video or live map fitted to 4 corners in the room. */
export type ScreenKind = 'screen'
export type ScreenSource = 'image' | 'video' | 'youtube' | 'vimeo' | 'maps'
export interface ScreenConfig {
  source: ScreenSource
  /** Normalised link (shared/screens/sources.ts): the upload, the video page or the map's embed address. */
  src: string
  /** Pictures and video files: fill the screen (crop) or show all of it. */
  fit?: 'cover' | 'contain'
  /** none: flush on the surface; bezel: a TV's black edge; mat: a framed poster. */
  frame?: 'none' | 'bezel' | 'mat'
  /** Videos: start when tapped, or play silently on a loop while in view. */
  play?: 'tap' | 'auto'
}

export interface Hotspot {
  id: string
  yaw: number
  pitch: number
  type: 'info' | 'url' | 'scene_link' | 'video' | 'youtube'
  label?: string
  url?: string
  targetSceneId?: string
  description?: string
  icon?: string | null
  /** scene_link only: NAV_COLORS key (shared/utils/navGlyphs.ts); missing = red. */
  navColor?: string
  /** scene_link only: floor badge on lift/stairs/escalator styles ("G", "1", "LG"). */
  floorLabel?: string
  labelColor?: string
  labelBold?: boolean
  scale?: number
  hoverScale?: number
  strokeScale?: number
  corners?: Array<{ yaw: number; pitch: number }>
  imageUrl?: string
  // Land listings — stored on `info` hotspots under content.kind
  kind?: LandKind | HighlightKind | ScreenKind
  /** kind 'screen' only: what plays on it (corners hold its 4 corners). */
  screen?: ScreenConfig
  points?: SphericalPoint[]
  // Highlights only (content.display / tag / ask / view / facts)
  display?: HighlightDisplay
  tag?: string
  ask?: boolean
  view?: { yaw: number; pitch: number; zoom: number }
  facts?: HighlightFact[]
  /** Place in the scene's highlight list (guided-visit order). */
  order?: number
  /** Kept in the editor, not shown to visitors. */
  hidden?: boolean
  plotStatus?: PlotStatus
  plotPrice?: string
  plotSize?: string
  /** Road arrows: width multiplier for the ground-painted arrow. */
  arrowWidth?: number
  /** scene_link only: 'interior' draws a "See interior" badge on the object instead of a floor chevron. */
  /** scene_link: 'interior' badge (car), 'door' portal (traced doorway, shared/utils/doorPortal.ts). */
  /** 'versions': the target is this same spot in another version, e.g. at night (shared/utils/sceneVersions.ts). */
  linkStyle?: 'interior' | 'door' | 'versions'
  /** linkStyle 'versions': the names of this scene and the target, e.g. ['Day', 'Night']. */
  versions?: [string, string]
  /** info only: one of the animated card looks (shared/utils/viewerAdapters/cardStyles.ts); missing = the standard pin. */
  cardStyle?: string
  /** info only, with cardStyle: the accent (NAV_COLORS key); missing = blue. */
  cardColor?: string
  /** Card looks: the icon's colour ('white', 'dark' or #rrggbb). */
  cardIconColor?: string
  /** info only: a YouTube link, played full screen from the card. */
  videoUrl?: string
  /** Editor only: the card look being edited is drawn open, so its look shows at once. */
  previewOpen?: boolean
}

export interface HotspotCreatePayload {
  yaw: number
  pitch: number
  type: Hotspot['type']
  label?: string
  url?: string
  targetSceneId?: string
}
