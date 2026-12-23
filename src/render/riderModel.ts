import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, damp, lerp } from '../core/math';
import { sculpt, type Blob } from './sculpt';
import { patch, sharp, time } from './shared';

type V3 = [number, number, number];
const enum B { hips, spine, chest, head, uarmL, farmL, handL, uarmR, farmR, handR, thighL, shinL, footL, thighR, shinR, footR, count }

// ---- Standing reference body, metres. Faces -Z, own right is +X. ----
const S = Math.SQRT1_2, UARM = 0.29, FARM = 0.27, THIGH = 0.43, SHIN = 0.42;
const J = {
  hips: [0, 0.96, 0] as V3, spine: [0, 1.08, 0] as V3, chest: [0, 1.24, 0] as V3, neck: [0, 1.5, 0.005] as V3, head: [0, 1.63, -0.015] as V3,
  sh: [0.185, 1.435, 0.005] as V3, el: [0.185 + UARM * S, 1.435 - UARM * S, 0.005] as V3, wr: [0.185 + (UARM + FARM) * S, 1.435 - (UARM + FARM) * S, 0.005] as V3,
  hip: [0.095, 0.93, 0] as V3, kn: [0.1, 0.5, 0] as V3, an: [0.1, 0.08, 0.02] as V3,
};
const mir = (p: V3, m: number): V3 => [p[0] * m, p[1], p[2]];
const mix = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const blob = (a: V3, b: V3, ra: number, rb: number, bone: number, flat?: number): Blob => ({ a, b, ra, rb, bone, flat });
const both = (f: (m: number, o: number) => Blob[]) => [...f(-1, 0), ...f(1, 3)];

