// Opening animation (Tour Settings → "Opening animation", viewer_options.intro = 'planet').
//
// Photo Sphere Viewer's own intro recipe: the first room opens as a "little
// planet" (looking straight down, zoomed out, fisheye) and one utils.Animation
// eases pitch, yaw, zoom and fisheye into the room's start view. Off by default:
// since 2026-11-23 nothing moves the camera on load unless the owner asks.
//
// The visitor always wins: the first pointer, wheel or key stops it where it
// is (the fisheye eases out in 150 ms so nothing jumps), and so does any walk
// to another room (vtWalkToNode calls stopIntro).

import { utils } from '@photo-sphere-viewer/core'

export { introSkipReason, type IntroEnv } from '~/shared/utils/introRules'

export const INTRO_MS = 2400
/**
 * How far the camera has come up from the floor before tiles load. Before that
 * it looks at the floor through a fisheye: PSV queued 76-107 tiles there and
 * fetched floor tiles ahead of the room the visitor ends up facing.
 */
const TILES_FROM = 0.8
/** Little planet: straight down, widest view, PSV fisheye 2 (the official demo's values). */
const PLANET = { pitch: -Math.PI / 2, zoom: 0, fisheye: 2, turn: -Math.PI / 2 }

// Markers and the ground-arrow ring sit in the page, not the 3D scene, and don't
// follow the fisheye camera mid-move (a door outline drifted off its door). They
// stay out of sight while the room settles and fade back in after.
const STYLE_ID = 'vo-intro-style'
const PLAYING = 'vo-intro-playing'
const REVEAL = 'vo-intro-reveal'
function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return
  const el = document.createElement('style')
  el.id = STYLE_ID
  el.textContent = `
.${PLAYING} .psv-markers, .${PLAYING} .vo-ga { opacity: 0 !important; pointer-events: none !important; }
.${REVEAL} .psv-markers, .${REVEAL} .vo-ga { animation: vo-intro-in 180ms ease-out; }
@keyframes vo-intro-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .${REVEAL} .psv-markers, .${REVEAL} .vo-ga { animation: none; } }
`
  document.head.appendChild(el)
}

type Pose = { yaw: number; pitch: number; zoom: number }
type Running = { stop: (snap: boolean) => void }
const running = new WeakMap<object, Running>()

/**
 * Stop the opening animation on this viewer, if it is playing. `snap`: drop the
 * fisheye at once (a walk is about to move the camera itself).
 */
export function stopIntro(viewer: object | null | undefined, snap = false): void {
  if (viewer) running.get(viewer)?.stop(snap)
}

/**
 * Put the viewer in the little-planet pose now (call before the room is shown)
 * and ease into `target` after `delayMs`. Resolves true if it played to the end,
 * false if the visitor (or a walk) stopped it.
 */
