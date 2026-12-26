import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RAMP, SIZE } from '../game/traffic';
import type { VehicleModel } from './assets';

/** Places in the table of materials that all vehicles share. */
const PAINT = 0, RUBBER = 5, DARK = 6, STEEL = 10, LAMP = 12, RED = 14, CREAM = 24, YELLOW = 25;
const L = SIZE.ramp.s, W = SIZE.ramp.d, H = RAMP.high, KNEE = L - RAMP.long; // forwards is -z; the ramp comes down at the back

/** Joins shapes, each in one of the shared materials, into a vehicle. */
function builder() {
  const parts: THREE.BufferGeometry[] = [];
  return {
    put: (g0: THREE.BufferGeometry, mat: number, shade = 1, axle = 0, wheel = 0) => { const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.position.count, k = new Float32Array(n * 4); for (let i = 0; i < n; i++) k.set([mat, shade, axle, wheel], i * 4); g.deleteAttribute('uv'); g.setAttribute('kind', new THREE.BufferAttribute(k, 4)); parts.push(g); },
    done: () => { const g = mergeGeometries(parts)!; g.setIndex([...Array(g.attributes.position.count).keys()]); return g; },
  };
}
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
/** Glass from corner points, four at a time. */
function panes(quads: number[][][]) { const p = quads.flatMap((q) => [0, 1, 2, 0, 2, 3].flatMap((i) => q[i])), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; }

/** A plain city delivery truck: short cab, tall white box. */
export function lorryModel(): VehicleModel {
  const { put, done } = builder(), S = SIZE.lorry.s, D = SIZE.lorry.d, F = -S, C = F + 1.75, B = 3.02, d = D - 0.05;
  // The cab from the side: flat nose, leaning windscreen, rounded edges.
  const side = new THREE.Shape([[F + 0.04, 0.5], [F, 0.75], [F + 0.03, 1.28], [F + 0.42, 2.14], [F + 0.62, 2.26], [C, 2.26], [C, 0.5]].map(([z, y]) => new THREE.Vector2(-z, y))), cab = new THREE.ExtrudeGeometry(side, { depth: 2 * d - 0.12, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, steps: 1 }).translate(0, 0, -d + 0.06).rotateY(Math.PI / 2); put(cab, PAINT);
  const slope = (y: number) => F + 0.03 + (y - 1.28) * (0.39 / 0.86), dark = (g: THREE.BufferGeometry) => put(g, DARK, 0.25), quad = (q: number[][]) => { const g = panes([q]); return g; };
  const wind = [[-d + 0.16, 1.36, slope(1.36) - 0.075], [d - 0.16, 1.36, slope(1.36) - 0.075], [d - 0.24, 2.08, slope(2.08) - 0.075], [-d + 0.24, 2.08, slope(2.08) - 0.075]]; dark(quad(wind)); const glass = [wind.map(([x, y, z]) => [x, y, z - 0.012])];
  for (const s of [-1, 1]) {
    const x = s * (d + 0.006), door = [[x, 1.32, F + 0.3], [x, 1.32, C - 0.32], [x, 2.02, C - 0.32], [x, 2.02, F + 0.62]]; dark(quad(s > 0 ? door : [...door].reverse())); glass.push(door.map(([a, y, z]) => [a + s * 0.01, y, z]));
    put(box(Math.min(x, x + s * 0.012), Math.max(x, x + s * 0.012), 0.72, 2.1, C - 0.25, C - 0.235), DARK, 0.4); put(box(Math.min(x, x + s * 0.03), Math.max(x, x + s * 0.03), 1.14, 1.19, C - 0.52, C - 0.36), STEEL); put(box(Math.min(s * d, s * (d + 0.2)), Math.max(s * d, s * (d + 0.2)), 1.5, 1.86, F + 0.16, F + 0.24), DARK, 0.6);
    put(box(Math.min(s * 0.6, s * 0.92), Math.max(s * 0.6, s * 0.92), 0.82, 1.02, F - 0.075, F + 0.02), LAMP); put(box(Math.min(s * 0.74, s * 0.95), Math.max(s * 0.74, s * 0.95), 0.62, 0.78, S - 0.02, S + 0.03), RED);
    for (const z of [F + 0.98, S - 1.35]) for (const w of z > 0 ? [0, 0.27] : [0]) put(new THREE.CylinderGeometry(0.43, 0.43, 0.25, 20).rotateZ(Math.PI / 2).translate(s * (D - 0.17 - w), 0.43, z), RUBBER, 0.7, z, 0.43); for (const z of [F + 0.98, S - 1.35]) put(new THREE.CylinderGeometry(0.23, 0.23, 0.03, 12).rotateZ(Math.PI / 2).translate(s * (D - 0.035), 0.43, z), CREAM, 0.85, z, 0.43);
    put(box(Math.min(s * D, s * (D - 0.02)), Math.max(s * D, s * (D - 0.02)), 0.46, 0.6, C + 0.3, S - 2.0), DARK, 0.6); put(new THREE.CylinderGeometry(0.56, 0.56, 0.04, 20, 1, false).rotateZ(Math.PI / 2).translate(s * (d + 0.002), 0.5, F + 0.98), DARK, 0.2);
  }
  put(box(-d, d, 0.42, 0.62, F - 0.1, F + 0.1), STEEL, 0.8); put(box(-0.5, 0.5, 0.78, 1.06, F - 0.045, F + 0.02), DARK, 0.45); put(box(-0.75, 0.75, 0.5, 0.78, C, S - 0.1), DARK, 0.35); put(box(-D + 0.1, D - 0.1, 0.42, 0.5, S - 0.05, S + 0.05), STEEL, 0.7);
  put(box(-D, D, 0.86, B, C + 0.14, S), CREAM); for (const x of [-D - 0.012, D - 0.03]) for (const y of [0.86, B - 0.07]) put(box(x, x + 0.042, y, y + 0.07, C + 0.13, S + 0.012), STEEL, 0.9); for (const x of [-D - 0.012, D - 0.05]) for (const z of [C + 0.13, S - 0.05]) put(box(x, x + 0.062, 0.86, B, z, z + 0.062), STEEL, 0.9);
  for (let y = 1.2; y < B - 0.15; y += 0.36) put(box(-D + 0.12, D - 0.12, y, y + 0.018, S, S + 0.012), DARK, 0.7); for (let z = C + 0.9; z < S - 0.3; z += 0.85) for (const x of [-D - 0.008, D - 0.004]) put(box(x, x + 0.012, 0.95, B - 0.08, z, z + 0.012), STEEL, 0.7);
  return { body: done(), glass: panes(glass), plates: [[0, 0.7, S + 0.02, 0.36, 0.18, 1]], wheels: [F + 0.98, S - 1.35], radius: 0.43, size: [S, D], mid: 0 };
}

