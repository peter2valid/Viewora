// The flat "whole photo" picker in the AI area tool: the scene's 2:1 picture,
// rolled sideways so the direction the owner was facing sits in the middle.
// Yaw 0 is the picture's middle column (same as the viewer and the backend).

export type YawPitch = { yaw: number; pitch: number }

/** Where yaw sits across the picture, 0..1 from the left edge. */
export function yawToU(yaw: number): number {
  return (((yaw / (2 * Math.PI) + 0.5) % 1) + 1) % 1
}

/**
 * translateX (in % of the strip) for a strip of three copies of the picture
 * side by side, so the facing direction lands in the middle of the frame.
 */
export function stripShiftPct(facingYaw: number): number {
  return -(1 + (yawToU(facingYaw) - 0.5)) * (100 / 3)
}

/** A point in the frame (px) → panorama yaw/pitch (yaw in −π..π). */
export function frameToYawPitch(x: number, y: number, w: number, h: number, facingYaw: number): YawPitch {
  const u = (((x / w + yawToU(facingYaw) - 0.5) % 1) + 1) % 1
  const v = Math.min(1, Math.max(0, y / h))
  let yaw = (u - 0.5) * 2 * Math.PI
  if (yaw > Math.PI) yaw -= 2 * Math.PI
  return { yaw, pitch: (0.5 - v) * Math.PI }
}
