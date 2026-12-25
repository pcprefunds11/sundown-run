import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2, noise2, noise3, ridge2, rng, smoothstep } from '../core/math';
import { texture } from './assets';
import type { Land } from './land';
import { LIGHT, patch, time } from './shared';

const V = THREE.Vector3;
const std = (c: string, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal });
const flat = (g: THREE.BufferGeometry) => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) o.deleteAttribute(k); return o; };
const tint = (g: THREE.BufferGeometry, c: string | THREE.Color, k = 1) => { const o = flat(g), n = o.attributes.position.count, x = new THREE.Color(c).multiplyScalar(k), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([x.r, x.g, x.b], i * 3); o.setAttribute('color', new THREE.BufferAttribute(a, 3)); return o; };
/** A straight beam between two points. */
function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, d = w) {
  const l = a.distanceTo(b), m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), b.clone().sub(a).normalize()), new V(1, 1, 1)); return new THREE.BoxGeometry(w, l, d).applyMatrix4(m);
}

/** A mountain or island of its own: `sharp` runs from round domes (0) to crags (1). Bare where steep, green or snowy where not. */
function massif(w: number, h: number, seed: number, o: { sharp?: number; stretch?: number; bare: string; green: string; snow?: number; steep?: number; flank?: number }) {
  const sharp = o.sharp ?? 0.4, N = sharp > 0.9 ? 144 : 84, R = sharp > 0.9 ? 52 : 32, pos: number[] = [], idx: number[] = [], steep = o.steep ?? 2.4;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= N; j++) {
    const a = (j / N) * Math.PI * 2, v = i / R, cx = Math.cos(a), cz = Math.sin(a), wob = 1 + (fbm2(cx * (0.7 + sharp) + seed * 7.3, cz * (0.7 + sharp) + seed, 3) - 0.5) * Math.min(0.75, 0.12 + sharp * 1.6), rr = v * w * wob * (1 + (o.flank ?? 0.35) * v * v);
    const x = cx * rr * (o.stretch ?? 1), z = cz * rr, dome = Math.pow(Math.max(0, 1 - Math.pow(v, steep)), 0.62), peak = Math.pow(1 - v, 1.05), rid = ridge2(x * 1.7 / w + seed * 3, z * 1.7 / w + seed, 6), y = h * (dome * (1 - sharp) * (0.95 + 0.10 * noise2(x * 5 / w + seed, z * 5 / w)) + peak * sharp * (0.66 + 0.5 * rid) + sharp * (ridge2(x * 5.5 / w + seed, z * 5.5 / w, 5) - 0.4) * 0.16 * Math.min(1, v * 5) * (1 - v)) * (0.94 + 0.12 * noise2(x * 9 / w + seed, z * 9 / w)) - v * v * h * 0.03 - (i === R ? 30 : 0);
    pos.push(x, y - 3, z); if (i < R && j < N) { const k = i * (N + 1) + j; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal, p = g.attributes.position, col: number[] = [], bare = new THREE.Color(o.bare), green = new THREE.Color(o.green), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = noise2(x * 24 / w + seed, z * 24 / w), s = n.getY(i); c.copy(bare).multiplyScalar(0.62 + 0.75 * noise3(x * 13 / w, y * 5 / h, z * 13 / w)).lerp(green, smoothstep(0.50, 0.76, s + (k - 0.5) * 0.34) * smoothstep(0.98, 0.7, y / h)); col.push(c.r, c.g, c.b); }
  const up: number[] = []; for (let i = 0; i < p.count; i++) up.push(o.snow === undefined ? -9 : (p.getY(i) / h - o.snow) * 3.2);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('snow', new THREE.Float32BufferAttribute(up, 1)); return g;
}

