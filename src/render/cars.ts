import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Track } from '../core/track';
import type { VehicleKind } from '../core/courses';
import { SIZE, type Traffic } from '../game/traffic';

interface Shape { roofFrom: number; roofTo: number; screen: number; tail: number; roof: number; bed?: boolean; rack?: boolean }
// z runs from nose (-) to tail (+), metres.
const SHAPES: Partial<Record<VehicleKind, Shape>> = {
  estate: { roofFrom: -0.35, roofTo: 2.0, screen: 0.72, tail: 0.28, roof: 1.45, rack: true }, taxi: { roofFrom: -0.35, roofTo: 1.15, screen: 0.72, tail: 0.5, roof: 1.42 },
  pickup: { roofFrom: -0.35, roofTo: 0.72, screen: 0.62, tail: 0.1, roof: 1.62, bed: true }, van: { roofFrom: -1.2, roofTo: 2.05, screen: 0.6, tail: 0.14, roof: 1.92, rack: true },
};

const HW = 0.88, BELT = 0.93, FLOOR = 0.3;

function quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); return g;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function build(k: Shape) {
  const paint: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], chrome: THREE.BufferGeometry[] = [], red: THREE.BufferGeometry[] = [], lamp: THREE.BufferGeometry[] = [];
  const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
  const van = k.roof > 1.8, nose = van ? -1.95 : -2.3;
  // Lower body: side outline with wheel arches, pulled across the width.
  const s = new THREE.Shape();
  s.moveTo(2.28, FLOOR + 0.12); s.lineTo(2.3, BELT - 0.06); s.lineTo(2.2, BELT); s.lineTo(k.roofFrom - k.screen, BELT); s.lineTo(nose + 0.1, BELT - 0.09); s.lineTo(nose, BELT - 0.2); s.lineTo(nose + 0.04, FLOOR + 0.1);
  s.lineTo(nose + 0.12, FLOOR); s.lineTo(-1.42 - 0.4, FLOOR); s.absarc(-1.42, FLOOR + 0.02, 0.4, Math.PI, 0, true); s.lineTo(1.36 - 0.4, FLOOR); s.absarc(1.36, FLOOR + 0.02, 0.4, Math.PI, 0, true); s.lineTo(2.18, FLOOR);
  const body = new THREE.ExtrudeGeometry(s, { depth: HW * 2 - 0.1, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.05, bevelSegments: 3, curveSegments: 10 });
  body.translate(0, 0, -HW + 0.05); body.rotateY(-Math.PI / 2); body.scale(-1, 1, 1);
  const bi = flat(body), bp = bi.attributes.position; // mirroring flips the faces; flip them back
  for (let i = 0; i < bp.count; i += 3) for (let c = 0; c < 3; c++) { const t = bp.getComponent(i + 1, c); bp.setComponent(i + 1, c, bp.getComponent(i + 2, c)); bp.setComponent(i + 2, c, t); }
  bi.computeVertexNormals(); paint.push(bi);

  // Cabin: tapered prism with inset windows on each face.
  const b = BELT - 0.02, r = k.roof, tw = HW - 0.17, bw = HW - 0.03, z0 = k.roofFrom - k.screen, z1 = k.roofFrom, z2 = k.roofTo, z3 = k.roofTo + k.tail;
  const P = { fl: V(-bw, b, z0), fr: V(bw, b, z0), bl: V(-bw, b, z3), br: V(bw, b, z3), tfl: V(-tw, r, z1), tfr: V(tw, r, z1), tbl: V(-tw, r, z2), tbr: V(tw, r, z2) };
  const face = (a: THREE.Vector3, bb: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, wins: [number, number, number, number][]) => {
    paint.push(quad(a, bb, c, d));
    const n = bb.clone().sub(a).cross(d.clone().sub(a)).normalize().multiplyScalar(0.012);
    const at = (u: number, v: number) => a.clone().lerp(bb, u).lerp(d.clone().lerp(c, u), v).add(n);
    for (const [u0, u1, v0, v1] of wins) glass.push(quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)));
  };
  face(P.fr, P.fl, P.tfl, P.tfr, [[0.05, 0.95, 0.08, 0.92]]);
  face(P.bl, P.br, P.tbr, P.tbl, [[0.07, 0.93, van ? 0.35 : 0.12, 0.88]]);
  const side: [number, number, number, number][] = k.bed ? [[0.14, 0.92, 0.08, 0.86]] : [[0.05, 0.32, 0.08, 0.86], [0.35, 0.63, 0.08, 0.86], [0.66, 0.95, 0.08, 0.86]];
  face(P.fl, P.bl, P.tbl, P.tfl, side.map(([u0, u1, a, c]) => [u0, u1, a, c]));
  face(P.br, P.fr, P.tfr, P.tbr, side.map(([u0, u1, a, c]) => [1 - u1, 1 - u0, a, c]));
  paint.push(quad(P.tfl, P.tbl, P.tbr, P.tfr));
  paint.push(flat(new RoundedBoxGeometry(tw * 2 + 0.05, 0.06, z2 - z1 + 0.1, 2, 0.03).translate(0, r, (z1 + z2) / 2)));
  if (k.bed) dark.push(flat(new THREE.BoxGeometry(1.45, 0.02, 1.28).translate(0, BELT + 0.012, 1.5)));

  if (k.rack) {
    for (const x of [-0.55, 0.55]) chrome.push(flat(new THREE.BoxGeometry(0.03, 0.03, z2 - z1 - 0.25).translate(x, r + 0.13, (z1 + z2) / 2)));
    for (let z = z1 + 0.2; z < z2; z += 0.42) chrome.push(flat(new THREE.BoxGeometry(1.12, 0.025, 0.03).translate(0, r + 0.12, z)));
  }
  if (k.rack && !van) dark.push(flat(new RoundedBoxGeometry(0.75, 0.24, 0.95, 2, 0.06).translate(0.08, r + 0.27, 0.9)));
  chrome.push(flat(new RoundedBoxGeometry(HW * 2 + 0.06, 0.13, 0.14, 2, 0.04).translate(0, 0.44, 2.37)), flat(new RoundedBoxGeometry(HW * 2 + 0.06, 0.13, 0.14, 2, 0.04).translate(0, 0.44, nose - 0.06)));
  dark.push(flat(new THREE.BoxGeometry(HW * 2 - 0.55, 0.2, 0.04).translate(0, 0.66, nose - 0.01)), flat(new THREE.BoxGeometry(HW * 2 - 0.1, 0.1, 4.2).translate(0, 0.27, 0.1)));
  for (const x of [-1, 1]) {
    red.push(flat(new THREE.BoxGeometry(0.17, van ? 0.42 : 0.2, 0.04).translate(x * (HW - 0.14), 0.72, 2.345)));
    lamp.push(flat(new THREE.CylinderGeometry(0.095, 0.095, 0.05, 14).rotateX(Math.PI / 2).translate(x * (HW - 0.2), 0.67, nose - 0.03)));
    dark.push(flat(new RoundedBoxGeometry(0.16, 0.11, 0.07, 1, 0.02).translate(x * (HW + 0.07), 1.0, z0 + 0.35)));
    for (const z of [-1.42, 1.36]) {
      dark.push(flat(new THREE.CylinderGeometry(0.33, 0.33, 0.21, 20).rotateZ(Math.PI / 2).translate(x * (HW - 0.12), 0.33, z)));
      chrome.push(flat(new THREE.CylinderGeometry(0.17, 0.19, 0.03, 14).rotateZ(Math.PI / 2).translate(x * (HW - 0.01), 0.33, z)));
    }
  }
  lamp.push(flat(new THREE.BoxGeometry(0.34, 0.15, 0.015).translate(0, 0.66, 2.352)));
  const join = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => { const f = flat(g); for (const n of Object.keys(f.attributes)) if (!['position', 'normal', 'uv'].includes(n)) f.deleteAttribute(n); return f; }))!;
  return { paint: join(paint), glass: join(glass), dark: join(dark), chrome: join(chrome), red: join(red), lamp: join(lamp) };
}

