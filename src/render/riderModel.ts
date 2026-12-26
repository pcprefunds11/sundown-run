import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, damp, lerp, smoothstep } from '../core/math';
import { TUNE } from '../game/physics';
import { bodies, image, texture, type BodyKind } from './assets';
import { GRIP, Hand, PUCK, fist } from './hand';
import { footprint, patch, sharp, time } from './shared';
import { trick, type Trick } from './trick';
import { BODY, FEET, SIZE, grounded, loose, tumble } from './tumble';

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
  if (!jeansMap) { const im = image('jeans'), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d')!; g.drawImage(im, 0, 0); g.globalAlpha = 0.52; g.fillStyle = '#75777c'; g.fillRect(0, 0, c.width, c.height); jeansMap = new THREE.Texture(c); jeansMap.colorSpace = THREE.SRGBColorSpace; jeansMap.anisotropy = 8; jeansMap.repeat.set(1024 / 800, 1024 / 594); jeansMap.needsUpdate = true; }
  return jeansMap;
}

function helmetTexture(stripe: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#0f0f11'; g.fillRect(0, 0, 512, 256);
  g.fillStyle = stripe; for (const x of [128, 384]) { g.fillRect(x - 21, 0, 15, 256); g.fillRect(x + 6, 0, 15, 256); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Height of the axles, which is also the radius of the wheels: 74 mm longboard wheels. */
const AXLE = 0.037;
/** Nose and tail curl up a little. */
const curl = (g: THREE.BufferGeometry) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.max(0, Math.abs(p.getZ(i)) - 0.36) / 0.14; p.setY(i, p.getY(i) + 0.014 * k * k); } g.computeVertexNormals(); return g; };
function deckGeometry() {
  const g = new THREE.ExtrudeGeometry(gripShape(), { depth: 0.012, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 20 }).rotateX(Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
  // Lower half of the picture: the underside. Upper strip: the seven layers of maple seen on the edge.
  for (let i = 0; i < p.count; i++) if (Math.abs(n.getY(i)) > 0.8) uv.setXY(i, p.getZ(i) + 0.5, 0.02 + (p.getX(i) / 0.25 + 0.5) * 0.7); else uv.setXY(i, p.getZ(i) * 2, 0.78 + ((p.getY(i) + 0.016) / 0.02) * 0.2);
  return curl(g);
}
function gripGeometry() { const g = new THREE.ShapeGeometry(gripShape(), 20).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 0.26 + 0.5, 0.5 - p.getZ(i) / 1.04); return curl(g); }
const picture = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; return t; };
let ply: THREE.Texture | null = null;
const plyTexture = () => (ply ??= picture(512, 256, (g) => {
  g.fillStyle = '#a8713f'; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${i % 3 ? '70,38,16' : '214,164,104'},${0.05 + (i % 7) * 0.018})`; g.fillRect((i * 97) % 512, 56 + ((i * 53) % 200), 60 + ((i * 31) % 190), 1 + (i % 2)); }
  for (let i = 0; i < 7; i++) { g.fillStyle = ['#c9975f', '#8c3a22', '#d6ab74', '#6b4524', '#d0a068', '#8c3a22', '#c2905a'][i]; g.fillRect(0, i * 8, 512, 8); }
}));
const gripTexture = (accent: string) => picture(256, 1024, (g) => {
  g.fillStyle = '#17171a'; g.fillRect(0, 0, 256, 1024); const d = g.getImageData(0, 0, 256, 1024); let h = 7;
  for (let i = 0; i < d.data.length; i += 4) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; const k = (h >>> 16) % 26; d.data[i] += k; d.data[i + 1] += k; d.data[i + 2] += k; } g.putImageData(d, 0, 0);
  // Worn grey where the shoes stand, and our mark near the nose.
  for (const y of [320, 720]) { const r = g.createRadialGradient(128, y, 8, 128, y, 105); r.addColorStop(0, 'rgba(120,112,102,.32)'); r.addColorStop(1, 'rgba(120,112,102,0)'); g.fillStyle = r; g.fillRect(0, y - 110, 256, 220); }
  g.fillStyle = accent; g.fillRect(20, 506, 216, 7); g.fillRect(20, 520, 216, 3); g.beginPath(); g.arc(128, 170, 30, 0, 6.283); g.fill(); g.fillStyle = '#17171a'; g.fillRect(90, 176, 76, 5); g.fillRect(90, 187, 76, 5);
});
const flat = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!;
/** Urethane wheel with rounded lips and a dished face. */
const WHEEL = new THREE.LatheGeometry([[0.014, -0.02], [0.02, -0.021], [0.026, -0.0235], [0.031, -0.0245], [0.0352, -0.0215], [AXLE, -0.016], [AXLE, 0.016], [0.0352, 0.0215], [0.031, 0.0245], [0.026, 0.0215], [0.022, 0.014], [0.014, 0.012]].map(([x, y]) => new THREE.Vector2(x, y)), 26).rotateZ(-Math.PI / 2);
const HUB = flat([new THREE.CylinderGeometry(0.0145, 0.0145, 0.03, 14).rotateZ(Math.PI / 2), new THREE.CylinderGeometry(0.0065, 0.0065, 0.044, 6).rotateZ(Math.PI / 2)]);
/** Small moulded marks on the face, so you can see the wheel turn. */
const TREAD = flat([0, 1, 2, 3, 4].map((i) => new THREE.BoxGeometry(0.004, 0.006, 0.0035).translate(0.0222, 0.0275, 0).rotateX((i / 5) * Math.PI * 2)));
const AXIS_ROD = new THREE.CylinderGeometry(0.0048, 0.0048, 0.262, 8).rotateZ(Math.PI / 2);
const HANGER = flat([new THREE.CylinderGeometry(0.0125, 0.0125, 0.15, 12).rotateZ(Math.PI / 2), new THREE.ConeGeometry(0.036, 0.05, 4).scale(1.35, 0.6, 0.55).translate(0, 0.013, 0), new THREE.CylinderGeometry(0.007, 0.007, 0.05, 8).rotateX(-0.75).translate(0, 0.036, 0.014), new THREE.BoxGeometry(0.02, 0.012, 0.045).translate(0, 0.012, -0.022)]);
const BUSHING = flat([new THREE.CylinderGeometry(0.0145, 0.0165, 0.013, 14), new THREE.CylinderGeometry(0.0165, 0.0145, 0.013, 14).translate(0, 0.016, 0)]);
const BASEPLATE = flat([new THREE.BoxGeometry(0.056, 0.007, 0.092), new THREE.BoxGeometry(0.034, 0.02, 0.04).translate(0, -0.011, 0.012), new THREE.BoxGeometry(0.02, 0.026, 0.018).translate(0, -0.014, -0.034)]);
const BOLT = new THREE.CylinderGeometry(0.0032, 0.0032, 0.002, 6);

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
  lost: { p: [0.0, 0.88, 0.1], pe: [0.55, 0.46, 0], ce: [0.32, 0.9, 0], he: [0.05, 0.8, 0], hl: [-0.2, 0.58, -0.24], hr: [0.24, 0.58, -0.2], el: [-0.6, 0.1, 0.8], er: [0.6, 0.1, 0.8] },
  push: { p: [0.02, 0.86, 0.02], pe: [0.2, 0.42, 0], ce: [0.1, 0.6, 0], he: [0.0, 0.1, 0], hl: [-0.4, 0.85, -0.35], hr: [0.4, 0.9, 0.3], el: [-0.6, 0, 1], er: [0.6, 0, 1] },
  grab: { p: [-0.2, 0.43, 0.04], pe: [1.25, 0.5, 0.05], ce: [1.3, 0.95, 0.22], he: [0.75, 0.25, 0], hl: [-0.42, 0.98, -0.6], hr: [0.25, 0.2, -0.04], el: [-1, 0, 0.05], er: [-0.7, 0.1, 0.7] },
  reach: { p: [-0.02, 0.76, 0.12], pe: [0.42, 0.55, 0], ce: [0.2, 0.74, 0], he: [0.04, 0.16, 0], hl: [-0.66, 0.92, -0.2], hr: [0.68, 0.96, 0], el: [-0.5, -0.2, 1], er: [0.5, -0.2, 1] },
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
export type Ending = 'won' | 'lost' | null;
export interface RiderMotion { v: number; lat: number; steer: number; tuck: number; slide: number; slideDir: number; push: number; crash: number; /** which way a fall goes: 1 = over the right shoulder */ side?: number; boost?: number; /** after the finish: arms up, or head down */ end?: Ending; /** shaken by another rider, 0 to 1, and where in the to and fro */ wobble?: number; sway?: number; /** off the ground, 0 to 1, and how steep a ramp is on top of the road */ air?: number; climb?: number; /** seconds since the ramp, and how long the whole jump takes */ aloft?: number; airtime?: number; idle: boolean }

const tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Vector3(), q: new THREE.Quaternion() };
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
  /** Rolls flat along the road: only turns. The deck on top of it tilts on its trucks. */
  private board = new THREE.Group(); private deck = new THREE.Group();
  private trucks: THREE.Group[] = [];
  private wheels: THREE.Mesh[] = [];
  private bones: THREE.Bone[] = [];
  private bind: THREE.Vector3[] = [];
  private fall = -1; private side = 1; private from = new Float32Array(SIZE); private now = new Float32Array(SIZE); private feet = [new THREE.Vector3(), new THREE.Vector3()];
  /** eased slope of the ramp under the board */ climb = 0; private flight = 0; /** arms spread in a small hop */ private loft = 0;
  /** how far the rider has turned round in a jump, radians to the right */ whirl = 0; private act: Trick = REST; private lead = 0; private soak = 0; private dip = 0; private was0 = 0; private by = 0; private held = new THREE.Quaternion(); private glove!: THREE.SkinnedMesh;
  private shaken = 0; private tilt = 0; private pose = FLAT.stand.slice();
  private target = new Float32Array(this.pose.length);
  private yaw = 0; private roll = 0; private spin = 0; private stride = 0; private kick = 0;
  private wind = { value: new THREE.Vector3() }; private sway = { value: new THREE.Vector3() }; private legAt = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }; private legTurn = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }; private over = { value: 0 }; private swing = new THREE.Vector3(); private was = new THREE.Vector3(); private seen = false; private jets: THREE.Group[] = []; private fire = 0; private glow!: THREE.Mesh;
  private len = { uarm: 0, farm: 0, thigh: 0, shin: 0 }; private sole = 0;
  /** left and right: how firmly the palm is pressed on the road */ private press = [0, 0]; /** how much lower the body goes so that the hand gets there */ private sink = 0; private lack = 0; private hot!: THREE.Mesh;

  constructor(look: RiderLook, fine = true) {
    const { parts, joints } = bodies[look.body], lod = fine ? 0 : 1;
    this.root.add(this.lean, this.board); this.board.add(this.deck); this.deck.position.y = AXLE + 0.035;
    JOINTS.forEach((n, i) => { const b = new THREE.Bone(), at = joints[n]; b.position.fromArray(at); this.bones.push(b); this.bind[i] = new THREE.Vector3().fromArray(at); this.lean.add(b); });
    const D = (a: B, b: B) => this.bind[a].distanceTo(this.bind[b]);
    this.len = { uarm: D(B.uarmL, B.farmL), farm: D(B.farmL, B.handL), thigh: D(B.thighL, B.shinL), shin: D(B.shinL, B.footL) };
    this.sole = this.bind[B.footL].y - parts.shoes.boundingBox!.min.y;
    this.root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(this.bones);
    const thigh = { value: measure(parts['jeans' + lod], this.bind) }; thigh.value[2].z = look.body === 'f' ? 0.13 : 0.075; // how wide the seat is tucked in under the shirt

    const cloth = (m: THREE.MeshStandardMaterial, kind: 'SHIRT' | 'JEANS') => patch(m, 'cloth' + kind, (s) => {
      s.uniforms.time = time; s.uniforms.wind = this.wind; s.uniforms.sway = this.sway; s.uniforms.legAt = this.legAt; s.uniforms.legTurn = this.legTurn; s.uniforms.over = this.over; s.uniforms.thigh = thigh;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#define ${kind}\n${CLOTH}`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat clothF = billow(position); objectNormal = billowNormal(position, objectNormal, clothF); vFold = clothF;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = drape(position, normal, clothF);').replace('#include <skinning_vertex>', '#include <skinning_vertex>\n#ifdef SHIRT\ntransformed = overLegs(transformed, position);\n#else\ntransformed = seat(transformed, position);\n#endif');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFold, vCrease;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 1. - .34*vCrease;');
    });
    const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const mesh = new THREE.SkinnedMesh(g, sharp(m)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.lean.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(skeleton); return mesh;
    };
    const folds = texture('cloth-n');
    add(parts['shirt' + lod], cloth(new THREE.MeshStandardMaterial({ map: shirtTexture(look.shirt, look.accent), normalMap: folds, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.93, side: THREE.DoubleSide }), 'SHIRT'));
    add(parts['jeans' + lod], cloth(new THREE.MeshStandardMaterial({ map: jeansTexture(), color: look.jeans, normalMap: folds, normalScale: new THREE.Vector2(1.35, 1.35), aoMap: texture('cloth-ao'), aoMapIntensity: 0.6, roughness: 0.94 }), 'JEANS'));
    slim(parts.skin, parts['shirt' + lod], this.bind); add(parts.skin, new THREE.MeshStandardMaterial({ map: texture(`skin-${look.skin}-${look.body}`), roughness: 0.58 }));
    fist(parts.gloves, HANDS[1], this.bind[B.handR]); this.glove = add(parts.gloves, new THREE.MeshStandardMaterial({ color: '#1b1a1b', roughness: 0.72 }));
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

    // A slide puck on each palm, in the colour of the wheels, and the light of its sparks on the road.
    HANDS.forEach((h, i) => { const o = new THREE.Mesh(puckGeometry, sharp(new THREE.MeshStandardMaterial({ color: look.wheels, roughness: 0.55 }))); o.castShadow = true; o.position.copy(h.puck); o.quaternion.setFromUnitVectors(UP, h.out); this.bones[i ? B.handR : B.handL].add(o); });
    this.hot = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.5).rotateX(-Math.PI / 2).translate(0, 0.022, 0.3), glowMaterial()); this.hot.visible = false; this.root.add(this.hot);

    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { const o = new THREE.Mesh(g, sharp(m)); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    // Everything on the deck is measured from the pivot of the trucks, a little above the axles.
    const wood = mesh(deckGeometry(), new THREE.MeshStandardMaterial({ map: plyTexture(), roughness: 0.5 }), this.deck), up = this.deck.position.y; wood.position.y = 0.125 - up;
    const grip = mesh(gripGeometry(), new THREE.MeshStandardMaterial({ map: gripTexture(look.accent), roughness: 0.97 }), this.deck); grip.position.y = 0.1292 - up;
    const metal = new THREE.MeshStandardMaterial({ color: '#9a978f', roughness: 0.32, metalness: 0.95 }), dark = new THREE.MeshStandardMaterial({ color: '#26272a', roughness: 0.42, metalness: 0.7 }), rubber = new THREE.MeshPhysicalMaterial({ color: look.wheels, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.3, emissive: look.wheels, emissiveIntensity: 0.07 }), bush = new THREE.MeshStandardMaterial({ color: look.wheels, roughness: 0.6 });
    for (const z of [-0.36, 0.36]) {
      const t = new THREE.Group(), out = Math.sign(z); t.position.set(0, AXLE, z); this.board.add(t); this.trucks.push(t);
      const h = mesh(HANGER, dark, t); h.rotation.y = out > 0 ? 0 : Math.PI; mesh(AXIS_ROD, metal, t); mesh(BUSHING, bush, t).position.y = 0.03;
      const base = mesh(BASEPLATE, dark, this.deck); base.position.set(0, 0.1085 - up, z); base.rotation.y = h.rotation.y;
      for (const x of [-1, 1]) { const w = mesh(WHEEL, rubber, t); w.position.x = x * 0.114; w.scale.x = x; this.wheels.push(w); mesh(HUB, metal, w); mesh(TREAD, bush, w); }
      for (const x of [-0.02, 0.02]) for (const q of [-0.027, 0.027]) mesh(BOLT, metal, this.deck).position.set(x, 0.1305 - up, z + q);
    }
    this.board.add(footprint(0.7, 1.45, [0.05, 0.4], [[-0.114, -0.36], [0.114, -0.36], [-0.114, 0.36], [0.114, 0.36]], 0.115, 0.6));
  }

  /** Board angle against the direction of travel, for smoke and marks. */
  get boardYaw() { return this.yaw; }

  update(m: RiderMotion, dt: number) {
    if (m.crash > 0) { this.tumbles(m, dt); return; }
    if (this.fall >= 0) { this.fall = -1; this.lean.position.set(0, 0, 0); this.lean.rotation.set(0, 0, 0); this.board.rotation.set(0, 0, 0); this.board.position.set(0, 0, 0); this.board.children[this.board.children.length - 1].visible = true; this.roll = this.tilt = this.yaw = this.kick = 0; this.seen = false; }
    const down = m.slide > 0.5 && !m.air && !m.end; this.press.forEach((p, i) => { this.press[i] = damp(p, down && (m.slideDir < 0) === !i ? 1 : 0, 13, dt); }); this.sink = damp(this.sink, down ? Math.max(0, Math.min(0.13, this.sink + this.lack)) : 0, down ? 14 : 8, dt); this.lack = 0;
    const P = this.target, W: [Float32Array, number][] = [];
    const carve = clamp01(Math.abs(m.lat) / 7) * 0.85 + clamp01((m.v - 6) / 12) * 0.35;
    const slide = clamp01(m.slide), air = m.air ?? 0; this.flight = damp(this.flight, air, air ? 7 : 11, dt); this.board.children[this.board.children.length - 1].visible = !air;
    
    // In the air: off the edge, hold the board, turn round, reach for the road. Then the knees take the landing.
    const T = m.airtime ?? 0, act = this.act = T > 0 ? trick(m.aloft ?? 0, T) : REST, full = Math.PI * 2, was = this.whirl;
    if (T > 0) this.whirl += Math.min(Math.max(0, act.spin - this.whirl), 13 * dt); else this.unwind(dt); this.lead = damp(this.lead, T > 0 && this.whirl - was > 1.2 * dt ? 0.5 : 0, 8, dt);
    if (T > 0) this.was0 = T; else if (this.was0) { this.soak = clamp01(this.was0 / 1.3); this.was0 = 0; } this.soak = damp(this.soak, 0, 5, dt); this.dip = damp(this.dip, m.climb ? 0.6 : this.soak, 15, dt); if (this.whirl >= full) this.whirl = T > 0 ? full : 0;
    const hop = (1 - act.grab) * (1 - act.pop) * (1 - act.land); this.loft = damp(this.loft, air * hop, air ? 9 : 11, dt);
    if (air || T > 0) W.push([FLAT.grab, act.grab], [FLAT.stand, (1 - act.grab) * act.pop], [FLAT.reach, (1 - act.grab) * (1 - act.pop) * act.land], [FLAT.crouch, hop]); else if (m.end) W.push([m.end === 'won' ? FLAT.cheer : FLAT.lost, 1]);
    else {
      const rest = 1 - slide, push = m.push * rest, jet = (m.boost ?? 0) * rest, tuck = m.tuck * rest * (1 - push) * (1 - jet), left = Math.max(0, rest * (1 - jet) - push - tuck);
      W.push([FLAT.boost, jet]);
      W.push([m.slideDir < 0 ? FLAT.slide : SLIDE_R, slide], [FLAT.push, push], [FLAT.tuck, tuck], [FLAT.crouch, left * clamp01(carve)], [FLAT.stand, left * (1 - clamp01(carve))]);
    }
    P.fill(0); for (const [p, w] of W) for (let i = 0; i < P.length; i++) P[i] += p[i] * w;
    for (let i = 0; i < P.length; i++) this.pose[i] = damp(this.pose[i], P[i], T > 0 ? 13 : 9, dt);

    // Whole-body lean into the turn, board turned sideways while sliding.
    const lean = Math.atan(m.lat / 9.81) * lerp(0.62, 0.22, slide);
    this.shaken = damp(this.shaken, m.wobble ?? 0, 10, dt); const way = m.sway ?? 0, sw = Math.sin(way) * this.shaken; // one soft lean away and back
    this.tilt = damp(this.tilt, lean, 8, dt); this.roll = this.tilt + sw * 0.15;
    this.yaw = damp(this.yaw, slide * m.slideDir * 1.22, 11, dt);
    this.lean.rotation.z = -this.roll;
    // All four wheels stay on the road. Only the deck leans, about its own long axis, and that turns the trucks.
    this.by = -this.yaw - sw * 0.05; this.held.setFromEuler(eul.set(this.flight * 0.1 + act.grab * 0.1, 0, act.grab * 0.3, 'XYZ')); this.board.quaternion.copy(this.held).multiply(turn.setFromAxisAngle(UP, this.by)); this.deck.rotation.z = -this.roll * 0.5 * Math.cos(this.yaw);
    const steer = this.roll * 0.35 * Math.cos(this.yaw); this.trucks[0].rotation.y = -steer; this.trucks[1].rotation.y = steer;
    this.spin += (m.v * dt) / AXLE; for (const w of this.wheels) w.rotation.x = -this.spin * Math.max(0.15, 1 - slide);
    this.stride += dt * 6.2; this.fire = damp(this.fire, m.boost ?? 0, 12, dt);
    this.solve(m, slide); this.blow(m, dt);
  }

  /** Down again, or thrown off, before the turn was finished: the short way back to straight. */
  private unwind(dt: number) { if (this.whirl <= 0) return; const to = this.whirl > Math.PI ? Math.PI * 2 : 0; const d = damp(this.whirl, to, 13, dt) - this.whirl; this.whirl += Math.max(-10 * dt, Math.min(10 * dt, d)); if (Math.abs(this.whirl - to) < 0.01) this.whirl = 0; }

  /** Off the board: thrown, over the shoulder, sliding, up again. */
  private tumbles(m: RiderMotion, dt: number) {
    this.unwind(dt); this.act = REST; this.lead = this.soak = this.dip = this.was0 = 0; const F = this.now, late = 1 - m.crash / TUNE.crashTime;
    if (this.fall < 0) { // from whatever the body was doing
      this.fall = clamp01(late); this.side = m.side ?? 1; F.fill(0); F.set(this.pose, BODY); this.feet.forEach((f, i) => { const o = FEET + i * 5; F[o] = f.x; F[o + 1] = f.y; F[o + 2] = f.z; F[o + 3] = 0.8 + i * 0.3; }); this.from.set(F); this.lean.rotation.z = 0;
    } else { this.fall = Math.min(1, this.fall + dt / TUNE.crashTime); if (Math.abs(late - this.fall) > 0.12) this.fall = clamp01(late); }
    const t = this.fall, k = smoothstep(0, 0.075, t); tumble(t, this.side, F); if (k < 1) for (let i = 0; i < SIZE; i++) F[i] = lerp(this.from[i], F[i], k);
    this.pose.set(F.subarray(BODY, FEET)); this.press.fill(0); this.sink = 0; this.hot.visible = false; this.shaken = this.kick = 0; this.fire = damp(this.fire, 0, 20, dt); this.roll *= Math.exp(-14 * dt); this.tilt = this.roll; this.yaw *= Math.exp(-10 * dt);
    const b = loose(t, this.side), up = b.y > 0.01; this.board.position.set(b.x, b.y, b.z); this.board.rotation.set(0, -this.yaw - b.yaw, b.flip, 'YXZ'); this.deck.rotation.z = 0; for (const q of this.trucks) q.rotation.y = 0; this.board.children[this.board.children.length - 1].visible = !up;
    this.spin += ((m.v + (up ? 8 : 0)) * dt) / AXLE; for (const w of this.wheels) w.rotation.x = -this.spin;
    this.solve(m, 0);
    // The whole body turns about its own middle, and its lowest part rests on the road.
    const Q = this.lean.quaternion.setFromEuler(eul.set(-F[2], -F[4], -F[3], 'YXZ')), c = tmp.a.set(F[5], F[6] - 0.02, F[7] - 0.12), at = tmp.b.copy(c).applyQuaternion(Q);
    let low = 9; const touch = (p: THREE.Vector3, r: number) => { low = Math.min(low, tmp.d.copy(p).applyQuaternion(Q).y - r); }, B0 = this.bones, off = (i: B, x: number, y: number, z: number) => tmp.e.set(x, y, z).applyQuaternion(B0[i].quaternion).add(B0[i].position);
    touch(off(B.head, 0, 0.13, 0.01), 0.16); touch(off(B.chest, 0, 0.06, 0.02), 0.13); touch(B0[B.hips].position, 0.13); for (const o of [0, 3]) { touch(B0[B.uarmL + o].position, 0.075); touch(B0[B.farmL + o].position, 0.05); touch(off(B.handL + o, 0, 0, 0), 0.034); touch(B0[B.thighL + o].position, 0.1); touch(B0[B.shinL + o].position, 0.07); touch(off(B.footL + o, 0, 0.02 - this.sole, 0.06), 0.02); touch(off(B.footL + o, 0, 0.02 - this.sole, -0.15), 0.02); }
    this.lean.position.set(c.x - at.x + F[0], lerp((c.y - at.y) * k, -low, grounded(t)) + F[1], c.z - at.z); this.lay(0); this.lay(1); this.blow(m, dt);
  }

  /** Air rushing past, and cloth swinging late behind the body, both seen from the chest. */
  private blow(m: RiderMotion, dt: number) {
    const chest = this.bones[B.chest], back = chest.quaternion.clone().invert(), k = Math.min(1, 0.1 + m.v / 24);
    const air = tmp.a.set(-Math.sin(this.roll) * 0.25, 0.12, 1).normalize().applyAxisAngle(UP, this.whirl); if (this.whirl) air.set(air.x * 0.6, air.y, Math.max(0.25, air.z)); /* never flat against the back */ air.multiplyScalar(k).applyQuaternion(back);
    this.wind.value.lerp(air, 1 - Math.exp(-9 * dt));
    const at = tmp.b.copy(chest.position).applyAxisAngle(AXIS, -this.roll); if (!this.seen) { this.was.copy(at); this.seen = true; }
    // A damped spring pulled along by the chest: the hem trails, overshoots and settles.
    const h = Math.min(dt, 0.033), pull = tmp.c.copy(at).sub(this.was).multiplyScalar(-0.55).applyQuaternion(back); this.was.copy(at);
    this.sway.value.add(pull).addScaledVector(this.swing, h).clampLength(0, 0.05);
    this.swing.addScaledVector(this.sway.value, -150 * h).multiplyScalar(Math.exp(-7 * h));
  }

  private solve(m: RiderMotion, slide: number) {
    const o = this.pose, q = this.bones, R = (i: number) => new THREE.Quaternion().setFromEuler(eul.set(-o[i + 1], -o[i], -o[i + 2], 'YXZ'));
    const buzz = clamp01(m.v / 28) * 0.004, t = time.value;
    const act = this.act, fly = m.crash > 0 ? 0 : this.loft, pelvis = new THREE.Vector3(o[0] + Math.sin(t * 47) * buzz, o[1] - fly * 0.13 - this.dip * 0.15 - this.sink + Math.sin(t * 61) * buzz + Math.sin(t * 1.7) * 0.004, o[2]);
    const qh = R(3), qc = R(6), qs = qh.clone().slerp(qc, 0.5), qd = R(9);
    const bv = (b: B) => this.bind[b];
    const put = (b: B, p: THREE.Vector3, r: THREE.Quaternion) => { q[b].position.copy(p); q[b].quaternion.copy(r); };
    put(B.hips, pelvis, qh);
    const spine = tmp.a.copy(bv(B.spine)).sub(bv(B.hips)).applyQuaternion(qh).add(pelvis).clone(); put(B.spine, spine, qs);
    const chest = tmp.a.copy(bv(B.chest)).sub(bv(B.spine)).applyQuaternion(qs).add(spine).clone(); put(B.chest, chest, qc);
    const neck = tmp.a.copy(bv(B.head)).sub(bv(B.chest)).applyQuaternion(qc).add(chest).clone(); put(B.head, neck, qd);

    // Feet stay glued to the deck, whatever the board is doing.
    if (this.lead > 0.01) q[B.head].quaternion.premultiply(turn.setFromAxisAngle(UP, -this.lead)); // eyes ahead of the turn
    const by = this.by, tilt = this.deck.rotation.z, up = this.deck.position.y, foot = (z: number, toe: number) => ({
      pos: new THREE.Vector3(0.012, 0.13 - up, z).applyAxisAngle(AXIS, tilt).add(tmp.b.set(0, up, 0)).applyAxisAngle(UP, by).applyQuaternion(this.held).applyAxisAngle(AXIS, this.roll), yaw: toe - by * 0.96,
    });
    const L = foot(-0.2, 0.75), Rf = foot(0.22, 1.2);
    const down = m.crash > 0, F = this.now; if (down) [L, Rf].forEach((f, i) => { const n = FEET + i * 5; f.pos.set(F[n], F[n + 1], F[n + 2]); f.yaw = F[n + 3]; }); else { this.feet[0].copy(L.pos); this.feet[1].copy(Rf.pos); }
    this.kick = lerp(this.kick, m.push * (1 - slide), 0.2);
    if (this.kick > 0.02) {
      const c = this.stride % (Math.PI * 2), z = Math.cos(c) * 0.42 + 0.06, y = Math.max(0, -Math.sin(c)) * 0.16 + 0.01;
      Rf.pos.lerp(tmp.a.set(0.25, y, z), this.kick); Rf.yaw = lerp(Rf.yaw, 0.1, this.kick); L.yaw = lerp(L.yaw, 0.15, this.kick);
    }
    const leg = (o3: number, f: { pos: THREE.Vector3; yaw: number }) => {
      const hip = tmp.a.copy(bv(B.thighL + o3)).sub(bv(B.hips)).applyQuaternion(qh).add(pelvis).clone();
      const fq = new THREE.Quaternion().setFromAxisAngle(AXIS, down ? 0 : this.roll); if (!down) fq.multiply(this.held).multiply(turn.setFromAxisAngle(AXIS, tilt * (1 - this.kick * (o3 ? 1 : 0)))); fq.multiply(turn.setFromAxisAngle(UP, -f.yaw)); if (down) fq.multiply(turn.setFromAxisAngle(SIDE, -F[FEET + (o3 ? 9 : 4)])); // the body leans, the deck leans less: soles follow the deck
      const ankle = new THREE.Vector3(0, this.sole, 0.035).applyQuaternion(fq).add(f.pos);
      const knee = new THREE.Vector3(Math.sin(f.yaw), 0.25, -Math.cos(f.yaw)); if (!down && act.grab > 0) knee.normalize().lerp(tmp.b.set(0.8, 0.42, o3 ? 0.5 : -0.5), act.grab); // a deep squat: the knees apart, the chest between them
      this.limb(B.thighL + o3, B.shinL + o3, hip, ankle, knee, this.len.thigh, this.len.shin, 1); put(B.footL + o3, ankle, fq);
    };
    leg(0, L); leg(3, Rf);

    const arm = (o3: number, h: number, e: number) => {
      const sh = tmp.a.copy(bv(B.uarmL + o3)).sub(bv(B.chest)).applyQuaternion(qc).add(chest).clone();
      const hand = new THREE.Vector3(o[h], o[h + 1], o[h + 2]);
      if (this.shaken > 0.01) { const side = o3 ? 1 : -1, k = this.shaken; hand.x += side * 0.2 * k; hand.y += 0.12 * k; } // arms open a little to find the balance
      if (fly > 0.01) { const side = o3 ? 1 : -1; hand.x += side * 0.24 * fly; hand.y += (o3 ? 0.42 : 0.3) * fly; hand.z += (o3 ? 0.06 : -0.1) * fly; } // arms spread like wings
      const flat = this.press[o3 ? 1 : 0]; if (flat > 0.01) {  // the wrist just as high as the puck needs, and no further out than the arm can reach
        const Q = this.lean.quaternion, s = tmp.a.copy(sh).applyQuaternion(Q); hand.applyQuaternion(Q); hand.y = lerp(hand.y, HANDS[0].height, flat);
        const L = (this.len.uarm + this.len.farm) * 0.985, drop = s.y - hand.y, most = Math.sqrt(Math.max(0.0025, L * L - drop * drop)), wide = Math.hypot(hand.x - s.x, hand.z - s.z), k = wide > most ? lerp(1, most / wide, flat) : 1; this.lack = flat > 0.3 ? drop - Math.sqrt(L * L - 0.09) : 0;
        hand.x = s.x + (hand.x - s.x) * k; hand.z = s.z + (hand.z - s.z) * k; hand.applyQuaternion(turn.copy(Q).invert());
      }
      const hold = o3 && !down ? act.grab : 0; if (hold > 0) { // round the edge of the board, between the feet
        const deck = turn.setFromAxisAngle(AXIS, this.roll).multiply(this.held).multiply(turn2.setFromAxisAngle(UP, by)).multiply(turn2.setFromAxisAngle(AXIS, tilt));
        const f = tmp.d.set(...EDGE.fingers).normalize().applyQuaternion(deck), p = tmp.e.set(...EDGE.palm).normalize().applyQuaternion(deck);
        HANDS[1].aim(grip, f, p); this.edge(tmp.b).addScaledVector(f, -GRIP.along).addScaledVector(p, -GRIP.out); hand.lerp(tmp.b, hold); if (hold === 1) { o[h] = hand.x; o[h + 1] = hand.y; o[h + 2] = hand.z; }
      }
      const pole = new THREE.Vector3(o[e], o[e + 1], o[e + 2]);
      const wrist = this.limb(B.uarmL + o3, B.farmL + o3, sh, hand, pole, this.len.uarm, this.len.farm, -1);
      q[B.handL + o3].position.copy(wrist); q[B.handL + o3].quaternion.copy(q[B.farmL + o3].quaternion); if (hold > 0) q[B.handL + o3].quaternion.slerp(grip, hold); else if (!down) this.lay(o3 ? 1 : 0);
    };
    arm(0, 12, 18); arm(3, 15, 21);
    [B.thighL, B.thighR, B.hips].forEach((b, i) => { const p = q[b].position, r = q[b].quaternion; this.legAt.value[i].set(p.x, p.y, p.z, 0); this.legTurn.value[i].set(r.x, r.y, r.z, r.w); }); [B.thighL, B.thighR].forEach((b, i) => { // how far each thigh is raised from the way it hangs: none when standing, all from a light crouch on
      const hang = tmp.a.copy(this.bind[b + 1]).sub(this.bind[b]).normalize(), up = tmp.b.copy(hang).applyQuaternion(q[b].quaternion).applyQuaternion(tmp.q.copy(q[B.hips].quaternion).invert()); this.legAt.value[i].w = smoothstep(0.6, 0.9, hang.angleTo(up));
    }); this.over.value = Math.max(this.legAt.value[0].w, this.legAt.value[1].w);
    this.glove.morphTargetInfluences![0] = down ? 0 : act.grab;
    // The nitro bottles sit in the palms and point backwards.
    this.jets.forEach((j, i) => { j.visible = this.fire > 0.03; if (!j.visible) return; j.position.copy(q[i ? B.handR : B.handL].position); j.position.y -= 0.045; j.position.z += 0.07; j.rotation.set(0.12, (i ? -1 : 1) * 0.1, 0); j.scale.setScalar(Math.min(1, this.fire * 3) * (i ? 1 - act.grab : 1) + 1e-4); (j.children[1] as THREE.Mesh).scale.set(1, 1, this.fire * (0.85 + 0.2 * Math.sin(t * 71 + i * 2) + 0.1 * Math.sin(t * 113))); });
    this.glow.visible = this.fire > 0.03; (this.glow.material as THREE.ShaderMaterial).uniforms.k.value = this.fire * (0.85 + 0.15 * Math.sin(t * 83));
  }

  /** A hand near the road turns flat, palm down, and never goes through it. */
  private lay(i: number) {
    const b = this.bones[i ? B.handR : B.handL], arm = this.bones[i ? B.farmR : B.farmL], up = tmp.a.set(0, 1, 0).applyQuaternion(turn.copy(this.lean.quaternion).invert()), to = tmp.b.copy(b.position).sub(arm.position).normalize(); to.z -= 0.45;
    const high = b.position.dot(up) + this.lean.position.y; HANDS[i].settle(b.quaternion, up, to, high, this.press[i]);
    if (high < 0.12) b.position.addScaledVector(up, Math.min(0.05, Math.max(0, 0.002 - high - HANDS[i].low(b.quaternion, up))));
  }

  /** Where a puck scrapes along the road, in the world, and how hard (0 = no hand down). */
  scrape(at: THREE.Vector3) {
    const i = this.press[0] > this.press[1] ? 0 : 1, b = this.bones[i ? B.handR : B.handL], p = this.press[i]; if (p < 0.6) return 0;
    at.copy(HANDS[i].puck).applyQuaternion(b.quaternion).add(b.position).applyQuaternion(this.lean.quaternion).add(this.lean.position); if (at.y > 0.02) return 0;
    this.hot.position.set(at.x, 0, at.z); at.y = 0; at.applyQuaternion(this.root.quaternion).add(this.root.position); return smoothstep(0.6, 0.95, p);
  }
  /** Light of the sparks on the road. */
  set heat(k: number) { this.hot.visible = k > 0.01; (this.hot.material as THREE.ShaderMaterial).uniforms.k.value = k; }

  /** The edge of the board that a hand takes hold of in the air, seen from the body. */
  edge(at: THREE.Vector3) { return at.set(EDGE.x, EDGE.y - this.deck.position.y, EDGE.z).applyAxisAngle(AXIS, this.deck.rotation.z).setY(at.y + this.deck.position.y).applyAxisAngle(UP, this.by).applyQuaternion(this.held).applyAxisAngle(AXIS, this.roll); }
  /** The hollow of the hand that holds it, seen from the wrist. */
  readonly gripAt = HANDS[1].from(new THREE.Vector3(GRIP.along, GRIP.out, 0)).toArray();
  /** How firmly a hand holds the board, 0 to 1. */
  get holding() { return this.act.grab; }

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

  /** Off the board, on two feet with the arms down: one plain shape. `zone` 0 = shirt, 1 = trousers, 2 = skin, 3 = shoes, 4 = hair; `swing` = left (+) or right (-) leg, shin, arm. */
  freeze() {
    const F = this.now.fill(0), feet = [[-0.095, 0, 0.0, -0.12, 0], [0.095, 0, 0.0, 0.12, 0]]; feet.forEach((f, i) => F.set(f, FEET + i * 5)); this.pose.set(flatPose({ p: [0, 0.94, 0], pe: [0, 0, 0], ce: [0, 0.03, 0], he: [0, 0.02, 0], hl: [-0.27, 0.8, -0.05], hr: [0.27, 0.8, -0.05], el: [-0.35, -0.1, 1], er: [0.35, -0.1, 1] }));
    this.board.rotation.set(0, 0, 0); this.solve({ v: 0, lat: 0, steer: 0, tuck: 0, slide: 0, slideDir: 1, push: 0, crash: 1, idle: true }, 0); this.root.updateMatrixWorld(true);
    const pos: number[] = [], zone: number[] = [], swing: number[] = [], idx: number[] = [], v = new THREE.Vector3(), CELL = 0.05; let k = -1;
    const take = (g: THREE.BufferGeometry, z: number, at: (i: number) => void, bones: boolean) => {
      const seen = new Map<string, number>(), n: number[] = [], to: number[] = [], J = g.attributes.skinIndex, W = g.attributes.skinWeight, first = pos.length / 3;
      for (let i = 0; i < g.attributes.position.count; i++) {
        at(i); const e = z === 2 && v.y > 1.45 ? 0.026 : CELL, key = `${Math.round(v.x / e)},${Math.round(v.y / e)},${Math.round(v.z / e)}`; let j = seen.get(key); if (j === undefined) { seen.set(key, (j = seen.size)); pos.push(0, 0, 0); zone.push(z); swing.push(0, 0, 0, 1); n.push(0); } to.push(j); n[j]++; const o = first + j; pos[o * 3] += v.x; pos[o * 3 + 1] += v.y; pos[o * 3 + 2] += v.z;
        if (bones) for (let c = 0; c < 4; c++) { const b = J.getComponent(i, c), w = W.getComponent(i, c), leg = b >= B.thighL && b < B.thighL + 3 ? 1 : b >= B.thighL + 3 && b < B.thighL + 6 ? -1 : 0, arm = b >= B.uarmL && b < B.uarmL + 3 ? -1 : b >= B.uarmL + 3 && b < B.uarmL + 6 ? 1 : 0; swing[o * 4] += leg * w; if (leg && b !== B.thighL && b !== B.thighL + 3) swing[o * 4 + 1] += w; swing[o * 4 + 2] += arm * w; }
      }
      n.forEach((c, j) => { const o = first + j; for (let q = 0; q < 3; q++) { pos[o * 3 + q] /= c; swing[o * 4 + q] /= c; } }); const I = g.index!; for (let i = 0; i < I.count; i += 3) { const [a, b, c] = [to[I.getX(i)], to[I.getX(i + 1)], to[I.getX(i + 2)]]; if (a !== b && b !== c && a !== c) idx.push(first + a, first + b, first + c); }
    };
    for (const o of this.lean.children) if (o instanceof THREE.SkinnedMesh) { k++; const g = o.geometry as THREE.BufferGeometry; take(g, [0, 1, 2, 2, 3][k] ?? 3, (i) => { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld); if (k === 1) v.y = Math.max(v.y, 0.05); }, true); }
    const shell = this.bones[B.head].children[0] as THREE.Mesh, sp = shell.geometry.attributes.position; if (shell.geometry.index) take(shell.geometry, 4, (i) => { v.fromBufferAttribute(sp, i).multiplyScalar(0.93).applyMatrix4(shell.matrixWorld); v.y -= 0.004; }, false);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('zone', new THREE.Float32BufferAttribute(zone, 1)); g.setAttribute('swing', new THREE.Float32BufferAttribute(swing, 4)); g.setIndex(idx); g.computeVertexNormals(); return g;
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