type Body = Record<'shirt' | 'jeans' | 'skin' | 'gloves' | 'shoes', THREE.BufferGeometry>;
const bodies = new Map<number, Body>();
/** `k` scales the mesh size: 1 for you, coarser for everyone else. */
function bodyParts(k: number): Body {
  const had = bodies.get(k); if (had) return had;
  const shirt = sculpt({
    cell: 0.0125 * k, blend: 0.05, rough: 0.0045, roughScale: 24,
    blobs: [
      blob([0, 0.86, 0.004], [0, 1.02, 0], 0.186, 0.163, B.hips, 1.28), blob([0, 1.02, 0], [0, 1.2, 0], 0.156, 0.168, B.spine, 1.4),
      blob([0, 1.2, 0], [0, 1.36, 0.005], 0.172, 0.165, B.chest, 1.42), blob([-0.12, 1.4, 0.005], [0.12, 1.4, 0.005], 0.083, 0.083, B.chest),
      blob([0, 1.42, 0.005], [0, 1.49, 0.01], 0.085, 0.064, B.chest),
      ...both((m, o) => [blob(mir(J.sh, m), mir(mix(J.sh, J.el, 0.82), m), 0.072, 0.077, B.uarmL + o)]),
    ],
    cut: (x, y) => {
      const along = ((Math.abs(x) - J.sh[0]) - (y - J.sh[1])) * S;
      return Math.max(0.855 + 0.012 * Math.sin(x * 21) - y, y - 1.525, Math.abs(x) > 0.2 ? along - UARM * 0.8 : -1);
    },
  });
  // Open the hem: a closed bottom would show when the rider folds forward.
  { const p = shirt.attributes.position, keep: number[] = [], ix = shirt.index!, low = (i: number) => p.getY(ix.getX(i)) < 0.874;
    for (let i = 0; i < ix.count; i += 3) if (!(low(i) && low(i + 1) && low(i + 2))) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
    shirt.setIndex(keep); }
  const jeans = sculpt({
    cell: 0.0125 * k, blend: 0.045, rough: 0.0042, roughScale: 27,
    blobs: [
      blob([-0.05, 0.905, 0.005], [0.05, 0.905, 0.005], 0.12, 0.12, B.hips, 1.14),
      ...both((m, o) => [
        blob(mir([0.09, 0.86, 0.01], m), mir(J.kn, m), 0.098, 0.069, B.thighL + o), blob(mir(J.kn, m), mir([0.1, 0.13, 0.01], m), 0.067, 0.072, B.shinL + o),
        blob(mir([0.1, 0.42, 0.03], m), mir([0.1, 0.28, 0.028], m), 0.058, 0.054, B.shinL + o),
      ]),
    ],
    cut: (_x, y) => Math.max(0.085 - y, y - 0.955),
  });
  const skin = sculpt({
    cell: 0.0105 * k, blend: 0.025,
    blobs: [
      blob([0, 1.42, 0.005], [0, 1.56, 0], 0.057, 0.054, B.chest), blob([0, 1.6, -0.01], [0, 1.68, -0.01], 0.078, 0.092, B.head), blob([0, 1.555, -0.055], [0, 1.6, -0.06], 0.042, 0.055, B.head),
      ...both((m, o) => [
        blob(mir(J.sh, m), mir(J.el, m), 0.05, 0.041, B.uarmL + o), blob(mir(J.el, m), mir(J.wr, m), 0.043, 0.028, B.farmL + o),
        blob(mir(mix(J.el, J.wr, 0.15), m), mir(mix(J.el, J.wr, 0.45), m), 0.046, 0.039, B.farmL + o),
      ]),
    ],
  });
  const along = (d: number, side: number, z: number, m: number): V3 => {
    const w = J.wr; return [(w[0] + (d - side) * S) * m, w[1] - (d + side) * S, w[2] + z];
  };
  const gloves = sculpt({
    cell: 0.0062 * k, blend: 0.013,
    blobs: both((m, o) => [
      blob(along(-0.035, 0, 0, m), along(0.012, 0, 0, m), 0.034, 0.034, B.handL + o),
      blob(along(0.03, 0, -0.018, m), along(0.075, 0, -0.018, m), 0.027, 0.024, B.handL + o), blob(along(0.03, 0, 0.018, m), along(0.075, 0, 0.018, m), 0.027, 0.024, B.handL + o),
      ...[-0.031, -0.0105, 0.0105, 0.03].map((z, i) => blob(along(0.08, 0, z, m), along(0.142 - Math.abs(i - 1.3) * 0.009, 0.02, z * 1.12, m), 0.0125, 0.0105, B.handL + o)),
      blob(along(0.02, 0.005, -0.034, m), along(0.07, 0.022, -0.062, m), 0.0145, 0.0115, B.handL + o),
    ]),
  });
  const shoes = sculpt({
    cell: 0.0085 * k, blend: 0.03,
    blobs: both((m, o) => [
      blob(mir([0.1, 0.045, 0.055], m), mir([0.1, 0.04, -0.06], m), 0.047, 0.047, B.footL + o), blob(mir([0.1, 0.035, -0.06], m), mir([0.104, 0.03, -0.155], m), 0.049, 0.043, B.footL + o),
      blob(mir([0.1, 0.06, 0.03], m), mir([0.1, 0.115, 0.022], m), 0.047, 0.047, B.footL + o),
    ]),
    cut: (_x, y) => Math.max(-y, y - 0.13),
  });
  // Print sits on the back; everything facing forward uses the plain corner of the image.
  const p = shirt.attributes.position, nn = shirt.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) if (nn.getZ(i) > -0.05 && Math.abs(p.getX(i)) < 0.21) { uv[i * 2] = p.getX(i) / 0.44 + 0.5; uv[i * 2 + 1] = (p.getY(i) - 0.86) / 0.67; } else { uv[i * 2] = 0.01; uv[i * 2 + 1] = 0.01; }
  shirt.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const body = { shirt, jeans, skin, gloves, shoes }; bodies.set(k, body); return body;
}