/** Rock, meadow and snow of a far mountain, sharper than its corners allow. */
function mountain() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'mountain', (s) => {
    Object.assign(s.uniforms, { rockT: { value: texture('rock') }, rockN: { value: texture('rock-n') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float snow; varying float vS; varying vec3 vP, vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=snow; vP=position; vM=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS; varying vec3 vP, vM; uniform sampler2D rockT, rockN; vec3 gT;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 am=abs(normalize(vM)); vec2 mS=am.x>am.z?vP.zy:vP.xy; float ra=dot(texture2D(rockT,mS/210.).rgb,vec3(.33)), rb=dot(texture2D(rockT,mS.yx/620.+.3).rgb,vec3(.33)), rc=dot(texture2D(rockT,vP.xz/330.).rgb,vec3(.33));
        vec2 kn=(texture2D(rockN,mS/210.).xy*2.-1.)*1.1+(texture2D(rockN,mS.yx/620.+.3).yx*2.-1.)*1.3; gT=am.x>am.z?vec3(0.,kn.y,kn.x):vec3(kn.x,kn.y,0.);
        diffuseColor.rgb*=clamp(ra*rb*9.5,.35,1.9); float tilt=normalize(vM).y+gT.y*.34; float white=smoothstep(-.12,.16,vS+(rc-.33)*2.2+(tilt-.62)*2.4)*step(-5.,vS); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.86,.94)*(.86+rb*.4),white); gT*=1.-white*.55;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(gT,0.)).xyz*.62);');
  });
}

