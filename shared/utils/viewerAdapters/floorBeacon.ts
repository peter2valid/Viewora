// Hotspot beacon: small rings (in the hotspot's colour, red by default) rising off a navigation hotspot's floor disc.
//
// The public viewer draws the ordinary "Floor Pin" hotspot as the white floor
// disc with a light in its centre (navGlyphs.discSvg, in the hotspot's colour; a disc in the 3D
// scene like before) and no pin standing on it. From the light, two thin
// rings lift and fade, half a cycle apart, a few times when the room opens, then rest. Door and Floor
// Up/Down hotspots keep their glyph (floorCursor.ts).
//
// The rings are page elements over the canvas, animated by CSS alone (no
// per-frame JavaScript, so no constant WebGL redraws: cheap on phones). After
// each frame PSV draws, every beacon is placed from where its disc actually
// landed on screen: the disc's centre and two radii are projected, giving the
// affine map from a flat circle to the disc's ellipse. A ring drawn through
// that map lies flat on the floor exactly on the light, in the floor's
// perspective; the rise is the projection of "straight up" at that spot.
// Placed in the same animation frame as the draw, so they don't trail it.

import { Vector3 } from 'three'
import { navFillRgba } from '~/shared/utils/navGlyphs'

/** Ring diameter as a share of the disc's (the light is ~0.23). */
const RING_SHARE = 0.3
/** Halo under the light (soft glow), share of the disc. */
const HALO_SHARE = 0.42
/** How high a ring rises before it is gone, in disc diameters. */
const RISE = 0.6
/**
 * Far hotspots (near the horizon) would be a sliver: the rings keep at least
 * this width on screen (px, at full size) and at least this height-to-width
 * ratio, so a beacon stays easy to spot from across a room, as the pin was.
 */
const RING_MIN_PX = 26
const MIN_ASPECT = 0.32
/** One ring's rise, seconds. */
const CYCLE_S = 2.6
/**
 * Rises per ring when a room opens, then the beacon rests (lit, still).
 * Motion that starts by itself must stop within about 5 s (WCAG 2.2.2), and
 * a still page lets phones stop redrawing.
 */
const RISES = 2

const STYLE_ID = 'vo-beacon-style'
const CSS = `
.vo-beacons { position: absolute; inset: 0; z-index: 29; pointer-events: none; overflow: hidden; }
.vo-beacons--hidden { display: none; }
.vo-beacon { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.vo-beacon--off { display: none; }
.vo-beacon__ring, .vo-beacon__halo { position: absolute; left: -50px; top: -50px; width: 100px; height: 100px;
  box-sizing: border-box; border-radius: 50%; transform-origin: 50% 50%; will-change: transform, opacity; }
.vo-beacon__ring { border: 7px solid var(--vo-bc-95, rgba(229, 57, 53, 0.95)); box-shadow: 0 0 10px var(--vo-bc-55, rgba(229, 57, 53, 0.55));
  opacity: 0; animation: vo-beacon-rise ${CYCLE_S}s ease-out ${RISES}; }
.vo-beacon__ring + .vo-beacon__ring { animation-delay: ${CYCLE_S / 2}s; animation-iteration-count: ${RISES - 1}; }
.vo-beacon__halo { background: radial-gradient(circle, var(--vo-bc-55, rgba(229, 57, 53, 0.55)) 0%, var(--vo-bc-18, rgba(229, 57, 53, 0.18)) 45%, transparent 70%);
  transform: var(--vo-bm-halo); opacity: 0.8; animation: vo-beacon-glow ${CYCLE_S}s ease-in-out ${RISES}; }
@keyframes vo-beacon-rise {
  0% { opacity: 0; transform: translate(0, 0) var(--vo-bm) scale(0.55); }
  20% { opacity: 0.95; }
  100% { opacity: 0; transform: translate(var(--vo-rx), var(--vo-ry)) var(--vo-bm) scale(1.05); }
}
@keyframes vo-beacon-glow { 0%, 100% { opacity: 0.8; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .vo-beacon__ring { animation: none; opacity: 0; }
  .vo-beacon__halo { animation: none; opacity: 0.8; }
}
`

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const s = document.createElement('style')
  s.id = STYLE_ID
  s.textContent = CSS
  document.head.appendChild(s)
}

export interface FloorBeaconController {
  /** Beacons on these disc markers (MarkersPlugin ids), each in its hotspot colour, or none. */
  set: (spots: { discId: string; color?: string }[]) => void
  destroy: () => void
}

const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3()