/** Boxier vehicles: buses, trucks, three-wheelers, hill jeeps, small vans. */
function boxy(kind: VehicleKind) {
  const out: Record<Part, THREE.BufferGeometry[]> = { paint: [], glass: [], dark: [], chrome: [], red: [], lamp: [], pale: [] }, L = SIZE[kind].s, W = SIZE[kind].d - 0.05;
  const box = (to: Part, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.05) => out[to].push((r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45)) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z));
  const wheel = (x: number, z: number, r: number) => { out.dark.push(new THREE.CylinderGeometry(r, r, 0.2, 18).rotateZ(Math.PI / 2).translate(x, r, z)); out.chrome.push(new THREE.CylinderGeometry(r * 0.5, r * 0.55, 0.03, 12).rotateZ(Math.PI / 2).translate(x + Math.sign(x) * 0.1, r, z)); };
  if (kind === 'bus') {
    box('paint', W * 2, 1.15, L * 2, 0, 0.98, 0, 0.12); box('pale', W * 2 - 0.02, 0.95, L * 2 - 0.05, 0, 2.02, 0, 0.1); box('paint', W * 2 - 0.05, 0.32, L * 2 - 0.1, 0, 2.62, 0, 0.14); box('chrome', W * 2 + 0.03, 0.05, L * 2 - 0.2, 0, 1.52, 0, 0);
    for (let i = 0; i < 7; i++) for (const x of [-1, 1]) box('glass', 0.03, 0.66, 1.02, x * (W - 0.005), 2.02, -L + 1.25 + i * 1.18, 0); box('glass', W * 2 - 0.3, 0.88, 0.04, 0, 1.98, -L, 0); box('glass', W * 2 - 0.5, 0.6, 0.04, 0, 2.05, L, 0);
    box('dark', W * 1.5, 0.3, 1.9, 0, 2.93, 0.5, 0.08); for (const x of [-1, 1]) { box('red', 0.2, 0.3, 0.05, x * (W - 0.18), 0.95, L, 0); box('lamp', 0.28, 0.2, 0.05, x * (W - 0.25), 0.85, -L, 0); wheel(x * (W - 0.1), -L + 1.7, 0.46); wheel(x * (W - 0.1), L - 1.8, 0.46); } box('dark', W * 2 + 0.05, 0.22, 0.12, 0, 0.5, L + 0.03); box('lamp', 0.9, 0.26, 0.03, 0, 2.62, -L + 0.03, 0);
  } else if (kind === 'truck') {
    box('paint', W * 1.9, 1.55, 1.9, 0, 1.5, -L + 1, 0.14); box('glass', W * 1.7, 0.7, 0.04, 0, 1.85, -L + 0.05, 0); for (const x of [-1, 1]) box('glass', 0.03, 0.55, 0.9, x * W * 0.955, 1.85, -L + 0.95, 0);
    box('pale', W * 2, 1.75, L * 2 - 2.2, 0, 1.95, 1.05, 0.03); for (let i = 0; i < 6; i++) for (const x of [-1, 1]) box('paint', 0.05, 1.75, 0.1, x * W, 1.95, -L + 2.5 + i * 0.92, 0); for (const y of [1.15, 1.95, 2.75]) { box('paint', W * 2 + 0.06, 0.12, L * 2 - 2.15, 0, y, 1.05, 0); } box('dark', W * 1.7, 0.3, L * 2 - 0.5, 0, 0.75, 0.2, 0);
    for (const x of [-1, 1]) { box('red', 0.2, 0.2, 0.05, x * (W - 0.2), 0.85, L - 0.1, 0); box('lamp', 0.24, 0.2, 0.05, x * (W - 0.28), 0.95, -L + 0.04, 0); wheel(x * (W - 0.14), -L + 1.1, 0.46); wheel(x * (W - 0.14), L - 1.3, 0.46); wheel(x * (W - 0.14), L - 2.35, 0.46); } box('chrome', W * 1.9, 0.18, 0.14, 0, 0.6, -L);
  } else if (kind === 'cng') { // green three-wheeler with a canvas roof
    box('paint', 1.26, 0.72, 1.55, 0, 0.72, 0.45, 0.14); box('paint', 0.92, 0.85, 0.3, 0, 0.78, -0.72, 0.12); box('dark', 1.3, 0.16, 2.05, 0, 1.7, 0.12, 0.08); box('dark', 1.24, 0.62, 0.08, 0, 1.36, 1.16, 0.03); box('glass', 0.98, 0.6, 0.03, 0, 1.38, -0.86, 0); box('dark', 1.05, 0.5, 0.35, 0, 0.98, 0.72, 0.1); box('glass', 0.62, 0.24, 0.03, 0, 1.42, 1.21, 0);
    for (const x of [-1, 1]) { for (const z of [-0.8, 0.2, 1.1]) box('paint', 0.05, 0.68, 0.05, x * 0.6, 1.36, z, 0); box('paint', 0.04, 0.5, 0.75, x * 0.62, 1.1, 0.72, 0); box('red', 0.14, 0.12, 0.04, x * 0.48, 0.72, 1.24, 0); wheel(x * 0.55, 0.78, 0.25); } wheel(0.02, -0.85, 0.25); box('lamp', 0.2, 0.18, 0.08, 0, 0.9, -0.9, 0.05); box('dark', 0.7, 0.2, 0.05, 0, 0.45, 1.22);
  } else if (kind === 'jeep') { // open hill jeep with a frame over the benches
    box('paint', W * 1.8, 0.62, 1.5, 0, 0.93, -L + 0.8, 0.08); box('paint', W * 2, 0.7, L * 2 - 1.7, 0, 0.9, 0.85, 0.06); box('dark', W * 1.8, 0.05, L * 2 - 1.9, 0, 1.24, 0.9, 0); box('glass', W * 1.7, 0.5, 0.04, 0, 1.5, -L + 1.55, 0); box('chrome', W * 1.75, 0.05, 0.05, 0, 1.77, -L + 1.55, 0);
    for (const x of [-1, 1]) { for (const z of [-0.75, 0.6, 2.1]) box('chrome', 0.05, 0.9, 0.05, x * W * 0.92, 1.65, z, 0); box('chrome', 0.05, 0.05, 2.95, x * W * 0.92, 2.1, 0.68, 0); box('red', 0.14, 0.16, 0.05, x * (W - 0.14), 0.85, L - 0.02, 0); box('lamp', 0.22, 0.22, 0.06, x * 0.5, 0.98, -L + 0.03, 0.05); wheel(x * (W - 0.05), -L + 0.85, 0.4); wheel(x * (W - 0.05), L - 0.95, 0.4); box('dark', 0.36, 0.2, 2.2, x * 0.55, 1.3, 1.0); } box('pale', W * 1.95, 0.06, 2.9, 0, 2.14, 0.7, 0.02); box('chrome', 1.6, 0.14, 0.1, 0, 0.55, -L - 0.02); wheel(0.05, L + 0.02, 0.34);
  } else { // kei
    box('paint', W * 2, 0.75, L * 2, 0, 0.72, 0, 0.1); box('paint', W * 1.9, 0.78, L * 2 - 0.45, 0, 1.4, 0.16, 0.14); box('glass', W * 1.72, 0.5, 0.04, 0, 1.42, -L + 0.37, 0); box('glass', W * 1.6, 0.44, 0.04, 0, 1.45, L - 0.06, 0); for (const x of [-1, 1]) { for (const z of [-0.75, 0.3, 1.15]) box('glass', 0.03, 0.46, 0.8, x * W * 0.953, 1.42, z, 0); box('red', 0.12, 0.34, 0.04, x * (W - 0.1), 0.95, L, 0); box('lamp', 0.2, 0.16, 0.05, x * (W - 0.2), 0.8, -L, 0.03); wheel(x * (W - 0.08), -L + 0.6, 0.27); wheel(x * (W - 0.08), L - 0.6, 0.27); } box('dark', W * 2 + 0.02, 0.16, L * 2 + 0.06, 0, 0.42, 0, 0.04);
  }
  const join = (l: THREE.BufferGeometry[]) => (l.length ? mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))! : null);
  return Object.fromEntries(Object.entries(out).map(([k, l]) => [k, join(l)])) as Record<Part, THREE.BufferGeometry | null>;
}
type Part = 'paint' | 'glass' | 'dark' | 'chrome' | 'red' | 'lamp' | 'pale';
const built = new Map<VehicleKind, Record<Part, THREE.BufferGeometry | null>>();
function vehicle(k: VehicleKind) { let g = built.get(k); if (!g) { const sh = SHAPES[k]; g = sh ? { ...build(sh), pale: k === 'taxi' ? new THREE.BoxGeometry(0.42, 0.15, 0.2).translate(0, 1.56, 0.35) : null } : boxy(k); built.set(k, g); } return g; }

