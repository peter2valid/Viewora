// WCAG 2.2 luminance & contrast helpers for customizable viewer branding.
// Pure math — no DOM dependency, so both UI and unit tests can import it.

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

export interface Rgb {
  r: number
  g: number
  b: number
}

export function isValidHex(value: string | null | undefined): boolean {
  return typeof value === 'string' && HEX_RE.test(value.trim())
}

export function normalizeHex(value: string | null | undefined, fallback = '#141a21'): string {
  if (!isValidHex(value)) return fallback
  const raw = value!.trim().slice(1).toLowerCase()
  if (raw.length === 3) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
  }
  return `#${raw}`
}

export function hexToRgb(hex: string, fallback = '#141a21'): Rgb {
  const full = normalizeHex(hex, fallback).slice(1)
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  }
}

export function hexToRgba(hex: string, opacity: number): string {
  const { r, g, b } = hexToRgb(hex)
  const a = Math.max(0, Math.min(1, Number.isFinite(opacity) ? opacity : 0.85))
  return `rgba(${r}, ${g}, ${b}, ${Math.round(a * 100) / 100})`
}

function srgbToLinear(channel: number): number {
  const c = Math.max(0, Math.min(255, channel)) / 255
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b)
}

/** Alpha-composite `fg` over `bg` (used to estimate contrast over translucent dark/light scenes). */
export function compositeRgb(fg: Rgb, opacity: number, bg: Rgb): Rgb {
  const a = Math.max(0, Math.min(1, opacity))
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
  }
}

export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexToRgb(hexA))
  const lb = relativeLuminance(hexToRgb(hexB))
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100
}

export function contrastRatioRgb(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100
}

/** Pick `#ffffff` or `#0f172a` whichever gives stronger WCAG contrast on `bgHex`. */
export function readableTextColor(bgHex: string, opacity = 1): '#ffffff' | '#0f172a' {
  const fg = hexToRgb(bgHex)
  // For translucent overlays over 360° photos, assume mid-dark backdrop conservatively.
  const effective = compositeRgb(fg, opacity, { r: 24, g: 28, b: 34 })
  const onWhite = contrastRatioRgb(effective, { r: 255, g: 255, b: 255 })
  const onDark = contrastRatioRgb(effective, { r: 15, g: 23, b: 42 })
  return onWhite >= onDark ? '#ffffff' : '#0f172a'
}

export type WcagLevel = 'AAA' | 'AA' | 'AA-large' | 'fail'

export function wcagRating(ratio: number): WcagLevel {
  if (ratio >= 7) return 'AAA'
  if (ratio >= 4.5) return 'AA'
  if (ratio >= 3) return 'AA-large'
  return 'fail'
}

/** Whether a color reads as visually light (used for muted/border token choice). */
export function isLightColor(hex: string, opacity = 1): boolean {
  const effective = compositeRgb(hexToRgb(hex), opacity, { r: 24, g: 28, b: 34 })
  return relativeLuminance(effective) > 0.42
}
