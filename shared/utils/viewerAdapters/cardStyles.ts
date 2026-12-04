// Info hotspots drawn as one of five animated cards, adapted from the
// Marzipano "Hotspot styles" demo (https://www.marzipano.net/demos/hotspot-styles/,
// Copyright 2016 Google Inc., Apache License 2.0). The CSS is in
// assets/css/main.css under "Hotspot card styles".
//
// Each opens on a click or tap and stays open, like the standard info card
// (the viewer adds .vhs-info--active); a click anywhere else closes it. A mouse
// over a closed one only lifts it a little, so it reads as clickable.

import { NAV_COLORS, navColor } from '../navGlyphs'
import { isMediaLightboxOpen, openMediaLightbox, youtubeId, youtubeThumb } from './mediaLightbox'
import { HOTSPOT_ICONS_BY_KEY } from '../hotspotIcons'

export type CardStyle = 'reveal' | 'bubble' | 'note' | 'flip' | 'tip'

export const CARD_STYLES: Array<{ key: CardStyle; label: string; hint: string }> = [
  { key: 'reveal', label: 'Photo card', hint: 'A round button that grows into a card with the cover image and the name.' },
  { key: 'bubble', label: 'Bubble', hint: 'A speech bubble with the name that opens into a dark circle with the text.' },
  { key: 'note', label: 'Ring note', hint: 'A white ring that pulses, with the text in a box above it.' },
  { key: 'flip', label: 'Flip disc', hint: 'A round picture that flips over to show the name and text.' },
  { key: 'tip', label: 'Side tip', hint: 'A round "i" that slides a card out to the side, with the name and image.' },
]

/**
 * The Marzipano icon each look uses, as in the demo (photo -> camera, the
 * "Human" bubble -> person, the tooltip -> info). The ring note draws its own ring.
 */
export const LOOK_ICON: Record<CardStyle, string | null> = {
  reveal: 'mz-camera', bubble: 'mz-person', note: null, flip: 'mz-info', tip: 'mz-info',
}

/** Card looks only take Marzipano icons; anything else (an older saved icon) gives the look's own. */
export function cardIconKey(style: CardStyle, icon: string | null | undefined): string | null {
  return icon && icon.startsWith('mz-') ? icon : LOOK_ICON[style]
}

const HEX = /^#[0-9a-f]{6}$/i

/** A card colour: one of the six named ones, or any #rrggbb (its text colour picked for contrast). */
export function cardAccent(v: string | null | undefined): { fill: string; ink: string } {
  if (v && HEX.test(v)) {
    const n = parseInt(v.slice(1), 16)
    const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
    return { fill: v, ink: lum > 0.6 ? '#111111' : '#ffffff' }
  }
  const c = navColor(v && NAV_COLORS.some(k => k.key === v) ? v : 'blue')
  return { fill: c.fill, ink: c.ink }
}

/** The icon's colour: white (as drawn), dark, or any #rrggbb. */
export function cardIconTint(v: string | null | undefined): string | null {
  if (v === 'dark') return '#1d2127'
  return v && HEX.test(v) ? v : null
}

export function isCardStyle(v: unknown): v is CardStyle {
  return v === 'reveal' || v === 'bubble' || v === 'note' || v === 'flip' || v === 'tip'
}