/** Things you remember about a place. */
export function buildLandmarks(land: Land, noise: THREE.Texture) {
  const group = new THREE.Group(), T = land.theme, t = land.track, L = t.length, ex = t.x[t.n - 1], ez = t.z[t.n - 1], X = T.extras ?? [], solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), stone = mountain();
  /** Compass places: metres past the end (north) and to the right. The road always runs north on the whole. */
  const north = (a: number, b: number) => [ex + b, ez - a] as const;
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0, shadow = false) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = shadow; o.receiveShadow = shadow; group.add(o); return o; };
  const beside = (s: number, d: number) => { const p = t.point(s, d, { x: 0, y: 0, z: 0 }); return new V(p.x, land.height(p.x, p.z), p.z); };

  if (X.includes('bridge')) { // red suspension bridge, its towers standing out of the fog
    const red = std('#a8321c', 0.7), L2 = 1900, [cx, cz] = north(640, 330), g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = 0.5; g.scale.setScalar(0.95); group.add(g); const add = (b: THREE.BufferGeometry, x: number, y: number, z = 0) => { const o = new THREE.Mesh(b, red); o.position.set(x, y, z); g.add(o); };
    add(new THREE.BoxGeometry(L2 * 1.3, 6, 18), 0, 78); for (const x of [-420, 420]) { for (const z of [-11, 11]) { add(new THREE.BoxGeometry(13, 170, 9), x, 85, z); add(new THREE.BoxGeometry(10, 110, 7), x, 215, z); } for (const y of [112, 158, 200, 236, 264]) add(new THREE.BoxGeometry(9, 13, 24), x, y); }
    const cable: number[] = []; for (const z of [-11, 11]) { const y = (x: number) => { const u = Math.abs(x); return u <= 420 ? 90 + (178 * u * u) / (420 * 420) : Math.max(82, 268 - ((u - 420) / 420) * 188); }; for (let x = -840; x < 840; x += 14) for (const k of [0, 1.2, 2.4]) cable.push(x, y(x) + k, z, x + 14, y(x + 14) + k, z); for (let x = -826; x < 840; x += 14) cable.push(x, y(x), z, x, 78, z); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3)); g.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#8f3020' })));
  }
  if (X.includes('sugarloaf')) {
    const parts: [number, number, THREE.BufferGeometry][] = [
      [1020, -190, massif(150, 390, 3, { sharp: .02, bare: '#7d7065', green: '#4f5f36', steep: 2.5, flank: .3 })], [830, 40, massif(235, 208, 5, { sharp: .12, bare: '#75695d', green: '#3d5a2a', steep: 2.2, stretch: 1.25 })], [900, -560, massif(150, 74, 8, { sharp: .2, bare: '#7a6c5e', green: '#41602c' })],
      [3300, -900, massif(900, 420, 11, { sharp: .5, bare: '#6d7468', green: '#4c6b46', stretch: 1.8 })], [3700, 700, massif(1000, 520, 12, { sharp: .55, bare: '#6d7468', green: '#4c6b46', stretch: 1.9 })], [3100, 2300, massif(900, 460, 14, { sharp: .5, bare: '#6d7468', green: '#4c6b46', stretch: 1.6 })], [3500, -2700, massif(1000, 380, 15, { sharp: .5, bare: '#6d7468', green: '#4c6b46', stretch: 1.7 })], [1500, 700, massif(260, 150, 16, { sharp: .3, bare: '#7a6c5e', green: '#41602c', stretch: 1.4 })],
    ]; for (const [a, b, g] of parts) { const [x, z] = north(a, b); put(g, stone, x, 0, z); }
    const boats: THREE.BufferGeometry[] = [], r = rng(6); for (let i = 0; i < 60; i++) { const [x, z] = north(330 + r() * 420, -620 + r() * 800); boats.push(tint(new THREE.BoxGeometry(2 + r() * 3, 1.6, 7 + r() * 6).rotateY(r() * 3).translate(x, 0.7, z), '#f4f2ec')); } group.add(new THREE.Mesh(mergeGeometries(boats)!, solid));
  }
  if (X.includes('windmill')) { const white = std('#f6f2ea'), wood = std('#6a4c30'), roof = std('#8a6a48'), r = rng(4); for (let i = 0; i < 3; i++) { const s = 240 + i * (L / 3.2), d = 30 + r() * 8, p = beside(s, d), g = new THREE.Group(); g.position.set(p.x, p.y - 0.8, p.z); g.rotation.y = -t.frame(s).heading - 0.9; const add = (b: THREE.BufferGeometry, m: THREE.Material, py: number, pz = 0, rz = 0) => { const o = new THREE.Mesh(b, m); o.position.set(0, py, pz); o.rotation.z = rz; o.castShadow = true; g.add(o); }; add(new THREE.CylinderGeometry(2.1, 2.6, 7, 20), white, 3.5); add(new THREE.ConeGeometry(2.5, 2.2, 20), roof, 8.1); for (let k = 0; k < 6; k++) { add(new THREE.BoxGeometry(0.09, 8.6, 0.09), wood, 7, 2.9, (k * Math.PI) / 6); } add(new THREE.CircleGeometry(3.4, 12), new THREE.MeshStandardMaterial({ color: '#efe8da', side: THREE.DoubleSide, transparent: true, opacity: 0.55 }), 7, 2.95); group.add(g); } }
  if (X.includes('village')) { // islands across the caldera
    for (const [a, b, w, hh, s] of [[2300, -900, 700, 230, 4], [3400, 500, 1100, 380, 6], [2900, -2600, 900, 260, 9], [1500, -1500, 330, 90, 12]] as const) { const [x, z] = north(a, b); put(massif(w, hh, s, { sharp: .45, bare: '#8a7768', green: '#7d7458', stretch: 1.9 }), stone, x, 0, z, 0.3); }
  }
  if (X.includes('peaks')) for (const [a, b, w, hh, q, sn] of [[2500, -420, 1250, 1720, 3, .40], [3300, 900, 1500, 1500, 5, .34], [2900, -2300, 1300, 1280, 8, .42], [4300, -1500, 1900, 1600, 9, .30], [4200, 2600, 1700, 1500, 12, .34], [1300, -3400, 1500, 1300, 14, .4], [2100, 2700, 1200, 1150, 21, .42]] as const) { const [x, z] = north(a, b); put(massif(w, hh, q, { sharp: 1, bare: '#5f5c62', green: '#56752f', snow: sn, stretch: 1.15 }), stone, x, 0, z, q); }
  if (X.includes('fjord')) for (const [a, b, w, hh, q] of [[2500, -1300, 1000, 330, 4], [3400, 300, 1300, 420, 6], [1900, -2900, 1100, 380, 9], [3600, -2300, 1300, 430, 12], [600, -2600, 900, 300, 15]] as const) { const [x, z] = north(a, b); put(massif(w, hh, q, { sharp: .35, bare: '#3a3834', green: '#55582e', snow: .82, stretch: 1.7, steep: 3 }), stone, x, 0, z, 0.4); }
  if (X.includes('port')) { // ships, container cranes and quays in the bay
    const r = rng(9), hull = ['#2c3a4a', '#8a2f24', '#24503f'], boxes = ['#b5452c', '#2d5d8f', '#c8a02a', '#3f7a52', '#8a8a86', '#c96a2a'], parts: THREE.BufferGeometry[] = [], P = T.plain!.ahead;
    const place = (g: THREE.BufferGeometry, m: THREE.Matrix4) => parts.push(g.applyMatrix4(m)), at = (a: number, b: number, ry: number) => { const [x, z] = north(P + a, b); return new THREE.Matrix4().makeRotationY(ry).setPosition(x, 0, z); }, bx = (w: number, y1: number, d: number, x: number, y: number, z: number, c: string) => tint(new THREE.BoxGeometry(w, y1, d).translate(x, y, z), c, 0.8 + r() * 0.4);
    const quay = (a: number, b: number, len: number, ry: number) => { const m = at(a, b, ry); place(bx(len, 9, 90, 0, -1, 0, '#8f8a80'), m); for (let i = 0; i < len / 3.4; i++) place(bx(12, 2.6 * (1 + Math.floor(r() * 5)), 2.6 * 3, -len / 2 + 14 + r() * (len - 28), 7, -30 + Math.floor(r() * 6) * 11, boxes[Math.floor(r() * 6)]), m);
      for (let i = 0; i < Math.round(len / 62); i++) { const x = -len / 2 + 34 + i * 60, c = i % 3 === 1 ? '#3d6d92' : '#b8432a', p = (a1: number, b1: number, c1: number) => new V(x + a1, b1, c1), S = (u: THREE.Vector3, v: THREE.Vector3, w: number) => place(tint(beam(u, v, w), c), m); for (const q of [-10, 10]) { for (const z of [-44, -20]) S(p(q, 3, z), p(q, 58, z), 2.1); S(p(q, 58, -20), p(q, 58, -44), 2); S(p(q, 26, -20), p(q, 26, -44), 1.6); S(p(q * .45, 60, 8), p(q * .45, i % 2 ? 60 : 98, i % 2 ? -106 : -86), 2.2); S(p(0, 84, -36), p(q * .45, i % 2 ? 61 : 97, i % 2 ? -98 : -80), .8); S(p(0, 84, -36), p(q * .45, 61, 6), .8); S(p(q, 58, -40), p(0, 86, -36), 1.8); } S(p(-10, 58, -44), p(10, 58, -44), 2); S(p(-10, 58, -20), p(10, 58, -20), 2); place(bx(8, 5, 10, x, 62, -8, '#e4e0d6'), m); } };
    quay(560, 430, 620, 0.12); quay(330, 40, 260, -0.2); quay(900, -160, 380, 0.05);
    const ship = (a: number, b: number, ry: number, k: number, c: string) => { const m = at(a, b, ry); m.scale(new V(k, k, k)); place(bx(118, 13, 19, 0, 4, 0, c), m); place(tint(new THREE.ConeGeometry(9.5, 26, 4, 1).rotateZ(-Math.PI / 2).rotateX(Math.PI / 4).scale(1, 0.7, 1).translate(71, 4, 0), c), m); place(bx(13, 20, 16, -47, 20, 0, '#e8e4da'), m); place(bx(5, 9, 5, -50, 33, 0, '#c8542a'), m); for (let i = 0; i < 9; i++) place(bx(9, 2.6 * (1 + Math.floor(r() * 4)), 16, -32 + i * 10, 13, 0, boxes[Math.floor(r() * 6)]), m); };
    ship(470, 380, 0.1, 1.2, hull[0]); ship(250, -330, 0.9, 1, hull[1]); ship(620, -620, 2.4, 1.1, hull[2]); ship(980, 40, 0.3, 1.3, hull[1]); ship(1500, -900, 1.9, 1.2, hull[0]); ship(1300, 700, 2.9, 1.2, hull[2]);
    for (let i = 0; i < 46; i++) { const [x, z] = north(P + 40 + r() * 700, -900 + r() * 1300); parts.push(tint(new THREE.BoxGeometry(3, 2, 11 + r() * 5).rotateY(r() * 3).translate(x, 0.8, z), ['#5a4030', '#2f5d7a', '#7a3a2a'][i % 3])); }
    group.add(new THREE.Mesh(mergeGeometries(parts)!, solid));
    for (const [a, b, w, hh, s] of [[2900, -700, 1500, 60, 4], [3600, 900, 1700, 90, 8]] as const) { const [x, z] = north(P + a, b); put(massif(w, hh, s, { sharp: .3, bare: '#7c8272', green: '#566a48', stretch: 2 }), stone, x, 0, z); }
  }
  if (X.includes('tower')) group.add(tokyoTower(north));
  if (X.includes('lighthouse')) for (const m of T.mounds ?? []) if (m.kind === 'dome') lighthouse(group, beside(m.s, m.d));
  if (X.includes('waterfall')) for (const f of [0.10, 0.30, 0.52, 0.74, 0.93]) waterfall(group, land, L * f, noise);
  if (X.includes('kasbah')) for (const m of T.mounds ?? []) if (m.kind === 'dome') kasbah(group, land, m.s, m.d, m.r);
  if (X.includes('fogsea')) group.add(fogSea(land, noise));
  return group;
}

