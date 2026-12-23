import { FEET, MPH, type Rider } from './physics';
import { CAR_HALF, type Traffic } from './traffic';

export interface Note { text: string; points: number }

/** Points for slides and close passes. Points in progress are lost in a crash. */
export class Scoring {
  points = 0; topSpeed = 0;
  slideFeet = 0; slidePoints = 0;
  note: Note | null = null; noteAge = 99;
  private passed = new Set<number>();
  private lull = 0;

  step(r: Rider, traffic: Traffic, t: number, dt: number) {
    this.noteAge += dt;
    this.topSpeed = Math.max(this.topSpeed, r.v * MPH);
    if (r.crash > 0) { this.slideFeet = this.slidePoints = 0; return; }

    if (r.slide > 0.5) {
      this.lull = 0;
      const ft = r.v * dt * FEET;
      this.slideFeet += ft;
      this.slidePoints += ft * (1 + r.v / 18);
    } else if (this.slideFeet > 0 && (this.lull += dt) > 0.25) {
      if (this.slideFeet > 12) {
        const points = Math.round(this.slidePoints);
        this.award({ text: `${Math.round(this.slideFeet)} ft`, points });
      }
      this.slideFeet = this.slidePoints = 0;
    }

    traffic.cars.forEach((c, i) => {
      if (this.passed.has(i)) return;
      const gap = traffic.at(c, t) - r.s;
      if (gap < 0) {
        this.passed.add(i);
        const room = Math.abs(c.d - r.d) - CAR_HALF.d;
        if (gap > -6 && room < 1.15) {
          const oncoming = c.speed < 0;
          this.award({ text: oncoming ? 'Close call' : 'Close pass', points: Math.round((oncoming ? 260 : 140) * (1.6 - room)) });
        }
      }
    });
  }
  award(n: Note) { this.points += n.points; this.note = n; this.noteAge = 0; }
  finish(time: number, par: number) {
    const bonus = Math.max(500, Math.round(5000 + (par - time) * 400));
    this.points += bonus;
    return bonus;
  }
}
/** Time that earns a 5,000 point finish bonus. */
export const parTime = (length: number) => length / 25;
