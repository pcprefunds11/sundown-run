import { ROAD_HALF } from '../core/track';
import { clamp01 } from '../core/math';
import { TUNE, crashRider, type Rider } from './physics';

/** The room a rider takes up: metres to the next one, along the road and across it. Sliding, with an arm out, needs more. */
const LONG = 1.8, WIDE = 1, SLIDING = 0.35;
/** Somebody lying on the road, arms and board spread out, needs this much more. */
const LYING = 0.8;
/** Two riders glide apart at most this fast, in m/s, and the one behind takes on the speed of the one in front at this rate. */
const GLIDE = 2.4, HOLD = 9;
/** Riders are never pushed further out than this, on an ordinary road. */
const EDGE = ROAD_HALF - 0.25;
const width = (a: Rider, b: Rider) => WIDE + (a.crash > 0 || b.crash > 0 ? LYING : SLIDING * Math.max(a.slide, b.slide));
/** Sideways speed, to the right. */
const across = (r: Rider) => r.v * Math.sin(r.psi);

/**
 * Keeps two riders from passing through each other: they slide off sideways, and the one behind loses the speed it came in with.
 * `share` is the part of the way that `a` gives, 0 to 1; the rest is up to `b`. Nobody is pushed off the road.
 * Whoever comes up to a rider lying on the road swerves around, in good time.
 * Returns how deep they were in each other in metres, 0 when they do not touch.
 */
export function keepApart(a: Rider, b: Rider, share: number, dt: number, edge = EDGE) {
  if (Math.abs(a.h - b.h) > 1.1) return 0; // one flies over the other
  const ds = b.s - a.s, dd = b.d - a.d, one = a.crash > 0 !== b.crash > 0, both = a.crash > 0 && b.crash > 0;
  const comes = Math.max(0, (a.v - b.v) * Math.sign(ds)), long = LONG + (both ? 0.5 : one ? LYING + 0.25 * comes : 0.08 * Math.max(0, comes - 8)); if (Math.abs(ds) >= long) return 0;
  const wide = width(a, b), deep = wide * Math.sqrt(1 - (ds / long) ** 2) - Math.abs(dd); if (deep <= 0) return 0;
  if (one) { if (share === (a.crash > 0 ? 1 : 0)) return deep; share = a.crash > 0 ? 0 : 1; }
  // One behind the other in the same line: whoever can move goes to the side that has more road.
  const side = Math.abs(dd) > 0.02 ? Math.sign(dd) : a.d + b.d > 0 === share >= 0.5 ? 1 : -1, soft = deep * (1 - Math.exp(-(both ? 7 : 15) * dt)), move = both || one ? soft : Math.min(soft, GLIDE * dt);
  const shift = (r: Rider, by: number) => { const to = by > 0 ? Math.min(Math.max(r.d, edge), r.d + by) : Math.max(Math.min(r.d, -edge), r.d + by), rest = by - (to - r.d); r.d = to; return rest; };
  // What one cannot give because the road ends there, the other gives, if it may move at all.
  const left = shift(a, -side * move * share); if (share < 1) { const rest = shift(b, side * move * (1 - share) - left); if (share > 0) shift(a, -rest); }
  // Steering into each other only keeps them side by side.
  const press = Math.max(0, (across(a) - across(b)) * side); if (press) { a.psi -= (side * press * share) / Math.max(a.v, 6); b.psi += (side * press * (1 - share)) / Math.max(b.v, 6); }
  const back = ds > 0 ? a : b, front = ds > 0 ? b : a, closing = back.v - front.v;
  if (!one && closing > 0 && Math.abs(dd) < wide * 0.7 && (ds > 0 ? share > 0 : share < 1)) back.v -= closing * (1 - Math.exp(-HOLD * dt));
  return deep;
}

/**
 * How hard two riders meet, in m/s, split by who caused it: running into a back counts in full for the one behind,
 * brushing along a side hardly, and steering into somebody more, for the one who steers.
 */
export function blame(a: Rider, b: Rider) {
  const side = Math.sign(b.d - a.d), inLine = 1 - 0.75 * clamp01(Math.abs(b.d - a.d) / width(a, b)), closing = Math.max(0, (a.v - b.v) * Math.sign(b.s - a.s)) * inLine, behind = b.s > a.s;
  const drift = across(a) * side - across(b) * side; if (drift <= 0) return { a: behind ? closing : 0, b: behind ? 0 : closing };
  const ia = Math.max(0, across(a) * side), ib = Math.max(0, -across(b) * side), k = (1.4 * drift) / (ia + ib);
  return { a: (behind ? closing : 0) + ia * k, b: (behind ? 0 : closing) + ib * k };
}

export interface Meeting { kind: 'touch' | 'close' | 'fall'; /** 0 a light touch, 1 enough to fall */ hard: number; /** the first of the two came from behind */ fromBehind: boolean; /** who came off the board */ fell?: { a: boolean; b: boolean } }

