// Geometry of a traced doorway (a scene link's 4 corners), kept apart from the
// viewer so it can be tested on its own.

/** Middle of the doorway's top edge (its two highest corners), a little above it. */
export function doorwayTop(corners: Array<{ yaw: number; pitch: number }>): { yaw: number; pitch: number } {
  const top = [...corners].sort((a, b) => b.pitch - a.pitch).slice(0, 2)
  // Circular mean, so a doorway across yaw ±π doesn't put its plate behind you.
  const x = Math.cos(top[0]!.yaw) + Math.cos(top[1]!.yaw)
  const y = Math.sin(top[0]!.yaw) + Math.sin(top[1]!.yaw)
  return { yaw: Math.atan2(y, x), pitch: Math.min(Math.PI / 2 - 0.01, (top[0]!.pitch + top[1]!.pitch) / 2 + 0.035) }
}
