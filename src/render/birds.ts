import * as THREE from 'three';
import type { BirdKind } from '../core/courses';
import { clamp01, lerp, rng, smoothstep } from '../core/math';
import { GUARD_AT } from './barriers';
import type { Land } from './land';
import { patch } from './shared';

/** Span in metres, wing beats a second, how much of the time they glide, colours, and the shape of the flock. */
interface Look { span: number; beat: number; glide: number; speed: number; body: string; wing: string; tip: string; tail: string; beak: string; neck: number; legs?: string; long: number; broad: number; form: 'loose' | 'circle' | 'wedge'; count: number; sits?: boolean }
const LOOK: Record<BirdKind, Look> = {
  gull: { span: 1.35, beat: 2.6, glide: 0.55, speed: 9, body: '#f4f4f0', wing: '#b9bec4', tip: '#23262a', tail: '#f4f4f0', beak: '#e2a21c', neck: 0.1, long: 0.46, broad: 0.17, form: 'loose', count: 9, sits: true },
  eagle: { span: 2.3, beat: 1.4, glide: 0.9, speed: 10, body: '#4a3524', wing: '#5a4330', tip: '#241a12', tail: '#8a7356', beak: '#c99a2a', neck: 0.08, long: 0.8, broad: 0.36, form: 'circle', count: 3 },
  egret: { span: 1.5, beat: 2.0, glide: 0.25, speed: 8, body: '#fbfaf5', wing: '#fbfaf5', tip: '#eceae2', tail: '#fbfaf5', beak: '#d99a1c', neck: 0.24, legs: '#3a3428', long: 0.6, broad: 0.25, form: 'loose', count: 8 },
  kite: { span: 1.6, beat: 1.8, glide: 0.8, speed: 9, body: '#5c402a', wing: '#6b4a30', tip: '#2a1c12', tail: '#7a5a3c', beak: '#2a2620', neck: 0.06, long: 0.62, broad: 0.26, form: 'circle', count: 5 },
  pigeon: { span: 0.72, beat: 5.6, glide: 0.2, speed: 12, body: '#7f8894', wing: '#9aa4b0', tip: '#4a5058', tail: '#5c646e', beak: '#3a3432', neck: 0.05, long: 0.34, broad: 0.16, form: 'loose', count: 14, sits: true },
  dove: { span: 0.8, beat: 5.0, glide: 0.25, speed: 11, body: '#f2eef6', wing: '#ffffff', tip: '#e0dcea', tail: '#f6f2fa', beak: '#b07a6a', neck: 0.05, long: 0.36, broad: 0.18, form: 'loose', count: 12, sits: true },
  macaw: { span: 1.1, beat: 3.6, glide: 0.2, speed: 11, body: '#c8201c', wing: '#d8a01c', tip: '#1c4fa8', tail: '#c8201c', beak: '#e8e2d4', neck: 0.05, long: 0.5, broad: 0.18, form: 'loose', count: 7 },
  goose: { span: 1.7, beat: 3.0, glide: 0.1, speed: 15, body: '#8a7a68', wing: '#6e6154', tip: '#2c2620', tail: '#e8e2d6', beak: '#1e1a18', neck: 0.34, long: 0.85, broad: 0.27, form: 'wedge', count: 11 },
  stork: { span: 2.0, beat: 1.9, glide: 0.65, speed: 9, body: '#f6f3ea', wing: '#f2eee4', tip: '#1c1a18', tail: '#f6f3ea', beak: '#c8401c', neck: 0.3, legs: '#c8401c', long: 0.95, broad: 0.36, form: 'circle', count: 5 },
};