function shirtPrint(base: string, accent: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 780; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 512, 780);
  // Our own mark: a low sun sliced by a winding road.
  const cx = 256, cy = 262, R = 104;
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.clip();
  const gr = g.createLinearGradient(0, cy - R, 0, cy + R); gr.addColorStop(0, accent); gr.addColorStop(0.5, '#e8602a'); gr.addColorStop(1, '#8e2436'); g.fillStyle = gr; g.fillRect(cx - R, cy - R, R * 2, R * 2);
  g.strokeStyle = base; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const t = i / 25; g.lineWidth = 3 + t * 34; const y = cy - 6 + t * R * 1.1, x = cx + Math.sin(t * 5.2) * 46 * (0.35 + t * 0.6); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1, y + 5); g.stroke(); }
  g.restore();
  g.fillStyle = accent === '#f2efe6' || base === '#26282e' ? accent : '#37302b'; g.font = '700 46px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center'; g.fillText('SUNDOWN RUN', cx, cy + R + 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function helmetTexture(stripe: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#0f0f11'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = stripe; for (const x of [128, 384]) { g.fillRect(x - 21, 0, 15, 256); g.fillRect(x + 6, 0, 15, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function deckGeometry() {
  const s = new THREE.Shape(), L = 0.5, W = 0.118;
  s.moveTo(-W * 0.75, -L * 0.72); s.bezierCurveTo(-W * 0.8, -L * 1.03, W * 0.8, -L * 1.03, W * 0.75, -L * 0.72);
  s.bezierCurveTo(W * 1.12, -L * 0.4, W * 1.12, L * 0.4, W * 0.75, L * 0.72); s.bezierCurveTo(W * 0.7, L * 1.03, -W * 0.7, L * 1.03, -W * 0.75, L * 0.72);
  s.bezierCurveTo(-W * 1.12, L * 0.4, -W * 1.12, -L * 0.4, -W * 0.75, -L * 0.72);
  return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 14 }).rotateX(Math.PI / 2);
}

// ---- Poses: where the pelvis, chest, head and hands want to be. ----
interface Pose { p: V3; pe: V3; ce: V3; he: V3; hl: V3; hr: V3; el: V3; er: V3 }
// Angles are [turn right, fold forward, tip right] in radians.
const POSES = {
  stand: { p: [0.0, 0.95, 0.04], pe: [0.95, 0.04, 0], ce: [0.75, 0.12, 0], he: [0.1, 0.02, 0], hl: [-0.36, 0.98, -0.16], hr: [0.42, 0.98, 0.26], el: [-0.7, -0.2, 0.7], er: [0.7, -0.2, 0.7] },
  crouch: { p: [-0.05, 0.69, 0.13], pe: [0.6, 0.62, 0], ce: [0.38, 0.92, 0], he: [0.05, 0.1, 0], hl: [-0.42, 0.62, -0.26], hr: [0.38, 0.6, -0.2], el: [-1, 0.1, 0.5], er: [1, 0.1, 0.5] },
  tuck: { p: [-0.02, 0.8, 0.2], pe: [0.3, 1.02, 0], ce: [0.12, 1.36, 0], he: [0.02, 0.18, 0], hl: [-0.07, 1.0, 0.24], hr: [0.1, 1.01, 0.22], el: [-1, 0.35, -0.1], er: [1, 0.35, -0.1] },
  slide: { p: [-0.33, 0.43, 0.1], pe: [0.25, 0.5, -0.5], ce: [0.15, 0.72, -0.78], he: [0.1, 0.12, -0.14], hl: [-0.98, 0.07, -0.02], hr: [0.3, 1.0, -0.3], el: [-0.3, 0.5, 1], er: [0.6, -0.8, 0.5] },
  cheer: { p: [0.0, 0.96, 0.04], pe: [0.75, 0.0, 0], ce: [0.45, -0.03, 0], he: [0.1, -0.05, 0], hl: [-0.72, 1.62, -0.1], hr: [0.72, 1.68, 0.08], el: [-0.2, -1, 0.3], er: [0.2, -1, 0.3] },
  push: { p: [0.02, 0.86, 0.02], pe: [0.2, 0.42, 0], ce: [0.1, 0.6, 0], he: [0.0, 0.1, 0], hl: [-0.4, 0.85, -0.35], hr: [0.4, 0.9, 0.3], el: [-0.6, 0, 1], er: [0.6, 0, 1] },
  fall: { p: [-0.1, 0.25, 0.25], pe: [0.4, 1.45, 0.2], ce: [0.2, 1.52, 0.15], he: [0.1, 0.9, 0], hl: [-0.55, 0.14, -0.75], hr: [0.5, 0.12, -0.7], el: [-1, 0.3, 0], er: [1, 0.3, 0] },
} satisfies Record<string, Pose>;
type PoseName = keyof typeof POSES;
const NAMES = Object.keys(POSES) as PoseName[];
const flatPose = (p: Pose) => Float32Array.from([...p.p, ...p.pe, ...p.ce, ...p.he, ...p.hl, ...p.hr, ...p.el, ...p.er]);
/** Mirrored left/right, used for slides to the other side. */
const mirrorPose = (p: Pose): Pose => {
  const f = (v: V3): V3 => [-v[0], v[1], v[2]], a = (v: V3): V3 => [-v[0], v[1], -v[2]];
  return { p: f(p.p), pe: a(p.pe), ce: a(p.ce), he: a(p.he), hl: f(p.hr), hr: f(p.hl), el: f(p.er), er: f(p.el) };
};
const FLAT = Object.fromEntries(NAMES.map((n) => [n, flatPose(POSES[n])])) as Record<PoseName, Float32Array>;
const SLIDE_R = flatPose(mirrorPose(POSES.slide));

