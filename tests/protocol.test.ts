import { describe, expect, it } from 'vitest';
import { FULL_SECS, JOIN_SECS, MAX_RIDERS, cleanCode, cleanCourse, cleanLook, cleanName, countdown, newCode, packPose, readPose } from '../src/net/protocol';
import { newRider } from '../src/game/physics';

describe('messages from other browsers', () => {
  it('round-trips a pose', () => { const r = newRider(1.234, 56.789); expect(readPose(JSON.parse(JSON.stringify(packPose(3.2, r))))?.slice(0, 3)).toEqual([3.2, 56.79, 1.23]); });
  it('rejects broken poses', () => {
    for (const bad of [null, {}, [1, 2], Array(11).fill('1'), Array(11).fill(NaN), [0, 1e9, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 500, 0, 0, 0, 0, 0, 0, 0]]) expect(readPose(bad)).toBeNull();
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
  it('does not race again with nobody there', () => { expect(countdown(null, { ...pub, raced: true })).toBeNull(); expect(countdown(5, { ...pub, raced: true })).toBeNull(); expect(countdown(null, { ...pub, riders: 2, raced: true })).toBe(10); });
  it('leaves time to read the results, even in a full room', () => { expect(countdown(null, { ...pub, riders: 4, raced: true })).toBe(10); });
  it("waits for the host in a friends' room", () => { expect(countdown(null, friends)).toBeNull(); expect(countdown(null, { ...friends, riders: 4 })).toBeNull(); expect(countdown(8, friends)).toBe(8); expect(countdown(8, { ...friends, riders: 4 })).toBe(FULL_SECS); });
});