/** A small truck carrying a loading ramp: wide steel plate with yellow edges, up from the road to the roof of the cab. */
export function rampModel(): VehicleModel {
  const { put, done } = builder();
  const top = (z: number) => H * Math.min(1, (L - z) / RAMP.long), beam = (x0: number, x1: number, z0: number, z1: number, lo: number, hi: number) => { const g = box(x0, x1, 0, 1, z0, z1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, top(p.getZ(i)) + (p.getY(i) > 0.5 ? hi : lo)); g.computeVertexNormals(); return g; };
  for (const s of [-1, 1]) { // yellow edges, side frames with struts
    const x = s * W, a = Math.min(x, x - s * 0.13), b = Math.max(x, x - s * 0.13); put(beam(a, b, KNEE, L - 0.02, -0.13, 0.05), YELLOW); put(beam(a, b, -L, KNEE, -0.13, 0.05), YELLOW); put(box(a, b, 0.42, 0.56, -L + 0.2, 2.6), DARK, 0.7);
    for (const z of [2.3, 0.9, -0.5, KNEE]) put(box(a + 0.03, b - 0.03, 0.5, top(z) - 0.1, z - 0.05, z + 0.05), STEEL, 0.75);
    for (const [z0, z1] of [[2.3, 0.9], [0.9, -0.5], [-0.5, KNEE]]) { const dy = top(z1) - 0.65, len = Math.hypot(z0 - z1, dy); put(new THREE.BoxGeometry(0.05, 0.05, len).rotateX(Math.atan2(dy, z0 - z1)).translate((a + b) / 2, 0.52 + dy / 2, (z0 + z1) / 2), STEEL, 0.75); }
    for (const z of [-3.55, 1.3]) for (const w of [0, 0.26]) if (z > 0 || !w) put(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 20).rotateZ(Math.PI / 2).translate(s * (W - 0.16 - w), 0.42, z), RUBBER, 0.7, z, 0.42);
    for (const z of [-3.55, 1.3]) put(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 12).rotateZ(Math.PI / 2).translate(s * (W - 0.03), 0.42, z), CREAM, 0.9, z, 0.42);
    put(box(Math.min(s * 1.05, s * 0.8), Math.max(s * 1.05, s * 0.8), 0.72, 0.86, -L - 0.02, -L + 0.05), LAMP); put(box(Math.min(s * 1.1, s * 0.86), Math.max(s * 1.1, s * 0.86), 0.34, 0.46, 2.6, 2.66), RED);
  }
  put(box(-1.12, 1.12, 0.45, 1.08, -L + 0.02, KNEE - 0.7), PAINT, 0.95); put(box(-1.08, 1.08, 1.6, H - 0.1, -L + 0.18, KNEE - 0.7), PAINT, 0.95); for (const x of [-1.06, 1.06]) for (const z of [-L + 0.16, KNEE - 0.86]) put(box(x - 0.05, x + 0.05, 1.05, 1.65, z, z + 0.12), PAINT, 0.9); put(box(-0.7, 0.7, 0.5, 0.95, -L - 0.03, -L + 0.03), DARK, 0.8);
  put(box(-0.95, 0.95, 0.9, 1.05, -L + 0.3, KNEE - 0.8), DARK, 0.3); put(box(-1.05, 1.05, 0.3, 0.5, KNEE - 0.7, 2.2), DARK, 0.4); for (let z = -1.5; z < 4; z += 0.7) put(box(-W + 0.12, W - 0.12, top(z) - 0.17, top(z) - 0.09, z - 0.04, z + 0.04), DARK, 0.45);
  const pane = (x: number, z0: number, z1: number) => [x, 1.08, z0, x, 1.08, z1, x, 1.6, z1, x, 1.08, z0, x, 1.6, z1, x, 1.6, z0], F = -L + 0.1, glass = new THREE.BufferGeometry(), gp = [...pane(-1.09, -L + 0.2, KNEE - 0.8), ...pane(1.09, -L + 0.2, KNEE - 0.8), -1.04, 1.08, F, 1.04, 1.08, F, 1.04, 1.6, F + 0.08, -1.04, 1.08, F, 1.04, 1.6, F + 0.08, -1.04, 1.6, F + 0.08]; glass.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); glass.computeVertexNormals();
  return { body: done(), glass, plates: [[0, 0.34, 2.68, 0.36, 0.18, 1]], wheels: [-3.55, 1.3], radius: 0.42, size: [L, W], mid: 0 };
}