/** Orange lattice tower with its lamps on, high over the city. */
function tokyoTower(north: (a: number, b: number) => readonly [number, number]) {
  const [x, z] = north(900, 190), g = new THREE.Group(), H = 470, hot: THREE.BufferGeometry[] = [], half = (v: number) => 62 * Math.pow(1 - v, 1.75) * 0.94 + 3.6 * (1 - v * 0.55), N = 26, lvl = (i: number) => H * 0.86 * (1 - Math.pow(1 - i / N, 1.35)), c0 = '#ff7a1e', c1 = '#ffc27a';
  for (let i = 0; i < N; i++) {
    const y0 = lvl(i), y1 = lvl(i + 1), a = half(y0 / H), b = half(y1 / H), w = 5.2 * (1 - (i / N) * 0.78), P = (k: number, r: number, y: number) => new V([1, 1, -1, -1][k & 3] * r, y, [1, -1, -1, 1][k & 3] * r), col = Math.floor(i / 4) % 2 ? c1 : c0;
    for (let k = 0; k < 4; k++) { hot.push(tint(beam(P(k, a, y0), P(k, b, y1), w), col, 1.1)); if (i > 3) hot.push(tint(beam(P(k, a, y0), P(k + 1, a, y0), w * 0.55), col), tint(beam(P(k, a, y0), P(k + 1, b, y1), w * 0.42), col, 0.9), tint(beam(P(k + 1, a, y0), P(k, b, y1), w * 0.42), col, 0.9)); }
  }
  for (let k = 0; k < 4; k++) { const q = (r: number, y: number, s: number) => new V([1, 1, -1, -1][k] * (k % 2 ? s : r), y, [1, -1, -1, 1][k] * (k % 2 ? r : s)); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI, b = ((i + 1) / 9) * Math.PI, f = (u: number) => q(half(0.09), 12 + Math.sin(u) * 34, Math.cos(u) * 40 * (k > 1 ? -1 : 1)); hot.push(tint(beam(f(a), f(b), 3), c0)); } }
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.1, 1.35, 0.95) }), tower = new THREE.Mesh(mergeGeometries(hot)!, m); g.add(tower);
  const deck = (y: number, w: number, hh: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, w), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.7, 2.1) })); o.position.y = y; g.add(o); const e = new THREE.Mesh(new THREE.BoxGeometry(w * 1.06, hh * 0.25, w * 1.06), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.08, 0.05) })); e.position.y = y + hh * 0.55; g.add(e); };
  deck(H * 0.43, 34, 13); deck(H * 0.70, 15, 9); const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 2.2, H * 0.17, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.1, 0.5) })); mast.position.y = H * 0.935; g.add(mast);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: new THREE.Color(1.2, 0.38, 0.16), transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); glow.scale.set(620, 900, 1); glow.position.y = H * 0.3; g.add(glow);
  g.position.set(x, 40, z); g.rotation.y = 0.55; return g;
}
let dot: THREE.CanvasTexture | null = null;
export function softDot() { if (dot) return dot; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (let i = 0; i <= 10; i++) r.addColorStop(i / 10, `rgba(255,255,255,${(Math.exp(-((i / 10) ** 2) * 4.5) * (1 - i / 10)).toFixed(3)})`); g.fillStyle = r; g.fillRect(0, 0, 64, 64); dot = new THREE.CanvasTexture(c); return dot; }

