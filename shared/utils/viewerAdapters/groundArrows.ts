// Ground arrows: a ring of thick white chevrons lying on the floor near the
// bottom of the view, one per direction you can walk, like the arrows in a
// street-level map viewer. The ring turns as the camera turns (each arrow keeps
// pointing at its room) and tilts with the camera's pitch. Tap or click one to
// walk there; keyboard users can Tab to them.
//
// Drawn with CSS 3D transforms on real <button>s over the panorama, not in the
// WebGL scene: crisp at any size, cheap on low-end phones, and accessible.
// Each chevron has three layers (shadow, grey side, white top) a few pixels
// apart in depth, so it reads as a solid piece seen from above.

import type { PsvViewerHandle } from './psvAdapter'
import {
  angleDiff, CHEVRON_ASPECT, groundArrowMetrics, groundArrowPose, groundArrows, MERGE_ANGLE, projectRingPoint,
  ringReach, RING_EYE_RAISE, RING_GAP, RING_PERSPECTIVE, smallestGap, spreadYaws, type ArrowLink,
} from './groundArrowLayout'

export interface GroundArrowsController {
  /** Brighten the arrow pointing this way (the mouse cursor's target), or none. */
  highlightYaw: (yaw: number | null) => void
  destroy: () => void
}

const STYLE_ID = 'vo-ground-arrows-style'
// One permanent Street View-style silhouette. Direction is communicated only
// by rotating this chevron around the ring; the SVG path never changes.
// Two identical arms, mirror images, mitred on the centre line: the outer
// point sits straight above the inner notch, each arm is the same thickness
// all along, and its far end is cut upright, parallel to that joint. (The old
// arms had slanted, uneven end cuts, so the joint looked lopsided close up.)
export const GROUND_ARROW_CHEVRON = 'M50 4 L94 36 L94 56 L50 24 L6 56 L6 36 Z'
const DEPTH_PX = 5

