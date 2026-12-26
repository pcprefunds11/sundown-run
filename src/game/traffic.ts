import type { VehicleKind } from '../core/courses';
import type { Track } from '../core/track';
import { clamp01, rng } from '../core/math';
import { parkedCars, type Parked } from '../core/street';
import type { Rider } from './physics';

/** Half length and half width in metres. */
export const SIZE: Record<VehicleKind, { s: number; d: number }> = {
  estate: { s: 2.42, d: 0.93 }, sedan: { s: 2.38, d: 0.93 }, taxi: { s: 2.38, d: 0.93 }, coupe: { s: 2.42, d: 0.95 }, hatch: { s: 1.97, d: 0.89 }, suv: { s: 2.35, d: 0.97 }, jeep: { s: 2.36, d: 0.95 },
  pickup: { s: 2.67, d: 1 }, van: { s: 2.3, d: 0.94 }, kei: { s: 1.78, d: 0.8 }, cng: { s: 1.3, d: 0.72 }, bus: { s: 4.72, d: 1.22 }, truck: { s: 3.82, d: 1.18 }, tram: { s: 3.77, d: 1.2 }, lorry: { s: 3.6, d: 1.12 }, ramp: { s: 4.7, d: 1.2 },
};
/** Height of the roof in metres: whoever is higher up does not touch it, and can even land on it. */
export const TALL: Record<VehicleKind, number> = { estate: 1.45, sedan: 1.42, taxi: 1.5, coupe: 1.28, hatch: 1.4, suv: 1.78, jeep: 1.85, pickup: 1.7, van: 1.95, kei: 1.7, cng: 1.7, bus: 3.1, truck: 3, tram: 3.2, lorry: 3, ramp: 2 };
/** The loading ramp: it begins at the back of its truck, rises over this many metres, and stays level above the cab. */
export const RAMP = { long: 6.6, high: 2 };
/** How far up the ramp is at `ds` metres in front of the middle of the truck. */
export const rampAt = (ds: number) => RAMP.high * clamp01((ds + SIZE.ramp.s) / RAMP.long);
/** Where cars come in, out of sight behind the start. */
const FROM = -130;
export interface Car { s0: number; speed: number; d: number; kind: VehicleKind; color: number }

/**
 * Cars are a pure function of race time, so every player sees identical traffic
 * and nothing about them needs to be sent over the network.
 */
export class Traffic {
  readonly cars: Car[] = [];
  /** Cars at the kerb, in order along the road. */
  readonly parked: Parked[];
  constructor(track: Track, seed: number) {
    const r = rng(seed * 7919 + track.course.seed), T = track.course.theme, lane = track.lane;
    const pick = () => ({ kind: T.vehicles[Math.floor(r() * T.vehicles.length)], color: Math.floor(r() * T.paints.length) });
    this.loop = track.end - FROM; this.parked = parkedCars(track);
    if (T.street) { this.avenue(T.street.lanes, r, pick); return; }
    for (let s = 170 + r() * 60; s < track.end - 60; s += 150 + r() * 130) this.cars.push({ s0: s, speed: 11.5, d: lane, ...pick() });
    for (let s = 330 + r() * 90; s < track.end - 40; s += 190 + r() * 170) this.cars.push({ s0: s, speed: -12.5, d: -lane, ...pick() });
  }
  /** Two lanes each way. Everybody in a lane drives at the same speed, so that nobody drives into anybody. */
  private avenue([inner, outer]: number[], r: () => number, pick: () => { kind: VehicleKind; color: number }) {
    const L = this.loop, big = (k: VehicleKind) => ({ kind: k, color: Math.floor(r() * 12) });
    const lane = (d: number, speed: number, gap: number, from: number, rare: VehicleKind[]) => { const n = Math.floor(L / gap); for (let i = 0; i < n; i++) this.cars.push({ s0: from + (i + (r() - 0.5) * 0.5) * (L / n), speed, d, ...(rare.length && r() < 0.24 ? big(rare[Math.floor(r() * rare.length)]) : pick()) }); };
    lane(inner, 10.5, 104, 105, ['tram', 'bus']); lane(-inner, -12.5, 118, 190, ['tram', 'bus']); lane(-outer, -11, 128, 230, ['lorry', 'bus']);
    // The lane beside the parked cars: every so often a truck with its ramp down, two cars close in front of it, and then room to land.
    const sets = 6, each = L / sets; for (let i = 0; i < sets; i++) {
      const s = 215 + (i + (r() - 0.5) * 0.24) * each, on = (ds: number, c: { kind: VehicleKind; color: number }) => this.cars.push({ s0: s + ds, speed: 12, d: outer, ...c });
      on(0, { kind: 'ramp', color: 0 }); on(9.4, { kind: r() < 0.5 ? 'coupe' : 'sedan', color: Math.floor(r() * 12) }); on(15, { kind: 'taxi', color: 0 });
      on(118 + r() * 20, r() < 0.35 ? big(r() < 0.5 ? 'lorry' : 'van') : pick()); on(205 + r() * 18, pick()); if (each > 330) on(275 + r() * 12, pick());
    }
    // A quiet start: nobody rolls through the riders waiting on the grid, and the first seconds are free to pick up speed.
    const quiet = this.cars.filter((c) => { const s = this.at(c, 0); return c.speed > 0 ? s < -75 || s > 40 : s < -20 || s > 130; }); this.cars.splice(0, this.cars.length, ...quiet);
  }
  private loop: number;
  /** Cars leave at one end of the road and come in again at the other, so every lap has traffic. */
  at(c: Car, t: number) { const x = (c.s0 - FROM + c.speed * Math.max(0, t)) % this.loop; return FROM + (x < 0 ? x + this.loop : x); }

