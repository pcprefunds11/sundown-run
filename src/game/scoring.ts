import { FEET, LAPS, MPH, type Rider } from './physics';
import { RAMP, SIZE, TALL, type Traffic } from './traffic';

export interface Note { text: string; points: number; times: number; /** how close it was, or how long */ more?: string }
/** Seconds in which the next trick must follow to keep a combo alive. */
export const COMBO = 7;

/** How a rider ends a race: only the fastest finisher celebrates. `times` holds every rider's time, null while still riding. */
export const ending = (time: number | null, times: (number | null)[]) => (time === null ? null : times.some((t) => t !== null && t < time) ? 'lost' : 'won');

/** Points for slides and close passes. Points in progress are lost in a crash. */
export class Scoring {
  points = 0; topSpeed = 0;
  slideFeet = 0; slidePoints = 0;
  /** Tricks in a row multiply each other, up to five times. */
  chain = 0; comboLeft = 0; bestCombo = 1; closeOnes = 0;
  note: Note | null = null; noteAge = 99;
  private gaps: number[] = [];
  private lull = 0;
  /** Which side the last close car was on, and how long ago: two at once is a gap you went through. */
  private last = { side: 0, ago: 9 };
  /** Cars flown over in this jump. */
  private over = 0;

  step(r: Rider, traffic: Traffic, t: number, dt: number) {
    this.noteAge += dt;
    if (r.slide < 0.5 && this.comboLeft > 0 && (this.comboLeft -= dt) <= 0) { this.comboLeft = 0; this.chain = 0; }
    this.topSpeed = Math.max(this.topSpeed, r.v * MPH);
    this.last.ago += dt;
    if (r.crash > 0) { this.over = r.landed = 0; this.slideFeet = this.slidePoints = this.chain = this.comboLeft = 0; return; }

    if (r.slide > 0.5) {
      this.lull = 0;
      const ft = r.v * dt * FEET;
      this.slideFeet += ft;
      this.slidePoints += ft * (1 + r.v / 18);
    } else if (this.slideFeet > 0 && (this.lull += dt) > 0.25) {
      if (this.slideFeet > 12) {
        this.award(r, `${Math.round(this.slideFeet)} ft slide`, this.slidePoints, Math.min(0.16, this.slideFeet / 900));
      }
      this.slideFeet = this.slidePoints = 0;
    }

    traffic.cars.forEach((c, i) => {
      const gap = traffic.at(c, t) - r.s, before = this.gaps[i] ?? -1; this.gaps[i] = gap;
      if (gap < 0 && before >= 0 && before < 20) { // passed just now, not a jump back to the top
        const side = c.d - r.d, room = Math.abs(side) - SIZE[c.kind].d;
        if (r.h > TALL[c.kind] - 0.4 && room < 0.3 && c.kind !== 'ramp') { this.over++; return; }
        if (gap > -6 && room < 1.15 && r.h < 0.5) {
          const oncoming = c.speed < 0, gapped = this.last.ago < 0.45 && this.last.side * side < 0, cm = `${Math.max(1, Math.round((room - 0.28) * 100))} cm`; this.last = { side: Math.sign(side), ago: 0 };
          this.closeOnes++; this.award(r, gapped ? 'Through the gap' : oncoming ? 'Close call' : 'Close pass', (gapped ? 420 : oncoming ? 260 : 140) * (1.6 - room), gapped ? 0.35 : oncoming ? 0.25 : 0.15, cm);
        }
      }
    });
    if (r.landed) { const secs = r.landed, n = this.over; r.landed = 0; if (r.h <= 0 || r.h === RAMP.high) this.over = 0; if (secs > 0.35) this.award(r, n > 1 ? `Over ${n} cars` : n ? 'Over a car' : r.h > 0 ? 'On the roof' : 'Big air', 200 + secs * 260 + n * 240, 0.3, `${secs.toFixed(1)} s in the air`); }
  }
  get times() { return Math.min(5, Math.max(1, this.chain)); }
  /** Points, one more link in the combo, and a splash of nitro. */
  award(r: Rider, text: string, points: number, fuel: number, more?: string) {
    this.chain++; this.comboLeft = COMBO; const times = this.times; this.bestCombo = Math.max(this.bestCombo, times);
    this.note = { text, points: Math.round(points) * times, times, more }; this.points += this.note.points; this.noteAge = 0;
    r.nitro = Math.min(1, r.nitro + fuel);
  }
  finish(time: number, par: number) {
    const bonus = Math.max(500, Math.round(5000 + (par - time) * 400));
    this.points += bonus;
    return bonus;
  }
}
/** Time that earns a 5,000 point finish bonus. */
export const parTime = (length: number) => (length * LAPS) / 25;
