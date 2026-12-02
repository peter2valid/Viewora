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
  | 'stairs-up' | 'stairs-down' | 'escalator-up' | 'escalator-down' | 'lift' | 'exit'
  | `sign-${NavSymbol}`

/** Glyphs that change floor: they can carry a floor badge ("G", "1", "LG"). */
export const FLOOR_CHANGE_GLYPHS: ReadonlySet<FloorGlyph> = new Set<FloorGlyph>([
  'up', 'down', 'stairs-up', 'stairs-down', 'escalator-up', 'escalator-down', 'lift',
])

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

// Signpost: a rounded plate with a point at the bottom. Destination symbols sit on it.
const SIGN = '<path d="M5 2H25a3 3 0 0 1 3 3V26a3 3 0 0 1-3 3H19.5L15 39L10.5 29H5a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z" fill="F" stroke="I" stroke-width="2" stroke-linejoin="round"/>'

const PIN = '<path d="M15 39C15 39 2 23.6 2 14.5a13 13 0 0 1 26 0C28 23.6 15 39 15 39Z" fill="F" stroke="I" stroke-width="2"/>'
  + '<circle cx="15" cy="14.5" r="5.5" fill="I"/>'

/**
 * Destination symbols, original line drawings on a 24 × 24 grid (2.4 stroke,
 * round ends), one style for all of them. Shapes follow the public-domain
 * AIGA/DOT pictograms where one exists (lift, stairs, escalator, toilets,
 * restaurant, bar, parking, shops) and common map conventions otherwise.
 * Never the ISO 7010 safety shapes or colours (exit, first aid, fire).
 * "S/>" marks a solid part, filled with the ink colour.
 */