const HANDS = [new Hand(false), new Hand(true)], REST: Trick = { pop: 0, grab: 0, spin: 0, land: 0 }, turn2 = new THREE.Quaternion(), grip = new THREE.Quaternion();
/** Where the right hand holds the deck: the edge at the toes, between the feet. */
const EDGE = { x: 0.122, y: 0.117, z: -0.03, fingers: [-0.6, -0.8, 0] as V3, palm: [-0.8, 0.6, 0] as V3 };
const puckGeometry = new THREE.LatheGeometry([[0, PUCK.back], [PUCK.radius * 0.94, PUCK.back], [PUCK.radius, PUCK.back + 0.004], [PUCK.radius, PUCK.face - 0.006], [PUCK.radius * 0.84, PUCK.face], [0, PUCK.face]].map(([x, y]) => new THREE.Vector2(x, y - PUCK.face)), 26);
const FWD = new THREE.Vector3(0, 0, -1), AXIS = new THREE.Vector3(0, 0, 1), SIDE = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();

/**
 * Loose cloth in the wind. `billow` is how far the cloth stands off the body, in metres:
 * the sheltered side fills with air, waves run downwind and the hem and sleeves flap.
 * Normals are taken from the same function, so light and shade follow every fold.
 */
const CLOTH = /* glsl */ `
  uniform float time; uniform vec3 wind, sway; varying float vFold, vCrease;
  vec3 outwards(vec3 p){ return normalize(vec3(p.x, 0., p.z*1.5+.02)); }
  float billow(vec3 p){
    float S=length(wind); vec3 w=wind/max(S,1e-3); float gust=.78+.22*sin(time*2.7+sin(time*1.3)*2.);
    #ifdef SHIRT
      float arm=smoothstep(.195,.25,abs(p.x))*smoothstep(1.08,1.16,p.y), down=smoothstep(1.41,1.02,p.y), hem=smoothstep(1.07,.90,p.y);
      float lee=smoothstep(-.55,.45,dot(outwards(p),w)), a=dot(p,w)-p.y*.55, b=p.x+p.z*.6;
      float big=sin(a*33.-time*21.+b*8.+1.3*sin(b*11.+time*4.3)), mid=sin(a*58.-time*33.+b*24.+1.6*sin(b*17.-time*6.1)), tiny=sin(a*104.-time*47.-b*46.+big);
      float body=down*(.004+lee*.024+(.3+.7*lee)*(.0115*big+.0072*mid+.0024*tiny))+hem*(.35+.65*lee)*(.022+.019*sin(b*15.-time*27.+a*20.)+.008*mid);
      float sleeve=smoothstep(.22,.32,abs(p.x))*(.010+.011*sin(p.y*46.+time*31.+p.z*24.)+.005*mid);
      return S*gust*mix(body,sleeve,arm);
    #else
      float low=smoothstep(.62,.12,p.y), up=smoothstep(.95,.7,p.y)*.25, b=p.x*1.7+p.z;
      return S*gust*(low+up)*(.0055+.0045*sin(p.y*36.+time*25.+b*13.+sin(b*19.))+.0025*sin(p.y*71.+time*39.-b*31.));
    #endif
  }
  vec3 billowNormal(vec3 p, vec3 n, float f){
    const float e=.004; vec3 g=vec3(billow(p+vec3(e,0.,0.)),billow(p+vec3(0.,e,0.)),billow(p+vec3(0.,0.,e)))-f; g/=e;
    vec3 q=p; float around=billow(p+cross(n,vec3(0.,1.,0.))*.014)+billow(p-cross(n,vec3(0.,1.,0.))*.014)+billow(p+vec3(0.,.014,0.))+billow(p-vec3(0.,.014,0.));
    vCrease=clamp((around*.25-f)*420.,0.,1.);
    return normalize(n-(g-n*dot(n,g))*1.15);
  }
  uniform float over; uniform vec4 legAt[3], legTurn[3], thigh[3]; // thigh: direction and length, thickness above and below, middle and the height of the hips
  vec3 turned(vec3 v, vec4 q){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
  #ifndef SHIRT
  // Between the legs the bones pull the trousers both ways in a deep squat: there they stay with the pelvis.
  vec3 seat(vec3 p, vec3 o){ float k=over*smoothstep(.095,.045,abs(o.x))*smoothstep(-.19,-.1,o.y-thigh[2].w); return k<=0.?p:mix(p,legAt[2].xyz+turned((o-vec3(0.,thigh[2].w,0.))*vec3(1.,.6,.66),legTurn[2]),k); }
  #else
  // Where the hem meets a raised thigh it ends behind it: a point in or close to the leg goes to its middle, so that no edge comes out again on the other side. p = after the bones, o = as sewn.
  vec3 overLegs(vec3 p, vec3 o){
    if(over<.01||o.y>thigh[2].w+.19) return p;
    for(int i=0;i<2;i++){
      float side=i==0?-1.:1.; vec4 q=legTurn[i]; vec3 v=turned(p-legAt[i].xyz,vec4(-q.xyz,q.w)), axis=thigh[0].xyz*vec3(-side,1.,1.); float L=thigh[0].w; // the leg as it stands
      float t=dot(v,axis)/L, near=smoothstep(-.2,.02,t)*smoothstep(1.15,.95,t); if(near<=0.) continue;
      vec3 c=axis*t*L+vec3(-side*thigh[2].x,0.,thigh[2].y); vec2 r=mix(thigh[1].xy,thigh[1].zw,clamp(t,0.,1.)), e=vec2(v.x-c.x,v.z-c.z)/r; float d=length(e);
      vec2 w=c.xz+e*r*mix(1.,.42,smoothstep(1.55,1.15,d)*near*legAt[i].w); p=legAt[i].xyz+turned(vec3(w.x,v.y,w.y),q);
    }
    return p;
  }
  #endif
  vec3 drape(vec3 p, vec3 n, float f){
    #ifdef SHIRT
      float arm=smoothstep(.195,.25,abs(p.x))*smoothstep(1.08,1.16,p.y), low=smoothstep(1.14,.90,p.y)*(1.-arm);
      vec3 o=outwards(p); p+=mix(normalize(mix(n,o,.6)),n,arm)*f; p.y-=low*(.045*smoothstep(-.07,.02,p.z)-.01); p+=o*low*.017+n*arm*.007*smoothstep(.2,.3,abs(p.x));
      vec3 swing=sway*smoothstep(1.38,.92,p.y)*(1.-arm*.6); p+=swing-o*min(dot(swing,o),0.); // cloth swings away from the body or along it, never into it
    #else
      p+=n*f; p-=n*over*(.02+.08*thigh[2].z)*smoothstep(0.,.06,p.z)*smoothstep(thigh[2].z+.06,thigh[2].z,abs(p.x))*smoothstep(-.17,-.06,p.y-thigh[2].w); float waist=over*smoothstep(-.03,.04,p.y-thigh[2].w); p.xz=mix(p.xz,p.xz*.74,waist); // out of sight below the shirt, also when the hips fold
    #endif
    return p;
  }`;

