import { describe, expect, it } from 'vitest';
import { HOP, ROUND, trick } from '../src/render/trick';
import { untilDown } from '../src/game/traffic';

describe('a jump', () => {
  it('has a hand on the board for most of it, and lets go in time to land', () => {
    for (const T of [ROUND, 1.4, 2.4]) {
      let held = 0; const n = Math.round(T * 60); for (let i = 1; i < n; i++) if (trick(i / 60, T).grab > 0.95) held++;
      expect(held / n).toBeGreaterThan(0.35); expect(trick(0.02, T).grab).toBe(0); expect(trick(T - 0.05, T).grab).toBe(0); expect(trick(T, T).land).toBe(1); expect(trick(0, T).pop).toBe(1);
    }
  });
  it('turns once, always onwards, and lands straight', () => {
    for (const T of [ROUND, 1.4, 2.4]) { let was = 0; for (let t = 0; t <= T; t += 1 / 60) { const a = trick(t, T).spin; expect(a).toBeGreaterThanOrEqual(was); expect((a - was) * 60).toBeLessThan(12); was = a; } expect(trick(T - 0.1, T).spin).toBeCloseTo(Math.PI * 2); }
  });
  it('is only a hop when it is short', () => { expect(trick(HOP / 2, HOP - 0.01)).toEqual({ pop: 0, grab: 0, spin: 0, land: 0 }); expect(trick(0.5, ROUND - 0.01).spin).toBe(0); expect(trick(0.5, ROUND - 0.01).grab).toBeGreaterThan(0.9); });
  it('knows when the wheels are down again', () => { let h = 2, up = 5, t = 0; const guess = untilDown(h, up); while (h > 0) { up -= 8.6 / 1000; h += up / 1000; t += 1 / 1000; } expect(guess).toBeCloseTo(t, 1); expect(untilDown(0, 0)).toBe(0); });
});
