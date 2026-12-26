import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math';
import type { VehicleKind } from '../core/courses';
import { blocksOf, streetEnd, type Parked } from '../core/street';
import { LEAD_IN, type Track } from '../core/track';
import { towers } from './city';
import { buildPalms } from './plants';
import { SURFACE as K, type Site } from './street';

const V = THREE.Vector3, C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
type Part = [THREE.BufferGeometry, string];
/** Several simple shapes in their own colours, joined into one thing. */
function kit(parts: Part[]) {
  return mergeGeometries(parts.map(([g0, hex]) => { const g = g0.index ? g0.toNonIndexed() : g0, n = g.attributes.position.count, c = C(hex), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }))!;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r0: number, r1: number, h: number, y: number, n = 10, x = 0, z = 0) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y + h / 2, z);
/** A straight round bar between two points. */
const bar = (a: [number, number, number], b: [number, number, number], r0: number, r1 = r0, n = 6) => { const p = new V(...a), q = new V(...b), d = q.clone().sub(p), g = new THREE.CylinderGeometry(r1, r0, d.length(), n, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), d.clone().normalize())); return g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2); };

// Everything faces the street: -x points to its middle, -z down the hill.
const IRON = '#232425', POST = '#3a3128';
const hydrant = () => kit([[cyl(0.15, 0.17, 0.08, 0), '#7e1d17'], [cyl(0.11, 0.12, 0.5, 0.08), '#b52a1f'], [cyl(0.14, 0.14, 0.05, 0.52), '#b52a1f'], [new THREE.SphereGeometry(0.12, 10, 6, 0, 7, 0, 1.6).translate(0, 0.57, 0), '#b52a1f'], [cyl(0.03, 0.03, 0.06, 0.68, 6), '#c9c4b8'], [new THREE.CylinderGeometry(0.06, 0.06, 0.36, 8).rotateX(Math.PI / 2).translate(0, 0.38, 0), '#b52a1f'], [new THREE.CylinderGeometry(0.075, 0.075, 0.14, 8).rotateZ(Math.PI / 2).translate(-0.15, 0.36, 0), '#c9c4b8']]);
const bin = () => kit([[cyl(0.27, 0.23, 0.86, 0.04, 14), '#25382c'], [cyl(0.3, 0.3, 0.07, 0.88, 14), '#1a271f'], [new THREE.SphereGeometry(0.28, 12, 5, 0, 7, 0, 1.6).scale(1, 0.6, 1).translate(0, 0.94, 0), '#25382c'], [box(0.02, 0.16, 0.3, -0.27, 1, 0), '#0c0f0d']]);
const mailbox = () => kit([[box(0.5, 0.75, 0.5, 0, 0.6, 0), '#28406b'], [new THREE.CylinderGeometry(0.25, 0.25, 0.5, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.97, 0), '#28406b'], [box(0.04, 0.05, 0.36, -0.26, 1.02, 0), '#c4c8cc'], ...[-0.2, 0.2].flatMap((x) => [-0.2, 0.2].map((z): Part => [box(0.05, 0.24, 0.05, x, 0.12, z), '#1c2d4d']))]);
const papers = () => kit([-0.55, 0, 0.55].flatMap((z, i): Part[] => [[box(0.42, 0.78, 0.46, 0, 0.72, z), ['#a32e24', '#2c5f88', '#c79a26'][i]], [box(0.02, 0.36, 0.34, -0.22, 0.84, z), '#d9d6cc'], [box(0.1, 0.34, 0.1, 0, 0.17, z), IRON]]));
const meter = () => kit([[cyl(0.028, 0.032, 1.05, 0, 6), '#6f7274'], [box(0.12, 0.22, 0.16, 0, 1.16, 0), '#5d6063'], [new THREE.CylinderGeometry(0.08, 0.08, 0.12, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 1.27, 0), '#5d6063'], [box(0.01, 0.07, 0.1, -0.065, 1.24, 0), '#d8dad6']]);
const bench = () => kit([...[-0.18, -0.06, 0.06, 0.18].map((x): Part => [box(0.09, 0.035, 1.7, x, 0.46, 0), '#7a5535']), ...[0.62, 0.76].map((y): Part => [box(0.035, 0.09, 1.7, 0.24, y, 0), '#7a5535']), ...[-0.68, 0.68].flatMap((z): Part[] => [[box(0.46, 0.05, 0.06, 0.02, 0.42, z), IRON], [box(0.05, 0.42, 0.06, -0.18, 0.21, z), IRON], [box(0.05, 0.86, 0.06, 0.24, 0.43, z), IRON]])]);
const lamp = () => kit([[cyl(0.13, 0.17, 0.7, 0, 10), IRON], [cyl(0.055, 0.09, 7.4, 0.6, 8), IRON], [bar([0, 7.95, 0], [-1.1, 8.6, 0], 0.045, 0.04), IRON], [bar([-1.08, 8.6, 0], [-2.5, 8.72, 0], 0.04, 0.035), IRON], [box(0.75, 0.12, 0.26, -2.7, 8.7, 0), '#4b4e50'], [box(0.56, 0.03, 0.18, -2.7, 8.63, 0), '#e8e4d2']]);
const pole = () => kit([[cyl(0.12, 0.18, 10.4, -0.3, 8), POST], [box(1.9, 0.12, 0.12, 0, 9.35, 0), POST], [box(1.5, 0.1, 0.1, 0, 8.6, 0), POST], ...[-0.85, -0.4, 0.4, 0.85].map((x): Part => [cyl(0.035, 0.05, 0.16, 9.41, 6, x), '#8f8d86']), [cyl(0.24, 0.24, 0.75, 7.4, 10, 0.32), '#6e7173']]);
/** Traffic light on a long arm. Its faces look up the hill, towards whoever comes down. */
function signals() {
  const head = (x: number, y: number): Part[] => [[box(0.36, 1.02, 0.22, x, y, 0), '#a8741a'], [box(0.62, 1.28, 0.03, x, y, 0.08), '#171716'], ...[0.31, 0, -0.31].flatMap((k, i): Part[] => [[new THREE.CylinderGeometry(0.115, 0.115, 0.03, 14).rotateX(Math.PI / 2).translate(x, y + k, 0.125), ['#3b0f0c', '#3a2a0a', '#3b0f0c'][i]], [new THREE.CylinderGeometry(0.135, 0.135, 0.2, 12, 1, true, Math.PI * 0.5, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI).translate(x, y + k, 0.2), '#171716']])];
  return { mast: kit([[cyl(0.17, 0.22, 0.5, 0, 10), IRON], [cyl(0.09, 0.13, 6.4, 0.3, 8), IRON], [bar([0, 6.1, 0], [-5.9, 6.75, 0], 0.085, 0.05), IRON], ...head(-5.6, 6.0), ...head(-2.9, 5.75), ...head(-0.38, 3.3), [box(1.25, 0.28, 0.03, -1.35, 5.75, 0.03), '#1f5c46'], [box(0.42, 0.42, 0.16, 0.05, 2.45, 0.1), '#1b1b1a']]), lights: [[-5.6, 5.69], [-2.9, 5.44], [-0.38, 2.99]] as const };
}