const CSS = `
.vo-ground-arrows-active .psv-virtual-tour-arrows,
.vo-ground-arrows-active .psv-virtual-tour-arrow { display: none !important; }
.vo-ga { --vo-ga-icon: 72px; --vo-ga-height: 40px; --vo-ga-hit-w: 76px; --vo-ga-hit-h: 64px; position: absolute; left: 50%; bottom: 196px;
  width: 0; height: 0; z-index: 30; pointer-events: none; perspective: ${RING_PERSPECTIVE}px; perspective-origin: 50% -${RING_EYE_RAISE}px; }
.vo-ga--hidden .vo-ga__plane { opacity: 0; }
.vo-ga--hidden .vo-ga__btn { pointer-events: none; }
.vo-ga__plane { position: absolute; left: 0; top: 0; width: 0; height: 0;
  transform-style: preserve-3d; transition: opacity 160ms ease; }
.vo-ga__arm { position: absolute; left: 0; top: 0; width: 0; height: 0; transform-style: preserve-3d; }
/* The tap area is the chevron's own footprint plus a margin front and back
   (the floor is seen edge-on, so depth is what gets thin), never wider than
   the chevron: two neighbours on the ring can't steal each other's taps. */
.vo-ga__btn { position: absolute; left: calc(var(--vo-ga-hit-w) / -2); top: calc(var(--vo-ga-hit-h) / -2);
  width: var(--vo-ga-hit-w); height: var(--vo-ga-hit-h);
  padding: 0; border: 0; background: transparent; cursor: pointer; pointer-events: auto;
  transform-style: preserve-3d; transform-origin: center; -webkit-tap-highlight-color: transparent; outline: none; }
.vo-ga__chev { position: absolute; left: calc((var(--vo-ga-hit-w) - var(--vo-ga-icon)) / 2);
  top: calc((var(--vo-ga-hit-h) - var(--vo-ga-height)) / 2); width: var(--vo-ga-icon); height: var(--vo-ga-height);
  transform-style: preserve-3d; transition: transform 150ms ease; }
.vo-ga__chev svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.vo-ga__shadow { transform: translateZ(0); filter: blur(3px); opacity: 0.45; }
.vo-ga__side { transform: translateZ(${DEPTH_PX / 2}px); }
.vo-ga__top { transform: translateZ(${DEPTH_PX}px); }
.vo-ga__top path { fill: #f3f4f6; transition: fill 150ms ease; }
.vo-ga__btn:hover .vo-ga__chev, .vo-ga__btn--on .vo-ga__chev { transform: scale(1.12); }
.vo-ga__btn:hover .vo-ga__top path, .vo-ga__btn--on .vo-ga__top path { fill: #fff; }
.vo-ga__btn:active .vo-ga__chev { transform: scale(0.96); }
.vo-ga__btn:focus-visible .vo-ga__top path { fill: #fff; stroke: #2563eb; stroke-width: 5; }
.vo-ga__label { position: absolute; left: 0; bottom: calc(var(--vo-ga-icon) * .78); transform: translateX(-50%);
  padding: 4px 10px; border-radius: 999px; white-space: nowrap; pointer-events: none;
  background: rgba(17, 24, 39, 0.82); color: #fff; font: 600 12px/1.4 system-ui, -apple-system, sans-serif;
  opacity: 0; transition: opacity 120ms ease; }
.vo-ga__label--on { opacity: 1; }
/* Name tags on fanned arrows (two rooms in nearly the same direction): flat
   on the screen, just below each arrow, so a tap goes where it says. */
.vo-ga__tag { position: absolute; left: 0; top: 0; max-width: 120px; padding: 2px 8px; border-radius: 999px;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; pointer-events: none;
  background: rgba(17, 24, 39, 0.72); color: #fff; font: 600 11px/1.4 system-ui, -apple-system, sans-serif;
  transition: opacity 160ms ease; }
.vo-ga--hidden .vo-ga__tag { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .vo-ga__plane, .vo-ga__chev, .vo-ga__top path, .vo-ga__label, .vo-ga__tag { transition: none; }
}
`

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const s = document.createElement('style')
  s.id = STYLE_ID
  s.textContent = CSS
  document.head.appendChild(s)
}

function layer(cls: string, fill: string): string {
  return `<svg class="${cls}" viewBox="0 0 100 56" aria-hidden="true"><path d="${GROUND_ARROW_CHEVRON}" fill="${fill}" stroke-linejoin="round"/></svg>`
}

