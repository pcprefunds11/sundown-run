import * as THREE from 'three';
import type { Track } from '../core/track';
import type { VehicleKind } from '../core/courses';
import type { Traffic } from '../game/traffic';
import { vehicles, type VehicleModel } from './assets';
import { lorryModel, rampModel, rampPlate } from './ramp';
import { footprint, patch, time } from './shared';
import type { Shade } from './shade';
import { LEAD_IN } from '../core/track';
import type { Parked } from '../core/street';

/** What each surface of a vehicle is made of, in the order used by the model files: colour, roughness, metal, clear coat, glow by day, glow by night. */
const STUFF: [string, number, number, number, number, number][] = [
  ['#ffffff', 0.42, 0.25, 1, 0, 0], ['#ffffff', 0.42, 0.2, 1, 0, 0], ['#17150f', 0.92, 0, 0, 0, 0], ['#5a4636', 0.85, 0, 0, 0, 0], ['#d5d3cd', 0.16, 1, 0, 0, 0], ['#141414', 0.72, 0, 0, 0, 0], ['#2c2d2f', 0.6, 0, 0, 0, 0], ['#0a0a0a', 0.8, 0, 0, 0, 0],
  ['#77756f', 0.3, 0.9, 0, 0, 0], ['#1b1a19', 0.9, 0, 0, 0, 0], ['#a9a7a1', 0.42, 0.75, 0, 0, 0], ['#c9c8c4', 0.28, 0.9, 0.3, 0, 0], ['#e9e6dc', 0.1, 0.1, 1, 0.25, 7], ['#8d8b84', 0.3, 0.2, 0, 0.1, 3], ['#a01410', 0.18, 0, 1, 0.35, 3.4], ['#d9690c', 0.2, 0, 1, 0.15, 0.7],
  ['#cfd8de', 0.04, 1, 0, 0, 0], ['#f0c23a', 0.5, 0, 0, 0.35, 3], ['#8a5a2e', 0.7, 0, 0.1, 0, 0], ['#4a2b17', 0.6, 0, 0.3, 0, 0], ['#8d8a6e', 0.95, 0, 0, 0, 0], ['#1f2523', 0.9, 0, 0, 0, 0], ['#8c3b2c', 0.9, 0, 0, 0, 0], ['#2f4f73', 0.9, 0, 0, 0, 0], ['#ece8dc', 0.5, 0, 0.6, 0, 0], ['#d79a1d', 0.45, 0.2, 0.6, 0, 0],
  ['#c6286a', 0.5, 0, 0.6, 0, 0], ['#1f6fb2', 0.5, 0, 0.6, 0, 0], ['#1f8a4c', 0.5, 0, 0.6, 0, 0], ['#1d1c1a', 0.8, 0.1, 0, 0, 0], ['#ffe2a0', 0.5, 0, 0, 0.3, 2.6],
];
/** Second colours: roofs and stripes. */
const SECOND = ['#e8e2d2', '#c92f22', '#1e4f8c', '#e0a51c', '#1f7a4a', '#d9d6cc'];

/** Some vehicles have one colour everywhere. */
/** The city's trolley buses. */
const TROLLEY: [string, string] = ['#b9382a', '#e9dfca'];
const ALWAYS: Partial<Record<VehicleKind, [string, string]>> = { cng: ['#17713f', '#e8e2d2'], tram: ['#b8461a', '#ead9b0'], taxi: ['#e6a817', '#20201f'], ramp: ['#b8342a', '#e8e2d2'] };