/** Poles, wires, lights, palms and all the small things on the pavement, the houses behind the first row, and the waterfront. */
export function furnish(site: Site) {
  const { land, group, at, ground, point } = site, track = land.track, S = land.theme.street!, r = rng(track.course.seed * 101 + 9), H = S.half, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new V(0, 1, 0), one = new V(1, 1, 1), none = C('#ffffff');
  const kits = { hydrant: hydrant(), bin: bin(), mailbox: mailbox(), papers: papers(), meter: meter(), bench: bench(), lamp: lamp(), pole: pole() }, sig = signals();
  const put = (g: THREE.BufferGeometry, s: number, d: number, turn = 0, y = 0) => { const p = point(s, d, ground(s) + y); M.compose(p, Q.setFromAxisAngle(up, -track.frame(s).heading + (d > 0 ? 0 : Math.PI) + turn), one); const q = at(s); q.fine = g !== kits.pole; q.add(g, M, none); q.fine = false; };
  const wires: number[] = [], wire = (a: THREE.Vector3, b: THREE.Vector3, sag: number, n = 8) => { let o = a; for (let i = 1; i <= n; i++) { const t = i / n, q = a.clone().lerp(b, t); q.y -= sag * 4 * t * (1 - t); wires.push(o.x, o.y, o.z, q.x, q.y, q.z); o = q; } };
  const palms: Parameters<typeof buildPalms>[0] = [], stop = streetEnd(track), open = (s: number) => track.crossings.every((c) => Math.abs(s - c) > S.cross + 2.6);

  // Poles in pairs, wires along the street, across it, and for the trams.
  let last: THREE.Vector3[] | null = null; const pairs: number[] = []; for (let s = -118; s < stop; s += 31) { let q = s; while (!open(q)) q += 3; pairs.push(q); }
  for (const s of pairs) {
    const now: THREE.Vector3[] = []; for (const side of [-1, 1]) { put(kits.pole, s, side * (H + 0.62)); const y = ground(s); for (const x of [-0.85, -0.4, 0.4, 0.85]) now.push(point(s, side * (H + 0.62) - x, y + 9.55)); now.push(point(s, side * (H + 0.62), y + 7.1)); }
    wire(now[4], now[9], 0.35); for (const d of [-S.lanes[0], S.lanes[0]]) now.push(point(s, d, ground(s) + 6.72)); if (last) for (let k = 0; k < now.length; k++) wire(last[k], now[k], k > 9 ? 0.12 : k % 5 === 4 ? 0.5 : 0.8); last = now;
  }
  for (const b of blocksOf(track)) for (const side of [-1, 1]) {
    for (let s = b.from + 11 + r() * 5 + (side > 0 ? 9 : 0); s < b.to - 8; s += 24 + r() * 10) if (pairs.every((q) => Math.abs(q - s) > 2.5)) { const p = point(s, side * (H + 0.95), ground(s) - 0.05); palms.push({ s, x: p.x, y: p.y, z: p.z, size: 0.86 + r() * 0.3, yaw: r() * 6.3 }); }
    for (let s = b.from + 20 + (side > 0 ? 16 : 0); s < b.to - 6; s += 46) put(kits.lamp, s, side * (H + 0.5));
    for (let s = b.from + 12; s < b.to - 11; s += 6.1) put(kits.meter, s, side * (H + 0.42));
    if (b.open[1]) { put(kits.hydrant, b.to - 4.6, side * (H + 0.75)); if (r() < 0.8) put(kits.bin, b.to - 2.6, side * (H + 1.9 + r() * 0.5)); if (r() < 0.55) put(kits.papers, b.to - 6.4, side * (H + 0.85)); }
    if (b.open[0]) { if (r() < 0.5) put(kits.mailbox, b.from + 4, side * (H + 0.95)); else put(kits.papers, b.from + 5, side * (H + 0.85)); if (r() < 0.6) put(kits.bin, b.from + 7, side * (H + 0.8)); }
    for (let k = 0; k < 2; k++) if (r() < 0.6) { const s = b.from + 14 + r() * Math.max(1, b.to - b.from - 28); put(kits.bench, s, side * (H + 1.5), Math.PI); if (r() < 0.5) put(kits.bin, s + 1.7, side * (H + 1.3)); }
  }
  // Traffic lights beyond every crossing: green for those who come down, seen from behind for the others.
  for (const c of track.crossings) for (const way of [1, -1]) {
    const s = c + way * (S.cross + 1.3), d = way * (H + 0.8); put(sig.mast, s, d); const p = point(s, d, ground(s)), yaw = -track.frame(s).heading + (way > 0 ? 0 : Math.PI); for (const [x, y] of sig.lights) { M.compose(p, Q.setFromAxisAngle(up, yaw), one); at(s).add(new THREE.CircleGeometry(0.1, 14).translate(x, y, 0.145), M, C(way > 0 ? '#39e08a' : '#e8392a'), K.glow); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#1a1917' })));
  group.add(behind(site), waterfront(site, kits, palms), buildPalms(palms, ['#b5ab45', '#8b9a3c']));
}

/** Cars that wait in the side streets until the race has gone by. */
export function waiting(track: Track): (Parked & { turn: number })[] {
  const S = track.course.theme.street!, r = rng(track.course.seed * 31 + 5), out: (Parked & { turn: number })[] = [], kinds: VehicleKind[] = ['sedan', 'taxi', 'hatch', 'estate', 'van', 'coupe'];
  for (const c of track.crossings) if (c < track.length + 60) for (const side of [-1, 1] as const) for (let i = 0, n = Math.floor(r() * 3.4); i < n; i++) out.push({ s: c + side * 3, d: side * (S.half + 6.6 + i * 6.2 + r() * 0.5), dir: 1, turn: (side * Math.PI) / 2, kind: kinds[Math.floor(r() * kinds.length)], color: Math.floor(r() * track.course.theme.paints.length) });
  return out;
}

/** The rest of the town: thousands of simple houses up the slope on both sides, drawn at once. */
function behind({ land, ground, point }: Site) {
  const track = land.track, S = land.theme.street!, r = rng(track.course.seed * 7 + 1), D = S.half + S.walk, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new V(0, 1, 0), c = new THREE.Color(), list: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  const paints = ['#9a5a48', '#b9a988', '#8f8a7c', '#c4b48e', '#7d4a3c', '#a8a28e', '#6e7f7a', '#b98a6c', '#5d5650', '#cfc6b2'];
  for (const side of [-1, 1]) for (let d = D + 15; d < 330; d += 17) for (let s = -LEAD_IN + 6; s < track.length + 60; s += 11 + r() * 5) {
    if (track.crossings.some((k) => Math.abs(s - k) < S.cross + (d < D + 52 ? 21 : 10)) || r() < 0.08) continue; const w = 9 + r() * 5, tall = d < 95 && r() < 0.13, h = tall ? 24 + r() * 20 : 8 + r() * 9, p = point(s, side * (d + r() * 3), ground(s) - 5);
    if (land.water(p.x, p.z) > -48) continue; list.push({ m: M.compose(p, Q.setFromAxisAngle(up, -track.frame(s).heading), new V(12 + r() * 4, h + 5, w)).clone(), c: c.set(paints[Math.floor(r() * paints.length)]).multiplyScalar(0.62 + r() * 0.3).clone() });
  }
  const o = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), towers(false), list.length); list.forEach((x, i) => { o.setMatrixAt(i, x.m); o.setColorAt(i, x.c); }); o.computeBoundingSphere(); o.frustumCulled = false; o.receiveShadow = true; return o;
}