/** White tower, red lantern room, keeper's shed and a white fence. */
function lighthouse(group: THREE.Group, at: THREE.Vector3) {
  const parts: THREE.BufferGeometry[] = [], cyl = (r1: number, r0: number, h: number, y: number, c: string, n = 28) => parts.push(tint(new THREE.CylinderGeometry(r1, r0, h, n).translate(0, y + h / 2, 0), c)), W = '#f3f1ea', R = '#b3231a';
  cyl(3.5, 3.9, 1.1, -0.6, '#b9b2a6'); cyl(2.05, 3.05, 13.4, 0.4, W); cyl(2.55, 2.1, 0.5, 13.7, W); cyl(2.95, 2.95, 0.22, 14.2, R); cyl(1.75, 1.75, 0.9, 14.4, R); cyl(2.05, 2.05, 0.2, 17.2, R); cyl(0.12, 2.0, 1.7, 17.4, R); cyl(0.16, 0.16, 0.8, 19, R, 10); parts.push(tint(new THREE.SphereGeometry(0.32, 12, 8).translate(0, 19.2, 0), R));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, b = ((i + 1) / 10) * Math.PI * 2, P = (q: number, r: number, y: number) => new V(Math.cos(q) * r, y, Math.sin(q) * r); parts.push(tint(beam(P(a, 1.72, 15.3), P(a, 1.72, 17.25), 0.1), R), tint(beam(P(a, 2.85, 14.4), P(a, 2.85, 15.4), 0.07), R)); for (const y of [14.9, 15.4]) parts.push(tint(beam(P(a, 2.85, y), P(b, 2.85, y), 0.06), R)); }
  for (const [y, a] of [[3.6, 0.4], [7.4, 0.4], [10.8, 0.4], [5.4, 2.6]]) { const r = 3.05 - (y / 13.4) * 1.0; parts.push(tint(new THREE.BoxGeometry(0.62, 1.0, 0.16).translate(0, y, r + 0.02).rotateY(a + 2.6), '#23262b')); }
  parts.push(tint(new THREE.BoxGeometry(5, 2.7, 4).translate(5.4, 1.1, 1), W), tint(new THREE.BoxGeometry(5.6, 0.25, 2.7).rotateX(0.62).translate(5.4, 3.1, 2.1), R), tint(new THREE.BoxGeometry(5.6, 0.25, 2.7).rotateX(-0.62).translate(5.4, 3.1, -0.1), R));
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; parts.push(tint(new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(Math.cos(a) * 9.6, 0.1, Math.sin(a) * 9.6), W)); const b = ((i + 1) / 26) * Math.PI * 2; for (const y of [0.25, 0.58]) parts.push(tint(beam(new V(Math.cos(a) * 9.6, y, Math.sin(a) * 9.6), new V(Math.cos(b) * 9.6, y, Math.sin(b) * 9.6), 0.07), W)); }
  const g = new THREE.Group(); g.position.copy(at); g.position.y -= 0.4; g.scale.setScalar(1.25); const m = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })); m.castShadow = m.receiveShadow = true; g.add(m);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 1.9, 20), new THREE.MeshStandardMaterial({ color: '#2a3138', roughness: 0.08, metalness: 0.3, emissive: '#ffdf9a', emissiveIntensity: 0.5 })); glass.position.y = 16.25; g.add(glass); group.add(g);
}

