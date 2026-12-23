// Ground arrows: thick white chevrons lying on the floor, one per direction
// you can walk, like the arrows in a street-level map viewer.
//
// Like Street View, they are a heads-up layer: a small ring lying on an
// imaginary floor, seen by its own fixed virtual camera (groundArrowLayout.ts
// arrowRing), at one fixed spot low in the middle of the screen. Only the
// heading turns it, so each arrow keeps pointing at its room; looking up or
// down, zooming or resizing the photo never moves, grows or stretches it.
// The arrow ahead and the one behind show side by side. Size and spacing
// follow the device (groundArrowMetrics).
//
// Drawn as SVG polygons over the panorama (crisp, cheap on low-end phones),
// with an invisible real <button> over each one for taps, keyboard and screen
// readers. Each chevron is one thin slab: a soft shadow, grey side walls and a
// white top, so it reads as one solid piece (never two outlines).

import type { PsvViewerHandle } from './psvAdapter'
import {
  angleDiff, arrowOnScreen, arrowRing, groundArrowMetrics, groundArrows, HOVER_GROW, MERGE_ANGLE,
  RING_GAP, ringOpacity, ringReachPx, ringViewAngle, smallestGap, spreadYaws, THICKNESS_SHARE, type ArrowLink,
} from './groundArrowLayout'
export { GROUND_ARROW_CHEVRON } from './groundArrowLayout'

export interface GroundArrowsController {
  /** Brighten the arrow pointing this way (the mouse cursor's target), or none. */
  highlightYaw: (yaw: number | null) => void
  /** Where the arrows start, px from the top of the view; null while there are none to see or tap. */
  top: () => number | null
  /** Walk by the arrow nearest to straight ahead, as if it had been tapped. */
  walkAhead: () => void
  destroy: () => void
}

const STYLE_ID = 'vo-ground-arrows-style'
const SVG_NS = 'http://www.w3.org/2000/svg'
/** Smallest tap target (px), even for a far, flattened arrow. */
const MIN_HIT = 48

