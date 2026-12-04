// A 360° video played in place of the tour's photo (photo → video → photo).
//
// A second Photo Sphere Viewer, with the equirectangular video adapter, laid
// over the tour's viewer. It opens facing exactly where the visitor was
// looking (same yaw, pitch and zoom range), so the room seems to come alive
// rather than cut to something else, and it fades in only once the first
// frame is decoded: until then the photo stays up and the visit's bar says
// it is loading. When it closes, the tour's viewer is turned to where the
// visitor ended up looking in the video, then the video fades out and its
// viewer is destroyed (WebGL context, texture and <video> released).
//
// The visitor can look around while it plays; pointer and wheel events stop
// at the layer so the photo underneath doesn't turn too. Everything PSV-ish
// is imported on first use: tours without videos never download it.

export interface VideoStageView { yaw: number; pitch: number; zoom: number }

export interface VideoStageOptions {
  /** Where the visitor is looking now (radians, PSV zoom 0–100). */
  view: VideoStageView
  /** The tour viewer's vertical field of view range, so zoom levels mean the same here. */
  minFov: number
  maxFov: number
  muted: boolean
  /** Seconds into the video (Resume after Pause). */
  from?: number
  onTime?: (t: number, duration: number) => void
  /** true while it waits for data mid-play. */
  onBuffering?: (waiting: boolean) => void
  /** The browser would only play it silently (no tap yet): it plays muted, and says so. */
  onSoundBlocked?: () => void
}

export interface VideoStage {
  readonly url: string
  /** Resolves once it is showing and playing; rejects when it can't load or play. */
  readonly ready: Promise<void>
  /** Resolves when it plays to the end. */
  readonly ended: Promise<void>
  play(): Promise<void>
  pause(): void
  seek(seconds: number): void
  setMuted(muted: boolean): void
  /** Where the visitor is looking in the video. */
  view(): VideoStageView | null
  currentTime(): number
  duration(): number
  /** Fades out (ms) and releases everything. Safe to call twice. */
  destroy(fadeMs?: number): Promise<void>
}

const FADE_MS = 450
/** Not a single frame after this long: treat it as failed (slow mobile data gets this long). */
const LOAD_TIMEOUT_MS = 25000

export function prefersReducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

/** Opens a video stage over `host` (the tour viewer's container). */
/** PSV's own loader ("Loading…") would sit in the middle of the video: the visit's bar says it instead. */
function ensureStyle() {
  if (document.getElementById('vw-video-stage-style')) return
  const st = document.createElement('style')
  st.id = 'vw-video-stage-style'
  st.textContent = '.vw-video-stage .psv-loader-container{display:none!important}'
  document.head.appendChild(st)
}

