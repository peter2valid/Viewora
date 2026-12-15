// Street View-style floor navigation for the public viewer.
//
//   - Every navigation hotspot (scene link) is drawn as a disc lying flat on
//     the floor, with an upright location pin (or an up/down arrow or a door
//     for the "Floor Up"/"Floor Down"/"Door" icons) standing on it so it can be spotted from
//     afar; its usual DOM chevron is hidden. The editor draws the same disc and
//     pin (floorDiscMarker/floorPinMarker, used by psvAdapter.addHotspot). Tapping or clicking
//     the disc or pin walks there. All devices. (With ?floorcursor=0 only
//     hotspots with a floor icon, and no cursor; see PsvViewer.vue.)
//   - On mouse devices a cursor disc lies on the floor under the mouse. It picks the hotspot
//     nearest to that floor spot, turns its arrow toward it, outlines it and
//     shows its room name; a click walks there. With no hotspot in that
//     direction it's a plain ring and a click does nothing.
//
// There's no depth data, so the floor is assumed flat with the camera one
// unit above it: a point at pitch p (below the horizon) is 1/tan(−p) away.
// The cursor only shows below the horizon. A hotspot's pin tip stands exactly
// where it was placed. Placed low enough to be on the floor (below
// SPOT_MAX_PITCH) it gets a disc; placed higher (a countertop, a table, a
// tripod on a bar) it's a bare pin, since a disc there couldn't pass for
// lying on the floor. Discs are shrunk toward the horizon to fake distance (on
// the panorama sphere everything is the same distance away).
//
// Built on MarkersPlugin 5.14.1 `imageLayer` markers (3D planes with a
// yaw/pitch/roll rotation), checked against node_modules:
//   - the plane faces the camera; rotation.pitch = 90° lays it flat with the
//     texture's top pointing away from the camera, roll then turns it on the floor;
//   - VirtualTourPlugin replaces all markers just before `node-changed`, so the
//     discs are rebuilt and the chevrons re-hidden on every node change;
//   - a click on a 3D marker fires `select-marker` (psvAdapter ignores these ids).

import { screenFitPass } from './screenSprites'
import { doorwayTop } from '~/shared/utils/doorway'
import { attachFloorBeacons } from './floorBeacon'
import type { PsvViewerHandle } from './psvAdapter'
import { DISC_ONLY_GLYPHS, discKind, discSvg, glyphBody, navColor, type FloorGlyph } from '~/shared/utils/navGlyphs'

export const FLOOR_CURSOR_PREFIX = 'floor-cursor:'
const ARROW_ID = FLOOR_CURSOR_PREFIX + 'arrow'
const RING_ID = FLOOR_CURSOR_PREFIX + 'ring'
const HIGHLIGHT_ID = FLOOR_CURSOR_PREFIX + 'highlight'
const SPOT_PREFIX = FLOOR_CURSOR_PREFIX + 'spot:'
/** Traced doorway: its outline (and a dark edge under it) and the name plate above it. */
const DOOR_PREFIX = FLOOR_CURSOR_PREFIX + 'door:'
const DOOR_EDGE_PREFIX = FLOOR_CURSOR_PREFIX + 'door-edge:'
const PLATE_PREFIX = FLOOR_CURSOR_PREFIX + 'plate:'
const PIN_PREFIX = FLOOR_CURSOR_PREFIX + 'pin:'
/** How long a first tap keeps a door portal lit, waiting for the second. */
const DOOR_ARM_MS = 5000
const IMG = '/images/floor-cursor/'

/** Cursor size (MarkersPlugin units, 100 ≈ 5.7°) when looking straight down. */
const BASE_SIZE = 320
/** Hotspot discs are a little smaller than the cursor. */
const SPOT_SIZE = 260
/** Smallest share of the size, near the horizon. */
const MIN_SCALE = 0.4
/** The cursor comes back this long after the camera stops turning (ms). */
const VIEW_SETTLE_MS = 150
/** No floor above this pitch (radians, ≈ −6°). */
const MAX_PITCH = -0.1
/** Hotspots placed lower than this get a floor disc; higher ones are a bare pin (radians, ≈ −8°). */
const SPOT_MAX_PITCH = -0.14
/** Only hotspots within this yaw of the mouse are candidates (75°). */
const LINK_RANGE = (75 * Math.PI) / 180
/** Pointing within this yaw of a hotspot picks it however far away it is (25°). */
const AIM_RANGE = (25 * Math.PI) / 180
/** With nothing aimed at or close by, the nearest hotspot within this yaw (90°). */
const FALLBACK_RANGE = Math.PI / 2

/** Pin standing on each hotspot disc: a screen-sized DOM marker, so it stays readable far away. */
const PIN_WIDTH = 30
const PIN_HEIGHT = 40
/** A stand glyph as drawn: colour key, and whether only the disc shows (public beacon/ring). */
interface StandLook { glyph: FloorGlyph; color?: string; discOnly?: boolean; floorLabel?: string }

/**
 * Pins are drawn inside the 3D scene, like the floor discs, instead of as
 * page elements over it. A page element is composited separately from the
 * WebGL canvas, and Firefox sometimes showed it a frame ahead of or behind
 * the panorama: during slow autorotate the pin shivered on its disc (which,
 * being in the scene, never does). In the scene they can't drift.
 * ?pins=dom brings back the page pins (for comparison). The editor always
 * uses page pins (drag to move); both stand on the hotspot's yaw/pitch.
 */
export function glPins(): boolean {
  try { return new URLSearchParams(location.search).get('pins') !== 'dom' } catch { return true }
}

