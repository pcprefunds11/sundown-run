import { LANE, ROAD_HALF, type Frame, type Track } from '../core/track';
import { clamp } from '../core/math';
import type { Input, Rider } from './physics';
import { TUNE } from './physics';
import type { Traffic } from './traffic';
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
  let want = clamp(corner * 260, -1, 1) * 1.7 + (track.lane > 0 ? 1.1 : -1.1);

  want = giveRoom(r, want, near);

  // Stay out of the way of cars.
  let dodging = false;
  for (const c of traffic.cars) {
    const gap = traffic.at(c, t) - r.s, closing = r.v - c.speed;
    if (gap < -4 || closing <= 0 || gap > Math.max(24, closing * 2.1)) continue;
    const side = c.d > 0 ? -1 : 1;
    const clear = c.d + side * 2.05;
    if (side < 0 ? want > clear : want < clear) want = clear;
    if ((clear - r.d) * side > 0) dodging = true;
  }
  want = clamp(want, -ROAD_HALF + 0.8, ROAD_HALF - 0.8);

  // Fastest speed the bends ahead allow.
  let limit = 99;
  for (let a = 4; a < 75; a += 6) {
    const k = Math.abs(track.frame(r.s + a, f).curve);
    if (k < 0.002) continue;
    const vCorner = Math.sqrt((TUNE.gripCarve * (0.66 + 0.27 * skill)) / k);
    limit = Math.min(limit, Math.sqrt(vCorner * vCorner + 2 * (4 + 3 * skill) * a));
  }
  const curveHere = track.frame(r.s, f).curve;
  const err = want - r.d;
  const psiWant = clamp(err * 0.09, -0.2, 0.2);
  const feed = (curveHere * r.v * r.v * (1 - TUNE.roadAssist)) / TUNE.gripCarve;
  const turn = feed + (psiWant - r.psi) * 5.5;
  out.steer = clamp(turn, -1, 1);
  // Too fast for the bend, or running wide towards a car with the board already turned as far as it goes.
  out.slide = r.v > limit + 0.6 || (dodging && Math.abs(turn) > 1.25 && r.v > 18);
  const load = Math.abs(curveHere) * r.v * r.v;
  out.tuck = !out.slide && load < TUNE.gripTuck * (0.4 + 0.45 * skill) && r.v < 17 + 19 * skill;
  // Nitro goes on the straights, and better riders dare to use it more often.
  out.nitro = !out.slide && load < 5 && limit > r.v + (r.burning ? 3 : 9) && (r.burning || r.nitro > 1.02 - 0.4 * skill);
  return out;
}

/** Computer riders for the places left over, in shirts nobody else wears. The number in the id is the place in RIVALS. */
export function computerRiders(taken: { look: number }[], places: number, rand = Math.random) {
  const free = RIVALS.map((_, i) => i).sort(() => rand() - 0.5).slice(0, Math.max(0, places - taken.length)), worn = new Set(taken.map((p) => p.look));
  return free.map((i) => { let look = i + 1; while (worn.has(look)) look = (look + 1) % 8; worn.add(look); return { id: `cpu-${i}`, name: `${RIVALS[i].name} (CPU)`, look }; });
}
export const cpuSkill = (id: string) => RIVALS[Number(id.slice(4))].skill;

export const laneFor = (i: number) => [LANE * 0.45, -LANE * 0.45, LANE * 1.4, -LANE * 1.4][i % 4];
