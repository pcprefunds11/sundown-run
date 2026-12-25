import { clamp01, smoothstep } from '../core/math';

/**
 * How a rider comes off the board at speed, from key moments: arms fly out, hands and forearms meet the road,
 * a roll over the shoulder with the chin tucked in, a slide on the hip, up on hands and knees, a bit of
 * crawling, one foot down, and back on the board. The model puts whatever is lowest onto the road,
 * so heights here only matter against each other.
 */
type V3 = [number, number, number];
/** Where the sole is, turned out, and toes pointing down. */
type Foot = [number, number, number, number, number];
interface Key {
  /** share of the whole fall, 0 to 1 */ t: number;
  /** metres to the side, and off the road */ at: [number, number];
  /** whole body: rolled forward, rolled sideways, turned */ turn: V3;
  p: V3; pe: V3; ce: V3; he: V3; hl: V3; hr: V3; el: V3; er: V3; l: Foot; r: Foot;
}
const TAU = Math.PI * 2;
const BALL = { p: [0, 0.42, 0.1], pe: [0.1, 0.75, 0.05], ce: [0, 1.55, 0.05], he: [0, 2.15, 0], hl: [-0.27, 0.42, -0.38], hr: [0.25, 0.36, -0.36], el: [-1, 0.2, 0.2], er: [1, 0.2, 0.2], l: [-0.11, 0.1, -0.12, 0.1, 0.35], r: [0.12, 0.13, -0.05, -0.1, 0.45] } satisfies Partial<Key>;
const KEYS: Key[] = [
  // The board stops, the body does not: up on the toes, arms out.
  { t: 0.05, at: [0.05, 0.02], turn: [0, 0, 0], p: [0.02, 0.8, -0.02], pe: [0.5, 0.62, 0.12], ce: [0.25, 0.85, 0.2], he: [0, 0.35, 0], hl: [-0.62, 1.2, -0.42], hr: [0.66, 1.3, -0.12], el: [-0.6, -0.5, 0.5], er: [0.6, -0.5, 0.5], l: [-0.06, 0.1, 0.1, 0.4, 0.4], r: [0.1, 0.12, 0.4, 0.5, 0.7] },
  // Diving forward, hands first.
  { t: 0.115, at: [0.22, 0.05], turn: [0.2, 0, 0.1], p: [0.02, 0.6, 0.1], pe: [0.25, 1.2, 0.1], ce: [0.12, 1.45, 0.12], he: [0, 0.95, 0], hl: [-0.24, 0.06, -0.8], hr: [0.26, 0.1, -0.72], el: [-1, 0.5, 0.3], er: [1, 0.5, 0.3], l: [-0.14, 0.34, 0.78, 0.2, 1.3], r: [0.16, 0.5, 0.74, -0.1, 1.5] },
  // The arms give way and the chin goes in.
  { t: 0.165, at: [0.38, 0], turn: [0.95, 0.25, 0.25], ...BALL, p: [0.02, 0.5, 0.1], pe: [0.15, 0.95, 0.1], ce: [0.05, 1.6, 0.15], he: [0, 2.0, 0], hl: [-0.34, 0.2, -0.55], hr: [0.2, 0.26, -0.5], l: [-0.13, 0.12, 0.28, 0.1, 0.9], r: [0.15, 0.2, 0.34, -0.1, 1.1] },
  // Over the shoulder, across the back.
  { t: 0.225, at: [0.52, 0.02], turn: [2.75, 0.5, 0.42], ...BALL },
  { t: 0.285, at: [0.62, 0.05], turn: [4.5, 0.3, 0.42], ...BALL },
  // Round, and out of the ball onto one hip.
  { t: 0.345, at: [0.7, 0.03], turn: [TAU - 0.25, 0, 0.35], p: [0.02, 0.32, 0.12], pe: [0.3, 0.2, 0.25], ce: [0.25, 0.7, 0.2], he: [0, 0.8, 0], hl: [-0.42, 0.42, -0.3], hr: [0.46, 0.1, 0.05], el: [-0.9, 0.3, 0.3], er: [0.9, 0.3, 0.4], l: [-0.12, 0.1, -0.42, 0.15, 0], r: [0.2, 0.1, -0.22, 0.4, 0.2] },
  // Sliding on the hip, feet first, one hand on the road.
  { t: 0.42, at: [0.76, 0], turn: [TAU, 0, 0.3], p: [0.02, 0.17, 0.14], pe: [0.55, -0.55, 0.42], ce: [0.4, -0.2, 0.3], he: [-0.2, 0.25, -0.1], hl: [-0.5, 0.66, -0.2], hr: [0.62, 0.05, 0.38], el: [-0.8, 0, 0.6], er: [0.6, 0.6, 0.6], l: [-0.16, 0.12, -0.72, 0.2, -0.5], r: [0.24, 0.05, -0.36, 0.9, 0] },
  { t: 0.52, at: [0.78, 0], turn: [TAU, 0, 0.12], p: [0.02, 0.17, 0.14], pe: [0.6, -0.4, 0.45], ce: [0.42, -0.02, 0.32], he: [-0.15, 0.3, -0.1], hl: [-0.42, 0.5, -0.3], hr: [0.6, 0.05, 0.3], el: [-0.8, 0, 0.6], er: [0.6, 0.6, 0.6], l: [-0.15, 0.08, -0.6, 0.2, -0.3], r: [0.24, 0.05, -0.28, 0.9, 0.2] },
  // Nearly stopped: legs under the body, weight onto the hands.
  { t: 0.605, at: [0.72, 0], turn: [TAU, 0, 0], p: [0.04, 0.36, 0.12], pe: [0.3, 0.7, 0.15], ce: [0.2, 1.05, 0.1], he: [0, 0.75, 0], hl: [-0.2, 0.05, -0.5], hr: [0.3, 0.05, -0.36], el: [-0.9, 0.4, 0.4], er: [0.9, 0.4, 0.4], l: [-0.12, 0.1, 0.3, 0.1, 1.1], r: [0.16, 0.1, 0.42, 0.1, 1.35] },
  // Hands and knees, a hand and a knee at a time, towards the board.
  { t: 0.675, at: [0.56, 0], turn: [TAU, 0, 0], p: [0.0, 0.47, 0.12], pe: [0.08, 1.2, 0.06], ce: [0.05, 1.38, 0.05], he: [0, 0.7, 0], hl: [-0.2, 0.05, -0.62], hr: [0.2, 0.05, -0.36], el: [-0.9, 0.3, 0.5], er: [0.9, 0.3, 0.5], l: [-0.12, 0.1, 0.5, 0, 1.45], r: [0.13, 0.1, 0.3, 0, 1.4] },
  { t: 0.745, at: [0.36, 0], turn: [TAU, 0, 0], p: [0.0, 0.48, 0.08], pe: [-0.06, 1.1, -0.06], ce: [-0.05, 1.25, -0.05], he: [0, 0.5, 0], hl: [-0.2, 0.05, -0.4], hr: [0.2, 0.05, -0.6], el: [-0.9, 0.3, 0.5], er: [0.9, 0.3, 0.5], l: [-0.12, 0.1, 0.2, 0, 1.2], r: [0.13, 0.1, 0.5, 0, 1.45] },
  // One foot down, a hand on the knee.
  { t: 0.825, at: [0.18, 0], turn: [TAU, 0, 0], p: [0.0, 0.52, 0.1], pe: [0.25, 0.55, 0], ce: [0.2, 0.75, 0], he: [0, 0.4, 0], hl: [-0.2, 0.55, -0.3], hr: [0.3, 0.22, -0.3], el: [-0.9, 0.2, 0.6], er: [0.9, 0.2, 0.6], l: [-0.1, 0.02, -0.26, 0.3, 0], r: [0.13, 0.08, 0.42, 0.4, 1.1] },
  // Up, and a step onto the deck.
  { t: 0.915, at: [0.05, 0], turn: [TAU, 0, 0], p: [0.0, 0.74, 0.1], pe: [0.45, 0.55, 0], ce: [0.25, 0.78, 0], he: [0, 0.25, 0], hl: [-0.42, 0.7, -0.36], hr: [0.42, 0.74, 0.1], el: [-0.9, 0, 0.6], er: [0.9, 0, 0.6], l: [0.0, 0.13, -0.2, 0.75, 0], r: [0.14, 0.1, 0.3, 0.9, 0.4] },
  { t: 1, at: [0, 0], turn: [TAU, 0, 0], p: [-0.02, 0.74, 0.14], pe: [0.6, 0.55, 0], ce: [0.4, 0.75, 0], he: [0.06, 0.1, 0], hl: [-0.38, 0.72, -0.28], hr: [0.4, 0.72, 0], el: [-0.9, 0.1, 0.6], er: [0.9, 0.1, 0.6], l: [0.012, 0.13, -0.2, 0.75, 0], r: [0.012, 0.13, 0.22, 1.2, 0] },
];
/** Numbers in one moment: 5 for the whole body, 24 for the pose, 5 for each foot. */
export const BODY = 5, POSE = 24, FEET = BODY + POSE, SIZE = FEET + 10;
const flat = (k: Key) => Float32Array.from([...k.at, ...k.turn, ...k.p, ...k.pe, ...k.ce, ...k.he, ...k.hl, ...k.hr, ...k.el, ...k.er, ...k.l, ...k.r]);
/** The same fall over the other shoulder. */
const mirror = (k: Key): Key => {
  const f = (v: V3): V3 => [-v[0], v[1], v[2]], a = (v: V3): V3 => [-v[0], v[1], -v[2]], g = (v: Foot): Foot => [-v[0], v[1], v[2], -v[3], v[4]];
  return { t: k.t, at: [-k.at[0], k.at[1]], turn: [k.turn[0], -k.turn[1], -k.turn[2]], p: f(k.p), pe: a(k.pe), ce: a(k.ce), he: a(k.he), hl: f(k.hr), hr: f(k.hl), el: f(k.er), er: f(k.el), l: g(k.r), r: g(k.l) };
};
const LAST = KEYS.length - 1, TIMES = KEYS.map((k) => k.t);
// Back on the board everybody stands the same way round again, so the last steps are never mirrored.
const RIGHT = KEYS.map(flat), LEFT = KEYS.map((k, i) => { const m = flat(i > LAST - 2 ? k : mirror(k)); if (i > LAST - 2) m[0] = -m[0]; return m; });
/** Slopes that never overshoot (Fritsch and Carlson): every movement runs into the next one without a stop. */
const slopes = (keys: Float32Array[]) => keys.map((k, i) => k.map((v, c) => {
  if (i === 0 || i === LAST) return 0; const h0 = TIMES[i] - TIMES[i - 1], h1 = TIMES[i + 1] - TIMES[i], a = (v - keys[i - 1][c]) / h0, b = (keys[i + 1][c] - v) / h1;
  return a * b <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
}));
const S_RIGHT = slopes(RIGHT), S_LEFT = slopes(LEFT);