export interface RiderLook { shirt: string; accent: string; stripe: string; jeans: string; wheels: string }
export interface RiderMotion { v: number; lat: number; steer: number; tuck: number; slide: number; slideDir: number; push: number; crash: number; cheer: boolean; idle: boolean }

const tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Vector3() };
const eul = new THREE.Euler();
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
function basis(m: THREE.Matrix4, dir: THREE.Vector3, fwd: THREE.Vector3) {
  const y = tmp.c.copy(dir).normalize(), x = tmp.d.crossVectors(y, fwd).normalize(), z = tmp.e.crossVectors(x, y);
  return m.makeBasis(x, y, z);
}

export class RiderModel {
  /** Place this at the road surface, turned to the direction of travel. */
  readonly root = new THREE.Group();
  readonly headAnchor = new THREE.Object3D();
  private lean = new THREE.Group();
  private board = new THREE.Group();
  private trucks: THREE.Group[] = [];
  private wheels: THREE.Mesh[] = [];
  private bones: THREE.Bone[] = [];
  private bind: THREE.Vector3[] = [];
  private pose = FLAT.stand.slice();
  private target = new Float32Array(this.pose.length);
  private yaw = 0; private roll = 0; private spin = 0; private stride = 0; private kick = 0;
  private flap = { value: 0 };