/** White water falling over the rock face, with spray at its foot. */
function waterfall(group: THREE.Group, land: Land, s0: number, noise: THREE.Texture) {
  // The face is where the ground climbs most steeply.
  const t = land.track, p = new V(), hs: number[] = []; for (let e = 22; e < 64; e += 1) hs.push(land.heightAt(s0, e + 5.2)); let best = 0, k = 10; for (let i = 0; i < hs.length - 8; i++) if (hs[i + 8] - hs[i] > best) { best = hs[i + 8] - hs[i]; k = i; }
  const e0 = 22 + k + 5.2, y1 = hs[Math.min(hs.length - 1, k + 10)] + 0.6, y0 = hs[Math.max(0, k - 2)], H = y1 - y0; if (H < 12) return;
  const f = t.frame(s0), W = 5.4, R = 26, C = 10, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= R; i++) for (let j = 0; j <= C; j++) { const v = i / R, u = j / C - 0.5, w = W * (0.72 + v * 0.85), y = y1 - v * H, d = e0 + 9.4 - 11.5 * Math.pow(Math.min(1, v * 1.15), 0.55) - 1.2 - Math.sin(u * 3.1 + v * 5) * 0.4; t.point(s0 + u * w, d, p); p.y = y; pos.push(p.x, p.y, p.z); uv.push(u + 0.5, v * H); if (i < R && j < C) { const q = i * (C + 1) + j; idx.push(q, q + 1, q + C + 1, q + 1, q + C + 2, q + C + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = patch(new THREE.MeshStandardMaterial({ color: '#eef4f8', roughness: 0.5, transparent: true, side: THREE.DoubleSide, depthWrite: false }), 'falls', (q) => { q.uniforms.cT = time; q.uniforms.nz = { value: noise }; q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=uv;');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vF; uniform float cT; uniform sampler2D nz;').replace('#include <color_fragment>', `#include <color_fragment>\n{ float a=texture2D(nz,vec2(vF.x*.62,vF.y*.012-cT*.30)).r, b=texture2D(nz,vec2(vF.x*1.7+.4,vF.y*.03-cT*.55)).g, c=texture2D(nz,vec2(vF.x*.3,vF.y*.006-cT*.12)).b; float e=smoothstep(0.,.22,vF.x+(a-.5)*.2)*smoothstep(1.,.78,vF.x+(b-.5)*.2); diffuseColor.a=e*clamp(.30+(a*.8+b*.6+c*.4-.62)*2.1,0.,1.); diffuseColor.rgb*=.78+.5*b;
      diffuseColor.a*=smoothstep(.14,.40,abs(dot(normalize(vNormal),normalize(vViewPosition)))); /* a sheet of water has no edge to show */ }`); });
  const o = new THREE.Mesh(g, m); o.renderOrder = 3; group.add(o);
  t.point(s0, e0 - 3.4, p); for (let i = 0; i < 5; i++) { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#e6eef4', transparent: true, opacity: 0.34, depthWrite: false })); q.position.set(p.x + Math.sin(f.heading) * (i - 2) * 1.8, y0 + 1.6 + (i % 2), p.z - Math.cos(f.heading) * (i - 2) * 1.8); q.scale.set(9, 6.5, 1); group.add(q); }
}

/** Mud-brick town climbing a hill, with a fort on top. */
function kasbah(group: THREE.Group, land: Land, s0: number, d0: number, R: number) {
  const r = rng(Math.round(s0) + 17), t = land.track, parts: THREE.BufferGeometry[] = [], c0 = t.point(s0, d0, { x: 0, y: 0, z: 0 }), C = ['#b88a64', '#a67854', '#c79c74', '#9c6e4c', '#d0a882'], q = { s: 0, d: 0, over: 0 }, put = (x: number, z: number, w: number, d: number, h: number, yaw: number, c: string, taper = 0.05) => {
    const y = Math.min(land.height(x, z), land.height(x + w * 0.4, z), land.height(x - w * 0.4, z), land.height(x, z + d * 0.4), land.height(x, z - d * 0.4)) - 1.5, H = h + 1.5, M = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), g = new THREE.BoxGeometry(w, H, d).translate(0, H / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 - taper * (p.getY(i) / H); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); parts.push(tint(g, c, 0.84 + r() * 0.3).applyMatrix4(M));
    parts.push(tint(new THREE.BoxGeometry(w * 0.9, 0.05, d * 0.9).translate(0, H + 0.01, 0), '#6d452a').applyMatrix4(M)); // sunken roof in shade
    for (let i = 0; i < Math.floor(w * h / 9); i++) { const f = Math.floor(r() * 4), along = (r() - 0.5) * 0.76, up = 2.4 + r() * (h - 2.2), ww = 0.5 + r() * 0.35, k = 1 - taper * (up / H); const o = new THREE.BoxGeometry(ww, 0.9 + r() * 0.5, 0.12); if (f < 2) o.translate(along * w * k, up, (f ? 1 : -1) * (d / 2) * k); else o.rotateY(Math.PI / 2).translate((f === 2 ? 1 : -1) * (w / 2) * k, up, along * d * k); parts.push(tint(o, '#2c1a10').applyMatrix4(M)); }
  };
  for (let i = 0; i < 260; i++) { const a = r() * Math.PI * 2, k = Math.sqrt(r()) * 0.86, x = c0.x + Math.cos(a) * R * k, z = c0.z + Math.sin(a) * R * k; t.nearest(x, z, q); if (Math.abs(q.d) < 22) continue; const w = 6 + r() * 7; put(x, z, w, 5.5 + r() * 6, 3.6 + r() * 4.6 + (1 - k) * 3, Math.round(r() * 3) * 0.4 + a, C[Math.floor(r() * 5)]); }
  const yaw = 0.4; put(c0.x, c0.z, 15, 13, 9.5, yaw, '#ae805a', 0.08); put(c0.x + 3, c0.z - 2, 7.5, 7.5, 16, yaw, '#bb8c64', 0.1); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const x = a * 8, z = b * 7; put(c0.x + Math.cos(yaw) * x + Math.sin(yaw) * z, c0.z - Math.sin(yaw) * x + Math.cos(yaw) * z, 4.2, 4.2, 13, yaw, '#b3845c', 0.14); }
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }), 'mud', (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; float mh(vec3 p){ p=fract(p*.3183+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float mn(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(mh(i),mh(i+vec3(1,0,0)),f.x),mix(mh(i+vec3(0,1,0)),mh(i+vec3(1,1,0)),f.x),f.y),mix(mix(mh(i+vec3(0,0,1)),mh(i+vec3(1,0,1)),f.x),mix(mh(i+vec3(0,1,1)),mh(i+vec3(1,1,1)),f.x),f.y),f.z); }').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=.70+.32*mn(vW*vec3(.5,1.6,.5))+.28*mn(vW*2.3);'); });
  const o = new THREE.Mesh(mergeGeometries(parts)!, m); o.castShadow = o.receiveShadow = true; group.add(o);
}

