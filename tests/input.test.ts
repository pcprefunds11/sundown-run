import { describe, expect, it } from 'vitest';
import { Thumbs, type Finger } from '../src/game/input';

const at = (id: number, x: number, on: Finger['on'] = 'steer'): Finger => ({ id, x, y: 500, on });
describe('on-screen controls', () => {
  it('steers from where the thumb went down, both ways', () => {
    const t = new Thumbs(); t.update([at(1, 100)]); expect(t.steer).toBe(0);
    t.update([at(1, 140)]); expect(t.steer).toBeGreaterThan(0.4); t.update([at(1, 60)]); expect(t.steer).toBeLessThan(-0.4);
    t.update([]); expect(t.steer).toBe(0); expect(t.knob).toBeNull();
  });
  it('listens to a new thumb when the phone never said the old one was lifted', () => {
    const t = new Thumbs(); t.update([at(1, 100)]); t.update([at(1, 150)]); expect(t.steer).toBeGreaterThan(0.5);
    t.update([at(2, 100)]); expect(t.steer).toBe(0); t.update([at(2, 50)]); expect(t.steer).toBeLessThan(-0.5);
  });
  it('picks up a thumb again after an interruption', () => {
    const t = new Thumbs(); t.update([at(1, 100)]); t.update([at(1, 150)]); t.update([]); expect(t.steer).toBe(0);
    t.update([at(1, 150)]); t.update([at(1, 100)]); expect(t.steer).toBeLessThan(-0.5);
  });
  it('never leaves a button stuck', () => {
    const t = new Thumbs(); t.update([at(1, 300, 'slide'), at(2, 330, 'nitro')]); expect([t.slide, t.nitro, t.tuck]).toEqual([true, true, false]);
    t.update([at(3, 100)]); expect([t.slide, t.nitro, t.tuck]).toEqual([false, false, false]);
  });
  it('keeps the first thumb when a second one lands on the steering side', () => {
    const t = new Thumbs(); t.update([at(1, 100)]); t.update([at(1, 140), at(2, 20)]); expect(t.steer).toBeGreaterThan(0.4); t.update([at(2, 20)]); expect(t.steer).toBe(0);
  });
});
