import { describe, expect, it } from 'vitest';
import { Track, ROAD_HALF } from '../src/core/track';
import { TUNE, LAPS, NO_INPUT, crashRider, finished, newRider, placeAt, ridden, stepRider, type Input } from '../src/game/physics';
import { RAMP, SIZE, Traffic } from '../src/game/traffic';
import { parkedCars } from '../src/core/street';
import { driveRival } from '../src/game/rivals';
import { Scoring, ending } from '../src/game/scoring';
import { COURSES, COURSE_LIST, isCourse, type CourseId } from '../src/core/courses';
import { MEDALS, better, medalFor, medalTimes } from '../src/game/medals';

const DT = 1 / 120;
const ids = COURSE_LIST.map((c) => c.id);
const tracks = Object.fromEntries(ids.map((i) => [i, new Track(i)])) as Record<CourseId, Track>;

describe.each(ids)('%s', (id) => {
  const track = tracks[id];
  it('always goes downhill', () => {
    for (let s = 1; s < track.end; s++) expect(track.frame(s).y).toBeLessThan(track.frame(s - 1).y);
  });
  it('is a real hill: steep all the way, with no long straights', () => {
    const city = !!COURSES[id].theme.street; // a city avenue is straight on purpose: there the traffic is what you steer around
    let straight = 0, drop = track.frame(0).y - track.frame(track.length).y;
    expect(drop / track.length).toBeGreaterThan(0.25);
    for (let s = 0; s < track.length; s++) {
      expect(track.frame(s).grade).toBeGreaterThan(0.18);
      straight = Math.abs(track.frame(s).curve) < 0.002 ? straight + 1 : 0; if (!city) expect(straight).toBeLessThan(45);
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
    for (let t = 0; t < TUNE.crashTime + 0.1; t += DT) stepRider(r, NO_INPUT, track, DT);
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
    const r = newRider(); r.nitro = 0; r.v = 15; const on = (secs: number) => { for (let t = 0; t < secs; t += DT) { r.d = r.psi = 0; go(DT / 2, r, false); } }; on(8); const part = r.nitro; on(14); expect(r.crashes).toBe(0); // kept on the road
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
    expect(gold).toBeGreaterThan(35 * LAPS); expect(silver).toBeGreaterThan(gold); expect(bronze).toBeGreaterThan(silver); expect(bronze).toBeLessThan(120 * LAPS);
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

describe('city street', () => {
  const track = tracks.sanfran, S = track.course.theme.street!, quiet = () => { const t = new Traffic(track, 2); t.cars.length = 0; return t; };
  it('has cars parked at both kerbs, never on a crossing and never where people ride', () => {
    const P = parkedCars(track); expect(P.length).toBeGreaterThan(200); expect(parkedCars(track)).toEqual(P); for (const side of [-1, 1]) expect(P.filter((c) => c.d * side > 0).length).toBeGreaterThan(90);
    for (const c of P) { expect(Math.abs(c.d) - SIZE[c.kind].d).toBeGreaterThan(track.free); expect(Math.abs(c.d) + SIZE[c.kind].d).toBeLessThan(track.half + 0.1); for (const x of track.crossings) expect(Math.abs(c.s - x) - SIZE[c.kind].s).toBeGreaterThan(S.cross); }
  });
  it('is a crash to ride into a parked car, and none to ride past it', () => { const T = quiet(), c = T.parked.find((q) => q.s > 200 && q.d > 0)!; expect(T.hits(newRider(c.d - 0.4, c.s), 0)?.kind).toBe(c.kind); expect(T.hits(newRider(track.free - 0.2, c.s), 0)).toBeNull(); });
  it('stops at the kerb instead of riding into the shops', () => { const T = quiet(); T.parked.length = 0; const r = newRider(6, 300); r.v = 18; let out = 0; for (let i = 0; i < 360; i++) { stepRider(r, { ...NO_INPUT, steer: 1 }, track, DT); T.lift(r, 0, DT); out = Math.max(out, r.d); } expect(out).toBeLessThanOrEqual(track.half); expect(r.crashes).toBe(0); });
  it('throws you off the ramp, over the cars, and back onto the road', () => {
    for (const v of [25, 30, 35]) { const T = new Traffic(track, 2), ramp = T.cars.find((c) => c.kind === 'ramp')!, r = newRider(ramp.d, ramp.s0 - 14), sc = new Scoring(); r.v = v; let t = 0, top = 0, air = 0; while (t < 5) { stepRider(r, { ...NO_INPUT, tuck: true }, track, DT); r.d = ramp.d; r.psi = 0; T.lift(r, t, DT); expect(T.hits(r, t)).toBeNull(); sc.step(r, T, t, DT); top = Math.max(top, r.h); if (r.air) air += DT; t += DT; if (air && !r.air && !r.h) break; }
      expect(top).toBeGreaterThan(RAMP.high + 0.4); expect(air).toBeGreaterThan(1); expect(air).toBeLessThan(2.6); expect(r.h).toBe(0); expect(sc.note?.text).toMatch(/Over/); expect(sc.points).toBeGreaterThan(0); }
  });
  it('leaves the start free: nobody is run over before they get going', () => {
    for (let seed = 1; seed <= 60; seed++) { const T = new Traffic(track, seed); for (const d of [-2.4, -1.5, -0.5, 0.5, 1.5, 2.4]) { const r = newRider(d, 0); for (let t = 0; t < 5; t += DT * 2) { stepRider(r, NO_INPUT, track, DT * 2); r.d = d; r.psi = 0; expect(T.hits(r, t)).toBeNull(); } } }
  });
  it('is a crash to ride into the front or the side of the ramp truck', () => { const T = new Traffic(track, 2), ramp = T.cars.find((c) => c.kind === 'ramp')!, at = T.at(ramp, 0); expect(T.hits(newRider(ramp.d, at + 4), 0)?.kind).toBe('ramp'); });
  it('leaves every other road on the ground', () => { const T = new Traffic(tracks.coast, 1), r = newRider(0, 50); r.v = 25; for (let i = 0; i < 600; i++) { stepRider(r, NO_INPUT, tracks.coast, DT); T.lift(r, i * DT, DT); expect(r.h).toBe(0); } expect(T.parked).toEqual([]); });
});

describe('laps', () => {
  const track = tracks.coast, empty = new Traffic(track, 1); empty.cars.length = 0;
  it('takes three runs down the hill, keeping your speed and never going backwards', () => {
    expect(LAPS).toBe(3); const r = newRider(), input = { ...NO_INPUT }; let last = 0, t = 0; const laps = new Set<number>();
    while (!finished(r, track) && t < 500) { const v = r.v, lap = r.lap; driveRival(r, 0.8, track, empty, t, input); stepRider(r, input, track, DT); t += DT; laps.add(r.lap); expect(ridden(r, track)).toBeGreaterThanOrEqual(last); last = ridden(r, track); if (r.lap !== lap) { expect(r.s).toBeLessThan(1); expect(r.safe).toBeGreaterThan(1); expect(Math.abs(r.v - v)).toBeLessThan(0.5); } }
    expect([...laps]).toEqual([0, 1, 2]); expect(last).toBeGreaterThanOrEqual(3 * track.length); expect(last).toBeLessThan(3 * track.length + 1);
  });
  it('finds lap and place from the metres ridden', () => {
    const r = newRider(); placeAt(r, track.length * 1.5, track); expect([r.lap, Math.round(r.s - track.length * 0.5)]).toEqual([1, 0]); placeAt(r, track.length * 3 + 40, track); expect(r.lap).toBe(2); expect(r.s).toBeCloseTo(track.length + 40);
    placeAt(r, -2, track); expect([r.lap, r.s]).toEqual([0, -2]);
  });
  it('has traffic both ways on every lap, always on the road', () => {
    const cars = new Traffic(track, 3); for (let t = 0; t < 300; t += 7) { const at = cars.cars.map((c) => cars.at(c, t)); expect(Math.min(...at)).toBeGreaterThanOrEqual(-130); expect(Math.max(...at)).toBeLessThanOrEqual(track.end); for (const way of [1, -1]) expect(cars.cars.filter((c, i) => c.speed * way > 0 && at[i] > 0 && at[i] < track.length).length).toBeGreaterThan(1); }
  });
  it('gives no points for cars left behind by the jump to the top', () => {
    const cars = new Traffic(track, 3), r = newRider(0, track.length - 0.05), sc = new Scoring(); cars.cars.splice(1); cars.cars[0].s0 = -3; cars.cars[0].speed = 0; cars.cars[0].d = 1.5; r.v = 25; for (let i = 0; i < 10; i++) { stepRider(r, NO_INPUT, track, DT); sc.step(r, cars, 0, DT); } expect(r.lap).toBe(1); expect(sc.points).toBe(0);
    expect(cars.hits(r, 0)).toBeNull();
  });
});
