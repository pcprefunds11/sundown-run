import { describe, expect, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { Track } from '../src/core/track';
import { finished, newRider, NO_INPUT, stepRider } from '../src/game/physics';

const DT = 1 / 120;
/** Holds tuck and nitro all the way, never slides, and reacts a quarter of a second late: how most people ride at first. */
function beginner(track: Track, aid: boolean) {
  const r = newRider(track.lane * 0.8), want = r.d, late: number[] = [], input = { ...NO_INPUT, tuck: true }; let t = 0, run = 0, deaf = 0;
  while (!finished(r, track) && t < 400) {
    late.push(Math.max(-1, Math.min(1, (want - r.d - r.v * Math.sin(r.psi) * 0.45) * 0.7))); input.steer = late.length > 30 ? late.shift()! : 0; input.nitro = r.burning || r.nitro > 0.5;
    const before = r.d; stepRider(r, input, track, DT, 0, aid); t += DT;
    // Seconds on end in which the rider goes the other way although the player steers as far as it goes.
    run = !r.crash && Math.abs(input.steer) > 0.85 && Math.abs(r.d - want) > 1 && (r.d - before) * input.steer < 0 ? run + DT : 0; deaf = Math.max(deaf, run);
  }
  return { falls: r.crashes, deaf, t };
}
describe('a beginner who never lets go of tuck and nitro', () => {
  it.each(COURSE_LIST.map((c) => c.id))('stays in control on %s', (id) => {
    const track = new Track(id), ride = beginner(track, true); expect(ride.falls).toBe(0); expect(ride.deaf).toBeLessThan(1.2);
  });
  it('would fall again and again without the help', () => { expect(beginner(new Track('coast'), false).falls).toBeGreaterThan(5); });
  it('still runs off the road when nobody steers', () => {
    const track = new Track('coast'), r = newRider(); for (let t = 0; t < 60 && !r.crashes; t += DT) stepRider(r, { ...NO_INPUT, tuck: true }, track, DT, 0, true); expect(r.crashes).toBe(1);
  });
});
