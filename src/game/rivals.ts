import { LANE, type Frame, type Track } from '../core/track';
import { clamp } from '../core/math';
import type { Input, Rider } from './physics';
import { TUNE } from './physics';
import { SIZE, type Traffic } from './traffic';
import { giveRoom } from './contact';

export interface Rival { name: string; skill: number; shirt: string; accent: string; line: string }
/** Beat one to unlock the next. */
export const RIVALS: Rival[] = [
  { name: 'Rafi', skill: 0.55, shirt: '#b5452c', accent: '#f4d9a0', line: 'Learned last summer' },
  { name: 'Mika', skill: 0.7, shirt: '#2f6f73', accent: '#f2efe6', line: 'Never misses a tuck' },
  { name: 'Juno', skill: 0.85, shirt: '#d9a13b', accent: '#2a2522', line: 'Rides this road daily' },
  { name: 'Sol', skill: 1, shirt: '#26282e', accent: '#ff6a2b', line: 'Holds the hill record' },
];

const f: Frame = { x: 0, y: 0, z: 0, heading: 0, curve: 0, grade: 0 };

/** Look down the road, pick a line, slide when too fast for the corner. */
export function driveRival(r: Rider, skill: number, track: Track, traffic: Traffic, t: number, out: Input, near: readonly Rider[] = []): Input {
  const corner = track.frame(r.s + 12 + r.v * 0.55, f).curve;
  const city = track.half > track.free;
  let want = city ? 3.35 * Math.sign(track.lane) : clamp(corner * 260, -1, 1) * 1.7 + (track.lane > 0 ? 1.1 : -1.1);

  want = giveRoom(r, want, near, track.free);

  // Stay out of the way of cars.
  let dodging = false, stuck = false;
  const jump = city ? overRamp(r, traffic, t, skill) : null;
  if (jump !== null) want = jump; else if (city) { const line = weave(r, want, track, traffic, t); want = line.d; stuck = line.cost > 28 && r.v > 13; } else for (const c of traffic.cars) {
    const gap = traffic.at(c, t) - r.s, closing = r.v - c.speed;
    if (gap < -4 || closing <= 0 || gap > Math.max(24, closing * 2.1)) continue;
    const side = c.d > 0 ? -1 : 1;
    const clear = c.d + side * 2.05;
    if (side < 0 ? want > clear : want < clear) want = clear;
    if ((clear - r.d) * side > 0) dodging = true;
  }
  want = clamp(want, -track.free + 0.8, track.free - 0.8);

  // Fastest speed the bends ahead allow, or city traffic.
  let limit = city ? 22 + 9 * skill : 99;
  for (let a = 4; a < 75; a += 6) {
    const k = Math.abs(track.frame(r.s + a, f).curve);
    if (k < 0.002) continue;
    const vCorner = Math.sqrt((TUNE.gripCarve * (0.66 + 0.27 * skill)) / k);
    limit = Math.min(limit, Math.sqrt(vCorner * vCorner + 2 * (4 + 3 * skill) * a));
  }
  const curveHere = track.frame(r.s, f).curve;
  const err = want - r.d;
  const psiWant = city ? clamp(err * 0.14, -0.24, 0.24) : clamp(err * 0.09, -0.2, 0.2);
  const feed = (curveHere * r.v * r.v * (1 - TUNE.roadAssist)) / TUNE.gripCarve;
  const turn = feed + (psiWant - r.psi) * 5.5;
  out.steer = clamp(turn, -1, 1);
  // Too fast for the bend, or running wide towards a car with the board already turned as far as it goes.
  out.slide = r.v > limit + 0.6 || stuck || (dodging && Math.abs(turn) > 1.25 && r.v > 18);
  const load = Math.abs(curveHere) * r.v * r.v;
  out.tuck = !out.slide && load < TUNE.gripTuck * (0.4 + 0.45 * skill) && r.v < (city ? limit - 1.5 : 17 + 19 * skill);
  // Nitro goes on the straights, and better riders dare to use it more often.
  out.nitro = !out.slide && load < 5 && limit > r.v + (r.burning ? 3 : 9) && (r.burning || r.nitro > 1.02 - 0.4 * skill);
  return out;
}

