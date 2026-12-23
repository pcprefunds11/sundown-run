import { LANE, type Track } from '../core/track';
import { rng } from '../core/math';
import type { Rider } from './physics';

export interface Car { s0: number; speed: number; d: number; kind: number; color: number }
export const CAR_HALF = { s: 2.45, d: 0.95 };

/**
 * Cars are a pure function of race time, so every player sees identical traffic
 * and nothing about them needs to be sent over the network.
 */
export class Traffic {
  readonly cars: Car[] = [];
  constructor(track: Track, seed: number) {
    const r = rng(seed * 7919 + track.course.seed);
    const pick = () => ({ kind: Math.floor(r() * 3), color: Math.floor(r() * 6) });
    for (let s = 170 + r() * 60; s < track.length * 0.72; s += 150 + r() * 130)
      this.cars.push({ s0: s, speed: 11.5, d: LANE, ...pick() });
    for (let s = 330 + r() * 90; s < track.length + 900; s += 190 + r() * 170)
      this.cars.push({ s0: s, speed: -12.5, d: -LANE, ...pick() });
  }
  at(c: Car, t: number) { return c.s0 + c.speed * Math.max(0, t); }

  hits(r: Rider, t: number) {
    for (const c of this.cars) {
      if (Math.abs(this.at(c, t) - r.s) < CAR_HALF.s + 0.45 && Math.abs(c.d - r.d) < CAR_HALF.d + 0.28) return c;
    }
    return null;
  }
}
