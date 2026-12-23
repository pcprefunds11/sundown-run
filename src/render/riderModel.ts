import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, damp, lerp } from '../core/math';
import { bodies, image, texture, type BodyKind } from './assets';
import { patch, sharp, time } from './shared';

type V3 = [number, number, number];
const enum B { hips, spine, chest, head, uarmL, farmL, handL, uarmR, farmR, handR, thighL, shinL, footL, thighR, shinR, footR, count }

const JOINTS = ['hips', 'spine', 'chest', 'head', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

/** Shirt colour, our print on the back, and the shading baked into the folds. */
function shirtTexture(base: string, accent: string) {
  const N = 1024, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, N, N);
  // Our own mark: a low sun sliced by a winding road.
  const cx = 0.547 * N, cy = 0.165 * N, R = 52;
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.clip();
  const gr = g.createLinearGradient(0, cy - R, 0, cy + R); gr.addColorStop(0, accent); gr.addColorStop(0.5, '#e8602a'); gr.addColorStop(1, '#8e2436'); g.fillStyle = gr; g.fillRect(cx - R, cy - R, R * 2, R * 2);
  g.strokeStyle = base; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const t = i / 25, y = cy - 4 + t * R * 1.1, x = cx + Math.sin(t * 5.2) * 26 * (0.35 + t * 0.6); g.lineWidth = 2 + t * 19; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1, y + 4); g.stroke(); }
  g.restore();
  const dark = parseInt(base.slice(1, 3), 16) + parseInt(base.slice(3, 5), 16) + parseInt(base.slice(5, 7), 16) < 380;
  g.fillStyle = dark ? accent : '#37302b'; g.font = '700 21px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center'; g.fillText('SUNDOWN RUN', cx, cy + R + 32);
  g.fillStyle = '#e8602a'; g.beginPath(); g.arc(0.245 * N, 0.14 * N, 13, 0, 6.283); g.fill();
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.55; g.drawImage(image('cloth-ao'), 0, 0, N, N);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
let jeansMap: THREE.Texture | null = null;
/** The jeans picture is the lower left part of the clothing sheet. */
function jeansTexture() {
  if (!jeansMap) { const im = image('jeans'), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d')!; g.drawImage(im, 0, 0); g.globalAlpha = 0.5; g.fillStyle = '#85827e'; g.fillRect(0, 0, c.width, c.height); jeansMap = new THREE.Texture(c); jeansMap.colorSpace = THREE.SRGBColorSpace; jeansMap.anisotropy = 8; jeansMap.repeat.set(1024 / 800, 1024 / 594); jeansMap.needsUpdate = true; }
  return jeansMap;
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
  crouch: { p: [-0.02, 0.63, 0.17], pe: [0.42, 0.86, 0], ce: [0.2, 1.18, 0], he: [0.04, 0.12, 0], hl: [-0.36, 0.42, -0.36], hr: [0.36, 0.40, -0.30], el: [-0.9, 0.3, 0.5], er: [0.9, 0.3, 0.5] },
  tuck: { p: [-0.02, 0.78, 0.2], pe: [0.3, 1.0, 0], ce: [0.12, 1.34, 0], he: [0.02, 0.16, 0], hl: [-0.10, 1.03, 0.20], hr: [0.09, 1.05, 0.17], el: [-0.75, 0.75, -0.1], er: [0.75, 0.75, -0.1] },
  boost: { p: [-0.02, 0.74, 0.16], pe: [0.3, 1.0, 0], ce: [0.1, 1.36, 0], he: [0.02, 0.2, 0], hl: [-0.36, 0.80, 0.52], hr: [0.36, 0.82, 0.50], el: [-0.9, 0.7, 0], er: [0.9, 0.7, 0] },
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

export interface RiderLook { body: BodyKind; skin: 'caucasian' | 'asian' | 'african'; shirt: string; accent: string; stripe: string; jeans: string; wheels: string }
export interface RiderMotion { v: number; lat: number; steer: number; tuck: number; slide: number; slideDir: number; push: number; crash: number; boost?: number; cheer: boolean; idle: boolean }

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
  private flap = { value: 0 }; private jets: THREE.Group[] = []; private fire = 0; private glow!: THREE.Mesh;
  private len = { uarm: 0, farm: 0, thigh: 0, shin: 0 }; private sole = 0;

  constructor(look: RiderLook, fine = true) {
    const { parts, joints } = bodies[look.body], lod = fine ? 0 : 1;
    this.root.add(this.lean); this.lean.add(this.board);
    JOINTS.forEach((n, i) => { const b = new THREE.Bone(), at = joints[n]; b.position.fromArray(at); this.bones.push(b); this.bind[i] = new THREE.Vector3().fromArray(at); this.lean.add(b); });
    const D = (a: B, b: B) => this.bind[a].distanceTo(this.bind[b]);
    this.len = { uarm: D(B.uarmL, B.farmL), farm: D(B.farmL, B.handL), thigh: D(B.thighL, B.shinL), shin: D(B.shinL, B.footL) };
    this.sole = this.bind[B.footL].y - parts.shoes.boundingBox!.min.y;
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
    const folds = texture('cloth-n');
    add(parts['shirt' + lod], cloth(new THREE.MeshStandardMaterial({ map: shirtTexture(look.shirt, look.accent), normalMap: folds, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.93, side: THREE.DoubleSide }), 0.006));
    add(parts['jeans' + lod], cloth(new THREE.MeshStandardMaterial({ map: jeansTexture(), color: look.jeans, normalMap: folds, normalScale: new THREE.Vector2(1.35, 1.35), aoMap: texture('cloth-ao'), aoMapIntensity: 0.6, roughness: 0.94 }), 0.0025));
    add(parts.skin, new THREE.MeshStandardMaterial({ map: texture(`skin-${look.skin}-${look.body}`), roughness: 0.58 }));
    add(parts.gloves, new THREE.MeshStandardMaterial({ color: '#1b1a1b', roughness: 0.72 }));
    add(parts.shoes, new THREE.MeshStandardMaterial({ map: texture('shoes'), color: '#8f8a86', roughness: 0.8 }));

    // Helmet, fitted to this head.
    const neck = this.bind[B.head], top = new THREE.Box3(), p = parts.skin.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.y > joints.headTop[1] + 0.05) top.expandByPoint(v); }
    const mid = top.getCenter(new THREE.Vector3()).sub(neck), half = top.getSize(new THREE.Vector3()).multiplyScalar(0.5), W = half.x + 0.03, DZ = half.z + 0.024, H = 0.124;
    const cy = top.max.y - neck.y + 0.022 - H;
    const head = this.bones[B.head], hm = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, sharp(m)); o.castShadow = true; o.position.set(mid.x, cy, mid.z); head.add(o); return o; };
    const shell = new THREE.SphereGeometry(1, 40, 26, 0, Math.PI * 2, 0, Math.PI * 0.62), sp = shell.attributes.position;
    // Longer at the back than over the brow, like a real half shell.
    for (let i = 0; i < sp.count; i++) { const y = sp.getY(i), z = sp.getZ(i); sp.setXYZ(i, sp.getX(i) * W, (y < 0 ? y * (0.55 + 0.75 * clamp01(z * 0.5 + 0.5)) : y) * H, z * DZ); }
    shell.computeVertexNormals();
    hm(shell, new THREE.MeshPhysicalMaterial({ map: helmetTexture(look.stripe), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1, side: THREE.DoubleSide }));
    const visor = new THREE.SphereGeometry(1, 40, 12, Math.PI * 1.1, Math.PI * 0.8, Math.PI * 0.45, Math.PI * 0.17), vp = visor.attributes.position;
    for (let i = 0; i < vp.count; i++) { const e = Math.abs(vp.getX(i)) ** 3; vp.setY(i, lerp(vp.getY(i), 0.06, e * 0.8)); }
    visor.computeVertexNormals();
    hm(visor.scale(W - 0.002, H * 1.05, DZ + 0.012), new THREE.MeshStandardMaterial({ color: '#0a0b0d', roughness: 0.07, metalness: 0.6, side: THREE.DoubleSide }));
    if (look.body === 'f') { // plait below the helmet
      const curve = new THREE.CatmullRomCurve3([[0, -0.1, 0.075], [0.01, -0.17, 0.13], [0.0, -0.27, 0.15], [-0.01, -0.36, 0.145]].map((q) => new THREE.Vector3(...(q as V3)))), hair = new THREE.TubeGeometry(curve, 22, 0.026, 9), hp = hair.attributes.position, uv = hair.attributes.uv, c = new THREE.Vector3();
      for (let i = 0; i < hp.count; i++) { const t = uv.getX(i), k = (0.82 + 0.3 * Math.abs(Math.sin(t * 17))) * (1 - 0.65 * t * t * t); curve.getPointAt(t, c); hp.setXYZ(i, c.x + (hp.getX(i) - c.x) * k, c.y + (hp.getY(i) - c.y) * k, c.z + (hp.getZ(i) - c.z) * k); }
      hair.computeVertexNormals(); hm(hair, new THREE.MeshStandardMaterial({ color: '#2a1a12', roughness: 0.7 })).position.y = 0.1;
    }
    this.headAnchor.position.set(0, 0.52, 0); head.add(this.headAnchor);

    for (let i = 0; i < 2; i++) { const j = new THREE.Group(), can = new THREE.Mesh(canGeometry, sharp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3 }))); can.castShadow = true; j.add(can, new THREE.Mesh(flameGeometry, flameMaterial())); j.visible = false; this.lean.add(j); this.jets.push(j); }
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.2).rotateX(-Math.PI / 2).translate(0, 0.03, 1.7), glowMaterial()); this.glow.visible = false; this.root.add(this.glow);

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
      const rest = 1 - slide, push = m.push * rest, jet = (m.boost ?? 0) * rest, tuck = m.tuck * rest * (1 - push) * (1 - jet), left = Math.max(0, rest * (1 - jet) - push - tuck);
      W.push([FLAT.boost, jet]);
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
    this.stride += dt * 6.2; this.fire = damp(this.fire, m.crash > 0 ? 0 : m.boost ?? 0, 12, dt);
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
      const ankle = new THREE.Vector3(0, this.sole, 0.035).applyQuaternion(fq).add(f.pos);
      const knee = new THREE.Vector3(Math.sin(f.yaw), 0.25, -Math.cos(f.yaw));
      this.limb(B.thighL + o3, B.shinL + o3, hip, ankle, knee, this.len.thigh, this.len.shin, 1); put(B.footL + o3, ankle, fq);
    };
    leg(0, L); leg(3, Rf);

    const arm = (o3: number, h: number, e: number) => {
      const sh = tmp.a.copy(bv(B.uarmL + o3)).sub(bv(B.chest)).applyQuaternion(qc).add(chest).clone();
      const hand = new THREE.Vector3(o[h], o[h + 1], o[h + 2]);
      const pole = new THREE.Vector3(o[e], o[e + 1], o[e + 2]);
      const wrist = this.limb(B.uarmL + o3, B.farmL + o3, sh, hand, pole, this.len.uarm, this.len.farm, -1);
      q[B.handL + o3].position.copy(wrist); q[B.handL + o3].quaternion.copy(q[B.farmL + o3].quaternion);
    };
    arm(0, 12, 18); arm(3, 15, 21);
    // The nitro bottles sit in the palms and point backwards.
    this.jets.forEach((j, i) => { j.visible = this.fire > 0.03; if (!j.visible) return; j.position.copy(q[i ? B.handR : B.handL].position); j.position.y -= 0.045; j.position.z += 0.07; j.rotation.set(0.12, (i ? -1 : 1) * 0.1, 0); j.scale.setScalar(Math.min(1, this.fire * 3)); (j.children[1] as THREE.Mesh).scale.set(1, 1, this.fire * (0.85 + 0.2 * Math.sin(t * 71 + i * 2) + 0.1 * Math.sin(t * 113))); });
    this.glow.visible = this.fire > 0.03; (this.glow.material as THREE.ShaderMaterial).uniforms.k.value = this.fire * (0.85 + 0.15 * Math.sin(t * 83));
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

  dispose() { this.root.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) { if (m.map instanceof THREE.CanvasTexture) m.map.dispose(); m.dispose(); } }); }
}

