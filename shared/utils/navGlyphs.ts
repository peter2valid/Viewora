// Navigation hotspot glyphs and colours, shared by the public viewer
// (floorCursor.ts), the editor's draggable pins and the icon pickers, so all
// three draw exactly the same thing.
//
// Every glyph sits in a 30 × 40 box with its tip at the bottom centre (15, 39),
// where it stands on the hotspot's floor disc. F is the hotspot colour's fill,
// I its ink (the outline and the small details drawn on top).

/** What stands on a navigation hotspot's floor disc. */
export type FloorGlyph =
  | 'beacon' | 'ring' | 'pin' | 'up' | 'down' | 'door'
  | 'stairs-up' | 'stairs-down' | 'lift' | 'exit'

/** Glyphs drawn as the disc alone in the public viewer (no pin standing on it). */
export const DISC_ONLY_GLYPHS: ReadonlySet<FloorGlyph> = new Set(['beacon', 'ring'])

export type NavColorKey = 'red' | 'white' | 'charcoal' | 'blue' | 'green' | 'amber'

export interface NavColor { key: NavColorKey; label: string; fill: string; ink: string }

/** Must match nav_color in the backend's HotspotContentSchema. Red is the default. */
export const NAV_COLORS: NavColor[] = [
  { key: 'red',      label: 'Red',      fill: '#e53935', ink: '#ffffff' },
  { key: 'white',    label: 'White',    fill: '#ffffff', ink: '#1f2937' },
  { key: 'charcoal', label: 'Charcoal', fill: '#1f2937', ink: '#ffffff' },
  { key: 'blue',     label: 'Blue',     fill: '#1e88e5', ink: '#ffffff' },
  { key: 'green',    label: 'Green',    fill: '#2e7d32', ink: '#ffffff' },
  { key: 'amber',    label: 'Amber',    fill: '#f9a825', ink: '#1f2937' },
]
export const DEFAULT_NAV_COLOR: NavColorKey = 'red'

/** Unknown or missing colours fall back to red, so saved hotspots look as they did. */
export function navColor(key: string | null | undefined): NavColor {
  return NAV_COLORS.find(c => c.key === key) ?? NAV_COLORS[0]!
}

// Signpost: a rounded panel with a point at the bottom, for glyphs that need a symbol.
const SIGN = '<path d="M5 2H25a3 3 0 0 1 3 3V26a3 3 0 0 1-3 3H19.5L15 39L10.5 29H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z" fill="F" stroke="I" stroke-width="2" stroke-linejoin="round"/>'
const LINE = 'fill="none" stroke="I" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"'

const PIN = '<path d="M15 39C15 39 2 23.6 2 14.5a13 13 0 0 1 26 0C28 23.6 15 39 15 39Z" fill="F" stroke="I" stroke-width="2"/>'
  + '<circle cx="15" cy="14.5" r="5.5" fill="I"/>'

const GLYPHS: Record<FloorGlyph, string> = {
  // Disc-only glyphs: the public viewer draws an invisible tap area instead
  // (glyphSvg's discOnly), the editor this pin so it can be dragged.
  beacon: PIN,
  ring: PIN,
  pin: PIN,
  up: '<path d="M15 2L28 17.5H20.5V38H9.5V17.5H2Z" fill="F" stroke="I" stroke-width="2" stroke-linejoin="round"/>',
  down: '<path d="M15 39L28 23.5H20.5V2H9.5V23.5H2Z" fill="F" stroke="I" stroke-width="2" stroke-linejoin="round"/>',
  // Open door: frame, lit doorway, leaf swung toward the viewer (hinged on the right), knob.
  door: '<path d="M3 2H27V39H3ZM6.5 5.5V35.5H23.5V5.5Z" fill="F" fill-rule="evenodd"/>'
    + '<rect x="6.5" y="5.5" width="17" height="30" fill="I" fill-opacity="0.92"/>'
    + '<path d="M23.5 5.5L11.5 2.5V38.5L23.5 35.5Z" fill="F" stroke="I" stroke-width="1.5" stroke-linejoin="round"/>'
    + '<circle cx="14.2" cy="21" r="1.4" fill="I"/>',
  // Steps rising to the right, arrow up.
  'stairs-up': SIGN
    + `<path d="M6.5 24H11V19.5H15.5V15H20V10.5H24" ${LINE}/>`
    + `<path d="M7 15.5L13 9.5M9.2 9.5H13V13.3" ${LINE}/>`,
  // Steps falling to the right, arrow down.
  'stairs-down': SIGN
    + `<path d="M6 10.5H10V15H14.5V19.5H19V24H23.5" ${LINE}/>`
    + `<path d="M17 6.5L23 12.5M23 8.7V12.5H19.2" ${LINE}/>`,
  // Lift call buttons: up and down.
  lift: SIGN
    + '<path d="M15 6L20.5 12.5H9.5Z" fill="I"/>'
    + '<path d="M15 25L20.5 18.5H9.5Z" fill="I"/>',
  // Doorway with an arrow leaving it: "go outside".
  exit: SIGN
    + `<path d="M13 7H7V25H13" ${LINE}/>`
    + `<path d="M11.5 16H23.5M19.5 12L23.5 16L19.5 20" ${LINE}/>`,
}