/** The plate you ride on: raised diamonds on worn steel, with arrows that show the way. */
export function rampPlate() {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!; g.fillStyle = '#7f8182'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.save(); g.translate(x * 32 + 16, y * 32 + 16); g.rotate((x + y) % 2 ? 0.8 : -0.8); g.fillStyle = '#5d5f60'; g.beginPath(); g.ellipse(1.5, 2, 12.5, 4, 0, 0, 7); g.fill(); g.fillStyle = '#d3d4d2'; g.beginPath(); g.ellipse(0, 0, 12, 3.6, 0, 0, 7); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const pos: number[] = [], uv: number[] = [], w = W - 0.13;
  for (const [z0, z1, y0, y1] of [[L - 0.02, KNEE, 0.02, H + 0.01], [KNEE, -L, H + 0.01, H + 0.01]]) { pos.push(-w, y0, z0, w, y0, z0, w, y1, z1, -w, y0, z0, w, y1, z1, -w, y1, z1); const u = w / 0.36, a = z0 / 0.72, b = z1 / 0.72; uv.push(-u, a, u, a, u, b, -u, a, u, b, -u, b); }
  const plate = new THREE.BufferGeometry(); plate.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); plate.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); plate.computeVertexNormals();
  const ap: number[] = [], y = (z: number) => H * ((L - z) / RAMP.long) + 0.03; for (const z of [3.7, 2.5, 1.3]) for (const s of [-1, 1]) { const q = [[0, z - 0.75], [0, z - 0.4], [s * 0.72, z + 0.32], [s * 0.72, z - 0.03]]; for (const i of [0, 1, 2, 0, 2, 3]) ap.push(q[i][0], y(q[i][1]), q[i][1]); }
  const arrows = new THREE.BufferGeometry(); arrows.setAttribute('position', new THREE.Float32BufferAttribute(ap, 3)); arrows.computeVertexNormals();
  const steel = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, color: '#b9b9b4', bumpScale: 1.2, roughness: 0.62, metalness: 0.15, envMapIntensity: 0.6, side: THREE.DoubleSide }), paint = new THREE.MeshStandardMaterial({ color: '#e0a51a', roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return { plate, steel, arrows, paint, map: t };
}