/** Upper arms a little thinner where the sleeves cover them, so that no skin shows through the cloth. */
function slim(skin: THREE.BufferGeometry, shirt: THREE.BufferGeometry, bind: THREE.Vector3[]) {
  if (skin.userData.slim) return; skin.userData.slim = true;
  const p = skin.attributes.position, s = shirt.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (const [a, b] of [[B.uarmL, B.farmL], [B.uarmR, B.farmR]]) {
    const from = bind[a], to = tmp.d.copy(bind[b]).sub(from), L = to.length(), side = Math.sign(from.x); to.divideScalar(L); let end = 0;
    const along = (i: number, q: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => { v.fromBufferAttribute(q, i); if (v.x * side < 0.15) return NaN; const t = tmp.e.copy(v).sub(from).dot(to); c.copy(from).addScaledVector(to, t); return v.distanceTo(c) < 0.11 ? t / L : NaN; };
    for (let i = 0; i < s.count; i++) { const t = along(i, s); if (t > end && t < 1) end = t; }
    for (let i = 0; i < p.count; i++) { const t = along(i, p); if (t < end - 0.02) { v.lerp(c, 0.3 * (1 - smoothstep(end - 0.2, end - 0.02, t))); p.setXYZ(i, v.x, v.y, v.z); } }
  }
  p.needsUpdate = true;
}

/** The left thigh in its trousers: direction and length, half width and half depth at the top and at the knee, then its middle beside the bone and the height of the hips. */
export function measure(jeans: THREE.BufferGeometry, bind: THREE.Vector3[]) {
  const at = bind[B.thighL], axis = bind[B.shinL].clone().sub(at), L = axis.length(), p = jeans.attributes.position, v = new THREE.Vector3(); axis.divideScalar(L);
  const box = (a: number, b: number) => { const o = new THREE.Box3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (v.x > 0) continue; v.sub(at); const t = v.dot(axis); if (t > a * L && t < b * L) o.expandByPoint(v.addScaledVector(axis, -t)); } return o; };
  const a = box(0.2, 0.45), b = box(0.85, 1), A = a.getSize(new THREE.Vector3()).multiplyScalar(0.5), Z = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), c = a.getCenter(new THREE.Vector3()), M = 0.006;
  return [new THREE.Vector4(axis.x, axis.y, axis.z, L), new THREE.Vector4(A.x + M, A.z + M, Z.x + M, Z.z + M), new THREE.Vector4(c.x, c.z, 0, bind[B.hips].y)];
}