// The mouse and touch events that follow the press which stopped the
// animation are kept from the viewer too, so that press only stops it.
const PRESS_EVENTS = ['mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'pointerup'] as const
function swallowPress(el: HTMLElement) {
  const stop = (e: Event) => {
    e.stopPropagation()
    if (e.type === 'click' || e.type === 'touchend') setTimeout(off, 0)
  }
  const off = () => { for (const t of PRESS_EVENTS) el.removeEventListener(t, stop, true) }
  for (const t of PRESS_EVENTS) el.addEventListener(t, stop, true)
  setTimeout(off, 600)
}

export function playIntro(viewer: any, target: Pose, opts: { delayMs?: number; durationMs?: number } = {}): Promise<boolean> {
  const container: HTMLElement | undefined = viewer?.container
  if (!viewer || !container) return Promise.resolve(false)
  stopIntro(viewer)
  ensureStyle()
  container.classList.remove(REVEAL)
  container.classList.add(PLAYING)

  // A camera move already under way (an entry turn) would otherwise resume
  // the moment the animation is stopped, and swing the view away.
  void viewer.stopAnimation?.()
  const startYaw = target.yaw + PLANET.turn
  const pose = (p: { yaw: number; pitch: number; zoom: number; fisheye: number }) => {
    viewer.setOption('fisheye', p.fisheye)
    viewer.rotate({ yaw: p.yaw, pitch: p.pitch })
    viewer.zoom(p.zoom)
  }
  // No tiles for the little planet (tiled viewer only; other adapters don't
  // have the switch). Held before the pose: its camera move would queue them.
  const adapter = viewer.adapter
  let holding = typeof adapter?.vwHoldTiles === 'function'
  const releaseTiles = () => {
    if (!holding) return
    holding = false
    clearTimeout(releaseTimer)
    try { adapter.vwHoldTiles(false) } catch { /* viewer gone */ }
  }
  if (holding) adapter.vwHoldTiles(true)
  // Fallback: the end of the animation, in case its frames run late.
  const releaseTimer = setTimeout(releaseTiles, (opts.delayMs ?? 0) + (opts.durationMs ?? INTRO_MS) + 200)
  pose({ yaw: startYaw, pitch: PLANET.pitch, zoom: PLANET.zoom, fisheye: PLANET.fisheye })

  let fisheye = PLANET.fisheye
  let finished = false
  let resolve: (played: boolean) => void = () => {}
  const done = new Promise<boolean>(r => { resolve = r })

  const anim = new utils.Animation({
    properties: {
      yaw: { start: startYaw, end: target.yaw },
      pitch: { start: PLANET.pitch, end: target.pitch },
      zoom: { start: PLANET.zoom, end: target.zoom },
      fisheye: { start: PLANET.fisheye, end: 0 },
    },
    delay: opts.delayMs ?? 0,
    duration: opts.durationMs ?? INTRO_MS,
    easing: 'inOutCubic',
    onTick: (p: { yaw: number; pitch: number; zoom: number; fisheye: number }) => {
      fisheye = p.fisheye
      pose(p)
      const rise = target.pitch - PLANET.pitch
      if (holding && (rise <= 0 || (p.pitch - PLANET.pitch) / rise >= TILES_FROM)) releaseTiles()
    },
  })

  const cleanup = () => {
    running.delete(viewer)
    container.removeEventListener('pointerdown', interrupt, true)
    container.removeEventListener('wheel', interrupt, true)
    window.removeEventListener('keydown', interrupt, true)
    viewer.removeEventListener?.('panorama-load', interrupt)
  }
  const finish = (played: boolean) => {
    if (finished) return
    finished = true
    cleanup()
    releaseTiles()
    container.classList.remove(PLAYING)
    container.classList.add(REVEAL)
    setTimeout(() => container.classList.remove(REVEAL), 250)
    resolve(played)
  }

  // Stopped part-way: keep the view where it is, but ease the fisheye out
  // quickly so the room doesn't snap from bent to straight.
  function interrupt(snap: unknown = false) {
    if (finished) return
    // The press that stops the animation only stops it: it doesn't also reach
    // the viewer, where it would count as a click on whatever is under it (a door).
    if (snap instanceof Event && snap.type === 'pointerdown') {
      snap.stopPropagation()
      swallowPress(container)
    }
    anim.cancel()
    void viewer.stopAnimation?.()
    if (snap === true) viewer.setOption('fisheye', 0)
    else if (fisheye > 0.001) {
      const from = fisheye
      void new utils.Animation({
        properties: { f: { start: from, end: 0 } },
        duration: 150,
        easing: 'outQuad',
        onTick: (p: { f: number }) => viewer.setOption('fisheye', p.f),
      })
    }
    finish(false)
  }

  container.addEventListener('pointerdown', interrupt, true)
  container.addEventListener('wheel', interrupt, { capture: true, passive: true })
  window.addEventListener('keydown', interrupt, true)
  viewer.addEventListener?.('panorama-load', interrupt)
  running.set(viewer, { stop: (snap) => interrupt(snap) })

  anim.then((completed: boolean) => {
    if (!completed) return
    viewer.setOption('fisheye', 0)
    finish(true)
  })
  return done
}