/** Quay, railing, benches, lamps and palms along the water, and the long bridge across the bay. */
function waterfront({ land, at, box: slab, noise }: Site, kits: Record<string, THREE.BufferGeometry>, palms: Parameters<typeof buildPalms>[0]) {
  const track = land.track, Q = land.quay!, group = new THREE.Group(), tx = -Q.nz, tz = Q.nx, f = track.frame(track.length + 78), u0 = (f.x - Q.x) * tx + (f.z - Q.z) * tz, end = track.end, sign = Math.sign((track.x[track.n - 1] - f.x) * tx + (track.z[track.n - 1] - f.z) * tz) || 1; void noise;
  /** u metres along the water from the middle of the street, v metres inland. */
  const P = (u: number, v: number, y: number) => new V(Q.x + tx * (u0 + sign * u) - Q.nx * v, Q.y + y, Q.z + tz * (u0 + sign * u) - Q.nz * v), stone = C('#c3bbac'), pave = C('#bfb5a4'), rail = C('#d9d8d2'), M = new THREE.Matrix4(), q4 = new THREE.Quaternion(), up = new V(0, 1, 0), one = new V(1, 1, 1), white = C('#ffffff'), yaw = Math.atan2(-Q.nx, -Q.nz);
  const stand = (g: THREE.BufferGeometry, u: number, v: number, turn: number) => { M.compose(P(u, v, 0.15), q4.setFromAxisAngle(up, yaw + turn), one); const q = at(end - 20); q.fine = true; q.add(g, M, white); q.fine = false; };
  for (let u = -620; u < 430; u += 20) {
    const q = at(end - 20), a = (o: number, v: number, y: number) => P(u + o, v, y); for (const [v0, v1] of [[0.5, 4.5], [4.5, 8.7], [8.7, 13]]) q.quad([a(0, v0, 0.15), a(20, v0, 0.15), a(20, v1, 0.15), a(0, v1, 0.15)], [u, v0, u + 20, v0, u + 20, v1, u, v1], pave, K.slabs, 0, 0, 1);
    slab(q, a, 0, 20, 0, 0.5, -11, 0.42, stone, K.stone); slab(q, a, 0, 20, 13, 13.2, -0.2, 0.152, stone, K.stone);
    for (let k = 0; k < 20; k += 2.5) slab(q, a, k, k + 0.06, 0.2, 0.28, 0.42, 1.42, rail, K.metal); for (const y of [0.68, 0.92, 1.16, 1.4]) slab(q, a, 0, 20, 0.21, 0.27, y, y + 0.045, rail, K.metal);
  }
  for (let u = -600; u < 420; u += 17) { const p = P(u + 4, 9.8, 0.1); palms.push({ s: end - 60 + u * 0.1, x: p.x, y: p.y, z: p.z, size: 0.95 + ((u * 0.37) % 1) * 0.25, yaw: u }); }
  for (let u = -590; u < 400; u += 23) { stand(kits.bench, u, 3.4, Math.PI / 2); stand(kits.bin, u + 2, 3.2, 0); } for (let u = -580; u < 400; u += 38) stand(kits.lamp, u, 12.2, Math.PI / 2);
  group.add(bridge(P));
  return group;
}