export class Cars {
  readonly group = new THREE.Group();
  private meshes: THREE.Group[] = []; private mats: THREE.Material[] = [];
  private p = new THREE.Vector3(); private q = new THREE.Vector3();
  constructor(private track: Track, private traffic: Traffic) {
    const T = track.course.theme, night = !!T.sky.night, own = <M extends THREE.Material>(m: M) => { this.mats.push(m); return m; };
    const mats: Record<Exclude<Part, 'paint'>, THREE.Material> = {
      glass: own(new THREE.MeshStandardMaterial({ color: '#0b0d0f', roughness: 0.08, metalness: 0.2, envMapIntensity: 1.3 })), dark: own(new THREE.MeshStandardMaterial({ color: '#141312', roughness: 0.85 })),
      chrome: own(new THREE.MeshStandardMaterial({ color: '#a7a39c', roughness: 0.28, metalness: 0.95 })), red: own(new THREE.MeshStandardMaterial({ color: '#7a0f0a', roughness: 0.35, emissive: '#ff2410', emissiveIntensity: night ? 3.2 : 0.8 })),
      lamp: own(new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.3, emissive: '#ffe2b0', emissiveIntensity: night ? 6 : 0.9 })), pale: own(new THREE.MeshStandardMaterial({ color: '#e6e0d0', roughness: 0.55, emissive: '#ffe9b8', emissiveIntensity: night ? 0.35 : 0 })),
    };
    const paints = T.paints.map((c) => own(new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.4, metalness: 0.15, clearcoat: 0.7, clearcoatRoughness: 0.2, side: THREE.DoubleSide })));
    const beam = night ? own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; void main(){ float y=vU.y, x=(vU.x-.5)*2.; float a=smoothstep(0.,.12,y)*pow(1.-y,1.6)*exp(-x*x*(7.-5.*y)); gl_FragColor=vec4(vec3(1.,.86,.62)*a*.8,1.); }' })) : null;
    for (const c of traffic.cars) {
      const g = vehicle(c.kind), m = new THREE.Group();
      const add = (geo: THREE.BufferGeometry | null, mat: THREE.Material, cast = false) => { if (!geo) return; const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = cast; m.add(o); };
      add(g.paint, paints[c.color], true); add(g.glass, mats.glass); add(g.dark, mats.dark, true); add(g.chrome, mats.chrome); if (g.chrome) m.children[m.children.length - 1].userData.fine = true; add(g.red, mats.red); add(g.lamp, mats.lamp); add(g.pale, mats.pale, true);
      if (beam) { const o = new THREE.Mesh(beamPlane, beam); o.position.set(0, 0.03, -SIZE[c.kind].s); m.add(o); }
      this.meshes.push(m); this.group.add(m);
    }
  }
  dispose() { for (const m of this.mats) m.dispose(); }
  update(t: number, viewerS: number) {
    this.traffic.cars.forEach((c, i) => {
      const s = this.traffic.at(c, t), m = this.meshes[i];
      m.visible = s > viewerS - 40 && s < viewerS + 420 && s < this.track.end - 5 && s > -130;
      if (!m.visible) return;
      const near = s < viewerS + 120; if (m.userData.near !== near) { m.userData.near = near; for (const o of m.children) if (o.userData.fine) o.visible = near; }
      const dir = Math.sign(c.speed);
      this.track.point(s - 1.4, c.d, this.p); this.track.point(s + 1.4, c.d, this.q);
      m.position.copy(this.p).add(this.q).multiplyScalar(0.5);
      if (dir > 0) m.lookAt(m.position.x * 2 - this.q.x, m.position.y * 2 - this.q.y, m.position.z * 2 - this.q.z);
      else m.lookAt(this.q);
    });
  }
}
const beamPlane = new THREE.PlaneGeometry(7, 17).rotateX(-Math.PI / 2).translate(0, 0, -8.5);