export const NAV_SYMBOLS = {
  // ── Getting around ──
  // Doorway with the leaf swung open toward you and light falling through.
  door: '<path d="M2 21.5h20"/><path d="M6 21V3h12v18"/>'
    + '<path d="M18 3l-5.5 2.5v17.5L18 21z" S/><circle cx="14.3" cy="13.2" r="1" fill="F" stroke="none"/>'
    + '<path d="M6.5 7.5l4-1.6M6.5 12l4-1.2M6.5 16.5l4-.8" stroke-opacity=".45"/>',
  exit: '<path d="M13 4H5v16h8"/><path d="M10 12h11M17 8l4 4-4 4"/>',
  'stairs-up': '<path d="M3 20h4.5v-4.5H12V11h4.5V6.5H21"/><path d="M4 11l5.5-5.5M5.8 5.5h3.7v3.7"/>',
  'stairs-down': '<path d="M3 6.5h4.5V11H12v4.5h4.5V20H21"/><path d="M14.5 4L20 9.5M20 5.8v3.7h-3.7"/>',
  'escalator-up': '<path d="M3 20h4L16.5 8H21"/><path d="M3 15.5h2.5L15 3.5h6" stroke-opacity=".5"/><path d="M15 20l5-5M16.5 15H20v3.5"/>',
  'escalator-down': '<path d="M3 20h4L16.5 8H21"/><path d="M3 15.5h2.5L15 3.5h6" stroke-opacity=".5"/><path d="M20 15l-5 5M15 16.5V20h3.5"/>',
  // Lift call panel: big up and down arrows in a frame.
  lift: '<path d="M5 2.5h14v19H5z"/><path d="M12 5l4.5 5.5h-9zM12 19l4.5-5.5h-9z" S/>',
  // ── Rooms ──
  sofa: '<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><path d="M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z"/><path d="M5 17v2.5M19 17v2.5"/>',
  kitchen: '<path d="M4 10h16v5.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 15.5z"/><path d="M4 12.5H2M20 12.5h2"/><path d="M7.5 10a4.5 4.5 0 0 1 9 0"/><path d="M12 4.5v1"/>',
  bed: '<path d="M3 19V6"/><path d="M3 14h18v5"/><path d="M5.5 11.5h4v2.5h-4z"/><path d="M12 14v-3.5h5.5A3.5 3.5 0 0 1 21 14"/>',
  bath: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5z"/><path d="M6 12V6a2 2 0 0 1 3.6-1.2"/><path d="M7 19l-1 2M17 19l1 2"/>',
  dining: '<path d="M6 3v6a2 2 0 0 0 4 0V3M8 3v18"/><path d="M17.5 21V3c-2.2 1.6-3.5 4.3-3.5 7.5h3.5"/>',
  balcony: '<path d="M8 9V4h8v5"/><path d="M3 12h18M3 21h18M6 12v9M10 12v9M14 12v9M18 12v9"/>',
  garden: '<path d="M12 3a5 5 0 0 0-4.7 6.7A4 4 0 0 0 9 17h6a4 4 0 0 0 1.7-7.3A5 5 0 0 0 12 3z"/><path d="M12 12v9M9 21h6"/>',
  car: '<path d="M4 16v-3.5L6.5 7h11l2.5 5.5V16z"/><path d="M4 12.5h16"/><path d="M6.5 16v2.5M17.5 16v2.5"/>',
  // ── Hospitality ──
  reception: '<path d="M6 16.5a6 6 0 0 1 12 0"/><path d="M4 16.5h16M3 20h18"/><path d="M12 10.5V8M10.3 8h3.4"/>',
  bar: '<path d="M4 4h16l-8 9z"/><path d="M12 13v7M8 20h8"/><path d="M8.5 7.5h7" stroke-opacity=".5"/>',
  pool: '<path d="M2 8c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/><path d="M2 13c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/><path d="M2 18c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/>',
  spa: '<path d="M12 4.5c2.6 2.6 2.6 9.6 0 13.5-2.6-3.9-2.6-10.9 0-13.5z"/><path d="M12 18c-4.2 0-8-2.6-9-7 3.6 0 6.6 1.6 8 4.2"/><path d="M12 18c4.2 0 8-2.6 9-7-3.6 0-6.6 1.6-8 4.2"/>',
  gym: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  meeting: '<path d="M3 4h18v11H3z"/><path d="M12 15v3M8 21l4-3 4 3"/><path d="M7 11.5l3-3 2.5 2 4-4"/>',
  parking: '<path d="M8.5 20V4h5a4.75 4.75 0 0 1 0 9.5h-5"/>',
  // ── Health ──
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.5" r="1.3" S/>',
  emergency: '<path d="M2 12h4.5L9 5.5l4.5 13 3-8.5 1.5 2H22"/>',
  pharmacy: '<path d="M10.6 3.6a4.9 4.9 0 0 1 6.9 6.9l-7 7a4.9 4.9 0 0 1-6.9-6.9z"/><path d="M7.1 7.1l6.9 6.9"/>',
  lab: '<path d="M9 3h6M10 3v6.2l-5 8.8a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8.8V3"/><path d="M7.2 15h9.6"/>',
  xray: '<path d="M4 3h16v18H4z"/><path d="M12 6v12"/><path d="M7.5 8.5c1.6 0 2.8.5 4.5 1.6 1.7-1.1 2.9-1.6 4.5-1.6M7.5 12c1.6 0 2.8.5 4.5 1.6 1.7-1.1 2.9-1.6 4.5-1.6M8 15.5c1.4 0 2.4.4 4 1.3 1.6-.9 2.6-1.3 4-1.3"/>',
  maternity: '<path d="M3 10h15a6.5 6.5 0 0 1-6.5 7h-2A6.5 6.5 0 0 1 3 10z"/><path d="M3 10a7.5 7.5 0 0 1 7.5-7.5V10"/><path d="M18 10l2-4h2"/><circle cx="7" cy="20" r="1.6"/><circle cx="15" cy="20" r="1.6"/>',
  toilets: '<circle cx="6.5" cy="4.5" r="1.9" S/><path d="M4 8.2h5v6.3H7.9V21H5.1v-6.5H4z" S/>'
    + '<path d="M12 3v18" stroke-opacity=".5"/>'
    + '<circle cx="17.5" cy="4.5" r="1.9" S/><path d="M16 8.2h3l2 7.3h-2.1V21h-2.8v-5.5H14z" S/>',
  money: '<path d="M2 6h20v12H2z"/><circle cx="12" cy="12" r="3"/><path d="M5.5 9v.01M18.5 15v.01"/>',
  // ── Work ──
  production: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  stores: '<path d="M3 3v18M21 3v18M3 12h18M3 21h18"/><path d="M6 8h5v4H6zM13 6.5h5V12h-5zM7 16h6v5H7z"/>',
  loading: '<path d="M2 6h12v10H2z"/><path d="M14 9h4l3 3.5V16h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  control: '<path d="M3 4h18v12H3z"/><path d="M8 20h8M12 16v4"/><path d="M6 12.5l3-3 2.5 2L15 8l3 3"/>',
  ppe: '<path d="M4 16a8 8 0 0 1 16 0"/><path d="M2 16h20v2.5H2z"/><path d="M10 8.5V12M14 8.5V12M10 8.5a2 2 0 0 1 4 0"/>',
  office: '<path d="M3 7h18v13H3z"/><path d="M9 7V4.5h6V7"/><path d="M3 12.5h18"/>',
  cafe: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 10.5h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8.5 3.5v2.5M12.5 3.5v2.5"/>',
  shops: '<path d="M5 8h14l-1 13H6z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
  supermarket: '<path d="M2 4h3l2.5 11h11l2-8H6.2"/><circle cx="9" cy="19.5" r="1.6"/><circle cx="17" cy="19.5" r="1.6"/>',
  library: '<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3"/>',
} as const

