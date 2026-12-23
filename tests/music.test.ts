import { describe, expect, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { SONGS, bassNote, melody, voicing } from '../src/game/songs';

describe.each(COURSE_LIST.map((c) => c.id))('tune of %s', (id) => {
  const s = SONGS[id];
  it('is written out in full', () => {
    expect(s.chords).toHaveLength(4); expect(s.tune).toHaveLength(4);
    for (const l of [s.bass, s.beat.kick, s.beat.snare, s.beat.hat, s.beat.low, s.beat.high]) if (l) expect(l).toMatch(/^[xo.]{16}$/);
    if (s.beat.low || s.beat.high) expect(s.beat.hand).toBeTruthy();
  });
  it('stays in range, in time and in key', () => {
    for (let bar = 0; bar < 4; bar++) {
      for (const p of voicing(s, bar)) { expect(p).toBeGreaterThanOrEqual(55); expect(p).toBeLessThanOrEqual(67); }
      expect(bassNote(s, bar)).toBeGreaterThanOrEqual(33); expect(bassNote(s, bar)).toBeLessThanOrEqual(45);
      for (const answer of [false, true]) { let end = 0; for (const n of melody(s, bar, answer)) { expect(n.at).toBeGreaterThanOrEqual(end); end = n.at + n.len; expect(end).toBeLessThanOrEqual(16); expect(s.scale).toContain((n.pitch - s.key + 120) % 12); } }
    }
  });
  it('has no held note grinding a half step above the chord', () => {
    const bad: string[] = [];
    for (let bar = 0; bar < 4; bar++) for (const answer of [false, true]) { const chord = voicing(s, bar).map((p) => p % 12); for (const n of melody(s, bar, answer)) if (n.len >= 4 && !chord.includes(n.pitch % 12) && chord.includes((n.pitch + 11) % 12)) bad.push(`${bar}${answer ? 'b' : ''}:${n.at}:${n.pitch}`); }
    expect(bad).toEqual([]);
  });
});