/** The top of the fog lying over the low town, like a slow white sea. */
function fogSea(land: Land, noise: THREE.Texture) {
  const t = land.track, top = land.theme.haze.mist?.top ?? 40, N = 170, g = new THREE.PlaneGeometry(4200, 4200, N, N).rotateX(-Math.PI / 2), p = g.attributes.position, cx = t.x[t.n - 1], cz = t.z[t.n - 1] - 700, over: number[] = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) + cx, z = p.getZ(i) + cz, puff = 1 - Math.abs(noise2(x * 0.0062, z * 0.0062) * 2 - 1), small = 1 - Math.abs(noise2(x * 0.017 + 4, z * 0.017) * 2 - 1), wide = noise2(x * 0.0016 + 7, z * 0.0016), y = top - 30 + puff * 34 * (0.4 + wide) + small * 13 + wide * 24; p.setXYZ(i, x, y, z); over.push(smoothstep(-14, 16, y - land.height(x, z)) * smoothstep(2050, 1350, Math.hypot(x - cx, z - cz))); }
  g.computeVertexNormals(); g.setAttribute('over', new THREE.Float32BufferAttribute(over, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { nz: { value: noise }, cT: time, SUN: LIGHT.SUN, low: { value: new V(...land.theme.sky.low) } },
    vertexShader: 'attribute float over; varying vec3 vW, vN; varying float vO; uniform float cT; void main(){ vec3 q=position; q.y+=sin(q.x*.012+cT*.16)*3.+sin(q.z*.017-cT*.12)*3.; vW=q; vN=normal; vO=over; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }',
    fragmentShader: `uniform sampler2D nz; uniform float cT; uniform vec3 low, SUN; varying vec3 vW, vN; varying float vO;
      void main(){ vec2 q=vW.xz*.0021+vec2(cT*.0022,cT*.0010); float a=texture2D(nz,q).b, b=texture2D(nz,q*3.3+.3).g, c=texture2D(nz,q*9.1-cT*.004).r, n=a*.42+b*.34+c*.24, d=length(vW-cameraPosition);
        vec3 N=normalize(vN+vec3(b-.5,0.,c-.5)*1.1); float l=clamp(dot(N,SUN)*.75+.35,0.,1.); vec3 col=mix(low*.80,vec3(1.,.985,.955),l*.55+n*.62); col=mix(col,low*1.04,1.-exp(-d*.00028));
        float al=smoothstep(.10,.62,vO*(.62+n*.8))*smoothstep(10.,150.,d)*smoothstep(2.,30.,abs(cameraPosition.y-vW.y)); gl_FragColor=vec4(col,al*.97); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; return o;
}