export type NavSymbol = keyof typeof NAV_SYMBOLS

/** A sign plate carrying one destination symbol. */
function signWith(symbol: NavSymbol): string {
  const body = NAV_SYMBOLS[symbol].replace(/ S\/>/g, ' fill="I" stroke="none"/>')
  return SIGN + `<g transform="translate(5.4 5.9) scale(0.8)" fill="none" stroke="I" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</g>`
}

function glyphSource(glyph: FloorGlyph): string {
  switch (glyph) {
    // Disc-only glyphs: the public viewer draws an invisible tap area instead
    // (glyphBody's discOnly), the editor this pin so it can be dragged.
    case 'beacon': case 'ring': case 'pin': return PIN
    case 'up': return '<path d="M15 2L28 17.5H20.5V38H9.5V17.5H2Z" fill="F" stroke="I" stroke-width="2" stroke-linejoin="round"/>'
    case 'down': return '<path d="M15 39L28 23.5H20.5V2H9.5V23.5H2Z" fill="F" stroke="I" stroke-width="2" stroke-linejoin="round"/>'
    default: {
      const symbol = glyph.startsWith('sign-') ? glyph.slice(5) : glyph
      return symbol in NAV_SYMBOLS ? signWith(symbol as NavSymbol) : PIN
    }
  }
}

function paint(svg: string, color: NavColor): string {
  return svg.replace(/"F"/g, `"${color.fill}"`).replace(/"I"/g, `"${color.ink}"`)
}

/** Floor label as saved: 1-3 letters or digits ("G", "1", "LG", "B2"), else none. */
export function cleanFloorLabel(label: string | null | undefined): string {
  const t = String(label ?? '').trim().toUpperCase()
  return /^[A-Z0-9]{1,3}$/.test(t) ? t : ''
}

/**
 * Floor badge at the glyph's top right: the floor this takes you to, like the
 * lit number on a lift panel. Always white on charcoal whatever the hotspot
 * colour, so it reads the same on every plate. System font (an SVG used as an
 * image can't load web fonts).
 */
function floorBadge(label: string): string {
  const w = 7 + 5.6 * label.length
  const x = 31 - w
  return `<rect x="${x.toFixed(1)}" y="-3" width="${w.toFixed(1)}" height="11" rx="5.5" fill="#1f2937" stroke="#ffffff" stroke-width="1.5"/>`
    + `<text x="${(x + w / 2).toFixed(1)}" y="5.6" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="8.5" font-weight="700" fill="#ffffff">${label}</text>`
}

/**
 * The glyph's SVG body (no <svg> wrapper) in this colour. discOnly: the
 * public viewer's beacon and ring, which show no pin, only a tap area.
 * floorLabel: badge on floor-change glyphs (ignored on the others).
 */
export function glyphBody(glyph: FloorGlyph, colorKey: string | null | undefined, discOnly = false, floorLabel?: string | null): string {
  if (discOnly && DISC_ONLY_GLYPHS.has(glyph)) {
    return '<rect x="0" y="0" width="30" height="40" fill="#000" fill-opacity="0.004"/>'
  }
  const label = FLOOR_CHANGE_GLYPHS.has(glyph) ? cleanFloorLabel(floorLabel) : ''
  return paint(glyphSource(glyph), navColor(colorKey)) + (label ? floorBadge(label) : '')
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
    const disc = '<ellipse cx="24" cy="38" rx="17" ry="6" fill="#ffffff" fill-opacity="0.35" stroke="#ffffff" stroke-width="2.5"/>'
      + '<ellipse cx="24" cy="38" rx="4.5" ry="1.6" fill="#ffffff"/>'
    body = disc + `<g transform="translate(12 6.8) scale(0.8)">${paint(glyphSource(glyph), c)}</g>`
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