export function openVideoStage(host: HTMLElement, url: string, opts: VideoStageOptions): VideoStage {
  ensureStyle()
  const layer = document.createElement('div')
  layer.className = 'vw-video-stage'
  layer.setAttribute('aria-hidden', 'true') // the visit's bar describes it
  Object.assign(layer.style, {
    position: 'absolute', inset: '0', zIndex: '40', opacity: '0', pointerEvents: 'none',
    transition: `opacity ${prefersReducedMotion() ? 150 : FADE_MS}ms ease`, background: 'transparent',
  } satisfies Partial<CSSStyleDeclaration>)
  // Dragging the video must not also turn the photo underneath.
  for (const ev of ['pointerdown', 'mousedown', 'touchstart', 'wheel', 'click', 'dblclick', 'contextmenu']) {
    layer.addEventListener(ev, e => e.stopPropagation())
  }
  host.appendChild(layer)

  const video = document.createElement('video')
  video.crossOrigin = 'anonymous'
  video.playsInline = true
  video.setAttribute('playsinline', '')
  video.setAttribute('webkit-playsinline', '')
  video.preload = 'auto'
  video.muted = opts.muted
  video.src = url

  let viewer: any = null
  let dead = false
  let endedResolve!: () => void
  const ended = new Promise<void>((r) => { endedResolve = r })
  const onEnded = () => endedResolve()
  const onTime = () => opts.onTime?.(video.currentTime, video.duration || 0)
  const onWaiting = () => opts.onBuffering?.(true)
  const onPlaying = () => opts.onBuffering?.(false)
  video.addEventListener('ended', onEnded)
  video.addEventListener('timeupdate', onTime)
  video.addEventListener('waiting', onWaiting)
  video.addEventListener('playing', onPlaying)

  /** Play with sound if allowed, else silently (and say so). */
  async function play(): Promise<void> {
    if (dead) return
    try {
      await video.play()
    } catch (e: any) {
      if (e?.name !== 'NotAllowedError' || video.muted) throw e
      video.muted = true
      opts.onSoundBlocked?.()
      await video.play()
    }
  }

  const ready = (async () => {
    const [{ Viewer }, { EquirectangularVideoAdapter }, { VideoPlugin }] = await Promise.all([
      import('@photo-sphere-viewer/core'),
      import('@photo-sphere-viewer/equirectangular-video-adapter'),
      import('@photo-sphere-viewer/video-plugin'),
      // PSV checks its plugins' stylesheets are loaded (the plugin's own UI is off).
      import('@photo-sphere-viewer/video-plugin/index.css').catch(() => null),
    ])
    if (dead) throw new Error('closed')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), LOAD_TIMEOUT_MS)
      const fail = () => { clearTimeout(timer); reject(new Error('video error')) }
      video.addEventListener('error', fail, { once: true })
      try {
        viewer = new Viewer({
          container: layer,
          adapter: [EquirectangularVideoAdapter, { autoplay: false, muted: opts.muted }] as any,
          panorama: { source: video },
          plugins: [[VideoPlugin, { progressbar: false, bigbutton: false }]] as any,
          navbar: false,
          loadingImg: null,
          loadingTxt: '',
          keyboard: false,
          mousewheelCtrlKey: false,
          defaultYaw: opts.view.yaw,
          defaultPitch: opts.view.pitch,
          defaultZoomLvl: opts.view.zoom,
          minFov: opts.minFov,
          maxFov: opts.maxFov,
        } as any)
      } catch (e) { clearTimeout(timer); reject(e); return }
      // PSV sends every keydown on the page to its plugins, whatever `keyboard`
      // says: the video plugin would toggle play on Space, right after the
      // visit's own Space paused it. The visit's bar owns play / pause.
      try { const vp = viewer.getPlugin('video'); if (vp) viewer.removeEventListener('key-press', vp) } catch { /* noop */ }
      viewer.addEventListener('ready', async () => {
        try { const vp = viewer.getPlugin('video'); if (vp) viewer.removeEventListener('key-press', vp) } catch { /* noop */ }
        try {
          if (opts.from && Number.isFinite(opts.from)) video.currentTime = opts.from
          await play()
          // Show it once a frame is really on screen, not a black sphere.
          await firstFrame(video)
          clearTimeout(timer)
          video.removeEventListener('error', fail)
          if (dead) return reject(new Error('closed'))
          layer.style.pointerEvents = 'auto'
          layer.style.opacity = '1'
          resolve()
        } catch (e) { clearTimeout(timer); reject(e) }
      }, { once: true })
    })
  })()
  ready.catch(() => { /* the caller decides; destroy() still cleans up */ })

  async function destroy(fadeMs = prefersReducedMotion() ? 150 : FADE_MS): Promise<void> {
    if (dead) return
    dead = true
    video.removeEventListener('ended', onEnded)
    video.removeEventListener('timeupdate', onTime)
    video.removeEventListener('waiting', onWaiting)
    video.removeEventListener('playing', onPlaying)
    layer.style.pointerEvents = 'none'
    if (layer.style.opacity === '1' && fadeMs > 0) {
      layer.style.transition = `opacity ${fadeMs}ms ease`
      layer.style.opacity = '0'
      await new Promise(r => setTimeout(r, fadeMs))
    }
    try { video.pause() } catch { /* noop */ }
    try { viewer?.destroy() } catch { /* half-built */ }
    viewer = null
    video.removeAttribute('src')
    try { video.load() } catch { /* frees the decoder */ }
    layer.remove()
  }

  return {
    url,
    ready,
    ended,
    play,
    pause: () => { try { video.pause() } catch { /* noop */ } },
    seek: (t) => {
      if (!Number.isFinite(t)) return
      const d = video.duration
      video.currentTime = Math.max(0, Number.isFinite(d) && d > 0 ? Math.min(t, d - 0.05) : t)
    },
    setMuted: (m) => { video.muted = m },
    view: () => {
      if (!viewer) return null
      try {
        const p = viewer.getPosition()
        return { yaw: p.yaw, pitch: p.pitch, zoom: viewer.getZoomLevel() }
      } catch { return null }
    },
    currentTime: () => video.currentTime || 0,
    duration: () => (Number.isFinite(video.duration) ? video.duration : 0),
    destroy,
  }
}

/** Resolves once the video has a decoded frame to show (or very soon after it starts playing). */
function firstFrame(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => {
    const v = video as any
    if (typeof v.requestVideoFrameCallback === 'function') {
      v.requestVideoFrameCallback(() => resolve())
      setTimeout(resolve, 1500) // some browsers don't call it for a paused / hidden element
    } else if (video.readyState >= 2) {
      resolve()
    } else {
      video.addEventListener('loadeddata', () => resolve(), { once: true })
      setTimeout(resolve, 1500)
    }
  })
}
