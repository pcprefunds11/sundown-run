import { expect } from 'vitest';
import { Track } from '../src/core/track';
import { LAPS, NO_INPUT, crashRider, finished, newRider, stepRider, MPH, type Input } from '../src/game/physics';
import { Traffic } from '../src/game/traffic';
import { RIVALS, driveRival } from '../src/game/rivals';
import type { CourseId } from '../src/core/courses';

const DT = 1 / 120;
function ride(track: Track, skill: number, seed: number) {
  const traffic = new Traffic(track, seed), r = newRider(), input: Input = { ...NO_INPUT };
  let t = 0, top = 0, slid = 0;
  while (!finished(r, track) && t < 500) {
    driveRival(r, skill, track, traffic, t, input);
    stepRider(r, input, track, DT);
    traffic.lift(r, t, DT); if (traffic.hits(r, t)) crashRider(r);
    top = Math.max(top, r.v * MPH); if (r.slide > 0.5) slid += DT;
    t += DT;
  }
  return { t, top, slid, crashes: r.crashes };
}


/** Whole races by every computer rider, with traffic: they must finish, the better ones sooner. */
export function races(id: CourseId) {
  const track = new Track(id), avg = RIVALS.map((v) => {
    const runs = [1, 2, 3, 4, 5, 6].map((seed) => ride(track, v.skill, seed));
    console.log(id, v.name, runs.map((r) => `${r.t.toFixed(1)}s/${r.top.toFixed(0)}mph/slide${r.slid.toFixed(1)}/x${r.crashes}`).join('  '));
    for (const r of runs) expect(r.t).toBeLessThan(110 * LAPS);
    return runs.reduce((a, r) => a + r.t, 0) / runs.length;
  });
  for (let i = 1; i < avg.length; i++) expect(avg[i]).toBeLessThan(avg[i - 1]);
}
