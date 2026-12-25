import { existsSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { LEAD, MENU, SONGS, TRACKS, pitchOf, wrap } from '../src/game/tracks';

const songs = Object.values(SONGS), bars = (secs: number, bpm: number) => (secs * bpm) / 240, off = (x: number) => Math.abs(x - Math.round(x));
describe('songs', () => {
  it('gives every road a song, and uses every song', () => { const used = COURSE_LIST.map((c) => TRACKS[c.id]); expect(new Set(used)).toEqual(new Set(songs)); expect(songs).toContain(MENU); });
  it('has every file, and no file nobody plays', () => { for (const s of songs) expect(existsSync('public/' + s.file), s.file).toBe(true); expect(readdirSync('public/music').sort()).toEqual(songs.map((s) => s.file.slice(6)).sort()); });
  it('loops after whole bars and starts races on the first beat of one', () => { for (const s of songs) { expect(off(bars(s.end - LEAD, s.bpm)), s.title).toBeLessThan(0.01); expect(off(bars(s.go - LEAD, s.bpm)), s.title).toBeLessThan(0.01); expect(s.go).toBeLessThan(s.end); } });
  it('knows where a song is after a while', () => { const s = SONGS.victory; expect(wrap(s, s.go, 10)).toBeCloseTo(25.3); expect(wrap(s, s.go, 30)).toBeCloseTo(LEAD); expect(wrap(s, s.go, 45 * 2 + 1)).toBeCloseTo(s.go + 1); });
  it('climbs the major scale', () => { expect([0, 2, 4, 7, 9].map((s) => pitchOf(60, s))).toEqual([60, 64, 67, 72, 76]); });
});