  /** What the rider runs into, if anything. */
  hits(r: Rider, t: number): { kind: VehicleKind } | null {
    if (r.safe > 0) return null;
    for (const c of this.cars) {
      const ds = r.s - this.at(c, t); if (Math.abs(ds) >= SIZE[c.kind].s + 0.45 || Math.abs(c.d - r.d) >= SIZE[c.kind].d + 0.28) continue;
      if (r.h < (c.kind === 'ramp' ? rampAt(ds) : TALL[c.kind]) - CLEAR) return c;
    }
    return this.scrapes(r);
  }
  private scrapes(r: Rider) {
    const P = this.parked; if (!P.length || Math.abs(r.d) < 5.5) return null;
    let lo = 0, hi = P.length; while (lo < hi) { const m = (lo + hi) >> 1; if (P[m].s < r.s - 5) lo = m + 1; else hi = m; }
    for (let i = lo; i < P.length && P[i].s < r.s + 5; i++) { const c = P[i]; if (Math.abs(c.s - r.s) < SIZE[c.kind].s + 0.45 && Math.abs(c.d - r.d) < SIZE[c.kind].d + 0.28 && r.h < TALL[c.kind] - CLEAR) return c; }
    return null;
  }

  /**
   * Up the ramp, through the air, and down again, or onto a roof. Call it after every step of a rider.
   * Height is measured from the road, straight up from its surface.
   */
  lift(r: Rider, t: number, dt: number) {
    if (r.crash > 0) { r.air = 0; r.up = 0; r.h = Math.max(0, r.h - 5 * dt); return; }
    let floor = 0, rise = 0; if (this.parked.length) for (const c of this.cars) {
      const ds = r.s - this.at(c, t); if (Math.abs(ds) > SIZE[c.kind].s || Math.abs(c.d - r.d) > SIZE[c.kind].d + 0.12) continue;
      const top = c.kind === 'ramp' ? rampAt(ds) : TALL[c.kind]; if (r.h < top - CLEAR || top <= floor) continue;
      floor = top; rise = c.kind === 'ramp' && top < RAMP.high ? Math.max(0, r.v * Math.cos(r.psi) - c.speed) * (RAMP.high / RAMP.long) : 0;
    }
    if (r.air <= 0) {
      if (r.h <= floor + 0.12 && r.up <= rise + 0.8) { r.h = floor; r.up = rise; return; }
      r.air = dt; r.up = Math.max(0, r.up); // the ground falls away
    }
    r.air += dt; r.up -= FALL * dt; r.h += r.up * dt;
    if (r.h <= floor && r.up <= rise) { r.h = floor; r.landed = r.air; r.air = 0; r.up = rise; }
  }
}
/** Wheels this much below an edge still roll up onto it. */
const CLEAR = 0.4;
/** Pull towards the ground in the air. A little less than real, to enjoy the view. */
const FALL = 8.6;
/** Seconds until wheels at this height, rising this fast, are back on the road. */
export const untilDown = (h: number, up: number) => (up + Math.sqrt(up * up + 2 * FALL * Math.max(0, h))) / FALL;
