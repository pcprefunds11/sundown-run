import { clamp01, lerp, smoothstep } from '../core/math';

export interface Trick { /** standing up off the edge of the ramp */ pop: number; /** one hand holds the board */ grab: number; /** how far the rider has turned round, radians */ spin: number; /** legs reach for the road */ land: number }

/** Shorter jumps are only a hop, and it takes this long in the air to turn all the way round, seconds. */
export const HOP = 0.75, ROUND = 1.05;

/**
 * What a rider does in the air, `t` seconds after leaving the ramp in a jump of `total` seconds:
 * pop off the edge, pull the knees up and take hold of the board, turn once, let go and land.
 */
export function trick(t: number, total: number): Trick {
  const left = Math.max(0, total - t); if (total < HOP) return { pop: 0, grab: 0, spin: 0, land: 0 };
  const x = clamp01((t - 0.08) / (total - 0.08 - 0.14)), turn = lerp(x, smoothstep(0, 1, x), 0.7);
  return { pop: 1 - smoothstep(0.05, 0.22, t), grab: smoothstep(0.06, 0.36, t) * smoothstep(0.08, 0.34, left), spin: total < ROUND ? 0 : turn * Math.PI * 2, land: 1 - smoothstep(0.04, 0.26, left) };
}