/** One material draws a whole vehicle: colour and finish come from a small table, corners are shaded, wheels turn. */
function coat(paint: string, second: string, night: boolean, many = false) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.12 }), a: THREE.Vector4[] = [], b: THREE.Vector4[] = [], c = new THREE.Color();
  STUFF.forEach(([hex, rough, metal, clear, day, dark], i) => { c.set(i === 0 ? paint : i === 1 ? second : hex); a.push(new THREE.Vector4(c.r, c.g, c.b, rough)); b.push(new THREE.Vector4(metal, clear, night ? dark : day, 0)); });
  return patch(m, many ? 'cars' : 'car', (s) => {
    s.uniforms.cA = { value: a }; s.uniforms.cB = { value: b }; s.uniforms.cT = many ? { value: 0 } : time;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 kind; uniform vec4 cA[${STUFF.length}], cB[${STUFF.length}]; uniform float cT; varying vec4 vA; varying vec4 vB; ${many ? 'attribute vec4 each; varying float vLit;' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        int ki=int(kind.x+.5); vA=cA[ki]; vB=cB[ki]; ${many ? 'if(ki==0) vA.rgb=each.rgb; vLit=each.a;' : ''} vB.w=kind.y; float wr=kind.w, wa=wr>0.?-cT*12./wr:0.; vec2 wc=vec2(wr,kind.z);
        if(wr>0.){ float c=cos(wa), n=sin(wa); objectNormal.yz=mat2(c,n,-n,c)*objectNormal.yz; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if(wr>0.){ float c=cos(wa), n=sin(wa); transformed.yz=mat2(c,n,-n,c)*(transformed.yz-wc)+wc; }`);
    if (many) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vLit;').replace('#include <lights_fragment_maps>', '{ float sun=mix(1.,vLit,smoothstep(62.,84.,length(vViewPosition))); reflectedLight.directDiffuse*=sun; reflectedLight.directSpecular*=sun; clearcoatSpecularDirect*=sun; }\n#include <lights_fragment_maps>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vA; varying vec4 vB;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'float shade=vB.w; vec4 diffuseColor=vec4(vA.rgb*mix(.7,1.,shade),1.);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vA.a;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vB.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vA.rgb*vB.z;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=vB.y;')
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse*=shade; float dirt=saturate(pow(dot(normal,normalize(vViewPosition))+shade,exp2(-16.*roughnessFactor-1.))-1.+shade); reflectedLight.indirectSpecular*=dirt; reflectedLight.directDiffuse*=mix(.75,1.,shade); clearcoatSpecularIndirect*=smoothstep(.15,.75,shade);`);
  });
}

/** Coarser copy for far away: points that share a small cell, a material and a direction become one. */
function thin(g: THREE.BufferGeometry, cell: number) {
  const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.kind, I = g.index!, map = new Map<string, number>(), to = new Uint32Array(P.count), pos: number[] = [], nor: number[] = [], kind: number[] = [], n: number[] = [];
  for (let i = 0; i < P.count; i++) {
    const wheel = K.getW(i), e = wheel ? cell * 0.8 : cell, k = `${Math.round(P.getX(i) / e)},${Math.round(P.getY(i) / e)},${Math.round(P.getZ(i) / e)},${K.getX(i)},${wheel ? K.getZ(i) : 0},${Math.round(N.getX(i) * 1.3)},${Math.round(N.getY(i) * 1.3)},${Math.round(N.getZ(i) * 1.3)}`;
    let j = map.get(k); if (j === undefined) { j = map.size; map.set(k, j); pos.push(0, 0, 0); nor.push(0, 0, 0); kind.push(K.getX(i), 0, K.getZ(i), wheel); n.push(0); }
    to[i] = j; pos[j * 3] += P.getX(i); pos[j * 3 + 1] += P.getY(i); pos[j * 3 + 2] += P.getZ(i); nor[j * 3] += N.getX(i); nor[j * 3 + 1] += N.getY(i); nor[j * 3 + 2] += N.getZ(i); kind[j * 4 + 1] += K.getY(i); n[j]++;
  }
  n.forEach((c, j) => { for (let k = 0; k < 3; k++) pos[j * 3 + k] /= c; kind[j * 4 + 1] /= c; const l = Math.hypot(nor[j * 3], nor[j * 3 + 1], nor[j * 3 + 2]) || 1; for (let k = 0; k < 3; k++) nor[j * 3 + k] /= l; });
  const idx: number[] = [], seen = new Set<string>(); for (let i = 0; i < I.count; i += 3) { const a = to[I.getX(i)], b = to[I.getX(i + 1)], c = to[I.getX(i + 2)]; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); idx.push(a, b, c); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 4)); o.setIndex(idx); return o;
}
const far = new Map<VehicleKind, THREE.BufferGeometry>();
const last = new Map<VehicleKind, THREE.BufferGeometry>();
const farthest = (k: VehicleKind) => { let g = last.get(k); if (!g) last.set(k, (g = thin(vehicles[k].body, k === 'bus' || k === 'truck' ? 0.24 : 0.17))); return g; };
const tiny = new Map<VehicleKind, THREE.BufferGeometry>();
/** A car as a shape and a colour, for the far end of a long street. */
const speck = (k: VehicleKind) => { let g = tiny.get(k); if (!g) tiny.set(k, (g = thin(vehicles[k].body, 0.42))); return g; };
const farther = (k: VehicleKind) => { let g = far.get(k); if (!g) far.set(k, (g = thin(vehicles[k].body, k === 'bus' || k === 'truck' ? 0.11 : 0.075))); return g; };

