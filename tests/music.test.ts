import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { FINISH, MENU, START, TRACKS, pitchOf, wrap } from '../src/game/tracks';

const clips = [MENU, FINISH.first, FINISH.other, ...Object.values(TRACKS).flatMap((t) => (t.last ? [t.race, t.last] : [t.race]))];
describe('songs', () => {
  it('gives every road its own song', () => { const files = COURSE_LIST.map((c) => TRACKS[c.id].race.file); expect(new Set(files).size).toBe(COURSE_LIST.length); });
  it('has every file, and no file nobody plays', () => { for (const c of clips) expect(existsSync('public/' + c.file), c.file).toBe(true); expect(readdirSync('public/music').sort()).toEqual(clips.map((c) => c.file.slice(6)).sort()); });
  it('repeats after a whole number of bars', () => { for (const c of clips) { const bars = ((c.loop[1] - c.loop[0]) * c.bpm) / 240; expect(Math.abs(bars - Math.round(bars)), c.file).toBeLessThan(0.01); } });
  it('is faster on the last lap', () => { for (const t of Object.values(TRACKS)) if (t.last) expect(t.last.bpm).toBeGreaterThan(t.race.bpm); });
  it('knows where a song is after a while', () => { const c = TRACKS.coast.race, len = c.loop[1] - c.loop[0]; expect(wrap(c, START, 10)).toBeCloseTo(10.3); expect(wrap(c, START, len * 3 + 5)).toBeCloseTo(5.3); expect(wrap(FINISH.first, START, 2)).toBeCloseTo(2.3); });
  it('climbs the major scale', () => { expect([0, 2, 4, 7, 9].map((s) => pitchOf(60, s))).toEqual([60, 64, 67, 72, 76]); });
});