/** The lane of a ramp that is worth a jump: fast enough, straight ahead or easy to reach, and nobody in between. Not everybody dares every time. */
function overRamp(r: Rider, traffic: Traffic, t: number, skill: number) {
  for (const c of traffic.cars) {
    if (c.kind !== 'ramp') continue; const at = traffic.at(c, t), gap = at - r.s; if (gap < -SIZE.ramp.s || gap > 55) continue;
    if (r.h > 0.05 && Math.abs(r.d - c.d) < 1.6) return c.d;
    if (r.v - c.speed < 11 || (c.s0 * 0.37 + skill * 13) % 1 > 0.35 + 0.4 * skill || Math.abs(r.d - c.d) > 0.45 + Math.max(0, gap - 12) * 0.075) continue;
    if (traffic.cars.some((o) => { const s = traffic.at(o, t); return o !== c && Math.abs(o.d - c.d) < 2.4 && s > r.s - 4 && s < at; })) continue; return c.d;
  }
  return null;
}

/** City traffic: of all lines across the street, the one with the fewest cars in the next few seconds that is not far from here. */
function weave(r: Rider, want: number, track: Track, traffic: Traffic, t: number) {
  const ahead: { at: number; d: number; wide: number; until: number }[] = [];
  for (const c of traffic.cars) {
    const gap = traffic.at(c, t) - r.s, closing = r.v - c.speed, long = SIZE[c.kind].s + 1; if (gap < -long || gap > 130) continue;
    if (closing <= 0.5) { if (Math.abs(gap) < long + 2) ahead.push({ at: 0, until: 1, d: c.d, wide: SIZE[c.kind].d + 0.6 }); continue; }
    const at = (gap - long) / closing; if (at < 2.7) ahead.push({ at: Math.max(0, at), until: (gap + long) / closing, d: c.d, wide: SIZE[c.kind].d + 0.6 });
  }
  if (!ahead.length) return { d: want, cost: 0 };
  const lim = track.free - 0.8, quick = Math.max(2, r.v * 0.15), from = r.d + clamp(r.v * r.psi * 0.3, -1.2, 1.2); let best = want, least = Infinity;
  for (let x = -lim; x <= lim + 0.01; x += 0.3) {
    const way = Math.sign(x - from), far = Math.abs(x - from); let cost = Math.abs(x - want) * 0.45 + far * 0.6 + (x * track.lane < -1 ? 2.5 : 0);
    for (const c of ahead) { // where will it be while the car goes past?
      const p = from + way * Math.min(far, quick * Math.max(0, c.at - 0.3)), q = from + way * Math.min(far, quick * Math.max(0, c.until - 0.3)), over = Math.min(Math.max(p, q), c.d + c.wide) - Math.max(Math.min(p, q), c.d - c.wide);
      if (over >= 0) cost += (30 + over * 12) / (0.35 + c.at);
    }
    if (cost < least) { least = cost; best = x; }
  }
  return { d: best, cost: least };
}

/** Computer riders for the places left over, in shirts nobody else wears. The number in the id is the place in RIVALS. */
export function computerRiders(taken: { look: number }[], places: number, rand = Math.random) {
  const free = RIVALS.map((_, i) => i).sort(() => rand() - 0.5).slice(0, Math.max(0, places - taken.length)), worn = new Set(taken.map((p) => p.look));
  return free.map((i) => { let look = i + 1; while (worn.has(look)) look = (look + 1) % 8; worn.add(look); return { id: `cpu-${i}`, name: `${RIVALS[i].name} (CPU)`, look }; });
}
export const cpuSkill = (id: string) => RIVALS[Number(id.slice(4))].skill;

export const laneFor = (i: number) => [LANE * 0.45, -LANE * 0.45, LANE * 1.4, -LANE * 1.4][i % 4];