function paint(svg: string, color: NavColor): string {
  return svg.replace(/"F"/g, `"${color.fill}"`).replace(/"I"/g, `"${color.ink}"`)
}

/**
 * The glyph's SVG body (no <svg> wrapper) in this colour. discOnly: the
 * public viewer's beacon and ring, which show no pin, only a tap area.
 */
export function glyphBody(glyph: FloorGlyph, colorKey: string | null | undefined, discOnly = false): string {
  if (discOnly && DISC_ONLY_GLYPHS.has(glyph)) {
    return '<rect x="0" y="0" width="30" height="40" fill="#000" fill-opacity="0.004"/>'
  }
  return paint(GLYPHS[glyph] ?? PIN, navColor(colorKey))
}

/**
 * Floor disc image (data URL, 256 × 256) under a hotspot in the public viewer.
 *   plain:  white disc (pins, arrows, signs);
 *   beacon: white disc with a light in the hotspot colour;
 *   ring:   a single ring in the hotspot colour, see-through middle.
 */
export function discSvg(kind: 'plain' | 'beacon' | 'ring', colorKey: string | null | undefined): string {
  const c = navColor(colorKey)
  const rim = '<circle cx="128" cy="128" r="112" fill="#ffffff" fill-opacity="0.4" stroke="#ffffff" stroke-opacity="0.95" stroke-width="16"/>'
  const body = kind === 'beacon'
    ? rim + `<circle cx="128" cy="128" r="44" fill="${c.fill}" fill-opacity="0.22"/><circle cx="128" cy="128" r="29" fill="${c.fill}"/>`
    : kind === 'ring'
      // Thin dark edge outside the coloured ring keeps a white ring visible on a pale floor.
      ? '<circle cx="128" cy="128" r="104" fill="#ffffff" fill-opacity="0.18" stroke="#000000" stroke-opacity="0.28" stroke-width="30"/>'
        + `<circle cx="128" cy="128" r="104" fill="none" stroke="${c.fill}" stroke-width="20"/>`
      : rim + '<circle cx="128" cy="128" r="30" fill="#ffffff" fill-opacity="0.95"/>'
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${body}</svg>`,
  )
}

/** Which disc the public viewer lays under this glyph. */
export function discKind(glyph: FloorGlyph): 'plain' | 'beacon' | 'ring' {
  return glyph === 'beacon' ? 'beacon' : glyph === 'ring' ? 'ring' : 'plain'
}

/** Picker / list preview (48 × 48 data URL): the glyph standing on a disc seen at an angle. */
export function navPreview(glyph: FloorGlyph, colorKey: string | null | undefined): string {
  const c = navColor(colorKey)
  let body: string
  if (glyph === 'beacon') {
    body = '<ellipse cx="24" cy="36" rx="18" ry="7" fill="#ffffff" fill-opacity="0.35" stroke="#ffffff" stroke-width="2.5"/>'
      + `<ellipse cx="24" cy="36" rx="5" ry="2" fill="${c.fill}"/>`
      + `<ellipse cx="24" cy="26" rx="8" ry="3" fill="none" stroke="${c.fill}" stroke-width="2" opacity="0.9"/>`
      + `<ellipse cx="24" cy="17" rx="10" ry="3.8" fill="none" stroke="${c.fill}" stroke-width="1.6" opacity="0.5"/>`
  } else if (glyph === 'ring') {
    // Light outer edge: the picker is dark, so a charcoal ring needs it to show.
    body = '<ellipse cx="24" cy="32" rx="18" ry="8" fill="#ffffff" fill-opacity="0.18" stroke="#ffffff" stroke-opacity="0.45" stroke-width="5.5"/>'
      + `<ellipse cx="24" cy="32" rx="18" ry="8" fill="none" stroke="${c.fill}" stroke-width="3"/>`
  } else {
    const disc = glyph === 'door' ? '' : '<ellipse cx="24" cy="38" rx="17" ry="6" fill="#ffffff" fill-opacity="0.35" stroke="#ffffff" stroke-width="2.5"/>'
      + '<ellipse cx="24" cy="38" rx="4.5" ry="1.6" fill="#ffffff"/>'
    body = disc + `<g transform="translate(12 6.8) scale(0.8)">${paint(GLYPHS[glyph], c)}</g>`
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">${body}</svg>`,
  )
}

/** rgba() of the colour's fill at this opacity (beacon rings). */
export function navFillRgba(colorKey: string | null | undefined, alpha: number): string {
  const hex = navColor(colorKey).fill.slice(1)
  const n = parseInt(hex, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
