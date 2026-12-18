// The "step forward" when walking between rooms.
//
// PSV keeps its camera at the centre of the photo sphere, so turning and
// zooming never look like moving. For a walk the camera is moved forward
// through the current room instead: what lies ahead grows and the sides slide
// past. The next room is drawn on its own sphere, centred where the step
// ends, and fades in while the camera travels there, the same idea Street View
// uses. When the crossfade finishes, PSV moves the new room to the centre and
// the camera goes back with it in the same frame, so nothing jumps.
//
// Verified against @photo-sphere-viewer/core 5.14.1 internals:
//   renderer.camera, renderer.scene, renderer.__onPositionUpdated() (resets the
//   camera to the origin) and renderer.transition() (adds the next room as a new
//   Group on renderer.scene and returns the crossfade Animation).

import { Vector3 } from 'three'

/** PSV's sphere radius is 10; a typical step goes ~45% of the way to the wall. */
export const WALK_STEP = 4.5

export interface WalkMotion {
  /** Put the camera back at the centre and remove the hooks. Safe to call twice. */
  stop(): void
}

const smooth = (k: number) => k * k * (3 - 2 * k)

/**
 * Start easing the camera forward toward `yaw` (level) while the next room
 * loads; the next PSV crossfade then carries it the rest of the way, `depth`
 * sphere units in all.
 */
