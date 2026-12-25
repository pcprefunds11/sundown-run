import { describe, expect, it } from 'vitest';
import { Track } from '../src/core/track';
import { NO_INPUT, TUNE, crashRider, newRider, stepRider } from '../src/game/physics';
import { SIZE, grounded, loose, tumble } from '../src/render/tumble';

describe('a fall', () => {
  it('moves without a jump, over either shoulder, and ends standing on the board', () => {
    for (const side of [1, -1]) {
      let was = tumble(0, side, new Float32Array(SIZE)).slice(), b = loose(0, side); const n = Math.round(TUNE.crashTime * 60);
      for (let i = 1; i <= n; i++) { const now = tumble(i / n, side, new Float32Array(SIZE)), c = loose(i / n, side); for (let k = 5; k < SIZE; k++) expect(Math.abs(now[k] - was[k]), `${side} ${i} ${k}`).toBeLessThan(0.33); expect(Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z)).toBeLessThan(0.2); was = now.slice(); b = c; }
      expect(was[0]).toBeCloseTo(0); expect(was[2]).toBeCloseTo(Math.PI * 2); expect(was[3]).toBeCloseTo(0); expect(was[4]).toBeCloseTo(0); expect(b.x).toBeCloseTo(0); expect(b.y).toBeCloseTo(0); expect(b.z).toBeCloseTo(0); expect(grounded(1)).toBe(0); expect(was[30]).toBeCloseTo(0.13);
    }
  });
  it('slides to a stop, and rolls off again without a jerk', () => {
    const track = new Track('coast'), r = newRider(0); r.s = 200; r.v = 27; crashRider(r); let stopped = 0, jump = 0, secs = 0; const from = r.s;
    while (r.crash > 0) { const v = r.v; stepRider(r, NO_INPUT, track, 1 / 120); secs += 1 / 120; if (r.v < 1) stopped += 1 / 120; jump = Math.max(jump, Math.abs(r.v - v)); }
    expect(secs).toBeCloseTo(TUNE.crashTime, 1); expect(r.s - from).toBeGreaterThan(15); expect(r.s - from).toBeLessThan(35); expect(stopped).toBeGreaterThan(0.6); expect(jump).toBeLessThan(0.7); expect(r.v).toBeCloseTo(TUNE.respawnSpeed, 0);
  });
});