/**
 * Public viewer: the "Floor Pin" hotspot is drawn as the beacon (floorBeacon.ts:
 * red light in the disc, rings rising from it, no pin). ?beacon=0 brings the
 * pin back, for comparison. Door and Floor Up/Down keep their glyph.
 */
export function beaconsOn(): boolean {
  try { return new URLSearchParams(location.search).get('beacon') !== '0' } catch { return true }
}

/** Room around the glyph for its shadow, in glyph units (1 unit = 1 px at scale 1).
 *  Larger on touch screens: the transparent margin is part of the tap area,
 *  as the page pin's padding was (TOUCH_PIN_PAD). */
const glPad = (touch: boolean) => (touch ? TOUCH_PIN_PAD : 4)
/** Texture pixels per glyph unit: sharp up to 2× hover on hi-dpi screens. */
const GL_RES = 4
const glW = (touch: boolean) => PIN_WIDTH + 2 * glPad(touch)
const glH = (touch: boolean) => PIN_HEIGHT + 2 * glPad(touch)
/** Same look as glyphHtml (shadow included), as an image the scene can draw. */
function glyphImage(look: StandLook, touch: boolean): string {
  const pad = glPad(touch), w = glW(touch), h = glH(touch)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * GL_RES}" height="${h * GL_RES}" viewBox="${-pad} ${-pad} ${w} ${h}">`
    // Shadow region = the whole image (the default ignores strokes and can clip them).
    + `<defs><filter id="s" filterUnits="userSpaceOnUse" x="${-pad}" y="${-pad}" width="${w}" height="${h}">`
    + '<feDropShadow dx="0" dy="2" stdDeviation="1.5" flood-color="#000" flood-opacity="0.45"/></filter></defs>'
    + `<g filter="url(#s)">${glyphBody(look.glyph, look.color, look.discOnly, look.floorLabel)}</g></svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}
const GL_IMAGES = new Map<string, string>()
function glyphImageCached(look: StandLook, touch: boolean): string {
  const key = `${look.glyph}:${look.color ?? ''}:${!!look.discOnly}:${look.floorLabel ?? ''}:${touch}`
  let url = GL_IMAGES.get(key)
  if (!url) { url = glyphImage(look, touch); GL_IMAGES.set(key, url) }
  return url
}

/**
 * Scene pin marker. Its starting size (MarkersPlugin units: 100 = 1 world
 * unit at the sphere's radius 10) is the page pin's pixels at the current
 * zoom; fitGlPins then corrects size and orientation on every camera move.
 */
function glPinConfig(id: string, spot: StandLook & { yaw: number; pitch: number; scale: number }, viewer: any, touch: boolean) {
  const position = { yaw: spot.yaw, pitch: spot.pitch }
  const vFov = ((viewer?.state?.vFov ?? 60) * Math.PI) / 180
  const height = viewer?.state?.size?.height || 800
  const k = spot.scale * (2000 * Math.tan(vFov / 2)) / height
  return {
    id,
    imageLayer: glyphImageCached(spot, touch),
    position,
    size: { width: glW(touch) * k, height: glH(touch) * k },
    // Glyph bottom (its tip) on the spot, like the page pin's 'bottom center'.
    anchor: { x: 0.5, y: (PIN_HEIGHT + glPad(touch)) / glH(touch) },
    style: { cursor: 'pointer' },
    zIndex: 5,
  }
}

function glyphHtml(look: StandLook): string {
  return '<svg width="100%" height="100%" viewBox="0 0 30 40" aria-hidden="true" style="display:block;overflow:visible;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))">'
    + glyphBody(look.glyph, look.color, look.discOnly, look.floorLabel) + '</svg>'
}

export interface FloorCursorLink {
  hotspotId: string
  targetSceneId: string
  name: string
  yaw: number
  pitch: number
  glyph: FloorGlyph
  /** NAV_COLORS key (navGlyphs.ts); missing = red. */
  color?: string
  /** Floor badge on lift/stairs/escalator glyphs. */
  floorLabel?: string
  /** The doorway's 4 corners, traced in the editor: outlined, with the room name above it. */
  doorway?: Array<{ yaw: number; pitch: number }>
  /** Door portal: drawn as the quiet door only (no floor disc or pin). Needs `doorway`. */
  portal?: boolean
  /** Hotspot size (1 = default). */
  scale: number
  /** Pin zoom on hover (mouse only). */
  hoverScale: number
}

export interface FloorCursorController { destroy: () => void }

/** Smallest signed difference a − b, in (−π, π]. */
function yawDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI)
  if (d > Math.PI) d -= 2 * Math.PI
  if (d <= -Math.PI) d += 2 * Math.PI
  return d
}

/** Point on the floor (camera height 1) seen at yaw/pitch, pitch < 0. */
function floorPoint(yaw: number, pitch: number): { x: number; z: number; d: number } {
  const d = 1 / Math.tan(-pitch)
  return { x: d * Math.sin(yaw), z: d * Math.cos(yaw), d }
}

function sizeAt(base: number, pitch: number): number {
  return base * Math.max(MIN_SCALE, Math.sin(-pitch))
}

/** Floor spot used to pick a hotspot with the cursor (raised ones count from the floor below them). */
function spotPitch(link: { pitch: number }): number {
  return Math.min(link.pitch, SPOT_MAX_PITCH)
}

/** Placed above the floor line (countertop, table…): drawn as a bare pin, no disc. */
export function isRaisedSpot(pitch: number): boolean {
  return pitch > SPOT_MAX_PITCH
}

/** Disc under the glyph: not for raised spots. */
export function hasFloorDisc(spot: { pitch: number; glyph?: FloorGlyph }): boolean {
  return !isRaisedSpot(spot.pitch)
}

const DOOR_STYLE_ID = 'vo-doorway-style'
// The outline draws itself once when the room opens (a cue, then still), fills
// a little on hover. Only stroke-dashoffset and fill-opacity change: cheap.
const DOOR_CSS = `
.psv-marker.vo-doorway { stroke-dasharray: 4000; stroke-dashoffset: 4000; animation: vo-door-draw 700ms cubic-bezier(0.2, 0, 0, 1) 150ms forwards; cursor: pointer; transition: fill-opacity 150ms; }
.psv-marker.vo-doorway:hover, .psv-marker.vo-doorway.vo-doorway--on { fill-opacity: 0.22 !important; }
.psv-marker.vo-doorway-edge { stroke-dasharray: 4000; stroke-dashoffset: 4000; animation: vo-door-draw 700ms cubic-bezier(0.2, 0, 0, 1) 150ms forwards; cursor: pointer; }
@keyframes vo-door-draw { to { stroke-dashoffset: 0; } }
.vo-door-plate { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px 0 10px; box-sizing: border-box;
  border-radius: 8px; border-left: 4px solid var(--vo-door-c, #e53935); background: rgba(17, 24, 39, 0.92); color: #fff;
  font: 600 13px/1.2 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; white-space: nowrap; cursor: pointer;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35); transition: transform 150ms cubic-bezier(0.2, 0, 0, 1); }