const CSS = `
.vo-ground-arrows-active .psv-virtual-tour-arrows,
.vo-ground-arrows-active .psv-virtual-tour-arrow { display: none !important; }
.vo-ga { position: absolute; inset: 0; z-index: 30; pointer-events: none; overflow: hidden; contain: strict; }
.vo-ga--hidden .vo-ga__svg { opacity: 0 !important; }
.vo-ga--hidden .vo-ga__btn { pointer-events: none; visibility: hidden; }
.vo-ga__svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; transition: opacity 160ms ease; }
.vo-ga__shadow { fill: #000; opacity: 0.4; filter: blur(3px); }
.vo-ga__side { fill: #4b5563; stroke: #4b5563; stroke-width: 1; stroke-linejoin: round; }
.vo-ga__top { fill: #f3f4f6; stroke: #f3f4f6; stroke-width: 1; stroke-linejoin: round; transition: fill 120ms ease; }
.vo-ga__top--on { fill: #fff; stroke: #fff; }
.vo-ga__top--focus { stroke: #2563eb; stroke-width: 4; }
.vo-ga__btn { position: absolute; left: 0; top: 0; padding: 0; transition: none !important; border: 0; background: transparent; cursor: pointer; pointer-events: auto;
  -webkit-tap-highlight-color: transparent; outline: none; }
.vo-ga__btn--off { pointer-events: none; visibility: hidden; }
.vo-ga__label { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%);
  padding: 4px 10px; border-radius: 999px; white-space: nowrap; pointer-events: none;
  background: rgba(17, 24, 39, 0.82); color: #fff; font: 600 12px/1.4 system-ui, -apple-system, sans-serif;
  opacity: 0; transition: opacity 120ms ease; }
.vo-ga__label--on { opacity: 1; }
@media (prefers-reduced-motion: reduce) {
  .vo-ga__svg, .vo-ga__top, .vo-ga__label { transition: none; }
}
`

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const s = document.createElement('style')
  s.id = STYLE_ID
  s.textContent = CSS
  document.head.appendChild(s)
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, cls: string): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag)
  el.setAttribute('class', cls)
  return el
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
  const svg = svgEl('svg', 'vo-ga__svg')
  svg.setAttribute('aria-hidden', 'true')
  const buttons = document.createElement('div')
  const label = document.createElement('div')
  label.className = 'vo-ga__label'
  label.setAttribute('aria-hidden', 'true')
  root.append(svg, buttons, label)
  container.appendChild(root)
  // Our floor arrows replace PSV's own circular arrows. Keeping both was the
  // source of the doubled controls whenever the scene dock was collapsed.
  container.classList.add('vo-ground-arrows-active')

  type Drawn = {
    link: ArrowLink; drawYaw: number; btn: HTMLButtonElement
    shadow: SVGPolygonElement; side: SVGPathElement; top: SVGPolygonElement
    /** Where its label goes (top centre of the drawn arrow), or null when off screen. */
    anchor: { x: number; y: number } | null
  }
  let arrows: Drawn[] = []
  let focused: ArrowLink | null = null
  let gap = Math.PI

  let hovered: ArrowLink | null = null
  let highlighted: ArrowLink | null = null
  let frame = 0
  let destroyed = false
  // Measured off the page only when something may have moved (the poll, a
  // resize, a new room), never per camera frame: reading the page right after
  // drawing the arrows makes the browser lay it all out again, several times a
  // frame. That was most of the cost of dragging a tour on a phone.
  let layout: { width: number; height: number; clearance: number } | null = null
  /** What the arrows were last drawn for: the same again draws nothing. */
  let drawnKey = ''

  function showLabel() {
    // Only for the arrow under the mouse or keyboard focus: the floor cursor
    // already names its own target next to the mouse.
    const a = hovered ? arrows.find(x => x.link === hovered) : undefined
    label.textContent = a?.link.name ?? ''
    const on = !!a?.anchor
    label.classList.toggle('vo-ga__label--on', on)
    if (a?.anchor) label.style.transform = `translate(${Math.round(a.anchor.x)}px, ${Math.round(a.anchor.y - 8)}px) translate(-50%, -100%)`
  }

  function build(sceneId: string | null | undefined) {
    svg.textContent = ''
    buttons.textContent = ''
    hovered = highlighted = focused = null
    const links = sceneId ? groundArrows(opts.getLinks(sceneId)) : []
    // Rooms in nearly the same direction: fan their arrows apart.
    const drawn = spreadYaws(links.map(l => l.yaw))
    gap = smallestGap(drawn)
    layout = null
    drawnKey = ''
    arrows = links.map((link, i) => {
      const shadow = svgEl('polygon', 'vo-ga__shadow')
      const side = svgEl('path', 'vo-ga__side')
      const top = svgEl('polygon', 'vo-ga__top')
      svg.append(shadow, side, top)
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'vo-ga__btn'
      btn.setAttribute('aria-label', `Walk to ${link.name}`)
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        if (!opts.isBlocked()) opts.onWalk(link.targetSceneId, link.yaw)
      })
      // Keep PSV from starting a drag (and the floor cursor from clicking) under the arrow.
      const stop = (e: Event) => e.stopPropagation()
      btn.addEventListener('pointerdown', stop)
      btn.addEventListener('mousedown', stop)
      btn.addEventListener('touchstart', stop, { passive: true })
      btn.addEventListener('mouseenter', () => { hovered = link; schedule() })
      btn.addEventListener('mouseleave', () => { if (hovered === link) hovered = null; schedule() })
      btn.addEventListener('focus', () => {
        hovered = link
        focused = btn.matches(':focus-visible') ? link : null
        schedule()
      })
      btn.addEventListener('blur', () => {
        if (hovered === link) hovered = null
        if (focused === link) focused = null
        schedule()
      })
      buttons.appendChild(btn)
      return { link, drawYaw: drawn[i], btn, shadow, side, top, anchor: null }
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
    // The guided visit's story overlay counts too: the ring sits above it.
    for (const el of viewerRoot.querySelectorAll<HTMLElement>('.glass-dock-container, .glass-dock-expand-trigger, .vo-powered, .jp-story__body')) {
      if (el.classList.contains('glass-dock-container--collapsed') || el.getClientRects().length === 0) continue
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue
      const r = el.getBoundingClientRect()
      if (r.right <= mid - halfWidth || r.left >= mid + halfWidth || r.top >= cr.bottom || r.bottom <= cr.top) continue
      clear = Math.max(clear, cr.bottom - r.top)
    }
    return clear
  }

  /** Lay the arrows on the floor for the camera as it is now. */
  function place() {
    frame = 0
    if (destroyed) return
    // The ring stays on one screen spot. The heading spins it; the pitch only
    // changes the angle it is seen from (from above looking down, edge-on
    // looking up), like Street View. Zoom and the photo's lens never touch it.
    const pos = viewer.getPosition?.() ?? { yaw: 0, pitch: 0 }
    const yaw = Number(pos.yaw) || 0
    const opacity = ringOpacity(Number(pos.pitch) || 0)
    if (!layout) {
      const w = container!.clientWidth
      // Things under the ring (dock, badge), across its width.
      layout = { width: w, height: container!.clientHeight, clearance: measuredClearance(Math.min(w / 2, 180)) }
    }
    const { width, height, clearance } = layout
    // Faded out (looking up): no taps either, and hidden from keyboard and screen readers.
    const blocked = opts.isBlocked() || arrows.length === 0 || opacity < 0.35
    root.classList.toggle('vo-ga--hidden', blocked)
    const key = [yaw.toFixed(4), (Number(pos.pitch) || 0).toFixed(4), width, height, clearance.toFixed(1),
      arrows.findIndex(a => a.link === hovered), arrows.findIndex(a => a.link === highlighted), arrows.findIndex(a => a.link === focused)].join()
    if (key === drawnKey) return
    drawnKey = key
    svg.style.opacity = opacity < 1 ? opacity.toFixed(3) : ''
    // Size and spacing for this device and this many arrows.
    const metrics = groundArrowMetrics(width, height, arrows.length, clearance, gap)
    const ring = arrowRing(metrics.icon, metrics.radius, ringViewAngle(Number(pos.pitch) || 0))
    const lift = ring.width * THICKNESS_SHARE
    // One fixed spot: low in the middle, with the arrow behind (the ring's
    // lowest reach at ANY viewing angle) clear of the dock by RING_GAP.
    const bottom = Math.max(metrics.bottom, clearance + ringReachPx(metrics.icon, metrics.radius) + RING_GAP)
    const cx = width / 2
    const cy = height - bottom
    const toScreen = (pts: { x: number; y: number }[]) => pts.map(p => ({ x: cx + p.x, y: cy + p.y }))
    const str = (pts: { x: number; y: number }[]) => pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    for (const a of arrows) {
      const theta = angleDiff(a.drawYaw, yaw)
      const on = a.link === hovered || a.link === highlighted
      const grow = on ? HOVER_GROW : 1
      const sFloor = toScreen(arrowOnScreen(ring, theta, 0, grow))
      const sTop = toScreen(arrowOnScreen(ring, theta, lift, grow))
      a.btn.classList.remove('vo-ga__btn--off')
      for (const el of [a.shadow, a.side, a.top]) el.style.display = ''
      // Shadow: the footprint, a touch larger, softened by the CSS blur.
      a.shadow.setAttribute('points', str(toScreen(arrowOnScreen(ring, theta, 0, grow * 1.04))))
      // Side walls: one quad per edge between the footprint and the top face,
      // so the slab's visible edge is solid and joined to the top.
      let walls = ''
      for (let i = 0; i < sFloor.length; i++) {
        const j = (i + 1) % sFloor.length
        walls += `M${str([sFloor[i]])} L${str([sFloor[j]])} L${str([sTop[j]])} L${str([sTop[i]])} Z `
      }
      a.side.setAttribute('d', walls)
      a.top.setAttribute('points', str(sTop))
      a.top.classList.toggle('vo-ga__top--on', on)
      a.top.classList.toggle('vo-ga__top--focus', a.link === focused)
      // Tap area: the arrow's on-screen box, at least MIN_HIT each way.
      const xs = [...sFloor, ...sTop].map(p => p.x)
      const ys = [...sFloor, ...sTop].map(p => p.y)
      const x0 = Math.min(...xs); const x1 = Math.max(...xs)
      const y0 = Math.min(...ys); const y1 = Math.max(...ys)
      const w = Math.max(MIN_HIT, x1 - x0)
      const mx = (x0 + x1) / 2
      const my = (y0 + y1) / 2
      const hTop = my - Math.max(MIN_HIT, y1 - y0) / 2
      const hBottom = my + Math.max(MIN_HIT, y1 - y0) / 2
      const st = a.btn.style
      st.transform = `translate(${(mx - w / 2).toFixed(1)}px, ${hTop.toFixed(1)}px)`
      st.width = `${w.toFixed(1)}px`
      st.height = `${Math.max(0, hBottom - hTop).toFixed(1)}px`
      a.anchor = { x: mx, y: y0 }
    }
    showLabel()
  }

  function schedule() {
    if (!frame && !destroyed) frame = requestAnimationFrame(() => {
      try { place() } catch (err) { console.warn('[Viewora] Ground arrows update failed', err) }
    })
  }

  /** The page around the arrows may have changed: measure it again. */
  const remeasure = () => { layout = null; schedule() }
  const onNodeChanged = (e: any) => {
    try { build(e?.node?.id ?? vt.getCurrentNode?.()?.id) } catch (err) { console.warn('[Viewora] Ground arrows failed', err) }
  }
  viewer.addEventListener('position-updated', schedule)
  viewer.addEventListener('size-updated', remeasure)
  vt.addEventListener('node-changed', onNodeChanged)
  // Transitions, VR, hidden controls… aren't events here: check a few times a second.
  const poll = window.setInterval(remeasure, 250)

  if (!vt.state?.loadingNode) build(vt.getCurrentNode?.()?.id)

  return {
    top() {
      if (destroyed || root.classList.contains('vo-ga--hidden')) return null
      const ys = arrows.flatMap(a => (a.anchor ? [a.anchor.y] : []))
      return ys.length ? Math.min(...ys) : null
    },
    walkAhead() {
      if (destroyed || opts.isBlocked() || !arrows.length) return
      const yaw = Number(viewer.getPosition?.()?.yaw) || 0
      const off = (a: Drawn) => Math.abs(angleDiff(a.link.yaw, yaw))
      const { link } = arrows.reduce((best, a) => (off(a) < off(best) ? a : best))
      opts.onWalk(link.targetSceneId, link.yaw)
    },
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
      schedule()
    },
    destroy() {
      destroyed = true
      if (frame) cancelAnimationFrame(frame)
      clearInterval(poll)
      viewer.removeEventListener('position-updated', schedule)
      viewer.removeEventListener('size-updated', remeasure)
      vt.removeEventListener('node-changed', onNodeChanged)
      container!.classList.remove('vo-ground-arrows-active')
      root.remove()
    },
  }
}
