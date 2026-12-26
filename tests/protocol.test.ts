import { describe, expect, it } from 'vitest';
import { computerRiders, cpuSkill } from '../src/game/rivals';
import { clock } from '../src/ui/dom';
import { FULL_SECS, JOIN_SECS, MAX_RIDERS, cleanCode, cleanCourse, cleanLook, cleanName, countdown, newCode, packPose, readPose } from '../src/net/protocol';
import { newRider } from '../src/game/physics';

describe('messages from other browsers', () => {
  it('round-trips a pose', () => { const r = newRider(1.234, 56.789); expect(readPose(JSON.parse(JSON.stringify(packPose(3.2, r, 3056.789))))?.slice(0, 3)).toEqual([3.2, 3056.79, 1.23]); });
  it('tells the others how high a jump is', () => { const r = newRider(1, 50); r.h = 2.345; expect(readPose(packPose(1, r, 50))?.[11]).toBe(2.35); });
  it('rejects broken poses', () => {
    for (const bad of [null, {}, [1, 2], Array(12).fill('1'), Array(12).fill(NaN), Array(11).fill(0), [0, 1e9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 500, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, -1], [0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 99]]) expect(readPose(bad)).toBeNull();
  });
  it('cleans names, looks and codes', () => {
    expect(cleanName('  A\u0000b\n c  ')).toBe('Ab c'); expect(cleanName('x'.repeat(50))).toHaveLength(14); expect(cleanName(5)).toBe('Rider'); expect(cleanName(' ')).toBe('Rider');
    expect(cleanLook(3)).toBe(3); expect(cleanLook(99)).toBe(0); expect(cleanLook('2')).toBe(0);
    expect(cleanCourse('tokyo')).toBe('tokyo'); expect(cleanCourse('moon')).toBe('coast');
    expect(cleanCode(' ab-c1de ')).toBe('ABCDE'); expect(newCode()).toMatch(/^[A-Z]{5}$/);
  });
});

describe('joining a race', () => {
  const pub = { open: true, riders: 1, raced: false }, friends = { open: false, riders: 2, raced: false };
  it('has four places and ten seconds', () => { expect(MAX_RIDERS).toBe(4); expect(JOIN_SECS).toBe(10); });
  it('counts from the moment a public room opens, whoever joins', () => { expect(countdown(null, pub)).toBe(10); expect(countdown(7, { ...pub, riders: 3 })).toBe(7); });
  it('hurries up when all four are there, and never adds time', () => { expect(countdown(9, { ...pub, riders: 4 })).toBe(FULL_SECS); expect(countdown(2, { ...pub, riders: 4 })).toBe(2); expect(countdown(null, { ...pub, riders: 4 })).toBe(FULL_SECS); });
  it('does not race again by itself with nobody there', () => { expect(countdown(null, { ...pub, raced: true })).toBeNull(); expect(countdown(5, { ...pub, raced: true })).toBe(5); expect(countdown(null, { ...pub, riders: 2, raced: true })).toBe(10); });
  it('leaves time to read the results, even in a full room', () => { expect(countdown(null, { ...pub, riders: 4, raced: true })).toBe(10); });
  it("waits for the host in a friends' room", () => { expect(countdown(null, friends)).toBeNull(); expect(countdown(null, { ...friends, riders: 4 })).toBeNull(); expect(countdown(8, friends)).toBe(8); expect(countdown(8, { ...friends, riders: 4 })).toBe(FULL_SECS); });
});

describe('a race for four with strangers', () => {
  it('fills the empty places with computer riders in shirts nobody wears', () => {
    for (let n = 1; n <= 4; n++) {
      const people = [1, 2, 1, 5].slice(0, n).map((look) => ({ look })), cpus = computerRiders(people, MAX_RIDERS);
      expect(cpus).toHaveLength(4 - n); expect(new Set(cpus.map((c) => c.id)).size).toBe(4 - n);
      const looks = cpus.map((c) => c.look); expect(new Set(looks).size).toBe(looks.length); for (const l of looks) { expect(people.some((p) => p.look === l)).toBe(false); expect(cleanLook(l)).toBe(l); }
      for (const c of cpus) { expect(cleanName(c.name)).toBe(c.name); expect(c.name).toContain('CPU'); expect(cpuSkill(c.id)).toBeGreaterThan(0.4); }
    }
  });
});
describe('race clock', () => { it('shows minutes only when needed', () => { expect([9.96, 59.96, 60, 134.58, 125.04].map((t) => clock(t))).toEqual(['10.0', '1:00.0', '1:00.0', '2:14.6', '2:05.0']); expect(clock(134.576, 2)).toBe('2:14.58'); }); });
