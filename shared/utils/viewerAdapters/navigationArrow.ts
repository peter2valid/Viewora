// Shared turn language for the public viewer's ambient and guided navigation.
// The SVG is Viewora's own: a broad route line with a compact arrow head,
// designed to stay legible when it is tilted onto a photographed floor.

export type NavigationTurn = 'straight' | 'left' | 'right'

export interface NavigationArrowPaths {
  shaft: string
  head: string
}

export const NAVIGATION_ARROW_PATHS: Record<NavigationTurn, NavigationArrowPaths> = {
  straight: {
    shaft: 'M40 96V29H60V96Z',
    head: 'M50 4L88 38L74 53L50 32L26 53L12 38Z',
  },
  left: {
    shaft: 'M80 96V61C80 42 69 31 50 31H28V51H49C57 51 60 55 60 63V96Z',
    head: 'M35 5L5 41L35 77L51 63L33 41L51 19Z',
  },
  right: {
    shaft: 'M20 96V61C20 42 31 31 50 31H72V51H51C43 51 40 55 40 63V96Z',
    head: 'M65 5L95 41L65 77L49 63L67 41L49 19Z',
  },
}

/** A small camera wobble still reads as "straight". */
export const TURN_THRESHOLD = (32 * Math.PI) / 180

/** Signed radians: negative is left, positive is right. */
export function navigationTurn(angle: number, threshold = TURN_THRESHOLD): NavigationTurn {
  if (!Number.isFinite(angle) || Math.abs(angle) < threshold) return 'straight'
  return angle < 0 ? 'left' : 'right'
}

export interface RoutePoint {
  x: number
  y: number
  floorId?: string | null
}

/**
 * Turn at `current` on a floor plan. Plan y grows down the screen, so a
 * positive cross product is a clockwise/right turn. Missing or cross-floor
 * points deliberately fall back to straight rather than inventing a turn.
 */
export function routeNavigationTurn(
  previous: RoutePoint | null | undefined,
  current: RoutePoint | null | undefined,
  next: RoutePoint | null | undefined,
  yScale = 1,
): NavigationTurn {
  if (!previous || !current || !next) return 'straight'
  if (previous.floorId && current.floorId && previous.floorId !== current.floorId) return 'straight'
  if (current.floorId && next.floorId && current.floorId !== next.floorId) return 'straight'

  const inX = current.x - previous.x
  const inY = (current.y - previous.y) * yScale
  const outX = next.x - current.x
  const outY = (next.y - current.y) * yScale
  const inLength = Math.hypot(inX, inY)
  const outLength = Math.hypot(outX, outY)
  if (inLength < 1e-6 || outLength < 1e-6) return 'straight'

  const cross = inX * outY - inY * outX
  const dot = inX * outX + inY * outY
  return navigationTurn(Math.atan2(cross, dot))
}
