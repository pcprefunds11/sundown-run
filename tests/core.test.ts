import { describe, expect, it } from 'vitest';
import { Track, ROAD_HALF } from '../src/core/track';
import { NO_INPUT, crashRider, newRider, stepRider, MPH, type Input } from '../src/game/physics';
import { Traffic } from '../src/game/traffic';
import { RIVALS, driveRival } from '../src/game/rivals';
import { Scoring, ending } from '../src/game/scoring';
import { COURSES, COURSE_LIST, isCourse, type CourseId } from '../src/core/courses';
import { MEDALS, better, medalFor, medalTimes } from '../src/game/medals';

const DT = 1 / 120;
const ids = COURSE_LIST.map((c) => c.id);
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
  it('is a real hill: steep all the way, with no long straights', () => {
    let straight = 0, drop = track.frame(0).y - track.frame(track.length).y;
    expect(drop / track.length).toBeGreaterThan(0.25);
    for (let s = 0; s < track.length; s++) {
      expect(track.frame(s).grade).toBeGreaterThan(0.18);
      straight = Math.abs(track.frame(s).curve) < 0.002 ? straight + 1 : 0; expect(straight).toBeLessThan(45);
    }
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

describe('nitro', () => {
  const track = tracks.coast;
  const go = (secs: number, r = newRider(), nitro = true) => { for (let t = 0; t < secs; t += DT) stepRider(r, { ...NO_INPUT, nitro }, track, DT); return r; };
  it('pushes you faster while it lasts, then runs dry', () => {
    const a = newRider(), b = newRider(); a.v = b.v = 20; a.nitro = 1; go(1.5, a); go(1.5, b, false);
    expect(a.v).toBeGreaterThan(b.v + 4);
    go(2, a); expect(a.nitro).toBeLessThan(0.1);
  });
  it('fills up again by itself while riding', () => {
    const r = newRider(); r.nitro = 0; r.v = 15; go(8, r, false); const part = r.nitro; go(14, r, false);
    expect(part).toBeGreaterThan(0.3); expect(part).toBeLessThan(0.6); expect(r.nitro).toBe(1);
  });
  it('needs a small reserve to light, and does not burn in a slide', () => {
    const r = newRider(); r.v = 20; r.nitro = 0.1; stepRider(r, { ...NO_INPUT, nitro: true }, track, DT); expect(r.burning).toBe(false);
    r.nitro = 1; stepRider(r, { ...NO_INPUT, nitro: true, slide: true }, track, DT); expect(r.burning).toBe(false);
  });
  it('goes out in a crash', () => { const r = newRider(); r.v = 20; r.nitro = 1; go(0.3, r); expect(r.burning).toBe(true); crashRider(r); expect(r.boost).toBe(0); });
});

describe('combos and medals', () => {
  const quiet = new Traffic(tracks.coast, 1); quiet.cars.length = 0;
  it('multiplies tricks in a row, and starts again after a pause or a crash', () => {
    const r = newRider(), sc = new Scoring(); r.nitro = 0;
    for (let i = 0; i < 3; i++) sc.award(r, 'x', 100, 0.1);
    expect(sc.points).toBe(600); expect(sc.times).toBe(3); expect(r.nitro).toBeCloseTo(0.3);
    for (let t = 0; t < 7.1; t += DT) sc.step(r, quiet, t, DT); expect(sc.times).toBe(1);
    sc.award(r, 'x', 100, 0); sc.award(r, 'x', 100, 0); crashRider(r); sc.step(r, quiet, 0, DT); expect(sc.times).toBe(1);
  });
  it.each(ids)('%s has fair medal times', (id) => {
    const [gold, silver, bronze] = medalTimes(tracks[id]);
    expect(gold).toBeGreaterThan(35); expect(silver).toBeGreaterThan(gold); expect(bronze).toBeGreaterThan(silver); expect(bronze).toBeLessThan(120);
    expect(medalFor(tracks[id], gold)).toBe('gold'); expect(medalFor(tracks[id], bronze + 1)).toBeNull();
  });
  it('keeps the better medal', () => { expect(better(null, 'bronze')).toBe('bronze'); expect(better('gold', 'silver')).toBe('gold'); expect(MEDALS).toHaveLength(3); });
});

describe('maps', () => {
  it('has twelve, all filed under their own name', () => { expect(ids).toHaveLength(12); for (const c of COURSE_LIST) { expect(COURSES[c.id]).toBe(c); expect(isCourse(c.id)).toBe(true); } for (const bad of ['x', '__proto__', 'toString', 4, null]) expect(isCourse(bad)).toBe(false); });
});

describe('how a rider ends the race', () => {
  it('only celebrates for the first across the line', () => {
    expect(ending(null, [80, null])).toBe(null); // still riding
    expect(ending(80, [null, null])).toBe('won');
    expect(ending(80, [84.2, null])).toBe('won');
    expect(ending(80, [79.9, null])).toBe('lost');
    expect(ending(80, [90, 85, 79])).toBe('lost');
    expect(ending(80, [])).toBe('won'); // a run alone
  });
});
