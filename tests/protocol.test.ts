import { describe, expect, it } from 'vitest';
import { cleanCode, cleanCourse, cleanLook, cleanName, newCode, packPose, readPose } from '../src/net/protocol';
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