.vo-door-plate__go { opacity: 0.7; font-size: 15px; }
.psv-marker:hover > .vo-door-plate, .vo-door-plate--on { transform: translateY(-2px); }
@media (prefers-reduced-motion: reduce) {
  .psv-marker.vo-doorway, .psv-marker.vo-doorway-edge { animation: none; stroke-dashoffset: 0; }
  .vo-door-plate { transition: none; }
}
/* Door portal (shared/utils/doorPortal.ts): the real door stays the thing you
   see. A faint edge and a small name until hovered, focused or tapped once. */
.psv-marker.vo-doorway.vo-doorway--quiet { animation: none; stroke-dashoffset: 0; stroke-opacity: 0.3; fill-opacity: 0 !important; transition: stroke-opacity 150ms, fill-opacity 150ms; }
.psv-marker.vo-doorway.vo-doorway--quiet:hover, .psv-marker.vo-doorway.vo-doorway--quiet.vo-doorway--on { stroke-opacity: 0.9; fill-opacity: 0.08 !important; }
.psv-marker.vo-doorway-edge.vo-doorway--quiet { animation: none; stroke-dashoffset: 0; opacity: 0; transition: opacity 150ms; }
.psv-marker.vo-doorway-edge.vo-doorway--quiet.vo-doorway--on { opacity: 1; }
.vo-door-plate--quiet { position: relative; min-height: 28px; padding: 0 10px; border: 0; border-radius: 6px; background: rgba(17, 24, 39, 0.5);
  font-weight: 500; font-size: 12px; opacity: 0.8; box-shadow: none; transition: opacity 150ms, background-color 150ms, transform 150ms; }
