import type { CourseId } from '../core/courses';
import type { Track } from '../core/track';
import { NO_INPUT, finished, newRider, stepRider } from './physics';
import { driveRival } from './rivals';
import { Traffic } from './traffic';

export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDALS: Medal[] = ['gold', 'silver', 'bronze'];
const known = new Map<CourseId, number[]>();

/** Times to beat, set by three practice races on an empty road. */
export function medalTimes(track: Track): number[] {
  let t = known.get(track.course.id);
  if (!t) {
    const traffic = new Traffic(track, 1); traffic.cars.length = 0;
    known.set(track.course.id, (t = [1, 0.72, 0.42].map((skill) => {
      const r = newRider(), input = { ...NO_INPUT }; let s = 0;
      while (!finished(r, track) && s < 600) { driveRival(r, skill, track, traffic, s, input); stepRider(r, input, track, 1 / 60); s += 1 / 60; }
      return Math.ceil(s * 10) / 10;
    })));
  }
  return t;
}
export const medalFor = (track: Track, time: number): Medal | null => MEDALS[medalTimes(track).findIndex((t) => time <= t)] ?? null;
export const better = (a: Medal | null | undefined, b: Medal | null | undefined) => (!a ? b : !b ? a : MEDALS.indexOf(a) <= MEDALS.indexOf(b) ? a : b) ?? undefined;