function gripShape() {
  const s = new THREE.Shape(), L = 0.5, W = 0.118;
  s.moveTo(-W * 0.75, -L * 0.72); s.bezierCurveTo(-W * 0.8, -L * 1.03, W * 0.8, -L * 1.03, W * 0.75, -L * 0.72);
  s.bezierCurveTo(W * 1.12, -L * 0.4, W * 1.12, L * 0.4, W * 0.75, L * 0.72); s.bezierCurveTo(W * 0.7, L * 1.03, -W * 0.7, L * 1.03, -W * 0.75, L * 0.72);
  s.bezierCurveTo(-W * 1.12, L * 0.4, -W * 1.12, -L * 0.4, -W * 0.75, -L * 0.72); return s;
}

/** Somebody on foot, for the pavements. */
export function onFoot(body: BodyKind) { const m = new RiderModel({ ...LOOKS[0], body }, false), g = m.freeze(); m.dispose(); return g; }

export const LOOKS: RiderLook[] = [
  { body: 'm', skin: 'asian', shirt: '#d6d2ca', accent: '#ffc04a', stripe: '#e9e6df', jeans: '#b9bac0', wheels: '#e23a1c' },
  { body: 'm', skin: 'asian', shirt: '#b5452c', accent: '#f4d9a0', stripe: '#f4d9a0', jeans: '#6b6a70', wheels: '#e8c23a' },
  { body: 'f', skin: 'asian', shirt: '#2f6f73', accent: '#f2efe6', stripe: '#8fd0c8', jeans: '#a8a4a4', wheels: '#e8e2d4' },
  { body: 'f', skin: 'african', shirt: '#d9a13b', accent: '#7a2a1c', stripe: '#d9a13b', jeans: '#7d87a0', wheels: '#2f8f8a' },
  { body: 'm', skin: 'african', shirt: '#2b2d34', accent: '#ff6a2b', stripe: '#ff6a2b', jeans: '#4c4d55', wheels: '#ff6a2b' },
  { body: 'm', skin: 'caucasian', shirt: '#7d8f5a', accent: '#f0e3b8', stripe: '#f0e3b8', jeans: '#9aa2b4', wheels: '#d9d4c8' },
  { body: 'f', skin: 'caucasian', shirt: '#9a4a6b', accent: '#ffd0a0', stripe: '#ffd0a0', jeans: '#6e7078', wheels: '#7fc7d9' },
  { body: 'f', skin: 'asian', shirt: '#4a6fa5', accent: '#ffe1a8', stripe: '#dfe8f5', jeans: '#c4b7a0', wheels: '#f08a2c' },
];