.vo-door-plate--quiet::after { content: ''; position: absolute; inset: -10px -6px; }
.vo-door-plate--quiet.vo-door-plate--on { opacity: 1; background: rgba(17, 24, 39, 0.92); }
.vo-door-plate--quiet:focus-visible { outline: 2px solid #fff; outline-offset: 2px; opacity: 1; }
`
function ensureDoorStyle() {
  if (typeof document === 'undefined' || document.getElementById(DOOR_STYLE_ID)) return
  const el = document.createElement('style')
  el.id = DOOR_STYLE_ID
  el.textContent = DOOR_CSS
  document.head.appendChild(el)
}

function escapeHtml(t: string): string {
  return t.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!))
}

/**
 * MarkersPlugin configs for a traced doorway: dark edge, coloured outline, name plate.
 * `quiet` (door portal): a faint white edge, the dark edge only when lit, and a
 * small plate that is a real button (keyboard and screen readers).
 */
export function doorwayMarkers(
  ids: { edge: string; outline: string; plate?: string },
  door: { corners: Array<{ yaw: number; pitch: number }>; color?: string; name?: string; quiet?: boolean },
) {
  ensureDoorStyle()
  const polygon = door.corners.map(c => ({ yaw: c.yaw, pitch: c.pitch }))
  if (door.quiet) {
    const list: any[] = [
      { id: ids.edge, polygon, className: 'vo-doorway-edge vo-doorway--quiet', zIndex: 2,
        svgStyle: { fill: 'none', stroke: 'rgba(0, 0, 0, 0.3)', strokeWidth: '5px', strokeLinejoin: 'round' } },
      { id: ids.outline, polygon, className: 'vo-doorway vo-doorway--quiet', zIndex: 3,
        svgStyle: { fill: '#ffffff', stroke: '#ffffff', strokeWidth: '1.5px', strokeLinejoin: 'round' } },
    ]
    if (ids.plate && door.name) {
      const name = escapeHtml(door.name)
      list.push({
        id: ids.plate,
        position: doorwayTop(door.corners),
        html: `<button type="button" class="vo-door-plate vo-door-plate--quiet" aria-label="Go through to ${name}">${name}</button>`,
        anchor: 'bottom center',
        zIndex: 6,
      })
    }
    return list
  }
  const c = navColor(door.color)
  const list: any[] = [
    // Dark edge under the outline: readable on a white door or a pale wall.
    { id: ids.edge, polygon, className: 'vo-doorway-edge', zIndex: 2,
      svgStyle: { fill: 'none', stroke: 'rgba(0, 0, 0, 0.35)', strokeWidth: '7px', strokeLinejoin: 'round' } },
    { id: ids.outline, polygon, className: 'vo-doorway', zIndex: 3,
      svgStyle: { fill: c.fill, fillOpacity: '0.06', stroke: c.fill, strokeWidth: '3px', strokeLinejoin: 'round' } },
  ]
  if (ids.plate && door.name) {
    list.push({
      id: ids.plate,
      position: doorwayTop(door.corners),
      html: `<div class="vo-door-plate" style="--vo-door-c:${c.fill}">${escapeHtml(door.name)}<span class="vo-door-plate__go" aria-hidden="true">›</span></div>`,
      anchor: 'bottom center',
      zIndex: 6,
    })
  }
  return list
}

/** Public viewer: beacon and ring are the disc itself (no pin), so they always have one. */
export function isDiscOnly(spot: { glyph?: FloorGlyph }): boolean {
  return !!spot.glyph && DISC_ONLY_GLYPHS.has(spot.glyph)
}

export function supportsFloorCursor(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches
}

/** Pin hit area on touch screens (the drawn pin stays the same size). */
const TOUCH_PIN_PAD = 8

/**
 * Disc lying flat on the floor under a navigation hotspot (MarkersPlugin
 * config). Hidden for raised hotspots (isRaisedSpot) and doors: always built, so the
 * editor can show/hide it as a pin is dragged across the floor line.
 */
export function floorDiscMarker(
  id: string,
  spot: { yaw: number; pitch: number; scale: number; glyph?: FloorGlyph; color?: string },
  /** Public viewer: the glyph's own disc (beacon light, coloured ring). The editor keeps the plain disc. */
  styled = false,
) {
  const discOnly = styled && isDiscOnly(spot)
  const position = { yaw: spot.yaw, pitch: spot.pitch }
  const size = sizeAt(SPOT_SIZE, spotPitch(spot)) * spot.scale
  return {
    id,
    imageLayer: styled && spot.glyph ? discSvg(discKind(spot.glyph), spot.color) : IMG + 'spot.svg',
    position,
    size: { width: size, height: size },
    rotation: { pitch: Math.PI / 2 },
    // Beacon and ring are their disc: shown even where a pin stood on a raised spot.
    visible: discOnly || hasFloorDisc(spot),
    zIndex: 1,
  }
}

/** Pin or arrow standing on the disc: screen-sized, so it stays readable far away. */
export function floorPinMarker(
  id: string,
  spot: StandLook & { yaw: number; pitch: number; scale: number; hoverScale: number },
  touch: boolean,
) {
  const w = Math.round(PIN_WIDTH * spot.scale)
  const h = Math.round(PIN_HEIGHT * spot.scale)
  // On touch, transparent padding makes the pin easier to tap; the bottom
  // padding is pulled back so the tip still stands on the disc.
  const pad = touch ? TOUCH_PIN_PAD : 0
  return {
    id,
    html: glyphHtml(spot),
    position: { yaw: spot.yaw, pitch: spot.pitch },
    size: { width: w + 2 * pad, height: h + 2 * pad },
    anchor: 'bottom center',
    ...(touch ? {} : { hoverScale: { amount: spot.hoverScale, duration: 150 } }),
    style: touch
      ? { padding: `${pad}px`, marginTop: `${pad}px`, boxSizing: 'border-box' }
      : { cursor: 'pointer' },
    zIndex: 5,
  }
}

export function attachFloorCursor(
  handle: PsvViewerHandle,
  opts: {
    /** Scene links of a scene. */
    getLinks: (sceneId: string) => FloorCursorLink[]
    /** True while the cursor must stay hidden (scene transition, VR…). */
    isBlocked: () => boolean
    /** `via`: 'floor-pin' (a disc or pin) or 'floor-cursor' (the cursor arrow). */
    onWalk: (targetSceneId: string, yaw: number, via: 'floor-pin' | 'floor-cursor', hotspotId: string) => void
    /** A door portal was hovered, focused or tapped once: fetch its room ahead of the walk. */
    onPrefetch?: (link: FloorCursorLink) => void
    /** Cursor disc following the mouse (ignored on touch screens). */
    cursor?: boolean
    /** The hotspot a click would walk to changed (mouse cursor only). */
    onTarget?: (link: FloorCursorLink | null) => void
  },
): FloorCursorController | null {
  const touch = !supportsFloorCursor()
  const cursor = !!opts.cursor && !touch
  const viewer = handle.viewer
  const markers = handle.markers
  const vt: any = viewer?.getPlugin?.('virtual-tour')
  const container: HTMLElement | undefined = viewer?.container
  if (!viewer || !markers || !vt || !container) return null

  const gl = glPins()
  const beacon = beaconsOn()
  const beacons = beacon ? attachFloorBeacons(viewer, markers, { isBlocked: opts.isBlocked }) : null
  const isBeacon = (link: FloorCursorLink) => link.glyph === 'beacon'
  /** Pin (scene-drawn) currently grown by hover. */
  let hoveredPin: FloorCursorLink | null = null
  let links: FloorCursorLink[] = []
  let mouse: { x: number; y: number } | null = null
  let target: FloorCursorLink | null = null
  /** Hotspot whose pin is under the mouse. */
  let pinned: FloorCursorLink | null = null
  let shown: string | null = null
  /** The highlight marker is visible (so hiding it again is skipped). */
  let highlighted = false
  let frame = 0
  /** Pending recompute after the camera stops turning; the cursor stays hidden until then. */
  let settle = 0

  // Room name next to the mouse while a hotspot is picked.
  const label = document.createElement('div')
  label.setAttribute('aria-hidden', 'true')
  Object.assign(label.style, {
    position: 'absolute', zIndex: '90', pointerEvents: 'none', display: 'none',
    padding: '4px 10px', borderRadius: '999px', whiteSpace: 'nowrap',
    background: 'rgba(17, 24, 39, 0.82)', color: '#fff',
    font: '600 12px/1.4 system-ui, -apple-system, sans-serif',
    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.3)',
  })
  container.appendChild(label)

  function hasMarker(id: string): boolean {
    try { return !!markers.getMarker(id) } catch { return false }
  }

  function addFlat(id: string, img: string, zIndex: number) {
    markers.addMarker({
      id,
      imageLayer: IMG + img,
      position: { yaw: 0, pitch: -Math.PI / 2 },
      size: { width: BASE_SIZE, height: BASE_SIZE },
      rotation: { pitch: Math.PI / 2 },
      visible: false,
      zIndex,
      data: { type: 'floor-cursor' },
    })
  }

  function ensureCursorMarkers() {
    for (const [id, img, z] of [[ARROW_ID, 'arrow.svg', 3], [RING_ID, 'ring.svg', 3], [HIGHLIGHT_ID, 'spot-active.svg', 2]] as const) {
      if (hasMarker(id)) continue
      addFlat(id, img, z)
      // A re-added marker starts hidden; forget what was on screen.
      if (shown === id) shown = null
      if (id === HIGHLIGHT_ID) highlighted = false
    }
  }

  /** New scene on screen: hotspot discs instead of the chevrons. */
  function syncScene(sceneId: string | null | undefined) {
    // ?beacon=0: beacons drawn as the pin they replaced, for comparison.
    links = (sceneId ? opts.getLinks(sceneId) : [])
      .map(l => (!beacon && l.glyph === 'beacon' ? { ...l, glyph: 'pin' as FloorGlyph } : l))
    target = null
    pinned = null
    shown = null
    highlighted = false
    armed = null
    clearTimeout(disarm)
    for (const link of links) {
      // The chevron (MarkersPlugin marker with the hotspot's id) stays for phones.
      if (hasMarker(link.hotspotId)) markers.updateMarker({ id: link.hotspotId, visible: false })
      const data = { type: 'floor-cursor', targetSceneId: link.targetSceneId }
      if (isPortal(link)) { addDoorway(link, data); continue }
      const disc = { ...floorDiscMarker(SPOT_PREFIX + link.hotspotId, link, true), data }
      if (hasMarker(disc.id)) markers.updateMarker(disc)
      else markers.addMarker(disc)
      const stand = { ...link, discOnly: true }
      const pin = gl
        ? { ...glPinConfig(PIN_PREFIX + link.hotspotId, stand, viewer, touch), data }
        : { ...floorPinMarker(PIN_PREFIX + link.hotspotId, stand, touch), data }
      if (hasMarker(pin.id)) markers.removeMarker(pin.id)
      markers.addMarker(pin)
      if (link.doorway?.length === 4) addDoorway(link, data)
    }
    hoveredPin = null
    if (gl) { safely(fitGlPins); viewer.needsUpdate() }
    beacons?.set(links.filter(isBeacon).map(l => ({ discId: SPOT_PREFIX + l.hotspotId, color: l.color })))
    if (!cursor) return
    ensureCursorMarkers()
    schedule()
  }

  function isPortal(link: FloorCursorLink): boolean {
    return !!link.portal && link.doorway?.length === 4
  }

  function addDoorway(link: FloorCursorLink, data: Record<string, unknown>) {
    const ids = { edge: DOOR_EDGE_PREFIX + link.hotspotId, outline: DOOR_PREFIX + link.hotspotId, plate: PLATE_PREFIX + link.hotspotId }
    for (const m of doorwayMarkers(ids, { corners: link.doorway!, color: link.color, name: link.name, quiet: isPortal(link) })) {
      if (hasMarker(m.id)) markers.removeMarker(m.id)
      markers.addMarker({ ...m, data })
    }
    if (isPortal(link)) safely(() => wirePlateButton(link))
  }

  // The plate of a door portal is a <button>: Tab reaches it, focus lights the
  // door, Enter/Space walks. A pointer click on it reaches the walk through
  // MarkersPlugin's select-marker instead, so only keyboard clicks (detail 0) act here.
  function wirePlateButton(link: FloorCursorLink) {
    const btn = markers.getMarker(PLATE_PREFIX + link.hotspotId)?.domElement?.querySelector?.('button') as HTMLButtonElement | null
    if (!btn) return
    btn.addEventListener('focus', () => { lightDoor(link, true); prefetch(link) })
    // Also fires when the room changes and the plate is removed: that door is gone then.
    btn.addEventListener('blur', () => { if (armed !== link && links.includes(link)) lightDoor(link, false) })
    btn.addEventListener('click', (e) => {
      if (e.detail !== 0 || opts.isBlocked()) return
      e.preventDefault()
      walk(link, 'floor-pin')
    })
  }

  const prefetched = new Set<string>()
  function prefetch(link: FloorCursorLink) {
    if (prefetched.has(link.targetSceneId)) return
    prefetched.add(link.targetSceneId)
    try { opts.onPrefetch?.(link) } catch { /* a preload failing must not stop the door */ }
  }

  /** Touch: the door portal lit by a first tap (a second tap on it walks). */
  let armed: FloorCursorLink | null = null
  let disarm = 0
  function arm(link: FloorCursorLink | null) {
    if (armed && armed !== link) lightDoor(armed, false)
    armed = link
    clearTimeout(disarm)
    if (!link) return
    lightDoor(link, true)
    prefetch(link)
    disarm = window.setTimeout(() => arm(null), DOOR_ARM_MS)
  }

  function hideMarker(id: string | null) {
    if (!id) return
    try { markers.updateMarker({ id, visible: false }) } catch { /* removed by a node change */ }
  }

  // Every updateMarker makes MarkersPlugin refresh, so markers already hidden
  // are left alone: a drag calls hide() on every mouse move.
  function hideHighlight() {
    if (!highlighted) return
    highlighted = false
    hideMarker(HIGHLIGHT_ID)
  }

  let told: FloorCursorLink | null = null
  function tellTarget() {
    if (told === target) return
    told = target
    try { opts.onTarget?.(target) } catch { /* the cursor must keep working */ }
  }

  function hide() {
    target = null
    tellTarget()
    label.style.display = 'none'
    container!.classList.remove('psv--floor-cursor')
    hideHighlight()
    if (!shown) return
    hideMarker(shown)
    shown = null
  }

  /**
   * The hotspot the mouse means: among those within LINK_RANGE of its
   * direction, the nearest on the floor. It counts if the mouse aims right at
   * it (within AIM_RANGE) or the floor spot is reasonably close to it. With
   * none of those, the nearest within FALLBACK_RANGE, so the arrow still
   * points somewhere on any floor spot facing a hotspot.
   */
  function pick(yaw: number, pitch: number): { link: FloorCursorLink; roll: number } | null {
    const m = floorPoint(yaw, pitch)
    type Hit = { link: FloorCursorLink; dist: number; dx: number; dz: number }
    let best: Hit | null = null
    let fallback: Hit | null = null
    for (const link of links) {
      // Door portals are walked through by the door itself, not the floor cursor.
      if (isPortal(link)) continue
      const turn = Math.abs(yawDiff(link.yaw, yaw))
      if (turn > FALLBACK_RANGE) continue
      const s = floorPoint(link.yaw, spotPitch(link))
      const dx = s.x - m.x
      const dz = s.z - m.z
      const dist = Math.hypot(dx, dz)
      if (!fallback || dist < fallback.dist) fallback = { link, dist, dx, dz }
      if (turn > LINK_RANGE || (turn > AIM_RANGE && dist > Math.max(1.5, 0.75 * m.d))) continue
      if (!best || dist < best.dist) best = { link, dist, dx, dz }
    }
    best ??= fallback
    if (!best) return null
    // Arrow: from the mouse's floor spot toward the hotspot, relative to
    // "straight ahead" at that spot. On top of the disc, just point at it.
    const heading = best.dist < 0.3 ? best.link.yaw : Math.atan2(best.dx, best.dz)
    return { link: best.link, roll: yawDiff(heading, yaw) }
  }

  /** Over a pin: no floor cursor, just the outline and room name. */
  function showPinned(link: FloorCursorLink, at: { x: number; y: number }) {
    if (shown) hideMarker(shown)
    shown = null
    target = null
    highlight(link, at)
    container!.classList.remove('psv--floor-cursor')
  }

  function highlight(link: FloorCursorLink, at: { x: number; y: number }) {
    ensureCursorMarkers()
    if (!hasFloorDisc(link) && !isDiscOnly(link)) {
      // No disc to outline (raised pin, door): just the room name.
      hideHighlight()
    } else {
      const s = sizeAt(SPOT_SIZE, link.pitch) * link.scale * 1.15
      markers.updateMarker({
        id: HIGHLIGHT_ID,
        position: { yaw: link.yaw, pitch: link.pitch },
        size: { width: s, height: s },
        visible: true,
      })
      highlighted = true
    }
    label.textContent = link.name
    label.style.left = `${at.x + 18}px`
    label.style.top = `${at.y + 18}px`
    label.style.display = 'block'
  }

  function update() {
    frame = 0
    // A door portal names itself on its plate: no second name at the mouse, no floor ring.
    if (pinned && isPortal(pinned)) { hide(); return }
    if (pinned && pinMouse && !opts.isBlocked()) { showPinned(pinned, pinMouse); return }
    if (!cursor || !mouse || settle || opts.isBlocked()) { hide(); return }
    const pos = viewer.dataHelper.viewerCoordsToSphericalCoords(mouse)
    if (!pos || !(pos.pitch < MAX_PITCH)) { hide(); return }

    const picked = pick(pos.yaw, pos.pitch)
    ensureCursorMarkers()
    const id = picked ? ARROW_ID : RING_ID
    const size = sizeAt(BASE_SIZE, pos.pitch)
    markers.updateMarker({
      id,
      position: { yaw: pos.yaw, pitch: pos.pitch },
      size: { width: size, height: size },
      rotation: { pitch: Math.PI / 2, yaw: 0, roll: picked?.roll ?? 0 },
      visible: true,
    })
    if (shown && shown !== id) hideMarker(shown)
    shown = id
    target = picked?.link ?? null
    tellTarget()

    if (picked) highlight(picked.link, mouse)
    else {
      hideHighlight()
      label.style.display = 'none'
    }
    container!.classList.toggle('psv--floor-cursor', !!picked)
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => {
      try { update() } catch (err) { console.warn('[Viewora] Floor cursor update failed', err); hide() }
    })
  }

  function safely(fn: () => void) {
    try { fn() } catch (err) { console.warn('[Viewora] Floor navigation update failed', err) }
  }

  /** Last mouse position anywhere in the viewer (places the room name over a pin). */
  let pinMouse: { x: number; y: number } | null = null
  // Only over the panorama itself — not over hotspots, the minimap or buttons.
  const onMouseMove = (e: MouseEvent) => {
    const rect = container.getBoundingClientRect()
    const at = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    pinMouse = at
    const overCanvas = (e.target as Element | null)?.closest?.('.psv-canvas-container')
    mouse = overCanvas && e.buttons === 0 ? at : null
    schedule()
  }
  const onMouseLeave = () => { mouse = null; pinMouse = null; pinned = null; schedule() }
  const pinLink = (e: any) => {
    const id = String(e?.marker?.id ?? '')
    return id.startsWith(PIN_PREFIX) ? links.find(l => PIN_PREFIX + l.hotspotId === id) ?? null : null
  }
  /** Traced doorway (outline, edge or plate) under the mouse. */
  const doorLink = (e: any) => {
    const id = String(e?.marker?.id ?? '')
    for (const prefix of [DOOR_PREFIX, DOOR_EDGE_PREFIX, PLATE_PREFIX]) {
      if (id.startsWith(prefix)) return links.find(l => prefix + l.hotspotId === id) ?? null
    }
    return null
  }
  /** Lights the doorway outline and lifts its plate together, whichever part is hovered. */
  function lightDoor(link: FloorCursorLink, on: boolean) {
    // The plugin clears a room's markers before node-changed reaches syncScene.
    if (!hasMarker(DOOR_PREFIX + link.hotspotId)) return
    safely(() => {
      const outline = markers.getMarker(DOOR_PREFIX + link.hotspotId)?.domElement as Element | undefined
      outline?.classList.toggle('vo-doorway--on', on)
      const edge = markers.getMarker(DOOR_EDGE_PREFIX + link.hotspotId)?.domElement as Element | undefined
      edge?.classList.toggle('vo-doorway--on', on)
      const plate = markers.getMarker(PLATE_PREFIX + link.hotspotId)?.domElement?.querySelector?.('.vo-door-plate') as Element | undefined
      plate?.classList.toggle('vo-door-plate--on', on)
    })
  }
  /**
   * Scene-drawn pins keep the page pin's look: the same pixel size and
   * upright anywhere on screen. Without this, perspective made a pin at the
   * screen edge grow and lean like the furniture around it. Runs after the
   * camera moves and before that frame is drawn (position/zoom/size events
   * fire inside PSV's update, ahead of the render), scaling and turning each
   * pin about its tip, so the tip stays exactly on its disc.
   */
  const fitGlPins = () => {
    if (!gl || !links.length) return
    const pass = screenFitPass(viewer)
    if (!pass) return
    for (const link of links) {
      let m: any
      try { m = markers.getMarker(PIN_PREFIX + link.hotspotId) } catch { continue }
      const grow = (hoveredPin === link ? link.hoverScale : 1) * link.scale
      pass.fit(m, glW(touch) * grow, glH(touch) * grow)
    }
  }
  const onEnterMarker = (e: any) => {
    const door = doorLink(e)
    if (door) { pinned = door; lightDoor(door, true); if (isPortal(door)) prefetch(door); schedule(); return }
    const link = pinLink(e)
    if (!link) return
    pinned = link
    if (gl) { hoveredPin = link; safely(fitGlPins); viewer.needsUpdate() }
    schedule()
  }
  const onLeaveMarker = (e: any) => {
    const door = doorLink(e)
    if (door) { pinned = null; lightDoor(door, false); schedule(); return }
    const link = pinLink(e)
    if (!link) return
    pinned = null
    if (gl && hoveredPin === link) { hoveredPin = null; safely(fitGlPins); viewer.needsUpdate() }
    schedule()
  }
  const onViewChangedGl = () => safely(fitGlPins)

  // The camera turning (drag glide, autorotate, keys) moves the floor under a
  // still mouse. Placing the cursor costs a raycast and marker updates, so it
  // is hidden while the view moves and placed once it settles.
  const onViewMoved = () => {
    if (!mouse) return
    hide()
    clearTimeout(settle)
    settle = window.setTimeout(() => { settle = 0; schedule() }, VIEW_SETTLE_MS)
  }
  // What the arrow meant when the button went down. A click used to walk only
  // if PSV's hit test found the arrow marker at mouse-up, but PSV skips hidden
  // markers and the arrow hides on any mouse move with the button down (a
  // 1-2 px twitch, still a click for PSV) and while the view settles. So the
  // first click often did nothing and a second, stiller one walked. Now the
  // walk is decided from the press, whether or not the arrow is still drawn.
  let pressed: FloorCursorLink | null = null
  const onPointerDown = (e: PointerEvent) => {
    pressed = null
    if (!cursor || e.button !== 0 || e.pointerType === 'touch' || opts.isBlocked() || pinned) return
    if (!(e.target as Element | null)?.closest?.('.psv-canvas-container')) return
    if (target) { pressed = target; return }
    // Arrow hidden (view still settling): work out what it would point at here.
    const rect = container.getBoundingClientRect()
    const pos = viewer.dataHelper.viewerCoordsToSphericalCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top })
    if (pos && pos.pitch < MAX_PITCH) pressed = pick(pos.yaw, pos.pitch)?.link ?? null
  }
  const walk = (link: FloorCursorLink, via: 'floor-pin' | 'floor-cursor') => {
    pressed = null
    pinned = null
    if (armed) arm(null)
    hide()
    opts.onWalk(link.targetSceneId, link.yaw, via, link.hotspotId)
  }
  const onSelect = (e: any) => {
    const id = String(e?.marker?.id ?? '')
    if (!id.startsWith(FLOOR_CURSOR_PREFIX)) return
    // A hotspot disc or pin clicked directly, or the cursor while it points at one.
    const link = id.startsWith(SPOT_PREFIX) || id.startsWith(PIN_PREFIX)
      ? links.find(l => SPOT_PREFIX + l.hotspotId === id || PIN_PREFIX + l.hotspotId === id) ?? null
      : (id === ARROW_ID ? (pressed ?? target) : doorLink(e))
    if (!link) return
    // Door portal on a touch screen: the first tap on the door lights it, names
    // it and starts fetching the room; a second tap (or a tap on its name) walks.
    if (touch && isPortal(link) && armed !== link && !id.startsWith(PLATE_PREFIX)) { arm(link); return }
    walk(link, id === ARROW_ID ? 'floor-cursor' : 'floor-pin')
  }
  // A click (PSV: no drag past its threshold) on the panorama that hit no
  // marker: the arrow had been hidden. MarkersPlugin stops this event when a
  // marker was hit, so a click is handled here or in onSelect, never both.
  const onClick = (e: any) => {
    const link = pressed
    pressed = null
    if (!link || e?.data?.rightclick || opts.isBlocked()) return
    walk(link, 'floor-cursor')
  }
  // PSV cancels every image download in flight when a panorama starts
  // loading, and the MarkersPlugin leaves that rejection unhandled. So the
  // disc images are fetched once up front (later loads come from the browser
  // cache) and discs are only built once a scene has finished loading.
  let imagesReady = false
  let destroyed = false
  const onNodeChanged = (e: any) => { if (imagesReady) safely(() => syncScene(e?.node?.id)) }
  Promise.all(['arrow.svg', 'ring.svg', 'spot.svg', 'spot-active.svg'].map(name => new Promise<void>((resolve) => {
    const im = new Image()
    im.onload = () => { (im.decode?.() ?? Promise.resolve()).catch(() => {}).finally(() => resolve()) }
    im.onerror = () => resolve()
    im.src = IMG + name
  }))).then(() => {
    if (destroyed) return
    imagesReady = true
    if (!vt.state?.loadingNode) safely(() => syncScene(vt.getCurrentNode?.()?.id))
  })

  // Touch screens fire a fake mousemove after each tap, so no cursor there.
  if (!touch) {
    container.addEventListener('mousemove', onMouseMove, { passive: true })
    container.addEventListener('mouseleave', onMouseLeave)
    viewer.addEventListener('position-updated', onViewMoved)
    viewer.addEventListener('zoom-updated', onViewMoved)
    markers.addEventListener('enter-marker', onEnterMarker)
    markers.addEventListener('leave-marker', onLeaveMarker)
  }
  markers.addEventListener('select-marker', onSelect)
  vt.addEventListener('node-changed', onNodeChanged)
  if (gl) {
    viewer.addEventListener('position-updated', onViewChangedGl)
    viewer.addEventListener('zoom-updated', onViewChangedGl)
    viewer.addEventListener('size-updated', onViewChangedGl)
  }
  if (cursor) {
    container.addEventListener('pointerdown', onPointerDown, true)
    viewer.addEventListener('click', onClick)
  }

  return {
    destroy() {
      destroyed = true
      clearTimeout(disarm)
      beacons?.destroy()
      if (frame) cancelAnimationFrame(frame)
      viewer.removeEventListener('position-updated', onViewChangedGl)
      viewer.removeEventListener('zoom-updated', onViewChangedGl)
      viewer.removeEventListener('size-updated', onViewChangedGl)
      clearTimeout(settle)
      container.removeEventListener('mousemove', onMouseMove)
      container.removeEventListener('mouseleave', onMouseLeave)
      viewer.removeEventListener('position-updated', onViewMoved)
      viewer.removeEventListener('zoom-updated', onViewMoved)
      markers.removeEventListener('select-marker', onSelect)
      container.removeEventListener('pointerdown', onPointerDown, true)
      viewer.removeEventListener('click', onClick)
      markers.removeEventListener('enter-marker', onEnterMarker)
      markers.removeEventListener('leave-marker', onLeaveMarker)
      vt.removeEventListener('node-changed', onNodeChanged)
      container.classList.remove('psv--floor-cursor')
      label.remove()
      safely(() => {
        for (const link of links) {
          if (hasMarker(SPOT_PREFIX + link.hotspotId)) markers.removeMarker(SPOT_PREFIX + link.hotspotId, false)
          if (hasMarker(PIN_PREFIX + link.hotspotId)) markers.removeMarker(PIN_PREFIX + link.hotspotId, false)
          for (const prefix of [DOOR_PREFIX, DOOR_EDGE_PREFIX, PLATE_PREFIX]) {
            if (hasMarker(prefix + link.hotspotId)) markers.removeMarker(prefix + link.hotspotId, false)
          }
          if (hasMarker(link.hotspotId)) markers.updateMarker({ id: link.hotspotId, visible: true }, false)
        }
        for (const id of [ARROW_ID, RING_ID, HIGHLIGHT_ID]) {
          if (hasMarker(id)) markers.removeMarker(id, false)
        }
      })
    },
  }
}
