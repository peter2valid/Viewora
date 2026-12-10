// What a screen shows, from what the owner pastes or uploads.
//
// Every link is normalised before it is saved, and the backend
// (viewora-backend src/routes/hotspots.ts, ScreenSchema) accepts only these
// normalised forms, so a screen can never frame an arbitrary website.
// Pure functions: unit-tested in tests/screenSources.test.ts.

import type { ScreenConfig, ScreenSource } from '../../domain/hotspot/index'

export type ParseResult = { ok: true; src: string; note?: string } | { ok: false; error: string }

// ── YouTube ─────────────────────────────────────────────────────────────

const YT_ID = /^[\w-]{11}$/

/** The video id and start second of a YouTube link (watch, youtu.be, shorts, live, embed), or null. */
export function youtubeParts(input: string | null | undefined): { id: string; start: number } | null {
  const url = toUrl(input)
  if (!url) return null
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v')
    else {
      const m = /^\/(?:embed|shorts|live|v)\/([\w-]{11})/.exec(url.pathname)
      id = m ? m[1]! : null
    }
  }
  if (!id || !YT_ID.test(id)) return null
  return { id, start: parseStart(url.searchParams.get('t') ?? url.searchParams.get('start')) }
}

function parseStart(t: string | null): number {
  if (!t) return 0
  if (/^\d+$/.test(t)) return Math.min(86_400, Number(t))
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t)
  if (!m || !m[0]) return 0
  return Math.min(86_400, Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0))
}

export function parseYouTube(input: string): ParseResult {
  const p = youtubeParts(input.trim())
  if (!p) return { ok: false, error: "That isn't a YouTube video link. On YouTube, press Share and copy the link." }
  return { ok: true, src: `https://www.youtube.com/watch?v=${p.id}${p.start ? `&t=${p.start}` : ''}` }
}

export interface EmbedOptions {
  /** Starts silent (the screen plays as part of the room). */
  auto: boolean
  /** The player's own controls: only when the page can't drive it (an iPhone that refuses sound). */
  controls?: boolean
  /** Start here (seconds) instead of the link's own start. */
  start?: number
  /** The page's origin, so the player answers the page's commands (sound, pause). */
  origin?: string
}

/**
 * A player the page drives through postMessage: it always starts playing (silent
 * when auto), loops, and shows no controls of its own, so the screen's own
 * controls are the only ones visitors see.
 */
export function youtubeEmbed(src: string, o: EmbedOptions): string | null {
  const p = youtubeParts(src)
  if (!p) return null
  const q = new URLSearchParams({
    playsinline: '1', rel: '0', modestbranding: '1', iv_load_policy: '3', enablejsapi: '1',
    autoplay: '1', loop: '1', playlist: p.id, controls: o.controls ? '1' : '0', disablekb: o.controls ? '0' : '1',
  })
  if (o.auto) q.set('mute', '1')
  const start = o.start ?? p.start
  if (start) q.set('start', String(Math.floor(start)))
  if (o.origin) q.set('origin', o.origin)
  return `https://www.youtube-nocookie.com/embed/${p.id}?${q}`
}

/** Thumbnails, best first. maxres is missing on some videos (it then serves a 120 px placeholder). */
export function youtubeThumbs(src: string): string[] {
  const p = youtubeParts(src)
  return p ? [`https://i.ytimg.com/vi/${p.id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${p.id}/hqdefault.jpg`] : []
}

// ── Vimeo ───────────────────────────────────────────────────────────────