/** Seconds after the start in which the riders are still packed together: they only shake. */
export const SCRAMBLE = 6;
/** Seconds after getting up in which nobody can fall over somebody again. */
const UP_AGAIN = 2.5;
/** Whoever caused at least this much of a hard hit comes off. Two who steer into each other both do. */
const GUILTY = 0.4;

/** Watches two riders: keeps them apart, shakes them, throws off who hit too hard, and tells once what happened. */
export class Encounter {
  private apart = 9; private rest = 0; private was = NaN; private news = 9; private lay = false; private up = 9;
  /** `edge`: how far from the middle of the road they can be pushed. */
  constructor(private edge = EDGE) {}
  /** `mine`: which of the two this browser moves. The other one's own browser decides about its falls. */
  step(a: Rider, b: Rider, share: number, dt: number, mine: { a: boolean; b: boolean } = { a: true, b: true }, scramble = false): Meeting | null {
    const ds = b.s - a.s, before = Number.isNaN(this.was) ? ds : this.was, by = blame(a, b), hit = (by.a + by.b) / TUNE.bumpFall, one = a.crash > 0 !== b.crash > 0, fast = Math.max(a.v, b.v) >= TUNE.bumpSpeed;
    this.up = a.crash > 0 || b.crash > 0 ? 0 : this.up + dt; const spared = this.up < UP_AGAIN || a.safe > 0 || b.safe > 0;
    this.was = ds; this.rest -= dt; const deep = keepApart(a, b, share, dt, this.edge), fromBehind = ds > 0.3;
    // Online, the other rider may have run into this one and fallen before the touch shows here: that still shakes.
    const far = mine.a === mine.b ? null : mine.a ? b : a, me = mine.a ? a : b; this.news += dt; if (far) { if (far.crash > 0 && !this.lay) this.news = 0; this.lay = far.crash > 0; }
    if (far && one && far.crash > 0 && this.news < 0.25 && this.rest <= 0 && me.safe <= 0 && Math.abs(ds) < 3.2 && Math.abs(b.d - a.d) < 1.4) { me.wobble = 1; this.rest = 3; return { kind: 'fall', hard: 1, fromBehind, fell: { a: a.crash > 0, b: b.crash > 0 } }; }
    if (deep <= 0) {
      this.apart += dt;
      if (spared || this.rest > 0 || Math.abs(ds - before) > 6 || Math.sign(ds) === Math.sign(before) || Math.abs(a.v - b.v) < 1 || Math.abs(b.d - a.d) > width(a, b) + 0.45) return null;
      this.rest = 1.2; return { kind: 'close', hard: 0, fromBehind: before > 0 };
    }
    const fresh = this.apart > 0.3; this.apart = 0;
    if (one && fresh && this.rest <= 0 && a.safe <= 0 && b.safe <= 0) { const up = a.crash > 0 ? b : a; if (Math.abs(a.v - b.v) > 4) { up.wobble = Math.max(up.wobble, 0.5); this.rest = 3; return { kind: 'close', hard: 0.5, fromBehind: ds > 0 }; } }
    if (spared) return null;
    if (!fresh || (this.rest > 0 && hit < 1)) return null; // riding along shoulder to shoulder does not start it again
    const right = b.d > a.d, push = Math.min(1, 0.22 + hit); for (const [r, way] of [[a, right ? Math.PI : 0], [b, right ? 0 : Math.PI]] as const) if (push > r.wobble) { if (r.wobble < 0.15) r.sway = way; r.wobble = push; } // both lean away from each other
    if (hit >= 1 && fast && !scramble) {
      const fell = { a: by.a >= GUILTY * (by.a + by.b), b: by.b >= GUILTY * (by.a + by.b) }; if (mine.a && fell.a) crashRider(a); if (mine.b && fell.b) crashRider(b);
      this.rest = 3; if ((mine.a && fell.a) || (mine.b && fell.b)) return { kind: 'fall', hard: 1, fromBehind, fell };
    } else this.rest = 1.2;
    return { kind: 'touch', hard: clamp01(hit), fromBehind };
  }
}

/** Where a rider steers to keep clear of the others, starting from where it wants to be. */
export function giveRoom(r: Rider, want: number, near: readonly Rider[], free = ROAD_HALF) {
  for (const o of near) {
    if (o === r) continue; const gap = o.s - r.s, closing = r.v - o.v; if (gap < -2.8 || gap > Math.max(3.2, 4 + closing * 1.7)) continue;
    const room = 1.5 + SLIDING * o.slide; let side = Math.abs(r.d - o.d) > 0.3 ? Math.sign(r.d - o.d) : o.d > 0 ? -1 : 1; if (Math.abs(o.d + side * room) > free - 0.5 && gap > 1.5) side = -side;
    const clear = o.d + side * room; if (side > 0 ? want < clear : want > clear) want = clear;
  }
  return want;
}