/** Red hand bottle with a steel nozzle, pointing towards +z. */
const canGeometry = (() => {
  const part = (r0: number, r1: number, l: number, z: number, c: string) => { const g = new THREE.CylinderGeometry(r1, r0, l, 16).rotateX(Math.PI / 2).translate(0, 0, z).toNonIndexed(), k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); return g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
  return mergeGeometries([part(0.02, 0.036, 0.03, -0.115, '#b71c14'), part(0.036, 0.036, 0.09, -0.055, '#c62017'), part(0.0365, 0.0365, 0.035, 0.0, '#efe9dc'), part(0.036, 0.036, 0.03, 0.03, '#c62017'), part(0.036, 0.016, 0.03, 0.06, '#c62017'), part(0.013, 0.013, 0.03, 0.085, '#7d7f84'), part(0.014, 0.024, 0.035, 0.115, '#54565c')])!;
})();
const flameGeometry = new THREE.CylinderGeometry(0.075, 0.03, 1.25, 20, 14, true).rotateX(Math.PI / 2).translate(0, 0, 0.75);
const additive = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const flameMaterial = () => new THREE.ShaderMaterial({
  ...additive, uniforms: { time },
  vertexShader: 'uniform float time; varying float vL, vF; varying vec3 vP; void main(){ vec3 p=position; vL=clamp((p.z-.125)/1.25,0.,1.); float w=sin(vL*19.-time*46.+p.x*20.)*vL; p.xy*=1.-vL*.72; p.x+=w*.022; p.y+=cos(vL*15.-time*39.)*vL*.02; vP=position; vec4 v=modelViewMatrix*vec4(p,1.); vec3 n=normalize(normalMatrix*vec3(normal.xy,0.)); vF=abs(dot(n,normalize(-v.xyz))); gl_Position=projectionMatrix*v; }',
  fragmentShader: 'uniform float time; varying float vL, vF; varying vec3 vP; void main(){ float a=pow(vF,1.5)*(1.-smoothstep(.15,1.,vL)); float d=.75+.35*sin(vL*42.-time*60.); vec3 c=mix(vec3(1.1,1.7,3.4),vec3(3.2,1.05,.22),smoothstep(.05,.5,vL)); gl_FragColor=vec4(c*a*d*1.5,1.); }',
});
const glowMaterial = () => new THREE.ShaderMaterial({ ...additive, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform float k; varying vec2 vU; void main(){ float a=max(0.,exp(-dot(vU,vU)*3.2)-.041); gl_FragColor=vec4(vec3(1.,.42,.14)*a*k*.26,1.); }' });

const FWD = new THREE.Vector3(0, 0, -1);

function gripShape() {
  const s = new THREE.Shape(), L = 0.5, W = 0.118;
  s.moveTo(-W * 0.75, -L * 0.72); s.bezierCurveTo(-W * 0.8, -L * 1.03, W * 0.8, -L * 1.03, W * 0.75, -L * 0.72);
  s.bezierCurveTo(W * 1.12, -L * 0.4, W * 1.12, L * 0.4, W * 0.75, L * 0.72); s.bezierCurveTo(W * 0.7, L * 1.03, -W * 0.7, L * 1.03, -W * 0.75, L * 0.72);
  s.bezierCurveTo(-W * 1.12, L * 0.4, -W * 1.12, -L * 0.4, -W * 0.75, -L * 0.72); return s;
}

export const LOOKS: RiderLook[] = [
  { body: 'm', skin: 'asian', shirt: '#e4e0d7', accent: '#ffc04a', stripe: '#e9e6df', jeans: '#b0a596', wheels: '#e23a1c' },
  { body: 'm', skin: 'asian', shirt: '#b5452c', accent: '#f4d9a0', stripe: '#f4d9a0', jeans: '#6b6a70', wheels: '#e8c23a' },
  { body: 'f', skin: 'asian', shirt: '#2f6f73', accent: '#f2efe6', stripe: '#8fd0c8', jeans: '#a8a4a4', wheels: '#e8e2d4' },
  { body: 'f', skin: 'african', shirt: '#d9a13b', accent: '#7a2a1c', stripe: '#d9a13b', jeans: '#7d87a0', wheels: '#2f8f8a' },
  { body: 'm', skin: 'african', shirt: '#2b2d34', accent: '#ff6a2b', stripe: '#ff6a2b', jeans: '#4c4d55', wheels: '#ff6a2b' },
  { body: 'm', skin: 'caucasian', shirt: '#7d8f5a', accent: '#f0e3b8', stripe: '#f0e3b8', jeans: '#9aa2b4', wheels: '#d9d4c8' },
  { body: 'f', skin: 'caucasian', shirt: '#9a4a6b', accent: '#ffd0a0', stripe: '#ffd0a0', jeans: '#6e7078', wheels: '#7fc7d9' },
  { body: 'f', skin: 'asian', shirt: '#4a6fa5', accent: '#ffe1a8', stripe: '#dfe8f5', jeans: '#c4b7a0', wheels: '#f08a2c' },
];