/** The body at share `t` of the fall, over the right shoulder (`side` 1) or the left (-1). */
export function tumble(t: number, side: number, out: Float32Array) {
  const K = side < 0 ? LEFT : RIGHT, S = side < 0 ? S_LEFT : S_RIGHT; if (t <= TIMES[0]) { out.set(K[0]); return out; } if (t >= 1) { out.set(K[LAST]); return out; }
  let i = 0; while (TIMES[i + 1] < t) i++; const h = TIMES[i + 1] - TIMES[i], u = (t - TIMES[i]) / h, u2 = u * u, u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = 3 * u2 - 2 * u3, d = (u3 - u2) * h;
  for (let n = 0; n < SIZE; n++) out[n] = a * K[i][n] + b * S[i][n] + c * K[i + 1][n] + d * S[i + 1][n];
  return out;
}
/** How much of the body's weight is on the road: none while on the board, before and after. */
export const grounded = (t: number) => smoothstep(0.03, 0.1, t) * (1 - smoothstep(0.86, 0.95, t));
/** The board on its own: shoots ahead, turns over once in the air, lands on its wheels and rolls until its rider is there. */
export function loose(t: number, side: number) {
  const air = clamp01((t - 0.03) / 0.27);
  return { x: -side * 0.22 * Math.sin(Math.PI * clamp01(t / 0.9)), y: 0.42 * 4 * air * (1 - air) + (air >= 1 ? 0.05 * Math.max(0, Math.sin(Math.PI * clamp01((t - 0.3) / 0.07))) : 0), z: -1.7 * smoothstep(0.02, 0.36, t) * (1 - smoothstep(0.45, 0.86, t)), flip: side * TAU * smoothstep(0, 1, air), yaw: side * (0.9 * Math.sin(Math.PI * clamp01(t / 0.5)) - 0.35 * Math.sin(Math.PI * clamp01((t - 0.5) / 0.38))) };
}
