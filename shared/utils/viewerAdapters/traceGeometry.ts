// Pure helpers for drawing outlines in the editor (radians). No PSV import, so tests can load it.

/** The point halfway along the great circle from a to b (radians). */
export function sphericalMidpoint(a: { yaw: number; pitch: number }, b: { yaw: number; pitch: number }): { yaw: number; pitch: number } {
  const v = (p: { yaw: number; pitch: number }) => [Math.cos(p.pitch) * Math.sin(p.yaw), Math.sin(p.pitch), Math.cos(p.pitch) * Math.cos(p.yaw)]
  const [x1, y1, z1] = v(a), [x2, y2, z2] = v(b)
  const x = x1 + x2, y = y1 + y2, z = z1 + z2
  const len = Math.hypot(x, y, z) || 1
  return { yaw: Math.atan2(x / len, z / len), pitch: Math.asin(Math.max(-1, Math.min(1, y / len))) }
}

/** Mid-edge "+" handles of a trace: [index to insert at, where]. Closed shapes include the last-to-first edge. */
export function traceMidHandles(points: Array<{ yaw: number; pitch: number }>, open: boolean): Array<{ at: number; p: { yaw: number; pitch: number } }> {
  const n = points.length
  if (open ? n < 2 : n < 3) return []
  const out: Array<{ at: number; p: { yaw: number; pitch: number } }> = []
  const edges = open ? n - 1 : n
  for (let i = 0; i < edges; i++) out.push({ at: i + 1, p: sphericalMidpoint(points[i]!, points[(i + 1) % n]!) })
  return out
}