/** A grey suspension bridge. Its towers stand out of the haze at the end of the street. */
function bridge(P: (u: number, v: number, y: number) => THREE.Vector3) {
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: '#6f787e', roughness: 0.8 }), parts: THREE.BufferGeometry[] = [], cable: number[] = [], a = P(70, -430, 0), b = P(-900, -900, 0), dir = b.clone().sub(a).setY(0).normalize(), side = new V(-dir.z, 0, dir.x), span = 1070, TOP = 235, DECK = 64, at = (x: number, z: number, y: number) => new V(a.x + dir.x * x + side.x * z, y, a.z + dir.z * x + side.z * z);
  const beam = (p: THREE.Vector3, q: THREE.Vector3, w: number, d = w) => { const v = q.clone().sub(p), o = new THREE.BoxGeometry(w, v.length(), d); o.applyMatrix4(new THREE.Matrix4().makeBasis(dir, v.clone().normalize(), dir.clone().cross(v).normalize()).setPosition(p.clone().add(q).multiplyScalar(0.5))); parts.push(o); };
  for (const x of [-2 * span, -span, 0, span, 2 * span, 3 * span]) { for (const z of [-12, 12]) { beam(at(x, z, -8), at(x, z, TOP), 9, 7); } const L = [DECK - 8, 104, 144, 184, TOP - 6]; for (const y of L) beam(at(x, -12, y), at(x, 12, y), 7, 6); for (let i = 0; i < 4; i++) { beam(at(x, -12, L[i]), at(x, 12, L[i + 1]), 2.6); beam(at(x, 12, L[i]), at(x, -12, L[i + 1]), 2.6); } parts.push(new THREE.BoxGeometry(34, 14, 48).translate(0, 0, 0).applyMatrix4(new THREE.Matrix4().makeBasis(dir, new V(0, 1, 0), side).setPosition(at(x, 0, 2)))); }
  for (let x = -3 * span; x < 4 * span; x += 60) for (const y of [DECK, DECK + 9]) for (const z of [-10, 10]) { const p = at(x, z, y), q = at(x + 60, z, y), o = new THREE.BoxGeometry(1, 1, 1); o.applyMatrix4(new THREE.Matrix4().makeBasis(dir, new V(0, 1, 0), side).scale(new V(60, 2.4, y > DECK ? 2 : 12)).setPosition(p.clone().add(q).multiplyScalar(0.5))); parts.push(o); if (y === DECK) { beam(p, at(x + 30, z, DECK + 9), 1.4); beam(at(x + 30, z, DECK + 9), q, 1.4); } }
  const y = (x: number) => { const u = (((x % span) + span) % span) / span; return DECK + 16 + (TOP - DECK - 16) * (2 * u - 1) ** 2; }; for (const z of [-12, 12]) for (let x = -3 * span; x < 4 * span; x += 15) { for (const k of [0, 1.4, 2.8]) cable.push(...at(x, z, y(x) + k).toArray(), ...at(x + 15, z, y(x + 15) + k).toArray()); cable.push(...at(x, z, y(x)).toArray(), ...at(x, z, DECK).toArray()); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3)); g.add(new THREE.Mesh(mergeGeometries(parts)!, steel), new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#79828a' }))); return g;
}
