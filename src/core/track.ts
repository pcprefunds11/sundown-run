import { COURSES, type Course, type CourseId, type Segment } from './courses';
import { clamp, lerp } from './math';

/** Half the paved width in metres of an ordinary road. A city street is wider: see `Track.half`. */
export const ROAD_HALF = 4.7;
/** Lane centres. Right lane goes downhill with you, left lane comes towards you. */
export const LANE = 2.1;
/** Metres of road built behind the start line. */
export const LEAD_IN = 140;

export interface Frame { x: number; y: number; z: number; heading: number; curve: number; grade: number }

/**
 * The road as a centre line sampled every metre.
 * Everything in the game is placed with (s, d): metres along the road, metres right of centre.
 */
export class Track {
  readonly course: Course;
  readonly length: number;
  readonly end: number;
  /** Your own lane: right of centre, or left where people drive on the left. */
  readonly lane: number;
  /** Half the paved width, and how far from the middle riders have room. */
  readonly half: number; readonly free: number;
  /** Middle of every crossing, in metres along the road. */
  readonly crossings: number[] = [];
  readonly n: number;
  readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array;
  readonly heading: Float64Array; readonly curve: Float64Array; readonly grade: Float64Array;

  constructor(id: CourseId) {
    const c = (this.course = COURSES[id]);
    const total = (l: Segment[]) => l.reduce((a, g) => a + g.len, 0);
    this.length = total(c.race); this.lane = c.theme.leftHand ? -LANE : LANE; const S = c.theme.street; this.half = S?.half ?? ROAD_HALF; this.free = S?.free ?? ROAD_HALF;
    let at = 0; for (const g of [...c.race, ...c.runout]) { if (g.cross) this.crossings.push(at + g.len / 2); at += g.len; }
    this.end = this.length + total(c.runout);
    const n = (this.n = LEAD_IN + this.end + 1);
    let curve = new Float64Array(n), grade = new Float64Array(n).fill(c.race[0].grade * 0.85);
    let i = LEAD_IN;
    for (const g of [...c.race, ...c.runout]) {
      const k = (g.turn * Math.PI) / 180 / g.len;
      for (let j = 0; j < g.len && i < n; j++, i++) { curve[i] = k; grade[i] = g.grade; }
    }
    grade[n - 1] = grade[n - 2];
    curve = blur(blur(curve, 14), 14);
    // City blocks are flat planes between their crossings; country roads roll.
    grade = S ? blur(blur(grade, 5), 5) : blur(blur(grade, 22), 22);
    const x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n);
    h[LEAD_IN] = c.heading;
    for (let k = LEAD_IN + 1; k < n; k++) h[k] = h[k - 1] + curve[k];
    for (let k = LEAD_IN - 1; k >= 0; k--) h[k] = h[k + 1] - curve[k];
    for (let k = 1; k < n; k++) {
      const a = (h[k] + h[k - 1]) / 2;
      x[k] = x[k - 1] + Math.sin(a); z[k] = z[k - 1] - Math.cos(a); y[k] = y[k - 1] - grade[k];
    }
    const lift = c.endHeight - y[n - 1];
    for (let k = 0; k < n; k++) y[k] += lift;
    this.x = x; this.y = y; this.z = z; this.heading = h; this.curve = curve; this.grade = grade;
  }

  frame(s: number, out: Frame = { x: 0, y: 0, z: 0, heading: 0, curve: 0, grade: 0 }): Frame {
    const f = clamp(s + LEAD_IN, 0, this.n - 1.001), i = Math.floor(f), t = f - i;
    out.x = lerp(this.x[i], this.x[i + 1], t);
    out.y = lerp(this.y[i], this.y[i + 1], t);
    out.z = lerp(this.z[i], this.z[i + 1], t);
    out.heading = lerp(this.heading[i], this.heading[i + 1], t);
    out.curve = lerp(this.curve[i], this.curve[i + 1], t);
    out.grade = lerp(this.grade[i], this.grade[i + 1], t);
    // Past either end the road carries on straight.
    const over = s + LEAD_IN - f;
    if (Math.abs(over) > 0.01) {
      out.x += Math.sin(out.heading) * over; out.z -= Math.cos(out.heading) * over; out.y -= out.grade * over;
    }
    return out;
  }

  /** World position of (s, d). */
  point<T extends { x: number; y: number; z: number }>(s: number, d: number, out: T): T {
    const f = this.frame(s, scratch);
    out.x = f.x + Math.cos(f.heading) * d;
    out.y = f.y;
    out.z = f.z + Math.sin(f.heading) * d;
    return out;
  }

  /** Closest road position to a world point. */
  nearest(px: number, pz: number, out = { s: 0, d: 0, over: 0 }) {
    let best = Infinity, bi = 0;
    const test = (i: number) => {
      const dx = px - this.x[i], dz = pz - this.z[i], q = dx * dx + dz * dz;
      if (q < best) { best = q; bi = i; }
    };
    for (let i = 0; i < this.n; i += 12) test(i);
    for (let i = Math.max(0, bi - 12), e = Math.min(this.n - 1, bi + 12); i <= e; i++) test(i);
    const h = this.heading[bi], dx = px - this.x[bi], dz = pz - this.z[bi];
    const along = dx * Math.sin(h) - dz * Math.cos(h);
    out.d = dx * Math.cos(h) + dz * Math.sin(h);
    if (Math.abs(out.d) < 1e-6) out.d = 0;
    // Sideways distance is the true distance while alongside the road.
    out.over = bi === this.n - 1 ? Math.max(0, along) : 0;
    if (!out.over && bi > 0) out.d = Math.sign(out.d || 1) * Math.sqrt(best);
    out.s = bi - LEAD_IN + clamp(along, -0.5, 0.5);
    return out;
  }
}

const scratch: Frame = { x: 0, y: 0, z: 0, heading: 0, curve: 0, grade: 0 };

function blur(a: Float64Array, r: number) {
  const out = new Float64Array(a.length);
  let sum = 0;
  const at = (i: number) => a[clamp(i, 0, a.length - 1)];
  for (let i = -r; i <= r; i++) sum += at(i);
  for (let i = 0; i < a.length; i++) { out[i] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
  return out;
}
