import type { VehicleKind } from '../core/courses';
import type { Track } from '../core/track';
import { rng } from '../core/math';
import type { Rider } from './physics';

/** Half length and half width in metres. */
export const SIZE: Record<VehicleKind, { s: number; d: number }> = {
  estate: { s: 2.42, d: 0.93 }, sedan: { s: 2.38, d: 0.93 }, taxi: { s: 2.38, d: 0.93 }, coupe: { s: 2.42, d: 0.95 }, hatch: { s: 1.97, d: 0.89 }, suv: { s: 2.35, d: 0.97 }, jeep: { s: 2.36, d: 0.95 },
  pickup: { s: 2.67, d: 1 }, van: { s: 2.3, d: 0.94 }, kei: { s: 1.78, d: 0.8 }, cng: { s: 1.3, d: 0.72 }, bus: { s: 4.72, d: 1.22 }, truck: { s: 3.82, d: 1.18 }, tram: { s: 3.77, d: 1.2 },
};
/** Where cars come in, out of sight behind the start. */
const FROM = -130;
export interface Car { s0: number; speed: number; d: number; kind: VehicleKind; color: number }

/**
 * Cars are a pure function of race time, so every player sees identical traffic
 * and nothing about them needs to be sent over the network.
 */
export class Traffic {
  readonly cars: Car[] = [];
  constructor(track: Track, seed: number) {
    const r = rng(seed * 7919 + track.course.seed), T = track.course.theme, lane = track.lane;
    const pick = () => ({ kind: T.vehicles[Math.floor(r() * T.vehicles.length)], color: Math.floor(r() * T.paints.length) });
    this.loop = track.end - FROM;
    for (let s = 170 + r() * 60; s < track.end - 60; s += 150 + r() * 130) this.cars.push({ s0: s, speed: 11.5, d: lane, ...pick() });
    for (let s = 330 + r() * 90; s < track.end - 40; s += 190 + r() * 170) this.cars.push({ s0: s, speed: -12.5, d: -lane, ...pick() });
  }
  private loop: number;
  /** Cars leave at one end of the road and come in again at the other, so every lap has traffic. */
  at(c: Car, t: number) { const x = (c.s0 - FROM + c.speed * Math.max(0, t)) % this.loop; return FROM + (x < 0 ? x + this.loop : x); }

  hits(r: Rider, t: number) {
    if (r.safe > 0) return null;
    for (const c of this.cars) {
      if (Math.abs(this.at(c, t) - r.s) < SIZE[c.kind].s + 0.45 && Math.abs(c.d - r.d) < SIZE[c.kind].d + 0.28) return c;
    }
    return null;
  }
}