/** Body, head, tail and two wings in some seventy triangles. `flap` runs from -1 at the left wing tip to 1 at the right. */
function shape(k: Look) {
  const pos: number[] = [], col: number[] = [], flap: number[] = [], C = (x: string) => new THREE.Color(x), S = k.span / 2;
  const tri = (a: number[], b: number[], c: number[], q: THREE.Color[], f: number[]) => [a, b, c].forEach((p, i) => { pos.push(...p); col.push(q[i % q.length].r, q[i % q.length].g, q[i % q.length].b); flap.push(f[i]); });
  const body = C(k.body), under = C(k.body).multiplyScalar(0.72), wing = C(k.wing), tip = C(k.tip), tail = C(k.tail), beak = C(k.beak), none = [0, 0, 0];
  // Body: rings along the line of flight (-z is forward).
  const L = k.long, B = k.broad * 0.42, rings: [number, number, number, THREE.Color][] = [[0.52, 0.12, 0.02, tail], [0.3, 0.55, 0, body], [0, 1, 0, body], [-0.26, 0.82, 0.02, body], [-0.42, 0.42, 0.05, body], [-0.5 - k.neck * 0.8, 0.40, 0.07 + k.neck * 0.12, body], [-0.6 - k.neck, 0.34, 0.075 + k.neck * 0.14, body], [-0.68 - k.neck, 0.12, 0.07 + k.neck * 0.13, beak], [-0.84 - k.neck, 0.015, 0.05 + k.neck * 0.12, beak]];
  const at = (r: number, j: number) => { const [z, w, y] = rings[r], a = (j / 6) * Math.PI * 2; return [Math.cos(a) * w * B, y * L + Math.sin(a) * w * B * 0.9, z * L]; };
  for (let r = 0; r < rings.length - 1; r++) for (let j = 0; j < 6; j++) { const q = j >= 3 ? under : rings[r + 1][3], a = at(r, j), b = at(r + 1, j), c = at(r + 1, j + 1), d = at(r, j + 1); tri(a, b, c, [q], none); tri(a, c, d, [q], none); }
  // Tail fan and legs.
  if (k.sits) for (const x of [-0.022, 0.022]) tri([x - 0.006, -B * 0.6, 0.02 * L], [x + 0.006, -B * 0.6, 0.02 * L], [x, -B * 0.6 - 0.075, 0.1 * L], [C(k.legs ?? '#c98a3a')], none);
  const T = k.form === 'loose' && k.body === '#c8201c' ? 1.35 : 0.42; tri([0, 0, 0.36 * L], [-B * 1.25, 0.004, (0.5 + T) * L * 0.8], [0, 0.004, (0.5 + T) * L * 0.9], [body, tail, tail], none); tri([0, 0, 0.36 * L], [0, 0.004, (0.5 + T) * L * 0.9], [B * 1.25, 0.004, (0.5 + T) * L * 0.8], [body, tail, tail], none);
  if (k.legs) for (const x of [-0.02, 0.02]) tri([x, -B * 0.3, 0.3 * L], [x, -B * 0.4, 1.0 * L], [x + 0.02, -B * 0.4, 0.98 * L], [C(k.legs)], none);
  // Wings: front and back edge at five places from shoulder to tip.
  const cut: [number, number, number][] = [[0.0, -0.30, 0.24], [0.22, -0.40, 0.22], [0.48, -0.46, 0.14], [0.76, -0.30, 0.12], [1, 0.04, 0.10]], W = Math.max(k.broad * 1.7, L * 0.55);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const [f0, a0, b0] = cut[i], [f1, a1, b1] = cut[i + 1], X = (f: number) => s * (B * 0.55 + f * (S - B * 0.55)), P = (f: number, z: number) => [X(f), 0.03 * L, z * W], q0 = i >= 2 ? tip : wing, q1 = i >= 2 ? tip : wing, w = [s * f0, s * f1, s * f1], e = wing.clone().multiplyScalar(0.86); tri(P(f0, a0), P(f1, a1), P(f1, b1), [i === 2 ? wing : q0, q1, i === 1 ? e : q1], w); tri(P(f0, a0), P(f1, b1), P(f0, b0), [i === 2 ? wing : q0, i === 1 ? e : q1, i === 2 ? e : q0], [s * f0, s * f1, s * f0]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('flap', new THREE.Float32BufferAttribute(flap, 1)); g.computeVertexNormals();
  // Round bodies: corners in one place share their normal.
  const N = g.getAttribute('normal'), sum = new Map<string, THREE.Vector3>(), key = (i: number) => pos.slice(i * 3, i * 3 + 3).map((x) => x.toFixed(4)).join(), v = new THREE.Vector3();
  for (let i = 0; i < flap.length; i++) if (!flap[i]) { const n = sum.get(key(i)) ?? new THREE.Vector3(); sum.set(key(i), n.add(v.fromBufferAttribute(N, i))); } for (let i = 0; i < flap.length; i++) if (!flap[i]) { v.copy(sum.get(key(i))!).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

/** `beat` per bird: angle at the shoulder, angle at the wrist, folded 0..1, length of the body. */
function feathers(night: boolean) {
  return patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: '#ffffff', emissiveIntensity: night ? 0.34 : 0.05 }), 'bird', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float flap; attribute vec4 beat;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { float f=abs(flap), long_=beat.w, side=sign(flap), reach=abs(position.x), in_=min(f,.46), out_=max(f-.46,0.), k=f>0.?reach/f:0.; vec3 open=vec3(side*(in_*cos(beat.x)+out_*cos(beat.y))*k,position.y+(in_*sin(beat.x)+out_*sin(beat.y))*k,position.z+out_*abs(beat.y)*k*.25);
        vec3 shut=vec3(position.x*.05+side*.035*step(.01,f),position.y+.01-f*.05,position.z*.6+f*reach*.55); transformed=f>0.?mix(open,shut,beat.z):position;
        // Sitting: breast up, tail down, and the head drawn up and back.
        float neck=max(-.40*long_-transformed.z,0.)*beat.z; transformed.z+=neck*.55; transformed.y+=neck*.42; float lift=.50*beat.z; transformed.yz=mat2(cos(lift),sin(lift),-sin(lift),cos(lift))*transformed.yz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=diffuseColor.rgb;');
  });
}

