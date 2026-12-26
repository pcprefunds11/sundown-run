import { describe, expect, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { ROAD_HALF, Track } from '../src/core/track';
import { Chatter, allLines } from '../src/game/chatter';
import { Encounter, keepApart, type Meeting } from '../src/game/contact';
import { NO_INPUT, TUNE, crashRider, finished, newRider, stepRider, steady, type Rider } from '../src/game/physics';
import { driveRival, laneFor } from '../src/game/rivals';
import { Traffic } from '../src/game/traffic';

const DT = 1 / 120;
const rider = (s: number, d: number, v: number, psi = 0): Rider => Object.assign(newRider(d), { s, d, v, psi });
/** Two riders rolling on without steering, until nothing more happens. */
function meet(a: Rider, b: Rider, secs = 1.5, share = 0.5) {
  const e = new Encounter(), got: Meeting[] = []; let shake = 0;
  for (let t = 0; t < secs; t += DT) { for (const r of [a, b]) { r.s += r.v * Math.cos(r.psi) * DT; r.d += r.v * Math.sin(r.psi) * DT; steady(r, DT); } const m = e.step(a, b, share, DT); if (m) got.push(m); shake = Math.max(shake, a.wobble, b.wobble); }
  return { got, shake };
}

describe('riders touching', () => {
  it('a light touch shakes both and nobody falls', () => {
    const a = rider(0, 0, 21.5), b = rider(3, 0.2, 20), { got, shake } = meet(a, b, 3);
    expect(got.map((m) => m.kind)).toEqual(['touch']); expect(shake).toBeGreaterThan(0.2); expect(a.crash + b.crash).toBe(0);
  });
  it('a hard hit throws off whoever caused it, and only shakes the other', () => {
    const a = rider(0, 0, 20 + TUNE.bumpFall * 1.4), b = rider(3, 0, 20), { got } = meet(a, b, 0.6);
    expect(got[0]).toMatchObject({ kind: 'fall', fell: { a: true, b: false } }); expect(a.crash).toBeGreaterThan(0); expect(b.crash).toBe(0); expect(b.wobble).toBeGreaterThan(0.4);
    const c = rider(3, 0, 20), d = rider(0, 0, 20 + TUNE.bumpFall * 1.4); expect(meet(c, d, 0.6).got[0].fell).toEqual({ a: false, b: true }); expect(c.crash).toBe(0); expect(d.crash).toBeGreaterThan(0);
  });
  it('steering hard into somebody at the side is the fault of the one who steers, and of both when both do', () => {
    const go = (pa: number, pb: number) => meet(rider(0, 0, 26, pa), rider(0, 1.6, 26, pb), 0.5).got[0];
    expect(go(0.24, 0)).toMatchObject({ kind: 'fall', fell: { a: true, b: false } }); expect(go(0, -0.24)).toMatchObject({ kind: 'fall', fell: { a: false, b: true } }); expect(go(0.13, -0.13)).toMatchObject({ kind: 'fall', fell: { a: true, b: true } }); expect(go(0.08, 0).kind).toBe('touch');
  });
  it('nobody falls at low speed, or from many light touches, or from leaning on each other', () => {
    expect(meet(rider(0, 0, 12), rider(3, 0, 2)).got[0].kind).toBe('touch');
    const a = rider(0, 0, 25), b = rider(0, 1.1, 25), e = new Encounter(); for (let t = 0; t < 12; t += DT) { a.psi = 0.12 * (Math.sin(t * 4) > -0.3 ? 1 : -1); a.d += a.v * Math.sin(a.psi) * DT; b.d = Math.min(3, b.d + b.v * Math.sin(b.psi) * DT); steady(a, DT); steady(b, DT); e.step(a, b, 0.5, DT); expect(a.crash + b.crash).toBe(0); }
  });
  it('the harder the hit, the more it shakes, up to the fall', () => {
    const shakes = [1, 2, 3, 4].map((dv) => meet(rider(0, 0, 20 + dv), rider(3, 0, 20)).shake); for (let i = 1; i < shakes.length; i++) expect(shakes[i]).toBeGreaterThan(shakes[i - 1]);
  });
  it('packed together at the start they only shake', () => { const a = rider(0, 0, 32), b = rider(2, 0, 20), e = new Encounter(); let got: Meeting | null = null; for (let t = 0; t < 0.5; t += DT) { a.s += a.v * DT; b.s += b.v * DT; got ??= e.step(a, b, 0.5, DT, undefined, true); } expect(got?.kind).toBe('touch'); expect(a.crash + b.crash).toBe(0); expect(a.wobble).toBeLessThanOrEqual(1); });
  it('it is one lean away and back, not a swing to and fro', () => {
    const a = rider(0, 0, 23), b = rider(1, 0.7, 20); a.sway = b.sway = 9; meet(a, b, 0.03); expect(Math.sin(a.sway + 0.3)).toBeLessThan(0); expect(Math.sin(b.sway + 0.3)).toBeGreaterThan(0);
    const from = a.sway; while (a.wobble > 0) steady(a, DT); expect(a.sway - from).toBeLessThan(Math.PI * 1.25);
  });
  it('the shaking ends by itself', () => { const r = rider(0, 0, 20); r.wobble = 1; for (let t = 0; t < 1 / TUNE.bumpCalm + 0.05; t += DT) steady(r, DT); expect(r.wobble).toBe(0); });
  it('passing with room to spare is no meeting, passing closely is one without shaking', () => {
    expect(meet(rider(0, 0, 26), rider(3, 2.4, 20)).got).toEqual([]);
    const near = meet(rider(0, 0, 26), rider(3, 1.3, 20)); expect(near.got.map((m) => m.kind)).toEqual(['close']); expect(near.shake).toBe(0);
  });
  it('riders who just got up, or lie on the road, are not knocked down again', () => {
    const a = rider(0, 0, 32), b = rider(3, 0, 12); b.safe = 2; expect(meet(a, b).got).toEqual([]); expect(a.crash + b.crash).toBe(0);
  });
});

describe('never through each other', () => {
  it('from any side, at any speed, on any part of the road', () => {
    for (const dv of [0, 2, 8, 14]) for (const d of [-ROAD_HALF, -2, 0, 0.01, 2, ROAD_HALF]) for (const off of [-0.6, 0, 0.6]) for (const psi of [-0.2, 0, 0.2]) {
      const a = rider(0, d, 15 + dv, psi), b = rider(4, d + off, 15); a.safe = b.safe = 99; let deepest = 0, was = Math.sign(b.s - a.s);
      for (let t = 0; t < 4; t += DT) {
        for (const r of [a, b]) { r.s += r.v * Math.cos(r.psi) * DT; r.d = Math.min(ROAD_HALF, Math.max(-ROAD_HALF, r.d + r.v * Math.sin(r.psi) * DT)); } keepApart(a, b, 0.5, DT);
        const now = Math.sign(b.s - a.s); if (now !== was) { deepest = Math.max(deepest, 0.75 - Math.abs(a.d - b.d)); was = now; }
      }
      expect(deepest, `${dv} ${d} ${off} ${psi}`).toBeLessThanOrEqual(0); expect(Math.abs(a.d)).toBeLessThanOrEqual(ROAD_HALF); expect(Math.abs(b.d)).toBeLessThanOrEqual(ROAD_HALF);
    }
  });
  it('swerves around somebody lying on the road, and does not fall', () => {
    for (const v of [8, 16, 28]) for (const d of [-ROAD_HALF, -0.3, 0, ROAD_HALF]) {
      const a = rider(0, d, v), b = rider(12, d, 0); crashRider(b); const e = new Encounter(), got: string[] = []; let room = 9, most = 0;
      for (let t = 0; t < 2.5; t += DT) { a.s += a.v * DT; const was = a.d, m = e.step(a, b, 0.5, DT); if (m) got.push(m.kind); most = Math.max(most, Math.abs(a.d - was)); if (Math.abs(a.s - b.s) < 0.6) room = Math.min(room, Math.abs(a.d - b.d)); }
      expect(room, `${v} ${d}`).toBeGreaterThan(1); expect(most, `${v} ${d}`).toBeLessThan(0.2); expect(got).toEqual(['close']); expect(a.crash).toBe(0); expect(a.s).toBeGreaterThan(b.s); expect(b.d).toBe(d);
    }
  });
  it('nobody is knocked down again right after getting up', () => {
    const a = rider(-6, 0, 28), b = rider(3, 0, 6), e = new Encounter(); b.crash = 0.05; let past = 0, was = -1; for (let t = 0; t < 2; t += DT) { a.s += a.v * DT; b.s += b.v * DT; b.crash = Math.max(0, b.crash - DT); e.step(a, b, 0.5, DT); const now = Math.sign(a.s - b.s); if (now !== was) past = Math.abs(a.d - b.d); was = now; }
    expect(a.crash + b.crash).toBe(0); expect(past).toBeGreaterThan(0.75);
  });
  it('two on the ground end up side by side', () => { const a = rider(0, 0, 20), b = rider(1, 0.2, 18); crashRider(a); crashRider(b); for (let t = 0; t < 1; t += DT) keepApart(a, b, 0.5, DT); expect(Math.abs(a.d - b.d)).toBeGreaterThan(1.5); });
  it('online, whoever was run into only shakes, also when the news of the fall comes first', () => {
    for (const [gap, shaken] of [[-2.6, true], [-9, false], [9, false]] as const) { const a = rider(0, 0, 20), b = rider(gap, 0.2, 30), e = new Encounter(), got: Meeting[] = []; const step = () => { const m = e.step(a, b, 1, DT, { a: true, b: false }); if (m) got.push(m); }; step(); crashRider(b); for (let t = 0; t < 0.3; t += DT) step(); expect(a.crash, `${gap}`).toBe(0); expect(a.wobble > 0.5, `${gap}`).toBe(shaken); expect(got.map((m) => m.fell)).toEqual(shaken ? [{ a: false, b: true }] : []); }
  });
  it('online, each browser only throws off its own rider', () => {
    const a = rider(0, 0, 20), b = rider(-3, 0, 34), e = new Encounter(); for (let t = 0; t < 0.5; t += DT) { a.s += a.v * DT; b.s += b.v * DT; e.step(a, b, 1, DT, { a: true, b: false }); } expect(a.crash + b.crash).toBe(0); expect(a.wobble).toBeGreaterThan(0.5);
  });
  it('only moves the rider it may move', () => {
    const a = rider(0, 0, 20), b = rider(1, 0.3, 20), at = { ...b }; keepApart(a, b, 1, DT); expect(b).toEqual(at); expect(a.d).toBeLessThan(0);
  });
  it.each(COURSE_LIST.map((c) => c.id))('%s: a whole race of computer riders', (id) => {
    const track = new Track(id), traffic = new Traffic(track, 5), all = [0.55, 0.85, 0.7, 1].map((skill, i) => ({ skill, r: newRider(laneFor(i)), input: { ...NO_INPUT } })), near = all.map((q) => q.r), pairs = new Map<string, Encounter>();
    let through = 0, falls = 0, t = 0; const on = () => all.filter((q) => !finished(q.r, track));
    for (; t < 200 && on().length > 1; t += DT) {
      const now = on(); for (const q of now) { driveRival(q.r, q.skill, track, traffic, t, q.input, near); stepRider(q.r, q.input, track, DT); traffic.lift(q.r, t, DT); if (traffic.hits(q.r, t)) crashRider(q.r); }
      for (let i = 0; i < now.length; i++) for (let j = i + 1; j < now.length; j++) {
        const a = now[i], b = now[j], key = `${all.indexOf(a)} ${all.indexOf(b)}`; let e = pairs.get(key); if (!e) pairs.set(key, (e = new Encounter()));
        if (e.step(a.r, b.r, 0.5, DT)?.kind === 'fall') falls++; if (Math.hypot((a.r.s - b.r.s) / 1.6, (a.r.d - b.r.d) / 0.9) < 0.6) through++;
      }
    }
    expect(t).toBeLessThan(200); expect(through).toBe(0); expect(falls).toBeLessThanOrEqual(2);
  }, 20000);
});

describe('what they call out', () => {
  it('is short, and no line comes back before the others were used', () => {
    for (const l of allLines) expect(l.length).toBeLessThanOrEqual(26); expect(new Set(allLines).size).toBe(allLines.length);
    const c = new Chatter(); const first = Array.from({ length: 7 }, () => c.say('bumped')); expect(new Set(first).size).toBe(7); expect(c.say('bumped')).toBeTruthy();
  });
});