/** Number plates: made-up registrations, drawn once per map. */
function plateSheet(style: 'pale' | 'yellow' | 'green', seed: number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d')!; let h = seed * 9301 + 49297; const r = (n: number) => { h = (h * 9301 + 49297) % 233280; return Math.floor((h / 233280) * n); };
  for (let i = 0; i < 8; i++) {
    const u = (i % 2) * 256, v = Math.floor(i / 2) * 128; x.fillStyle = style === 'yellow' ? '#e9c437' : style === 'green' ? '#1d6b45' : '#e9e7df'; x.fillRect(u, v, 256, 128); x.strokeStyle = style === 'green' ? '#e9e7df' : '#2a2c30'; x.lineWidth = 5; x.strokeRect(u + 7, v + 7, 242, 114);
    x.fillStyle = style === 'green' ? '#f2f0e6' : '#1d2230'; x.font = '700 62px "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; const L = 'ABCDEFGHJKLMNPRSTUVXYZ'; x.fillText(`${L[r(22)]}${L[r(22)]}${r(10)} ${r(10)}${r(10)}${r(10)}`, u + 128, v + 68, 220);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const smooth = () => new THREE.MeshPhysicalMaterial({ color: '#0d1214', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.5, specularIntensity: 1, ior: 1.75, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true });

/** Hundreds of cars at the kerb, drawn by kind: whole ones beside you, simpler ones down the street. */
export class ParkedCars {
  readonly group = new THREE.Group(); private own: { dispose(): void }[] = []; private was = -1e9;
  private kinds: { list: { s: number; m: THREE.Matrix4; paint: number[] }[]; near: THREE.InstancedMesh; mid: THREE.InstancedMesh; far: THREE.InstancedMesh; speck: THREE.InstancedMesh; glass: THREE.InstancedMesh; mark: THREE.InstancedMesh }[] = [];
  constructor(track: Track, cars: readonly (Parked & { /** round from the way of the street */ turn?: number })[], shade: Shade | null, private fine = true) {
    const T = track.course.theme, keep = <M extends { dispose(): void }>(m: M) => { this.own.push(m); return m; }, mat = keep(coat('#ffffff', SECOND[0], !!T.sky.night, true)), taxi = keep(coat('#ffffff', '#20201f', !!T.sky.night, true)), glass = keep(smooth()), p = new THREE.Vector3(), q = new THREE.Vector3(), c = new THREE.Color(), o = new THREE.Object3D();
    const px = shade?.map.image as { data: Uint8Array; width: number; height: number } | undefined, lit = (s: number, d: number) => { if (!shade || !px) return 1; if (Math.abs(d) > shade.wide) return 0.35; const x = Math.floor((d / (2 * shade.wide) + 0.5) * px.width), y = Math.floor(((s + LEAD_IN) / shade.long) * px.height); return px.data[y * px.width + x] / 255; };
    for (const kind of new Set(cars.map((x) => x.kind))) {
      const v = vehicles[kind], mine = cars.filter((x) => x.kind === kind), n = mine.length, list = mine.map((x) => {
        track.point(x.s - 1.4, x.d, p); track.point(x.s + 1.4, x.d, q); o.position.copy(p).add(q).multiplyScalar(0.5); const to = x.dir > 0 ? o.position.clone().multiplyScalar(2).sub(q) : q; o.lookAt(to); if (x.turn) o.rotateY(x.turn); o.updateMatrix(); const f = ALWAYS[kind]; c.set(f ? f[0] : T.paints[x.color % T.paints.length]); return { s: x.s, m: o.matrix.clone(), paint: [c.r, c.g, c.b, lit(x.s, x.d)] };
      });
      const some = (g0: THREE.BufferGeometry, m: THREE.Material, tint: boolean) => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g0.attributes)) g.setAttribute(k, a); g.setIndex(g0.index); if (tint) g.setAttribute('each', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); const x = new THREE.InstancedMesh(g, m, n); x.count = 0; x.frustumCulled = false; this.group.add(x); keep(x); return x; };
      const paint = kind === 'taxi' ? taxi : mat, near = some(v.body, paint, true), mid = some(farther(kind), paint, true), far_ = some(farthest(kind), paint, true), dot = some(speck(kind), paint, true), gl = some(v.glass, glass, false), [L, W] = v.size, f = footprint(W * 2 + 1.1, L * 2 + 1.1, [W - 0.3, L - 0.35], [], 0.5, 0.8), mark = some(f.geometry.clone().translate(0, 0.014, v.mid), keep(f.material as THREE.Material), false);
      near.castShadow = near.receiveShadow = mid.castShadow = mid.receiveShadow = true; far_.castShadow = far_.receiveShadow = true; gl.renderOrder = 2; mark.renderOrder = 1; this.kinds.push({ list, near, mid, far: far_, speck: dot, glass: gl, mark });
    }
  }
  update(s: number) {
    if (Math.abs(s - this.was) < 3) return; this.was = s;
    for (const k of this.kinds) {
      let a = 0, b = 0, c = 0, e = 0, g = 0; const put = (o: THREE.InstancedMesh, i: number, x: { m: THREE.Matrix4; paint: number[] }) => { o.setMatrixAt(i, x.m); (o.geometry.attributes.each as THREE.InstancedBufferAttribute | undefined)?.array.set(x.paint, i * 4); };
      for (const x of k.list) { const d = x.s - s; if (d < -9 || d > 430) continue; if (d < 13 && this.fine) put(k.near, a++, x); else if (d < (this.fine ? 38 : 7)) put(k.mid, b++, x); else if (d < (this.fine ? 105 : 42)) put(k.far, c++, x); else put(k.speck, e++, x); if (d < 150) { put(k.glass, g, x); put(k.mark, g++, x); } }
      for (const [o, n] of [[k.near, a], [k.mid, b], [k.far, c], [k.speck, e], [k.glass, g], [k.mark, g]] as const) { o.count = n; o.visible = n > 0; o.instanceMatrix.needsUpdate = true; const each = o.geometry.attributes.each; if (each) each.needsUpdate = true; }
    }
  }
  dispose() { for (const m of this.own) m.dispose(); }
}