export interface CardHotspot {
  id: string
  type: string
  label?: string
  description?: string
  imageUrl?: string
  url?: string
  cardStyle?: string
  cardColor?: string
  videoUrl?: string
  /** An icon from the picker; drawn in place of the look's own camera / "i". */
  icon?: string | null
  cardIconColor?: string
  /** Label Style "Bold" (the colour is the card's own, so text stays readable). */
  labelBold?: boolean
  /** Size, as the standard pin's (1 = normal). */
  scale?: number
  /** Editor: drawn open while it's being edited. */
  previewOpen?: boolean
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
/** Only http(s) images, quoted for a CSS url(). */
const safeImg = (u: string | undefined) => (u && /^https?:\/\//i.test(u) ? u.replace(/["'()\\\s]/g, encodeURIComponent) : '')

const ICON_CAMERA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 3.5 7.6 5.5H4.5A2.5 2.5 0 0 0 2 8v10a2.5 2.5 0 0 0 2.5 2.5h15A2.5 2.5 0 0 0 22 18V8a2.5 2.5 0 0 0-2.5-2.5h-3.1L15 3.5H9Zm3 4.5a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>'
const ICON_INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="6.5" r="1.9" fill="currentColor"/><path d="M12 11v8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'

/** The marker's element for an info hotspot with a card style. */
export function buildCardStyleEl(h: CardHotspot): HTMLElement {
  const style: CardStyle = isCardStyle(h.cardStyle) ? h.cardStyle : 'reveal'
  const c = cardAccent(h.cardColor)
  const title = esc(h.label || 'Point of interest')
  const text = esc(h.description || '')
  const img = safeImg(h.imageUrl)
  const link = h.url && /^https?:\/\//i.test(h.url) ? esc(h.url) : ''
  const more = link ? `<a class="vhs-card__link" href="${link}" target="_blank" rel="noopener noreferrer">Open link</a>` : ''
  const yt = youtubeId(h.videoUrl)
  const iconUrl = HOTSPOT_ICONS_BY_KEY[cardIconKey(style, h.icon) || ''] || ''
  const tint = cardIconTint(h.cardIconColor)
  // A coloured icon: the picture used as a mask, filled with the colour.
  const pic = !iconUrl ? ''
    : tint ? `<span class="vhs-card__ico" style="-webkit-mask:url('${esc(iconUrl)}') center/contain no-repeat;mask:url('${esc(iconUrl)}') center/contain no-repeat;background:${tint}"></span>`
      : `<img src="${esc(iconUrl)}" alt="" draggable="false">`
  const camera = pic || ICON_CAMERA
  const info = pic || ICON_INFO
  // A video: its YouTube still with a play button, in place of the picture.
  const shot = yt ? safeImg(youtubeThumb(yt)) : img
  const play = yt ? `<span class="vhs-card__play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></span>` : ''
  const picture = (cls = 'vhs-card__img') => shot
    ? `<button type="button" class="${cls} vhs-card__media" style="background-image:url('${shot}')" aria-label="${yt ? `Play the video: ${title}` : `See the picture full screen: ${title}`}">${play}</button>`
    : ''

  const wrap = document.createElement('div')
  // A colour picked on purpose also colours the Bubble and the Ring note (white by default).
  wrap.className = `vhs-info vhs-card vhs-card--${style}${pic ? ' vhs-card--icon' : ''}${h.cardColor ? ' vhs-card--tinted' : ''}${h.labelBold ? ' vhs-card--bold' : ''}`
  wrap.setAttribute('data-vhs-type', h.type)
  wrap.setAttribute('data-vhs-id', h.id)
  if (link) wrap.setAttribute('data-vhs-url', link)
  const scale = Math.min(3, Math.max(0.4, Number(h.scale) || 1))
  if (scale !== 1) {
    wrap.style.transform = `scale(${scale})`
    wrap.style.transformOrigin = 'center center'
  }
  if (h.previewOpen) wrap.classList.add('vhs-info--active')
  wrap.style.setProperty('--vhs-acc', c.fill)
  wrap.style.setProperty('--vhs-acc-ink', c.ink)
  wrap.setAttribute('role', 'button')
  wrap.setAttribute('aria-label', h.label || 'Point of interest')

  if (style === 'reveal') {
    wrap.innerHTML = `
      <div class="vhs-card__box">
        <span class="vhs-card__glyph">${camera}</span>
        <div class="vhs-card__body">
          ${picture()}
          <p class="vhs-card__title">${title}</p>
          ${text && !shot ? `<p class="vhs-card__text">${text}</p>` : ''}
          ${more}
        </div>
      </div>`
  } else if (style === 'bubble') {
    wrap.innerHTML = `
      <div class="vhs-card__box">
        <p class="vhs-card__title">${title}</p>
        <span class="vhs-card__glyph">${info}</span>
        ${text ? `<p class="vhs-card__text">${text}</p>` : ''}
        ${shot ? `<button type="button" class="vhs-card__link vhs-card__media">${yt ? 'Play video' : 'See picture'}</button>` : ''}
        ${more}
      </div>`
  } else if (style === 'note') {
    wrap.innerHTML = `
      <div class="vhs-card__ring"><span class="vhs-card__dot"></span></div>
      <div class="vhs-card__box">
        <p class="vhs-card__title">${title}</p>
        ${picture()}
        ${text ? `<p class="vhs-card__text">${text}</p>` : ''}
        ${more}
      </div>`
  } else if (style === 'flip') {
    wrap.innerHTML = `
      <div class="vhs-card__face"${shot ? ` style="background-image:url('${shot}')"` : ''}>${shot ? '' : `<span class="vhs-card__glyph">${info}</span>`}</div>
      <div class="vhs-card__box">
        <p class="vhs-card__title">${title}</p>
        ${text ? `<p class="vhs-card__text">${text}</p>` : ''}
        ${shot ? `<button type="button" class="vhs-card__link vhs-card__media">${yt ? 'Play video' : 'See picture'}</button>` : ''}
        ${more}
      </div>`
  } else {
    wrap.innerHTML = `
      <div class="vhs-card__ring"><span class="vhs-card__dot">${info}</span></div>
      <div class="vhs-card__box">
        <p class="vhs-card__title">${title}</p>
        ${picture()}
        ${text ? `<p class="vhs-card__text">${text}</p>` : ''}
        ${more}
      </div>`
  }

  // As the standard card: clicks inside stay inside, and presses on the open
  // card don't start a drag of the panorama (or close it).
  wrap.addEventListener('click', (e: Event) => e.stopPropagation())
  const box = wrap.querySelector('.vhs-card__box') as HTMLElement | null
  if (box) {
    const stop = (e: Event) => { if (wrap.classList.contains('vhs-info--active')) e.stopPropagation() }
    box.addEventListener('mousedown', stop)
    box.addEventListener('touchstart', stop, { passive: true })
  }
  // The picture (or video still) opens full screen. In the photo card the
  // camera does too, once the card is open.
  // The picture opens full screen on the second tap only: the first opens the
  // card (in the viewer, on select-marker, which lands before this click), so
  // what counts is whether the card was open when the press began.
  let openAtPress = false
  const notePress = () => { openAtPress = wrap.classList.contains('vhs-info--active') || !!h.previewOpen }
  wrap.addEventListener('pointerdown', notePress, true)
  const openMedia = (e: Event) => {
    e.stopPropagation()
    e.preventDefault()
    if (!openAtPress) return
    // The viewer's own tap on the open card may have opened it already.
    if (isMediaLightboxOpen()) return
    openMediaLightbox(yt ? { youtube: h.videoUrl } : { image: h.imageUrl }, h.label || 'Point of interest')
  }
  if (shot) {
    wrap.querySelectorAll('.vhs-card__media').forEach(b => b.addEventListener('click', openMedia))
    const cam = style === 'reveal' ? wrap.querySelector('.vhs-card__glyph') : null
    cam?.addEventListener('click', openMedia)
  }
  return wrap
}
