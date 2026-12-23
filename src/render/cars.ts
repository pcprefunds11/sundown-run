import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Track } from '../core/track';
import type { Traffic } from '../game/traffic';

interface Shape { roofFrom: number; roofTo: number; screen: number; tail: number; roof: number; bed?: boolean; rack?: boolean }
// z runs from nose (-) to tail (+), metres.
const KINDS: Shape[] = [
  { roofFrom: -0.35, roofTo: 2.0, screen: 0.72, tail: 0.28, roof: 1.45, rack: true }, // estate
  { roofFrom: -0.35, roofTo: 0.72, screen: 0.62, tail: 0.1, roof: 1.62, bed: true }, // pickup
  { roofFrom: -1.2, roofTo: 2.05, screen: 0.6, tail: 0.14, roof: 1.92, rack: true }, // van
];
const COLOURS = ['#6d5a48', '#8f2f22', '#3d5a63', '#b9ae98', '#2c3034', '#7b7f45'];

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

export class Cars {
  readonly group = new THREE.Group();
  private meshes: THREE.Group[] = [];
  private p = new THREE.Vector3(); private q = new THREE.Vector3();
  constructor(private track: Track, private traffic: Traffic) {
    const geos = KINDS.map(build);
    const glass = new THREE.MeshStandardMaterial({ color: '#0b0d0f', roughness: 0.08, metalness: 0.2, envMapIntensity: 1.3 });
    const dark = new THREE.MeshStandardMaterial({ color: '#141312', roughness: 0.85 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#a7a39c', roughness: 0.28, metalness: 0.95 });
    const red = new THREE.MeshStandardMaterial({ color: '#7a0f0a', roughness: 0.35, emissive: '#ff2410', emissiveIntensity: 0.8 });
    const lamp = new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.3, emissive: '#ffe2b0', emissiveIntensity: 0.9 });
    const paints = COLOURS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, metalness: 0.15, clearcoat: 0.6, clearcoatRoughness: 0.22, side: THREE.DoubleSide }));
    for (const c of traffic.cars) {
      const g = geos[c.kind], m = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast = false) => { const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = cast; m.add(o); };
      add(g.paint, paints[c.color], true); add(g.glass, glass); add(g.dark, dark, true); add(g.chrome, chrome); add(g.red, red); add(g.lamp, lamp);
      this.meshes.push(m); this.group.add(m);
    }
  }
  update(t: number, viewerS: number) {
    this.traffic.cars.forEach((c, i) => {
      const s = this.traffic.at(c, t), m = this.meshes[i];
      m.visible = s > viewerS - 40 && s < viewerS + 700 && s < this.track.end - 5 && s > -130;
      if (!m.visible) return;
      const dir = Math.sign(c.speed);
      this.track.point(s - 1.4, c.d, this.p); this.track.point(s + 1.4, c.d, this.q);
      m.position.copy(this.p).add(this.q).multiplyScalar(0.5);
      if (dir > 0) m.lookAt(m.position.x * 2 - this.q.x, m.position.y * 2 - this.q.y, m.position.z * 2 - this.q.z);
      else m.lookAt(this.q);
    });
  }
}
