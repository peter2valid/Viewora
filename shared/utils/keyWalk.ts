// Arrow keys in a tour, Street View style: ↑ walks to the link ahead, ↓ steps
// back to the link behind, ← → turn (PSV's own), and nothing tilts up or down.

/** How far off straight ahead (or straight behind) a link may be and still count. */
export const KEY_WALK_MAX_ANGLE = (70 * Math.PI) / 180

export type KeyWalkLink = { yaw: number; targetSceneId: string; hotspotId?: string }

const angleBetween = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

/** The link nearest the way the key points, or null when none is close enough. */
export function pickKeyWalkLink<T extends KeyWalkLink>(links: T[], viewYaw: number, dir: 'forward' | 'back', maxAngle = KEY_WALK_MAX_ANGLE): T | null {
  const aim = dir === 'forward' ? viewYaw : viewYaw + Math.PI
  let best: T | null = null
  let bestOff = maxAngle
  for (const l of links) {
    if (!l.targetSceneId || !Number.isFinite(l.yaw)) continue
    const off = angleBetween(l.yaw, aim)
    if (off <= bestOff) { best = l; bestOff = off }
  }
  return best
}

/** The keys this handles: ↑/↓ (and W/S) walk; any other key is left alone. */
export function keyWalkDirection(key: string): 'forward' | 'back' | null {
  if (key === 'ArrowUp' || key === 'w' || key === 'W') return 'forward'
  if (key === 'ArrowDown' || key === 's' || key === 'S') return 'back'
  return null
}