interface Bird { flock: number; a: number; b: number; c: number; phase: number; up: number; rate: number; /** seconds since it left its seat, -1 while it sits */ air: number; x: number; y: number; z: number; yaw: number }
export interface Flock { kind: BirdKind; mesh: THREE.InstancedMesh; beat: THREE.InstancedBufferAttribute; look: Look; birds: Bird[]; s: number; d: number; h: number; r: number; dir: number; sits: boolean; seed: number; /** seconds they have been flying along with you, 0 before they join */ run: number }

/** Birds near the riders: some circle, some fly down the road with you for a while, some sit on the barrier and leave in a hurry. */
export class Birds {
  readonly group = new THREE.Group(); readonly flocks: Flock[] = []; private r = rng(77); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private m = new THREE.Matrix4(); private p = { x: 0, y: 0, z: 0 }; private at = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); /** A little over life size, to be seen at speed. */ private grown = new THREE.Vector3();
  /** Called when a flock takes off beside you. */ onFlutter: (kind: BirdKind, side: number) => void = () => {};
  constructor(private land: Land, amount: number) {
    const mat = feathers(!!land.theme.sky.night); let k = 0;
    for (const kind of land.theme.birds ?? []) for (let j = 0; j < (LOOK[kind].form === 'loose' ? 2 : 1); j++) {
      const look = LOOK[kind], sits = !!look.sits && j === 1, n = Math.max(2, Math.round((sits ? 6 : look.count) * amount)), g = shape(look), beat = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); beat.setUsage(THREE.DynamicDrawUsage); g.setAttribute('beat', beat);
      const mesh = new THREE.InstancedMesh(g, mat, n); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = sits; this.group.add(mesh);
      const f: Flock = { kind, mesh, beat, look, birds: [], s: 0, d: 0, h: 0, r: 0, dir: 1, sits, seed: k++, run: 0 }; for (let i = 0; i < n; i++) f.birds.push({ flock: i, a: 0, b: 0, c: 0, phase: 0, up: 0, rate: 1, air: -1, x: 0, y: 0, z: 0, yaw: 0 }); this.flocks.push(f); this.place(f, 90 + k * 70);
    }
  }
  /** A new place for a flock, further down the road. */
  private place(f: Flock, s: number) {
    const r = this.r, L = f.look, T = this.land.theme, t = this.land.track; f.s = Math.min(s, t.end - 20); f.run = 0; f.dir = r() < 0.5 ? -1 : 1;
    const open = T.left.kind === 'sea' || T.left.kind === 'valley' ? -1 : 1; f.d = f.sits ? open * GUARD_AT : open * (L.form === 'circle' ? 15 + r() * 15 : 7 + r() * 9); f.h = L.form === 'circle' ? 10 + r() * 9 : L.form === 'wedge' ? 15 + r() * 8 : 5 + r() * 4; f.r = L.form === 'circle' ? 11 + r() * 10 : 7 + r() * 5;
    f.birds.forEach((b, i) => { b.phase = r() * 6.283; b.rate = 0.86 + r() * 0.3; b.air = f.sits ? -1 : 0;
      if (f.sits) { b.a = (i - f.birds.length / 2) * (0.9 + r() * 0.5); b.b = (r() - 0.5) * 0.08; b.yaw = r() * 6.283; b.c = r(); const at = f.s + b.a, top = this.seat(); t.point(at, f.d + b.b, this.p); b.x = this.p.x; b.z = this.p.z; b.y = this.land.heightAt(at, f.d) + top + L.broad * 0.25 + 0.06; }
      else if (L.form === 'wedge') { const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1; b.a = -row * 1.5; b.b = side * row * 1.25; b.c = r() * 0.4; } else { b.a = (r() - 0.5) * (L.form === 'circle' ? 5 : 1.6); b.b = 0.65 + r() * 0.7; b.c = (r() - 0.5) * (L.form === 'circle' ? 10 : 4); } });
  }
  /** How high the barrier is that they sit on. */
  private seat() { const g = this.land.theme.guard[this.land.theme.left.kind === 'sea' || this.land.theme.left.kind === 'valley' ? 'left' : 'right']; return ({ rail: 0.72, rubble: 0.88, basalt: 0.65, lowwall: 0.56, masonry: 1.14, blocks: 0.64, painted: 0.66, stones: 0.6, sandstone: 0.48, retain: 3.7 } as Record<string, number>)[g ?? ''] ?? 0; }

  /** `s` is where you are; `riders` every rider's place on the road, since they all scare birds. */
  update(dt: number, t: number, s: number, v: number) {
    const track = this.land.track, lead = track.length;
    for (const f of this.flocks) {
      if (f.s < s - 45 || f.s > s + 620) this.place(f, s < 40 ? 95 + f.seed * 75 : Math.min(lead + 40, s + (f.run ? 330 : 190) + this.r() * 220 + f.seed * 20));
      if (f.look.form === 'loose' && !f.sits) { // they join you, keep just ahead, and turn away over the drop
        if (!f.run && f.s - s < 34 && v > 8) { f.run = dt; this.onFlutter(f.kind, Math.sign(f.d)); } if (f.run) { f.run += dt; f.s += f.run < 9 ? v * dt + (s + 14 + Math.sin(f.run * 0.6) * 5 - f.s) * Math.min(1, dt * 0.9) : v * 0.7 * dt; } }
      const L = f.look; this.grown.setScalar(Math.max(1.3, Math.min(1.8, 2.3 / L.span))); const G = track.frame(f.s), near = f.s - s, scare = f.sits && near < 10 + v * 0.85 && near > -20; let first = false;
      f.birds.forEach((b, i) => {
        let x = b.x, y = b.y, z = b.z, yaw = b.yaw, bank = 0, pitch = 0, beat = 0, fold = 0;
        if (f.sits) {
          if (b.air < 0 && scare && near < 10 + v * 0.85 - b.c * 7) { b.air = 0; first = true; }
          if (b.air < 0) { fold = 1; yaw += Math.sin(t * 0.7 + b.phase) * 0.5; pitch = Math.max(0, Math.sin(t * 2.3 * b.rate + b.phase * 3) - 0.8) * 1.6; }
          else { // up and out over the drop
            b.air += dt; const a = b.air, out = Math.sign(f.d), go = a * (4 + a * 3.4), turn = 0.5 + b.c * 0.9, h = G.heading, dx = Math.cos(h) * out * Math.sin(turn) + Math.sin(h) * Math.cos(turn), dz = Math.sin(h) * out * Math.sin(turn) - Math.cos(h) * Math.cos(turn);
            x += dx * go; z += dz * go; y += a * (2.6 + b.c * 1.2) + Math.min(a, 1.2) * 1.4 - a * a * 0.14; yaw = Math.atan2(dx, -dz); fold = clamp01(1 - a * 5); pitch = 0.5 * smoothstep(1.4, 0.1, a); beat = 1.35;
          }
        } else if (L.form === 'wedge') { // geese crossing the valley in a V
          const go = ((t * L.speed * 0.9 + f.seed * 90) % 420) - 210, side = f.dir; track.point(f.s, f.d, this.p); const h = G.heading + side * 1.15, fx = Math.sin(h), fz = -Math.cos(h), ahead = go + b.a, wide = b.b; x = this.p.x + fx * ahead + Math.cos(h) * wide; z = this.p.z + fz * ahead + Math.sin(h) * wide; y = G.y + f.h + b.c + Math.sin(t * 1.1 + b.phase) * 0.25; yaw = h; beat = 1;
        } else { // rings over the edge of the road, each on its own path
          const w = (L.speed * b.rate) / (f.r * b.b), a = t * w * f.dir + b.phase + b.a, R = f.r * b.b, wander = Math.sin(t * 0.21 + b.phase) * (L.form === 'circle' ? 2 : 6); track.point(f.s, f.d, this.p); x = this.p.x + Math.cos(a) * R + wander; z = this.p.z + Math.sin(a) * R * 0.8; y = Math.max(G.y + f.h + b.c + Math.sin(t * 0.5 * b.rate + b.phase * 2) * 1.6, this.land.track.frame(f.s).y + 3.5);
          yaw = Math.atan2(-Math.sin(a) * f.dir, -Math.cos(a) * f.dir * 0.8); bank = -f.dir * lerp(0.28, 0.5, clamp01(L.speed / (R + 6))); beat = Math.sin(t * 0.55 * b.rate + b.phase * 5) * 0.5 + 0.5 > L.glide ? 1 : 0;
          if (f.run) {
            const w = smoothstep(0, 1.8, f.run), away = Math.max(0, f.run - 9), side = Math.sign(f.d), at = f.s + (b.phase / 6.283 - 0.5) * 11 + Math.sin(t * 0.43 * b.rate + b.phase) * 1.6, F = track.frame(at);
            track.point(at, side * (3.6 + away * 3.5 + away * away * 1.2) + b.c * 1.7 + Math.sin(t * 0.6 + b.phase * 2) * 0.9, this.p); x = lerp(x, this.p.x, w); z = lerp(z, this.p.z, w); y = lerp(y, F.y + 3.5 + (b.b - 0.65) * 4 + Math.sin(t * 0.8 * b.rate + b.phase * 3) * 0.6 + away * 2.4, w);
            const to = F.heading + side * Math.min(0.9, away * 0.4) + Math.sin(t * 0.6 + b.phase * 2 + 1.57) * 0.08; yaw += Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)) * w; bank = lerp(bank, Math.max(-0.5, Math.min(0.5, F.curve * 22 + side * Math.min(0.4, away))), w); if (Math.sin(t * 1.3 * b.rate + b.phase * 5) > -0.55) beat = 1;
          }
        }
        b.up += (beat - b.up) * Math.min(1, dt * 5); b.phase += 0; const T = t * L.beat * 6.283 * b.rate * (f.sits && b.air >= 0 && b.air < 1.5 ? 1.35 : 1) + i * 1.7, swing = Math.sin(T) * 0.62 * b.up;
        f.beat.setXYZW(i, 0.10 + swing + 0.06 * (1 - b.up), 0.02 + Math.sin(T - 0.75) * 0.85 * b.up - 0.08 * (1 - b.up), fold, L.long);
        y += b.up * -Math.cos(T) * 0.03 * L.span; this.q.setFromEuler(this.e.set(pitch, -yaw, bank, 'YXZ')); f.mesh.setMatrixAt(i, this.m.compose(this.at.set(x, y, z), this.q, f.sits ? this.one : this.grown));
      });
      if (first) this.onFlutter(f.kind, Math.sign(f.d)); f.mesh.instanceMatrix.needsUpdate = true; f.beat.needsUpdate = true;
    }
  }
  dispose() { const done = new Set<THREE.Material>(); for (const f of this.flocks) { f.mesh.geometry.dispose(); f.mesh.dispose(); done.add(f.mesh.material as THREE.Material); } for (const m of done) m.dispose(); }
}
