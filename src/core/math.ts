export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent smoothing towards a target. */
export const damp = (a: number, b: number, rate: number, dt: number) => lerp(a, b, 1 - Math.exp(-rate * dt));

/** Small seeded random generator: the same seed gives every player the same world. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash2 = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const hash3 = (x: number, y: number, z: number) => hash2(x + Math.imul(z, 1619), y + Math.imul(z, 31337));
const fade = (t: number) => t * t * (3 - 2 * t);

/** Value noise, 0..1 */
export function noise2(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const u = fade(x - xi), v = fade(y - yi);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
export function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const layer = (k: number) => lerp(
    lerp(hash3(xi, yi, k), hash3(xi + 1, yi, k), u),
    lerp(hash3(xi, yi + 1, k), hash3(xi + 1, yi + 1, k), u), v);
  return lerp(layer(zi), layer(zi + 1), w);
}
export function fbm2(x: number, y: number, octaves = 4) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x, y); norm += amp;
    x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; amp *= 0.5;
  }
  return sum / norm;
}
/** Sharp-crested noise for mountain ridges, 0..1 */
export function ridge2(x: number, y: number, octaves = 5) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise2(x, y) * 2 - 1);
    sum += amp * n * n; norm += amp;
    x = x * 2.07 + 31.3; y = y * 2.07 + 11.9; amp *= 0.5;
  }
  return sum / norm;
}