  constructor(look: RiderLook, fine = true) {
    const parts = bodyParts(fine ? 1.1 : 1.75);
    this.root.add(this.lean); this.lean.add(this.board);
    const jp: V3[] = [];
    jp[B.hips] = J.hips; jp[B.spine] = J.spine; jp[B.chest] = J.chest; jp[B.head] = J.neck;
    for (const [m, o] of [[-1, 0], [1, 3]]) {
      jp[B.uarmL + o] = mir(J.sh, m); jp[B.farmL + o] = mir(J.el, m); jp[B.handL + o] = mir(J.wr, m);
      jp[B.thighL + o] = mir(J.hip, m); jp[B.shinL + o] = mir(J.kn, m); jp[B.footL + o] = mir(J.an, m);
    }
    for (let i = 0; i < B.count; i++) { const b = new THREE.Bone(); b.position.fromArray(jp[i]); this.bones.push(b); this.bind.push(new THREE.Vector3().fromArray(jp[i])); this.lean.add(b); }
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    const cloth = (m: THREE.MeshStandardMaterial, k: number) => patch(m, 'cloth' + k, (s) => {
      s.uniforms.time = time; s.uniforms.flap = this.flap;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time, flap;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { float w = sin(position.y*34. - time*31.)*sin(position.x*23.+time*17.) + .6*sin(position.y*61.+time*43.+position.x*30.);
            transformed += normal * w * flap * ${k.toFixed(4)} * smoothstep(1.42, 1.0, position.y); }`);
    });
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(g, sharp(m)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.lean.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(skeleton); return mesh;
    };
    add(parts.shirt, cloth(new THREE.MeshStandardMaterial({ map: shirtPrint(look.shirt, look.accent), roughness: 0.92 }), 0.0045));
    add(parts.jeans, cloth(new THREE.MeshStandardMaterial({ color: look.jeans, roughness: 0.95 }), 0.0022));
    add(parts.skin, new THREE.MeshStandardMaterial({ color: '#a06a48', roughness: 0.62 }));
    add(parts.gloves, new THREE.MeshStandardMaterial({ color: '#1a191a', roughness: 0.75 }));
    add(parts.shoes, new THREE.MeshStandardMaterial({ color: '#201d1c', roughness: 0.8 }));

    const head = this.bones[B.head], hm = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, sharp(m)); o.castShadow = true; head.add(o); return o; };
    const shell = new THREE.SphereGeometry(0.137, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.64); shell.scale(0.94, 1.0, 1.1);
    hm(shell, new THREE.MeshPhysicalMaterial({ map: helmetTexture(look.stripe), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide })).position.set(0, 0.155, 0.0);
    hm(new THREE.SphereGeometry(0.131, 24, 10, Math.PI * 1.16, Math.PI * 0.68, Math.PI * 0.42, Math.PI * 0.2).scale(0.97, 1.02, 1.13), new THREE.MeshStandardMaterial({ color: '#08090b', roughness: 0.08, metalness: 0.5 })).position.set(0, 0.155, -0.001);
    hm(new THREE.TorusGeometry(0.128, 0.0085, 8, 32).rotateX(Math.PI / 2).scale(0.94, 1, 1.1), new THREE.MeshStandardMaterial({ color: '#0a0a0b', roughness: 0.8 })).position.set(0, 0.1, 0);
    this.headAnchor.position.set(0, 0.52, 0); head.add(this.headAnchor);

    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, sharp(m)); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    const deck = mesh(deckGeometry(), new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: 0.6 }), this.board); deck.position.y = 0.125;
    const grip = mesh(new THREE.ShapeGeometry(gripShape(), 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#141315', roughness: 0.96 }), this.board); grip.position.y = 0.1295;
    const metal = new THREE.MeshStandardMaterial({ color: '#8d8a86', roughness: 0.35, metalness: 0.9 }), rubber = new THREE.MeshPhysicalMaterial({ color: look.wheels, roughness: 0.38, clearcoat: 0.4, emissive: look.wheels, emissiveIntensity: 0.12 });
    const wheel = new THREE.CylinderGeometry(0.037, 0.037, 0.05, 22).rotateZ(Math.PI / 2), core = new THREE.CylinderGeometry(0.016, 0.016, 0.054, 10).rotateZ(Math.PI / 2);
    const hanger = mergeGeometries([new THREE.CylinderGeometry(0.011, 0.011, 0.2, 8).rotateZ(Math.PI / 2), new THREE.BoxGeometry(0.1, 0.022, 0.028).translate(0, 0.012, 0), new THREE.CylinderGeometry(0.019, 0.026, 0.05, 10).translate(0, 0.036, 0)].map((g) => g.toNonIndexed()))!;
    for (const z of [-0.36, 0.36]) {
      const t = new THREE.Group(); t.position.set(0, 0.04, z); this.board.add(t); this.trucks.push(t);
      mesh(hanger, metal, t); const plate = mesh(new THREE.BoxGeometry(0.055, 0.008, 0.09), metal, this.board); plate.position.set(0, 0.108, z);
      for (const x of [-0.112, 0.112]) { const w = mesh(wheel, rubber, t); w.position.x = x; this.wheels.push(w); mesh(core, metal, w); }
    }
  }

  /** Board angle against the direction of travel, for smoke and marks. */
  get boardYaw() { return this.yaw; }

  update(m: RiderMotion, dt: number) {
    const P = this.target, W: [Float32Array, number][] = [];
    const carve = clamp01(Math.abs(m.lat) / 7) * 0.85 + clamp01((m.v - 6) / 12) * 0.35;
    const slide = clamp01(m.slide);
    if (m.crash > 0) W.push([FLAT.fall, 1]);
    else if (m.cheer) W.push([FLAT.cheer, 1]);
    else {
      const rest = 1 - slide, push = m.push * rest, tuck = m.tuck * rest * (1 - push), left = Math.max(0, rest - push - tuck);
      W.push([m.slideDir < 0 ? FLAT.slide : SLIDE_R, slide], [FLAT.push, push], [FLAT.tuck, tuck], [FLAT.crouch, left * clamp01(carve)], [FLAT.stand, left * (1 - clamp01(carve))]);
    }
    P.fill(0); for (const [p, w] of W) for (let i = 0; i < P.length; i++) P[i] += p[i] * w;
    const rate = m.crash > 0 ? 16 : 9; for (let i = 0; i < P.length; i++) this.pose[i] = damp(this.pose[i], P[i], rate, dt);
    this.flap.value = clamp01(m.v / 30);

    // Whole-body lean into the turn, board turned sideways while sliding.
    const lean = m.crash > 0 ? 0 : Math.atan(m.lat / 9.81) * lerp(0.62, 0.22, slide);
    this.roll = damp(this.roll, lean, 8, dt);
    this.yaw = damp(this.yaw, m.crash > 0 ? 1.9 : slide * m.slideDir * 1.22, 11, dt);
    this.lean.rotation.z = -this.roll;
    this.board.rotation.set(0, -this.yaw, this.roll * 0.45);
    const steer = this.roll * 0.35; this.trucks[0].rotation.y = -steer; this.trucks[1].rotation.y = steer;
    this.spin += (m.v * dt) / 0.037; for (const w of this.wheels) w.rotation.x = -this.spin * Math.max(0.15, 1 - slide);
    if (m.crash > 0) { this.board.position.set(0.7, 0.02, -0.5); this.board.rotation.z = 2.6; } else this.board.position.set(0, 0, 0);
    this.stride += dt * 6.2;
    this.solve(m, slide);
  }

  private solve(m: RiderMotion, slide: number) {
    const o = this.pose, q = this.bones, R = (i: number) => new THREE.Quaternion().setFromEuler(eul.set(-o[i + 1], -o[i], -o[i + 2], 'YXZ'));
    const buzz = clamp01(m.v / 28) * 0.004, t = time.value;
    const pelvis = new THREE.Vector3(o[0] + Math.sin(t * 47) * buzz, o[1] + Math.sin(t * 61) * buzz + Math.sin(t * 1.7) * 0.004, o[2]);
    const qh = R(3), qc = R(6), qs = qh.clone().slerp(qc, 0.5), qd = R(9);
    const bv = (b: B) => this.bind[b];
    const put = (b: B, p: THREE.Vector3, r: THREE.Quaternion) => { q[b].position.copy(p); q[b].quaternion.copy(r); };
    put(B.hips, pelvis, qh);
    const spine = tmp.a.copy(bv(B.spine)).sub(bv(B.hips)).applyQuaternion(qh).add(pelvis).clone(); put(B.spine, spine, qs);
    const chest = tmp.a.copy(bv(B.chest)).sub(bv(B.spine)).applyQuaternion(qs).add(spine).clone(); put(B.chest, chest, qc);
    const neck = tmp.a.copy(bv(B.head)).sub(bv(B.chest)).applyQuaternion(qc).add(chest).clone(); put(B.head, neck, qd);

    // Feet stay glued to the deck, whatever the board is doing.
    const by = this.board.rotation.y, tilt = this.board.rotation.z, foot = (z: number, toe: number) => ({
      pos: new THREE.Vector3(0.012, 0.13, z).applyEuler(eul.set(0, by, tilt, 'YXZ')), yaw: toe - by * 0.96,
    });
    const L = foot(-0.2, 0.75), Rf = foot(0.22, 1.2);
    if (m.crash > 0) { L.pos.set(-0.2, 0.16, 1.02); Rf.pos.set(0.25, 0.12, 0.96); L.yaw = Rf.yaw = 0.3; }
    this.kick = lerp(this.kick, m.push * (1 - slide), 0.2);
    if (this.kick > 0.02) {
      const c = this.stride % (Math.PI * 2), z = Math.cos(c) * 0.42 + 0.06, y = Math.max(0, -Math.sin(c)) * 0.16 + 0.01;
      Rf.pos.lerp(tmp.a.set(0.25, y, z), this.kick); Rf.yaw = lerp(Rf.yaw, 0.1, this.kick); L.yaw = lerp(L.yaw, 0.15, this.kick);
    }
    const leg = (o3: number, f: { pos: THREE.Vector3; yaw: number }) => {
      const hip = tmp.a.copy(bv(B.thighL + o3)).sub(bv(B.hips)).applyQuaternion(qh).add(pelvis).clone();
      const fq = new THREE.Quaternion().setFromEuler(eul.set(0, -f.yaw, m.crash > 0 ? 0 : tilt, 'YXZ'));
      const ankle = new THREE.Vector3(0, J.an[1], 0.02).applyQuaternion(fq).add(f.pos);
      const knee = new THREE.Vector3(Math.sin(f.yaw), 0.25, -Math.cos(f.yaw));
      this.limb(B.thighL + o3, B.shinL + o3, hip, ankle, knee, THIGH, SHIN, 1); put(B.footL + o3, ankle, fq);
    };
    leg(0, L); leg(3, Rf);

    const arm = (o3: number, h: number, e: number) => {
      const sh = tmp.a.copy(bv(B.uarmL + o3)).sub(bv(B.chest)).applyQuaternion(qc).add(chest).clone();
      const hand = new THREE.Vector3(o[h], o[h + 1], o[h + 2]);
      const pole = new THREE.Vector3(o[e], o[e + 1], o[e + 2]);
      const wrist = this.limb(B.uarmL + o3, B.farmL + o3, sh, hand, pole, UARM, FARM, -1);
      q[B.handL + o3].position.copy(wrist); q[B.handL + o3].quaternion.copy(q[B.farmL + o3].quaternion);
    };
    arm(0, 12, 18); arm(3, 15, 21);
  }

  /** Two-bone reach. `bend` is +1 for knees (pole points forward) and -1 for elbows. */
  private limb(b1: B, b2: B, from: THREE.Vector3, to: THREE.Vector3, pole: THREE.Vector3, l1: number, l2: number, bend: number) {
    const d = to.clone().sub(from), len = Math.min(d.length(), (l1 + l2) * 0.997), dir = d.normalize();
    const end = from.clone().addScaledVector(dir, len);
    const side = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
    const cos = (l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), a = Math.acos(Math.max(-1, Math.min(1, cos)));
    const mid = from.clone().addScaledVector(dir, Math.cos(a) * l1).addScaledVector(side, Math.sin(a) * l1);
    const fwd = side.multiplyScalar(bend);
    const set = (b: B, p: THREE.Vector3, q: THREE.Vector3, bq: THREE.Vector3) => {
      basis(M1, tmp.a.copy(q).sub(p), fwd); basis(M2, tmp.b.copy(bq).sub(this.bind[b]), FWD);
      this.bones[b].position.copy(p); this.bones[b].quaternion.setFromRotationMatrix(M1.multiply(M2.transpose()));
    };
    set(b1, from, mid, this.bind[b2]); set(b2, mid, end, this.bind[b2 + 1]);
    return end;
  }

  dispose() { this.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) { m.map?.dispose(); m.dispose(); } }); }
}
const FWD = new THREE.Vector3(0, 0, -1);

function gripShape() {
  const s = new THREE.Shape(), L = 0.5, W = 0.118;
  s.moveTo(-W * 0.75, -L * 0.72); s.bezierCurveTo(-W * 0.8, -L * 1.03, W * 0.8, -L * 1.03, W * 0.75, -L * 0.72);
  s.bezierCurveTo(W * 1.12, -L * 0.4, W * 1.12, L * 0.4, W * 0.75, L * 0.72); s.bezierCurveTo(W * 0.7, L * 1.03, -W * 0.7, L * 1.03, -W * 0.75, L * 0.72);
  s.bezierCurveTo(-W * 1.12, L * 0.4, -W * 1.12, -L * 0.4, -W * 0.75, -L * 0.72); return s;
}

export const LOOKS: RiderLook[] = [
  { shirt: '#dcd8cf', accent: '#ffc04a', stripe: '#e9e6df', jeans: '#2b3850', wheels: '#e23a1c' },
  { shirt: '#b5452c', accent: '#f4d9a0', stripe: '#f4d9a0', jeans: '#3a3a3c', wheels: '#e8c23a' },
  { shirt: '#2f6f73', accent: '#f2efe6', stripe: '#8fd0c8', jeans: '#51463a', wheels: '#e8e2d4' },
  { shirt: '#d9a13b', accent: '#7a2a1c', stripe: '#d9a13b', jeans: '#23304a', wheels: '#2f8f8a' },
  { shirt: '#26282e', accent: '#ff6a2b', stripe: '#ff6a2b', jeans: '#1d1f24', wheels: '#ff6a2b' },
  { shirt: '#7d8f5a', accent: '#f0e3b8', stripe: '#f0e3b8', jeans: '#33415c', wheels: '#d9d4c8' },
  { shirt: '#8a4a6b', accent: '#ffd0a0', stripe: '#ffd0a0', jeans: '#2a2c33', wheels: '#7fc7d9' },
  { shirt: '#4a6fa5', accent: '#ffe1a8', stripe: '#dfe8f5', jeans: '#6a5a45', wheels: '#f08a2c' },
];