export function attachGroundArrows(
  handle: PsvViewerHandle,
  opts: {
    getLinks: (sceneId: string) => ArrowLink[]
    isBlocked: () => boolean
    onWalk: (targetSceneId: string, yaw: number) => void
  },
): GroundArrowsController | null {
  const viewer = handle.viewer
  const vt: any = viewer?.getPlugin?.('virtual-tour')
  const container: HTMLElement | undefined = viewer?.container
  if (!viewer || !vt || !container || typeof document === 'undefined') return null
  ensureStyle()

  const root = document.createElement('div')
  // psv--capture-event: PSV ignores mousedown/touchstart in here. Otherwise it
  // starts a press on touchstart and calls preventDefault() on touchend, which
  // cancels the tap's click on phones, so the arrows did nothing when tapped.
  root.className = 'vo-ga vo-ga--hidden psv--capture-event'
  root.setAttribute('role', 'group')
  root.setAttribute('aria-label', 'Walk to a nearby spot')
  const plane = document.createElement('div')
  plane.className = 'vo-ga__plane'
  const label = document.createElement('div')
  label.className = 'vo-ga__label'
  label.setAttribute('aria-hidden', 'true')
  root.append(plane, label)
  container.appendChild(root)
  // Our arrow ring replaces PSV's own circular arrows. Keeping both was the
  // source of the doubled controls whenever the scene dock was collapsed.
  container.classList.add('vo-ground-arrows-active')

  let arrows: { link: ArrowLink; btn: HTMLButtonElement; arm: HTMLElement; drawYaw: number; tag: HTMLElement | null }[] = []
  let gap = Math.PI
  let hovered: ArrowLink | null = null
  let highlighted: ArrowLink | null = null
  let frame = 0
  let destroyed = false

  function showLabel() {
    // Only for the arrow under the mouse or keyboard focus: the floor cursor
    // already names its own target next to the mouse.
    const l = hovered
    label.textContent = l?.name ?? ''
    label.classList.toggle('vo-ga__label--on', !!l)
  }

  function build(sceneId: string | null | undefined) {
    plane.textContent = ''
    hovered = highlighted = null
    showLabel()
    root.querySelectorAll('.vo-ga__tag').forEach(t => t.remove())
    const links = sceneId ? groundArrows(opts.getLinks(sceneId)) : []
    // Rooms in nearly the same direction: fan their arrows apart.
    const drawn = spreadYaws(links.map(l => l.yaw))
    gap = smallestGap(drawn)
    arrows = links.map((link, i) => {
      const arm = document.createElement('div')
      arm.className = 'vo-ga__arm'
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'vo-ga__btn'
      btn.setAttribute('aria-label', `Walk to ${link.name}`)
      const chev = document.createElement('span')
      chev.className = 'vo-ga__chev'
      chev.innerHTML = layer('vo-ga__shadow', '#000') + layer('vo-ga__side', '#9aa1ab') + layer('vo-ga__top', '#f3f4f6')
      btn.appendChild(chev)
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (!opts.isBlocked()) opts.onWalk(link.targetSceneId, link.yaw)
      })
      // Keep PSV from starting a drag (and the floor cursor from clicking) under the arrow.
      const stop = (e: Event) => e.stopPropagation()
      btn.addEventListener('pointerdown', stop)
      btn.addEventListener('mousedown', stop)
      btn.addEventListener('touchstart', stop, { passive: true })
      btn.addEventListener('mouseenter', () => { hovered = link; showLabel() })
      btn.addEventListener('mouseleave', () => { if (hovered === link) hovered = null; showLabel() })
      btn.addEventListener('focus', () => { hovered = link; showLabel() })
      btn.addEventListener('blur', () => { if (hovered === link) hovered = null; showLabel() })
      arm.appendChild(btn)
      plane.appendChild(arm)
      // Moved off its doorway: say where it goes.
      let tag: HTMLElement | null = null
      if (Math.abs(angleDiff(drawn[i], link.yaw)) > 0.05) {
        tag = document.createElement('div')
        tag.className = 'vo-ga__tag'
        tag.setAttribute('aria-hidden', 'true')
        tag.textContent = link.name
        root.appendChild(tag)
      }
      return { link, btn, arm, drawYaw: drawn[i], tag }
    })
    place()
  }

  /**
   * How far up from the viewer's bottom the things under the ring reach: the
   * open dock, the folded dock's button, the "Powered by" badge. Only those
   * across the ring's own width count.
   */
  function measuredClearance(halfWidth: number): number {
    const viewerRoot = container!.closest('.public-viewer') ?? container!
    const cr = container!.getBoundingClientRect()
    const mid = cr.left + cr.width / 2
    let clear = 0
    for (const el of viewerRoot.querySelectorAll<HTMLElement>('.glass-dock-container, .glass-dock-expand-trigger, .vo-powered')) {
      if (el.classList.contains('glass-dock-container--collapsed') || el.getClientRects().length === 0) continue
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue
      const r = el.getBoundingClientRect()
      if (r.right <= mid - halfWidth || r.left >= mid + halfWidth || r.top >= cr.bottom || r.bottom <= cr.top) continue
      clear = Math.max(clear, cr.bottom - r.top)
    }
    return clear
  }

  /** Turn and tilt the ring to match the camera. */
  function place() {
    frame = 0
    if (destroyed) return
    const pos = viewer.getPosition?.() ?? { yaw: 0, pitch: 0 }
    const height = container!.clientHeight
    const width = container!.clientWidth
    // The ring's widest reach sideways (a bigger ring for fanned arrows included).
    const clearance = measuredClearance(Math.min(width / 2, 160))
    const metrics = groundArrowMetrics(width, height, arrows.length, clearance, gap)
    // Lowest the ring may go as the camera tilts: its lowest arrow just clears
    // what's under it (worked out for this tilt, so it holds while turning).
    const tilt = groundArrowPose(pos.pitch, height, metrics.bottom).tilt
    const floor = clearance > 0
      ? clearance + ringReach(metrics.radius, metrics.icon, tilt) + RING_GAP
      : Math.max(56, height * 0.1)
    const pose = groundArrowPose(pos.pitch, height, metrics.bottom, floor)
    const depth = Math.round(metrics.icon * CHEVRON_ASPECT)
    root.style.bottom = `${pose.bottom}px`
    root.style.setProperty('--vo-ga-icon', `${metrics.icon}px`)
    root.style.setProperty('--vo-ga-height', `${depth}px`)
    root.style.setProperty('--vo-ga-hit-w', `${metrics.icon}px`)
    root.style.setProperty('--vo-ga-hit-h', `${Math.max(48, depth + 28)}px`)
    plane.style.transform = `rotateX(${pose.tilt.toFixed(2)}deg)`
    for (const a of arrows) {
      const rel = angleDiff(a.drawYaw, pos.yaw)
      const degrees = (rel * 180) / Math.PI
      // Rotate the unchanged chevron with its arm so it always points along
      // the destination direction, exactly like a ground navigation marker.
      a.arm.style.transform = `rotateZ(${degrees.toFixed(2)}deg) translateY(${-metrics.radius}px)`
      if (a.tag) {
        // Same projection as the CSS 3D ring: the tag sits just above its
        // arrow (into the ring for one behind you, so never on the dock).
        const p = projectRingPoint(metrics.radius * Math.sin(rel), -metrics.radius * Math.cos(rel), pose.tilt)
        const off = (depth / 2) * p.scale * Math.cos((pose.tilt * Math.PI) / 180) + 4
        a.tag.style.transform = `translate(-50%, -100%) translate(${p.x.toFixed(1)}px, ${(p.y - off).toFixed(1)}px)`
      }
    }
    const blocked = opts.isBlocked() || arrows.length === 0
    root.classList.toggle('vo-ga--hidden', blocked)
  }

  function schedule() {
    if (!frame && !destroyed) frame = requestAnimationFrame(() => {
      try { place() } catch (err) { console.warn('[Viewora] Ground arrows update failed', err) }
    })
  }

  const onNodeChanged = (e: any) => {
    try { build(e?.node?.id ?? vt.getCurrentNode?.()?.id) } catch (err) { console.warn('[Viewora] Ground arrows failed', err) }
  }
  viewer.addEventListener('position-updated', schedule)
  viewer.addEventListener('size-updated', schedule)
  vt.addEventListener('node-changed', onNodeChanged)
  // Transitions, VR, hidden controls… aren't events here: check a few times a second.
  const poll = window.setInterval(schedule, 250)

  if (!vt.state?.loadingNode) build(vt.getCurrentNode?.()?.id)

  return {
    highlightYaw(yaw) {
      let best: ArrowLink | null = null
      if (yaw !== null) {
        let bestD = MERGE_ANGLE
        for (const a of arrows) {
          const d = Math.abs(angleDiff(a.link.yaw, yaw))
          if (d < bestD) { bestD = d; best = a.link }
        }
      }
      if (best === highlighted) return
      highlighted = best
      for (const a of arrows) a.btn.classList.toggle('vo-ga__btn--on', a.link === best)
      showLabel()
    },
    destroy() {
      destroyed = true
      if (frame) cancelAnimationFrame(frame)
      clearInterval(poll)
      viewer.removeEventListener('position-updated', schedule)
      viewer.removeEventListener('size-updated', schedule)
      vt.removeEventListener('node-changed', onNodeChanged)
      container!.classList.remove('vo-ground-arrows-active')
      root.remove()
    },
  }
}