export function attachFloorBeacons(
  viewer: any,
  markers: any,
  opts: { isBlocked: () => boolean },
): FloorBeaconController | null {
  const container: HTMLElement | undefined = viewer?.container
  if (!container || typeof document === 'undefined') return null
  ensureStyle()
  const layer = document.createElement('div')
  layer.className = 'vo-beacons vo-beacons--hidden'
  layer.setAttribute('aria-hidden', 'true')
  container.appendChild(layer)

  let beacons: { discId: string; el: HTMLElement; last: string }[] = []
  let destroyed = false

  function set(spots: { discId: string; color?: string }[]) {
    layer.textContent = ''
    beacons = spots.map(({ discId, color }) => {
      const el = document.createElement('div')
      el.className = 'vo-beacon vo-beacon--off'
      el.style.setProperty('--vo-bc-95', navFillRgba(color, 0.95))
      el.style.setProperty('--vo-bc-55', navFillRgba(color, 0.55))
      el.style.setProperty('--vo-bc-18', navFillRgba(color, 0.18))
      el.innerHTML = '<div class="vo-beacon__halo"></div><div class="vo-beacon__ring"></div><div class="vo-beacon__ring"></div>'
      layer.appendChild(el)
      return { discId, el, last: '' }
    })
    place()
  }

  /** Put every beacon on its disc as drawn in the frame just rendered. */
  function place() {
    if (destroyed) return
    const cam = viewer?.renderer?.camera
    const W = viewer?.state?.size?.width
    const H = viewer?.state?.size?.height
    const blocked = !beacons.length || !cam || !W || !H || opts.isBlocked()
    layer.classList.toggle('vo-beacons--hidden', blocked)
    if (blocked) return
    const toPx = (v: Vector3) => { v.project(cam); v.set((v.x + 1) / 2 * W, (1 - v.y) / 2 * H, v.z); return v }
    for (const b of beacons) {
      let m: any
      try { m = markers.getMarker(b.discId) } catch { m = null }
      const mesh = m?.threeMesh
      if (!mesh || m?.config?.visible === false) { b.el.classList.add('vo-beacon--off'); continue }
      mesh.updateMatrixWorld(true)
      const worldC = mesh.localToWorld(v0.set(0, 0, 0))
      const worldR = mesh.localToWorld(v1.set(0.5, 0, 0))
      const radius = worldC.distanceTo(worldR)
      const c = toPx(v2.copy(worldC))
      // Behind the camera, or well off screen: nothing to draw.
      if (c.z > 1 || c.x < -W * 0.5 || c.x > W * 1.5 || c.y < -H * 0.5 || c.y > H * 1.5) {
        b.el.classList.add('vo-beacon--off')
        continue
      }
      const cx = c.x, cy = c.y
      const r = toPx(mesh.localToWorld(v1.set(0.5, 0, 0)))
      let rx = r.x - cx, ry = r.y - cy
      const u = toPx(mesh.localToWorld(v1.set(0, 0.5, 0)))
      let ux = u.x - cx, uy = u.y - cy
      // Straight up from the light: rise in world units, then on screen.
      const top = toPx(v3.copy(worldC).add(v1.set(0, 2 * radius * RISE, 0)))
      let lx = top.x - cx, ly = top.y - cy
      // Readable from afar: a minimum size, and never flatter than MIN_ASPECT.
      const wide = Math.max(Math.hypot(rx, ry), Math.hypot(ux, uy))
      const grow = wide > 0 ? Math.max(1, RING_MIN_PX / (2 * wide * RING_SHARE)) : 1
      rx *= grow; ry *= grow; ux *= grow; uy *= grow; lx *= grow; ly *= grow
      const lenR = Math.hypot(rx, ry), lenU = Math.hypot(ux, uy)
      if (lenR > 0 && lenU > 0) {
        if (lenU < lenR * MIN_ASPECT) { const k = (lenR * MIN_ASPECT) / lenU; ux *= k; uy *= k }
        else if (lenR < lenU * MIN_ASPECT) { const k = (lenU * MIN_ASPECT) / lenR; rx *= k; ry *= k }
      }
      // A rise of at least the ring's own width, so the lift reads.
      const lift = Math.hypot(lx, ly), minLift = 2 * Math.max(lenR, lenU) * RING_SHARE
      if (lift > 0 && lift < minLift) { lx *= minLift / lift; ly *= minLift / lift }
      // Element px (±50 from its centre) → disc: x along the disc's right, y along its far edge.
      const mat = (share: number) => {
        const k = share / 50
        return `matrix(${(rx * k).toFixed(4)}, ${(ry * k).toFixed(4)}, ${(-ux * k).toFixed(4)}, ${(-uy * k).toFixed(4)}, 0, 0)`
      }
      const key = `${cx.toFixed(1)},${cy.toFixed(1)},${rx.toFixed(2)},${ry.toFixed(2)},${ux.toFixed(2)},${uy.toFixed(2)},${lx.toFixed(1)},${ly.toFixed(1)}`
      b.el.classList.remove('vo-beacon--off')
      if (key === b.last) continue
      b.last = key
      b.el.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`
      b.el.style.setProperty('--vo-bm', mat(RING_SHARE))
      b.el.style.setProperty('--vo-bm-halo', mat(HALO_SHARE))
      b.el.style.setProperty('--vo-rx', `${lx.toFixed(1)}px`)
      b.el.style.setProperty('--vo-ry', `${ly.toFixed(1)}px`)
    }
  }

  const onRender = () => { try { place() } catch (err) { console.warn('[Viewora] Beacon update failed', err) } }
  viewer.addEventListener('render', onRender)
  // Transitions, VR, hidden controls aren't renders: check a few times a second.
  const poll = window.setInterval(onRender, 300)

  return {
    set,
    destroy() {
      destroyed = true
      clearInterval(poll)
      viewer.removeEventListener('render', onRender)
      layer.remove()
    },
  }
}