export function startWalkMotion(viewer: any, yaw: number, depth: number, opts: { continuous?: boolean } = {}): WalkMotion {
  if (opts.continuous) return startContinuousWalk(viewer, yaw, depth)
  const renderer = viewer?.renderer
  const camera = renderer?.camera
  const origTransition = renderer?.transition
  const origPositionUpdated = renderer?.__onPositionUpdated
  if (!camera || typeof origTransition !== 'function' || typeof origPositionUpdated !== 'function') {
    return { stop() {} }
  }

  const dir = new Vector3()
  viewer.dataHelper.sphericalCoordsToVector3({ yaw, pitch: 0 }, dir, 1)
  let offset = 0
  let raf = 0
  let stopped = false
  const reordered: Array<[any, number]> = []

  // PSV aims the camera with camera.lookAt(), which measures from the camera's
  // last world matrix, not its position. PSV never moves the camera, so that is
  // always the origin for it; once the step has moved it, the matrix has to be
  // re-centred before every aim or the view turns a few degrees off target
  // (and stays off after the step ends).
  const aim = () => {
    camera.position.set(0, 0, 0)
    camera.updateMatrix()
    camera.updateMatrixWorld()
    origPositionUpdated.call(renderer)
    if (offset) {
      camera.position.addScaledVector(dir, offset)
      camera.updateMatrix()
      camera.updateMatrixWorld()
    }
  }
  const place = () => {
    aim()
    viewer.needsUpdate()
  }

  // Any camera turn while stepping (PSV re-centres the camera on each one) keeps the step.
  renderer.__onPositionUpdated = aim

  const run = (from: number, to: number, ms: number, ease: (k: number) => number) => {
    cancelAnimationFrame(raf)
    const t0 = performance.now()
    // performance.now(), not the rAF timestamp: that can be earlier than t0.
    const tick = () => {
      if (stopped) return
      const k = Math.min(1, Math.max(0, (performance.now() - t0) / ms))
      offset = from + (to - from) * ease(k)
      place()
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }

  // While the next room downloads: a slow first step that never reaches the wall.
  const creep = depth * 0.22
  {
    const t0 = performance.now()
    const tick = () => {
      if (stopped) return
      offset = creep * (1 - Math.exp(-Math.max(0, performance.now() - t0) / 380))
      place()
      if (offset < creep * 0.995) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
  }

  // The crossfade: next room on a sphere centred at the end of the step.
  renderer.transition = function (textureData: any, options: any, transition: any) {
    renderer.transition = origTransition
    const before = new Set(renderer.scene.children)
    const anim = origTransition.call(renderer, textureData, options, transition)
    const next = renderer.scene.children.find((c: any) => !before.has(c))
    if (!next || stopped) return anim
    next.position.copy(dir).multiplyScalar(depth)
    // Panorama materials skip the depth test, so whichever is drawn last shows.
    // three.js sorts opaque objects by distance, and with the next room moved
    // ahead it would put the old room last the moment the fade reaches full
    // opacity, flashing it back for the last frames. Keep the next room last.
    next.traverse((o: any) => { reordered.push([o, o.renderOrder]); o.renderOrder = 1 })
    const ms = typeof transition?.speed === 'number' ? transition.speed : 700
    run(offset, depth, ms, smooth)
    // Runs right after PSV's own .then (registered first), which moves the room
    // to the centre: both happen before the next frame is drawn.
    anim.then(() => api.stop())
    return anim
  }

  const api: WalkMotion = {
    stop() {
      if (stopped) return
      stopped = true
      cancelAnimationFrame(raf)
      if (renderer.transition !== origTransition) renderer.transition = origTransition
      renderer.__onPositionUpdated = origPositionUpdated
      for (const [o, order] of reordered) o.renderOrder = order
      offset = 0
      place()
    },
  }
  return api
}

/**
 * The same step with one unbroken speed curve (used with ?pano=1).
 *
 * The original measured, frame by frame: a dead stop after the turn, a jolt to
 * full creep speed, a creep that slows almost to a halt while the room loads,
 * then a surge to ~10 units/s for the crossfade and a stop before the fade is
 * done. Here:
 *  - the step starts from rest and eases in (no jolt), and may start while the
 *    turn is still finishing;
 *  - the creep is a critically damped approach, so it is still moving when the
 *    crossfade starts, and the last leg is a Hermite curve that starts at that
 *    exact speed and lands at `depth` with zero speed when the fade ends;
 *  - every position is taken from the frame's own timestamp, the clock PSV's
 *    fade uses, so step and fade advance together, frame for frame.
 */
function startContinuousWalk(viewer: any, yaw: number, depth: number): WalkMotion {
  const renderer = viewer?.renderer
  const camera = renderer?.camera
  const origTransition = renderer?.transition
  const origPositionUpdated = renderer?.__onPositionUpdated
  if (!camera || typeof origTransition !== 'function' || typeof origPositionUpdated !== 'function') {
    return { stop() {} }
  }

  const dir = new Vector3()
  viewer.dataHelper.sphericalCoordsToVector3({ yaw, pitch: 0 }, dir, 1)
  let offset = 0
  let raf = 0
  let stopped = false
  const reordered: Array<[any, number]> = []

  const aim = () => {
    camera.position.set(0, 0, 0)
    camera.updateMatrix()
    camera.updateMatrixWorld()
    origPositionUpdated.call(renderer)
    if (offset) {
      camera.position.addScaledVector(dir, offset)
      camera.updateMatrix()
      camera.updateMatrixWorld()
    }
  }
  const place = () => { aim(); viewer.needsUpdate() }
  renderer.__onPositionUpdated = aim

  // Creep while the room loads: x(t) = C(1 - (1 + t/τ)e^(-t/τ)), from rest, never past C.
  const C = depth * 0.22, TAU = 220
  const creepAt = (t: number) => C * (1 - (1 + t / TAU) * Math.exp(-t / TAU))
  const creepSpeed = (t: number) => C * (t / (TAU * TAU)) * Math.exp(-t / TAU)   // per ms

  type Leg = { kind: 'creep'; t0: number | null } | { kind: 'push'; t0: number | null; x0: number; v0: number; ms: number }
  let leg: Leg = { kind: 'creep', t0: null }
  let lastT = 0
  const frame = (t: number) => {
    if (stopped) return
    lastT = t
    if (leg.t0 === null) leg.t0 = t
    const e = Math.max(0, t - leg.t0)
    if (leg.kind === 'creep') {
      offset = creepAt(e)
    } else {
      const T = leg.ms, k = Math.min(1, e / T)
      // Hermite: start (x0, v0·T), end (depth, 0).
      const h00 = 2 * k ** 3 - 3 * k ** 2 + 1, h10 = k ** 3 - 2 * k ** 2 + k, h01 = -2 * k ** 3 + 3 * k ** 2
      offset = h00 * leg.x0 + h10 * leg.v0 * T + h01 * depth
      if (k >= 1) { offset = depth; place(); return }
    }
    place()
    raf = requestAnimationFrame(frame)
  }
  raf = requestAnimationFrame(frame)

  renderer.transition = function (textureData: any, options: any, transition: any) {
    renderer.transition = origTransition
    const before = new Set(renderer.scene.children)
    const anim = origTransition.call(renderer, textureData, options, transition)
    const next = renderer.scene.children.find((c: any) => !before.has(c))
    if (!next || stopped) return anim
    next.position.copy(dir).multiplyScalar(depth)
    next.traverse((o: any) => { reordered.push([o, o.renderOrder]); o.renderOrder = 1 })
    // Hand over at the current position and speed (speed of the creep where it is now).
    const e = leg.kind === 'creep' && leg.t0 !== null ? Math.max(0, lastT - leg.t0) : 0
    const v0 = leg.kind === 'creep' ? creepSpeed(e) : 0
    const ms = typeof transition?.speed === 'number' ? transition.speed : 700
    // Clock from the creep's last frame, so the very next frame already moves on.
    leg = { kind: 'push', t0: lastT || null, x0: offset, v0, ms }
    anim.then(() => api.stop())
    return anim
  }

  const api: WalkMotion = {
    stop() {
      if (stopped) return
      stopped = true
      cancelAnimationFrame(raf)
      if (renderer.transition !== origTransition) renderer.transition = origTransition
      renderer.__onPositionUpdated = origPositionUpdated
      for (const [o, order] of reordered) o.renderOrder = order
      offset = 0
      place()
    },
  }
  return api
}