/** The id (and private-link hash) of a Vimeo link, or null. */
export function vimeoParts(input: string | null | undefined): { id: string; hash: string } | null {
  const url = toUrl(input)
  if (!url) return null
  const host = url.hostname.replace(/^www\./, '')
  let m: RegExpExecArray | null = null
  if (host === 'vimeo.com') m = /^\/(?:channels\/[\w-]+\/|groups\/[\w-]+\/videos\/|video\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?\/?$/.exec(url.pathname)
  else if (host === 'player.vimeo.com') m = /^\/video\/(\d{5,12})\/?$/.exec(url.pathname)
  if (!m) return null
  const hash = (m[2] ?? url.searchParams.get('h') ?? '').toLowerCase()
  return { id: m[1]!, hash: /^[0-9a-f]{6,20}$/.test(hash) ? hash : '' }
}

export function parseVimeo(input: string): ParseResult {
  const p = vimeoParts(input.trim())
  if (!p) return { ok: false, error: "That isn't a Vimeo video link. On Vimeo, press Share and copy the link." }
  return { ok: true, src: `https://player.vimeo.com/video/${p.id}${p.hash ? `?h=${p.hash}` : ''}` }
}

export function vimeoEmbed(src: string, o: EmbedOptions): string | null {
  const p = vimeoParts(src)
  if (!p) return null
  const q = new URLSearchParams({ playsinline: '1', dnt: '1', title: '0', byline: '0', portrait: '0', autoplay: '1', loop: '1', autopause: '0', api: '1' })
  if (p.hash) q.set('h', p.hash)
  if (o.auto) q.set('muted', '1')
  if (!o.controls) q.set('controls', '0')
  const t = o.start ? `#t=${Math.floor(o.start)}s` : ''
  return `https://player.vimeo.com/video/${p.id}?${q}${t}`
}

/** Vimeo's public oEmbed (no key) gives the poster picture. */
export function vimeoOembed(src: string): string | null {
  const p = vimeoParts(src)
  if (!p) return null
  const page = `https://vimeo.com/${p.id}${p.hash ? `/${p.hash}` : ''}`
  return `https://vimeo.com/api/oembed.json?width=1280&url=${encodeURIComponent(page)}`
}

// ── Google Maps ─────────────────────────────────────────────────────────

const MAPS_EMBED = /^https:\/\/www\.google\.com\/maps\/embed\?pb=[\w!.%*\-:,+]{10,4000}$/
const MAPS_Q = /^https:\/\/maps\.google\.com\/maps\?q=[^\s"'<>&]{1,400}(&z=\d{1,2})?(&t=k)?&output=embed$/

/** Saved map addresses are one of these two shapes (the backend checks the same). */
export function isMapsEmbed(src: string): boolean {
  return MAPS_EMBED.test(src) || MAPS_Q.test(src)
}

function mapsQuery(q: string, zoom: number | null, satellite: boolean): string {
  const z = zoom ? `&z=${Math.max(1, Math.min(21, Math.round(zoom)))}` : ''
  return `https://maps.google.com/maps?q=${encodeURIComponent(q).replace(/%2C/g, ',')}${z}${satellite ? '&t=k' : ''}&output=embed`
}

/**
 * Accepts: Google's "Embed a map" code (or its src), a google.com/maps link
 * (place, search, @lat,lng or ?q=), coordinates like -1.2921, 36.8219, or a
 * place name. Short maps.app.goo.gl links can't be read without opening them.
 */
export function parseMaps(input: string, satellite = false): ParseResult {
  let raw = input.trim()
  if (!raw) return { ok: false, error: 'Paste a Google Maps link, the "Embed a map" code, coordinates or a place name.' }
  const iframe = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(raw)
  if (iframe) raw = iframe[1]!.replace(/&amp;/g, '&')
  else if (/^<|<\/?[a-z]/i.test(raw)) return { ok: false, error: 'That code is not a Google Maps embed. In Google Maps choose Share, then Embed a map, and copy the HTML.' }

  if (/^https:\/\/www\.google\.com\/maps\/embed\?pb=/.test(raw)) {
    return MAPS_EMBED.test(raw)
      ? { ok: true, src: raw, note: satellite ? 'Embed codes keep the view chosen in Google Maps; pick Satellite there before copying.' : undefined }
      : { ok: false, error: 'That embed code looks cut short. Copy the whole HTML again.' }
  }

  const coords = /^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(raw)
  if (coords) {
    const lat = Number(coords[1]), lng = Number(coords[2])
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ok: false, error: 'Those coordinates are out of range. Use latitude, longitude, e.g. -1.2921, 36.8219' }
    return { ok: true, src: mapsQuery(`${lat},${lng}`, 16, satellite) }
  }

  if (/^https?:\/\//i.test(raw)) {
    const url = toUrl(raw)
    if (!url) return { ok: false, error: "That link can't be read. Copy it again from Google Maps." }
    const host = url.hostname.replace(/^www\./, '')
    if (host === 'maps.app.goo.gl' || host === 'goo.gl') {
      return { ok: false, error: 'Short links can\'t be read. Open the link, then copy the full address from the browser bar, or use Share → Embed a map.' }
    }
    if (!/^(maps\.)?google\.[a-z.]{2,6}$/.test(host)) return { ok: false, error: 'Only Google Maps links work here.' }
    const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/.exec(url.pathname)
    const zoom = at?.[3] ? Number(at[3]) : null
    const place = /\/maps\/(?:place|search)\/([^/@]+)/.exec(url.pathname)?.[1]
    const q = url.searchParams.get('q') || url.searchParams.get('query') || url.searchParams.get('destination')
    if (place) {
      const name = safeDecode(place).replace(/\+/g, ' ').trim()
      // The pin's coordinates make the place exact; the name labels the pin.
      const label = name.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
      return { ok: true, src: mapsQuery(at ? `${at[1]},${at[2]} (${label})` : name, zoom ?? 16, satellite) }
    }
    if (q) return { ok: true, src: mapsQuery(q.trim().slice(0, 200), zoom ?? 15, satellite) }
    if (at) return { ok: true, src: mapsQuery(`${at[1]},${at[2]}`, zoom ?? 16, satellite) }
    return { ok: false, error: 'That Google Maps link has no place in it. Search for the place first, then copy the link.' }
  }

  if (raw.length > 200) return { ok: false, error: 'That is too long for a place name. Paste a Google Maps link instead.' }
  return { ok: true, src: mapsQuery(raw, 15, satellite) }
}

/** The saved map with its satellite setting changed (only the q= form has one). */
export function withSatellite(src: string, satellite: boolean): string {
  if (!MAPS_Q.test(src)) return src
  const base = src.replace(/&t=k/, '')
  return satellite ? base.replace(/&output=embed$/, '&t=k&output=embed') : base
}

export const isSatellite = (src: string) => /&t=k&output=embed$/.test(src)

// ── Uploads ─────────────────────────────────────────────────────────────

/** Pictures and video files are uploads (or https links to them). */
export function parseFileLink(input: string, kind: 'image' | 'video'): ParseResult {
  const url = toUrl(input.trim())
  if (!url || url.protocol !== 'https:') return { ok: false, error: kind === 'image' ? 'Upload a picture.' : 'Upload a video file.' }
  return { ok: true, src: url.toString() }
}

// ── Shared ──────────────────────────────────────────────────────────────

export function parseSource(source: ScreenSource, input: string, satellite = false): ParseResult {
  switch (source) {
    case 'youtube': return parseYouTube(input)
    case 'vimeo': return parseVimeo(input)
    case 'maps': return parseMaps(input, satellite)
    case 'image': return parseFileLink(input, 'image')
    case 'video': return parseFileLink(input, 'video')
  }
}

/** Saved config read back from the API: null if it isn't one we can show. */
export function cleanScreen(raw: any): ScreenConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const source = raw.source as ScreenSource
  const src = typeof raw.src === 'string' ? raw.src : ''
  const valid =
    source === 'youtube' ? !!youtubeParts(src)
    : source === 'vimeo' ? !!vimeoParts(src)
    : source === 'maps' ? isMapsEmbed(src)
    : source === 'image' || source === 'video' ? /^https:\/\//.test(src)
    : false
  if (!valid) return null
  return {
    source,
    src,
    fit: raw.fit === 'contain' ? 'contain' : 'cover',
    frame: raw.frame === 'bezel' || raw.frame === 'mat' ? raw.frame : 'none',
    // Videos play silently in the room unless the owner chose to wait for a tap.
    play: raw.play === 'tap' ? 'tap' : 'auto',
  }
}

/** Sources visitors play or move (they take a tap before they take touches). */
export const isPlayable = (s: ScreenSource) => s === 'youtube' || s === 'vimeo' || s === 'video'

function toUrl(input: string | null | undefined): URL | null {
  if (!input) return null
  try {
    const u = new URL(input)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u : null
  } catch { return null }
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}