export class Cars {
  readonly group = new THREE.Group();
  private meshes: THREE.Group[] = []; private own: { dispose(): void }[] = [];
  private p = new THREE.Vector3(); private q = new THREE.Vector3();
  constructor(private track: Track, private traffic: Traffic) {
    vehicles.ramp ??= rampModel(); vehicles.lorry ??= lorryModel(); const T = track.course.theme, night = !!T.sky.night, keep = <M extends { dispose(): void }>(m: M) => { this.own.push(m); return m; };
    const paints = T.paints.map((c, i) => keep(coat(c, SECOND[i % SECOND.length], night)));
    const always = new Map<VehicleKind, THREE.Material>(), coatOf = (k: VehicleKind, color: number) => { const f = k === 'bus' && T.street ? TROLLEY : ALWAYS[k]; if (!f) return paints[color % paints.length]; let m = always.get(k); if (!m) always.set(k, (m = keep(coat(f[0], f[1], night)))); return m; };
    const glass = keep(smooth()), deck = traffic.cars.some((c) => c.kind === 'ramp') ? rampPlate() : null; if (deck) for (const x of [deck.plate, deck.steel, deck.arrows, deck.paint, deck.map]) keep(x);
    const sheet = keep(plateSheet(T.plates ?? 'pale', track.course.seed)), plate = keep(new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.45, emissive: '#ffffff', emissiveMap: sheet, emissiveIntensity: night ? 0.35 : 0 }));
    const beam = night ? keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vU; void main(){ float y=vU.y, x=(vU.x-.5)*2.; float a=smoothstep(0.,.12,y)*pow(1.-y,1.6)*exp(-x*x*(7.-5.*y)); gl_FragColor=vec4(vec3(1.,.86,.62)*a*.8,1.); }' })) : null;
    const shades = new Map<VehicleKind, THREE.Mesh>();
    traffic.cars.forEach((c, n) => {
      const v = vehicles[c.kind], m = new THREE.Group(), mat = coatOf(c.kind, c.color);
      for (const g of [v.body, farther(c.kind)]) {
        const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; m.add(o);
      }
      m.children[0].visible = false;
      m.add(new THREE.Mesh(v.glass, glass)); m.children[2].renderOrder = 2;
      const plates = plateGeometry(v, n); m.add(new THREE.Mesh(keep(plates), plate));
      let s = shades.get(c.kind); if (!s) { const [L, W] = v.size; s = footprint(W * 2 + 1.1, L * 2 + 1.1, [W - 0.3, L - 0.35], v.wheels.flatMap((z) => [[-W + 0.2, z], [W - 0.2, z]] as [number, number][]), 0.5, 0.8); keep(s.geometry); keep(s.material as THREE.Material); shades.set(c.kind, s); }
      const f = new THREE.Mesh(s.geometry, s.material); f.position.set(0, 0.012, v.mid); f.renderOrder = 1; m.add(f);
      if (beam) { const o = new THREE.Mesh(beamPlane, beam); o.position.set(0, 0.03, -v.size[0]); m.add(o); }
      if (deck && c.kind === 'ramp') for (const [g, x] of [[deck.plate, deck.steel], [deck.arrows, deck.paint]] as const) { const o = new THREE.Mesh(g, x); o.castShadow = o.receiveShadow = true; m.add(o); }
      this.meshes.push(m); this.group.add(m);
    });
  }
  dispose() { for (const m of this.own) m.dispose(); }
  update(t: number, viewerS: number) {
    this.traffic.cars.forEach((c, i) => {
      const s = this.traffic.at(c, t), m = this.meshes[i];
      m.visible = s > viewerS - 40 && s < viewerS + 420 && s < this.track.end - 5 && s > -130;
      if (!m.visible) return;
      const near = Math.abs(s - viewerS) < (this.track.course.theme.street ? 34 : 60); m.children[0].visible = near; m.children[1].visible = !near; m.children[3].visible = Math.abs(s - viewerS) < 110;
      const dir = Math.sign(c.speed);
      this.track.point(s - 1.4, c.d, this.p); this.track.point(s + 1.4, c.d, this.q);
      m.position.copy(this.p).add(this.q).multiplyScalar(0.5);
      if (dir > 0) m.lookAt(m.position.x * 2 - this.q.x, m.position.y * 2 - this.q.y, m.position.z * 2 - this.q.z);
      else m.lookAt(this.q);
    });
  }
}
function plateGeometry(v: VehicleModel, n: number) {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], k = n % 8, u = (k % 2) / 2, w = 1 - (Math.floor(k / 2) + 1) / 4;
  for (const [x, y, z, W, H, s] of v.plates) {
    const a = [x - (W / 2) * s, y - H / 2, z], b = [x + (W / 2) * s, y - H / 2, z], c = [x + (W / 2) * s, y + H / 2, z], d = [x - (W / 2) * s, y + H / 2, z];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(u, w, u + 0.5, w, u + 0.5, w + 0.25, u, w, u + 0.5, w + 0.25, u, w + 0.25); for (let i = 0; i < 6; i++) nor.push(0, 0, s);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
const beamPlane = new THREE.PlaneGeometry(7, 17).rotateX(-Math.PI / 2).translate(0, 0, -8.5);
