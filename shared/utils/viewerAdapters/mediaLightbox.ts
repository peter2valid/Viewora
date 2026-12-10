// Full-screen view of an info hotspot's picture or YouTube video, opened
// from its card. One at a time; closes on ✕, Esc or a tap outside it.
// The video is only loaded when opened (youtube-nocookie, with controls),
// so cards cost nothing on slow data until someone asks to watch.

/** The 11-character id of a YouTube link (watch, youtu.be, embed, shorts), or null. */
export function youtubeId(url: string | null | undefined): string | null {
  if (!url) return null
  const m = url.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)
  return m ? m[1]! : null
}

export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`

let openBox: HTMLElement | null = null

/** A picture or video is showing full screen. */
export function isMediaLightboxOpen(): boolean { return !!openBox }

export function closeMediaLightbox(): void {
  if (!openBox) return
  const box = openBox
  openBox = null
  box.remove()
  document.removeEventListener('keydown', onKey, true)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.stopPropagation(); closeMediaLightbox() }
}

/**
 * iframe: an embed address already checked by the caller (screens: a
 * normalised Vimeo or Google Maps address); video: an uploaded video file.
 * map: the iframe is a map (fills the screen instead of 16:9).
 */
export function openMediaLightbox(media: { image?: string; youtube?: string; iframe?: string; video?: string; map?: boolean }, title: string): void {
  closeMediaLightbox()
  const ytId = media.youtube ? youtubeId(media.youtube) : null
  if (!ytId && !media.image && !media.iframe && !media.video) return
  const box = document.createElement('div')
  box.className = 'vhs-lb'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-modal', 'true')
  box.setAttribute('aria-label', title)
  const stage = document.createElement('div')
  const frameSrc = ytId ? `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&playsinline=1` : media.iframe
  stage.className = frameSrc || media.video ? `vhs-lb__stage vhs-lb__stage--video${media.map ? ' vhs-lb__stage--map' : ''}` : 'vhs-lb__stage'
  if (frameSrc) {
    const f = document.createElement('iframe')
    f.src = frameSrc
    f.title = title
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    f.allowFullscreen = true
    f.referrerPolicy = media.map ? 'no-referrer-when-downgrade' : 'strict-origin-when-cross-origin'
    stage.append(f)
  } else if (media.video) {
    const v = document.createElement('video')
    v.src = media.video
    v.controls = true
    v.autoplay = true
    v.playsInline = true
    v.setAttribute('aria-label', title)
    v.onerror = () => { stage.textContent = 'This video could not be loaded.'; stage.classList.add('vhs-lb__stage--err') }
    stage.append(v)
  } else {
    const img = document.createElement('img')
    img.src = media.image!
    img.alt = title
    img.decoding = 'async'
    img.onerror = () => { stage.textContent = 'This picture could not be loaded.'; stage.classList.add('vhs-lb__stage--err') }
    stage.append(img)
  }
  const cap = document.createElement('p')
  cap.className = 'vhs-lb__cap'
  cap.textContent = title
  const x = document.createElement('button')
  x.type = 'button'
  x.className = 'vhs-lb__x'
  x.setAttribute('aria-label', 'Close')
  x.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>'
  x.addEventListener('click', (e) => { e.stopPropagation(); closeMediaLightbox() })
  box.append(stage, cap, x)
  // The tour underneath mustn't turn or take the tap.
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'click']) {
    box.addEventListener(t, (e) => {
      e.stopPropagation()
      if (t === 'click' && e.target === box) closeMediaLightbox()
    }, t === 'touchstart' || t === 'wheel' ? { passive: true } : undefined)
  }
  // In full screen only the full-screen element shows: open inside it.
  ;(document.fullscreenElement ?? document.body).append(box)
  openBox = box
  document.addEventListener('keydown', onKey, true)
  x.focus({ preventScroll: true })
}
