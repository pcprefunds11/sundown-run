import { describe, expect, it } from 'vitest';
import { Track, ROAD_HALF } from '../src/core/track';
import { NO_INPUT, crashRider, newRider, stepRider, MPH, type Input } from '../src/game/physics';
import { Traffic } from '../src/game/traffic';
import { RIVALS, driveRival } from '../src/game/rivals';
import { Scoring } from '../src/game/scoring';
import type { CourseId } from '../src/core/courses';

const DT = 1 / 120;
const ids: CourseId[] = ['coast', 'canyon'];
const tracks = Object.fromEntries(ids.map((i) => [i, new Track(i)])) as Record<CourseId, Track>;

function ride(id: CourseId, skill: number, seed: number) {
  const track = tracks[id], traffic = new Traffic(track, seed), r = newRider(), input: Input = { ...NO_INPUT };
  let t = 0, top = 0, slid = 0;
  while (r.s < track.length && t < 200) {
    driveRival(r, skill, track, traffic, t, input);
    stepRider(r, input, track, DT);
    if (traffic.hits(r, t)) crashRider(r);
    top = Math.max(top, r.v * MPH); if (r.slide > 0.5) slid += DT;
    t += DT;
  }
  return { t, top, slid, crashes: r.crashes };
}

describe.each(ids)('%s', (id) => {
  const track = tracks[id];
  it('always goes downhill', () => {
    for (let s = 1; s < track.end; s++) expect(track.frame(s).y).toBeLessThan(track.frame(s - 1).y);
  });
  it('maps (s, d) to the world and back', () => {
    for (let s = 5; s < track.length; s += 97) for (const d of [-20, -4, 3, 20]) {
      const n = track.nearest(track.point(s, d, { x: 0, y: 0, z: 0 }).x, track.point(s, d, { x: 0, y: 0, z: 0 }).z);
      expect(Math.abs(n.s - s)).toBeLessThan(1.2);
      expect(Math.abs(n.d - d)).toBeLessThan(0.2);
    }
  });
  it('gives identical traffic for the same seed', () => {
    expect(new Traffic(track, 5).cars).toEqual(new Traffic(track, 5).cars);
    expect(new Traffic(track, 5).cars).not.toEqual(new Traffic(track, 6).cars);
  });
  it('has rivals that finish, in order of skill', () => {
    const avg = RIVALS.map((v) => {
      const runs = [1, 2, 3, 4, 5, 6].map((seed) => ride(id, v.skill, seed));
      console.log(id, v.name, runs.map((r) => `${r.t.toFixed(1)}s/${r.top.toFixed(0)}mph/slide${r.slid.toFixed(1)}/x${r.crashes}`).join('  '));
      for (const r of runs) expect(r.t).toBeLessThan(110);
      return runs.reduce((a, r) => a + r.t, 0) / runs.length;
    });
    for (let i = 1; i < avg.length; i++) expect(avg[i]).toBeLessThan(avg[i - 1]);
  });
});

describe('riding', () => {
  const track = tracks.coast;
  const run = (input: Input, secs: number, v = 20) => {
    const r = newRider(); r.v = v;
    for (let t = 0; t < secs; t += DT) stepRider(r, input, track, DT);
    return r;
  };
  it('tucking is faster than standing, sliding slows down', () => {
    const stand = run(NO_INPUT, 2.5).v, tuck = run({ ...NO_INPUT, tuck: true }, 2.5).v, slide = run({ ...NO_INPUT, slide: true }, 1).v;
    expect(tuck).toBeGreaterThan(stand + 1);
    expect(slide).toBeLessThan(18);
  });
  it('steering right moves right', () => {
    expect(run({ ...NO_INPUT, steer: 0.4 }, 1).d).toBeGreaterThan(0.5);
  });
  it('holding full lock off the road ends in a crash, then a restart on the road', () => {
    const r = newRider(); r.v = 25;
    for (let t = 0; t < 6 && !r.crashes; t += DT) stepRider(r, { ...NO_INPUT, steer: 1 }, track, DT);
    expect(r.crashes).toBe(1);
    for (let t = 0; t < 1.8; t += DT) stepRider(r, NO_INPUT, track, DT);
    expect(r.crash).toBe(0);
    expect(Math.abs(r.d)).toBeLessThan(ROAD_HALF);
  });
  it('banks slide points after a slide, and loses them in a crash', () => {
    const traffic = new Traffic(track, 1); traffic.cars.length = 0;
    const score = (crash: boolean) => {
      const r = newRider(), sc = new Scoring(); r.v = 25;
      for (let t = 0; t < 2; t += DT) {
        stepRider(r, { ...NO_INPUT, slide: t < 1 }, track, DT);
        if (crash && t > 0.8) crashRider(r);
        sc.step(r, traffic, t, DT);
      }
      return sc.points;
    };
    expect(score(false)).toBeGreaterThan(50);
    expect(score(true)).toBe(0);
  });
});
