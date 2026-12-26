import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TreeKind } from '../core/courses';
import { clamp01, lerp, noise2, noise3, rng, smoothstep } from '../core/math';
import { ROAD_HALF, type Track } from '../core/track';
import { image, texture } from './assets';
import type { Land } from './land';
import { patch, time } from './shared';

/** Leaves and grass: lit through from behind, swaying in the wind. */
function backlit(m: THREE.MeshLambertMaterial, key: string, sway: string, through: number) {
  return patch(m, key, (s) => {
    s.uniforms.time = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time; varying vec3 vW2; varying float vTip;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz; vTip = 0.;
        ${sway}
        vW2 = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 AMB; varying vec3 vW2; varying float vTip;')
      // Face every leaf to the sun so shadows still apply, then shape the light ourselves.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nvec3 facing = normal; normal = normalize((viewMatrix * vec4(SUN,0.)).xyz);')
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 view = normalize(vW2 - cameraPosition);
        float t = pow(max(dot(view, SUN), 0.), 3.);
        float side = abs(dot(facing, normal));
        outgoingLight = reflectedLight.directDiffuse * (.20 + .34*side + t*${through.toFixed(2)}) + diffuseColor.rgb * AMB * (.55 + .45*vTip);
        #include <opaque_fragment>`);
  });
}

function tuft(blades: number, seed: number) {
  const r = rng(seed), pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.283, out = 0.02 + r() * 0.3, h = 0.35 + r() * 0.65, lean = 0.12 + r() * 0.5, w = 0.008 + r() * 0.009;
    const cx = Math.cos(a), cz = Math.sin(a), px = -cz * w, pz = cx * w, base = pos.length / 3, tone = 0.72 + r() * 0.5;
    for (const [t, k] of [[0, 1], [0.55, 0.8]]) for (const side of [-1, 1]) {
      const o = out + lean * t * t * h;
      pos.push(cx * o + px * side * k, h * t, cz * o + pz * side * k); const c = tone * (0.42 + t * 0.6); col.push(c, c * 0.97, c * 0.9);
    }
    pos.push(cx * (out + lean * h), h * (1 - lean * 0.25), cz * (out + lean * h)); col.push(tone * 1.2, tone * 1.12, tone);
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Splits instances into stretches of road so only the visible ones are drawn. */
class Scatter {
  private cells = new Map<string, { m: THREE.Matrix4; c: THREE.Color }[]>();
  constructor(private span: number) {}
  add(s: number, kind: number, m: THREE.Matrix4, c: THREE.Color) {
    const k = `${Math.floor(s / this.span)}|${kind}`;
    if (!this.cells.has(k)) this.cells.set(k, []);
    this.cells.get(k)!.push({ m, c });
  }
  build(geos: THREE.BufferGeometry[], mat: THREE.Material, shadow: boolean, group: THREE.Group, depth?: THREE.Material, reach: (kind: number) => number = () => 0, far?: (THREE.BufferGeometry | null)[]) {
    for (const [k, list] of this.cells) {
      const kind = +k.split('|')[1], mesh = new THREE.InstancedMesh(geos[kind], mat, list.length); mesh.userData.reach = reach(kind); if (far?.[kind]) mesh.userData.lod = [geos[kind], far[kind]]; // metres beyond which it is too small to notice
      list.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c); });
      mesh.computeBoundingSphere(); mesh.castShadow = shadow; mesh.receiveShadow = true;
      if (depth) mesh.customDepthMaterial = depth;
      group.add(mesh);
    }
  }
}

/** Pulls a colour towards grey: strong evening light exaggerates tints. */
const mute = (c: THREE.Color, k: number) => { const l = c.r * 0.3 + c.g * 0.6 + c.b * 0.1; return c.setRGB(lerp(c.r, l, k), lerp(c.g, l, k), lerp(c.b, l, k)); };
const place = (x: number, y: number, z: number, yaw: number, sx: number, sy = sx, tilt = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, tilt * 0.6)), new THREE.Vector3(sx, sy, sx));

/** The same clump with fewer, wider blades, for further away. */
function thin(blades: number, seed: number) {
  const r = rng(seed), pos: number[] = [], col: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.283, out = 0.05 + r() * 0.26, h = 0.62 + r() * 0.42, lean = 0.1 + r() * 0.4, w = 0.034, cx = Math.cos(a), cz = Math.sin(a), tone = 0.72 + r() * 0.5;
    pos.push(cx * out + cz * w, 0, cz * out - cx * w, cx * out - cz * w, 0, cz * out + cx * w, cx * (out + lean * h), h, cz * (out + lean * h)); col.push(tone * 0.5, tone * 0.48, tone * 0.44, tone * 0.5, tone * 0.48, tone * 0.44, tone * 1.2, tone * 1.12, tone);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}

export function buildGrass(land: Land, count: number) {
  const group = new THREE.Group(), track = land.track, G = land.theme.grass; group.name = 'grass'; if (!G) return group;
  const r = rng(5), sc = new Scatter(32), p = { x: 0, y: 0, z: 0 }, geos = [tuft(19, 1), tuft(23, 2), tuft(17, 3)], low = [thin(9, 1), thin(10, 2), thin(9, 3)], c = new THREE.Color();
  const span = track.end + 60, A = new THREE.Color(G.a), B = new THREE.Color(G.b), D = new THREE.Color(G.c), town = !!land.theme.road.kerb;
  for (let i = 0; i < count * G.amount; i++) {
    const s = -60 + r() * span, side = r() < 0.5 ? -1 : 1, d = side * (ROAD_HALF + (town ? 4.4 : 0.7) + Math.pow(r(), 1.8) * (town ? 12 : 32));
    track.point(s, d, p);
    const patchy = noise2(p.x * 0.16, p.z * 0.16);
    if (patchy < G.bare + (Math.abs(d) < 5.7 ? 0.08 : 0)) continue;
    const y = land.heightAt(s, d); if (y < 2) continue;
    const near = smoothstep(ROAD_HALF + 0.5, ROAD_HALF + 3.2, Math.abs(d)), size = (0.40 + r() * 0.55) * (0.6 + 0.56 * near) * (0.62 + patchy * 0.8) * G.height;
    const green = smoothstep(0.5, 0.78, noise2(p.x * 0.03 + 9, p.z * 0.03));
    c.copy(A).lerp(B, r() * 0.8).lerp(D, Math.max(green * 0.85 * r(), r() < 0.12 ? 0.7 : 0)).multiplyScalar(0.62 + r() * 0.45); mute(c, 0.3);
    sc.add(s, i % 3, place(p.x, y - 0.05, p.z, r() * 6.283, size * 1.45, size), c.clone());
  }
  const mat = backlit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'grass', /* glsl */ `
    vTip = clamp(position.y, 0., 1.);
    float g = sin(time*2.1 + root.x*.35 + root.z*.22) + .5*sin(time*5.3 + root.x*1.7);
    transformed.xz += vec2(.085,.055) * g * vTip * vTip;`, 1.05);
  sc.build(geos, mat, false, group);
  for (const o of group.children as THREE.InstancedMesh[]) { const i = geos.indexOf(o.geometry as (typeof geos)[0]); o.userData.lod = [geos[i], low[i]]; }
  return group;
}

// ---- Leaves. Photographs of branches (see assets/CREDITS.md) stamped into fine, irregular sprays. ----
type LeafKind = 'blossom' | 'oak' | 'ash' | 'aspen' | 'pine' | 'palm' | 'banana' | 'bamboo';
const leafTex = new Map<string, THREE.CanvasTexture>();
function grey(c: HTMLCanvasElement, keep: number) {
  // Take most of the photo's own colour out so that each map can tint it.
  const g = c.getContext('2d')!, im = g.getImageData(0, 0, c.width, c.height), d = im.data; let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sum += d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1; n++; }
  const k = 178 / (sum / Math.max(1, n));
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1) * k; for (let j = 0; j < 3; j++) d[i + j] = Math.min(255, l * (1 - keep) + d[i + j] * k * keep); }
  g.putImageData(im, 0, 0);
}
function sheet(size: number) { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; }
function done(c: HTMLCanvasElement, key: string) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; leafTex.set(key, t); return t; }

function leafSheet(kind: LeafKind) {
  const had = leafTex.get(kind); if (had) return had;
  const N = 512, [c, g] = sheet(N), r = rng(kind.length * 7 + 3);
  if (kind === 'blossom') { // clouds of small five-petalled flowers with gaps where the sky shows through
    for (let i = 0; i < 620; i++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * 236 * (0.72 + 0.28 * Math.sin(a * 5 + 1)), x = 256 + Math.cos(a) * q, y = 256 + Math.sin(a) * q, z = 7 + r() * 8, k = 0.74 + r() * 0.26, t = r() * 6.283; if (noise2(x * 0.021, y * 0.021) < 0.34) continue;
      g.fillStyle = `rgb(${255 * k},${(226 + r() * 26) * k},${(236 + r() * 16) * k})`; for (let j = 0; j < 5; j++) { const b = t + j * 1.2566; g.beginPath(); g.ellipse(x + Math.cos(b) * z * 0.62, y + Math.sin(b) * z * 0.62, z * 0.62, z * 0.44, b, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(214,84,132,.75)'; g.beginPath(); g.arc(x, y, z * 0.22, 0, 7); g.fill();
    }
    return done(c, kind);
  }
  if (kind === 'palm' || kind === 'banana' || kind === 'bamboo') {
    // Drawn leaves. The stem runs up the middle, tip at the top.
    if (kind === 'banana') {
      g.fillStyle = '#b8b8b0'; g.beginPath(); g.moveTo(256, 512); g.bezierCurveTo(60, 420, 90, 90, 256, 0); g.bezierCurveTo(422, 90, 452, 420, 256, 512); g.fill();
      g.lineWidth = 3; for (let i = 0; i < 60; i++) { const y = 20 + i * 8.1; g.strokeStyle = `rgba(${i % 2 ? '70,74,60' : '235,235,220'},.35)`; g.beginPath(); g.moveTo(256, y + 26); g.lineTo(60, y - 20); g.moveTo(256, y + 26); g.lineTo(452, y - 20); g.stroke(); }
      g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 9; i++) { const y = 60 + r() * 380, q = r() < 0.5 ? -1 : 1; g.beginPath(); g.moveTo(256 + q * 60, y + 14); g.lineTo(256 + q * 230, y - 40); g.lineTo(256 + q * 230, y - 24 + r() * 14); g.fill(); } g.globalCompositeOperation = 'source-over';
      g.strokeStyle = '#e8e8d4'; g.lineWidth = 9; g.beginPath(); g.moveTo(256, 512); g.lineTo(256, 10); g.stroke();
    } else if (kind === 'palm') {
      for (let i = 0; i < 66; i++) { const t = i / 66, y = 505 - t * 490, l = 236 * Math.sin(Math.min(1, t * 1.5 + 0.22) * Math.PI * 0.62) * (1 - t * 0.35); for (const q of [-1, 1]) { const k = 120 + r() * 110; g.strokeStyle = `rgb(${k},${k},${k * 0.92})`; g.lineWidth = 4.8 - t * 1.4; g.beginPath(); g.moveTo(256, y); g.quadraticCurveTo(256 + q * l * 0.55, y - l * 0.42, 256 + q * l, y - l * (0.52 + r() * 0.16)); g.stroke(); } }
      g.strokeStyle = '#d9d6b8'; g.lineWidth = 7; g.beginPath(); g.moveTo(256, 512); g.lineTo(256, 20); g.stroke();
    } else for (let i = 0; i < 60; i++) { const x = 256 + (r() - 0.5) * 330, y = 256 + (r() - 0.5) * 380, k = 120 + r() * 120; g.save(); g.translate(x, y); g.rotate((r() - 0.5) * 2.4 + Math.PI); g.fillStyle = `rgb(${k},${k},${k * 0.9})`; g.beginPath(); g.moveTo(0, -58); g.quadraticCurveTo(12, 0, 0, 62); g.quadraticCurveTo(-12, 0, 0, -58); g.fill(); g.restore(); }
  } else {
    const im = image(`leaf-${kind}`), n = kind === 'pine' ? 9 : 17;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r() * 0.5, q = i < 3 ? 0 : 60 + r() * 70, s = (kind === 'pine' ? 270 : 215) * (0.75 + r() * 0.5);
      g.save(); g.translate(256 + Math.cos(a) * q, 256 + Math.sin(a) * q); g.rotate(a + Math.PI / 2 + (r() - 0.5) * 0.7); g.globalAlpha = 1; g.drawImage(im, -s / 2, -s * 0.72, s, s); g.restore();
    }
    // Shade the middle a little so sprays read as round.
    g.globalCompositeOperation = 'source-atop'; const sh = g.createRadialGradient(256, 256, 20, 256, 256, 256); sh.addColorStop(0, 'rgba(0,0,0,.42)'); sh.addColorStop(0.65, 'rgba(0,0,0,.08)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'source-over';
  }
  grey(c, kind === 'aspen' ? 0.35 : 0.3);
  return done(c, kind);
}

interface Model { wood: THREE.BufferGeometry | null; /** trunk and main limbs only, for trees further off */ far?: THREE.BufferGeometry; leaf: THREE.BufferGeometry; tex: LeafKind }

function card(w: number, h: number, m: THREE.Matrix4, shade: (p: THREE.Vector3) => number, fold = 0) {
  const g = new THREE.PlaneGeometry(w, h, fold ? 2 : 1, fold ? 4 : 1), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), col: number[] = [];
  if (fold) for (let i = 0; i < p.count; i++) { const t = p.getY(i) / h + 0.5; p.setXYZ(i, p.getX(i), p.getY(i) - fold * 0.35 * t * t * h, -fold * h * t * t * 0.55 - Math.abs(p.getX(i)) * 0.45); }
  g.applyMatrix4(m);
  for (let i = 0; i < p.count; i++) { const k = shade(v.fromBufferAttribute(p, i)); col.push(k, k, k); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g.toNonIndexed();
}
const merge = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!;
/** A long palm leaf: it rises from the crown, bends over and hangs, its two halves folded down like a roof. */
function frond(at: THREE.Vector3, yaw: number, up: number, sag: number, L: number, W: number, shade: number) {
  const n = 7, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], cy = Math.cos(yaw), sy = Math.sin(yaw); let x = 0.05, y = 0, a = up;
  for (let i = 0; i <= n; i++) {
    const t = i / n, fold = 0.5 + 0.75 * t; for (const q of [-1, 0, 1]) { const out = x + Math.sin(a) * Math.abs(q) * W * 0.5 * Math.sin(fold), hi = y - Math.cos(a) * Math.abs(q) * W * 0.5 * Math.sin(fold), side = q * W * 0.5 * Math.cos(fold); pos.push(at.x + cy * out - sy * side, at.y + hi, at.z + sy * out + cy * side); uv.push(0.5 + q * 0.5, t); const k = shade * (0.62 + 0.45 * t); col.push(k, k, k); }
    if (i < n) { const b = i * 3; idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3, b + 1, b + 2, b + 4, b + 2, b + 5, b + 4); } x += (Math.cos(a) * L) / n; y += (Math.sin(a) * L) / n; a -= (sag / n) * (0.55 + 0.95 * t);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const o = g.toNonIndexed(), N = o.attributes.normal; void N; return o;
}
/** Tapered limb through some points. */
function limb(pts: THREE.Vector3[], r0: number, r1: number, sides = 6, steps = 6) {
  const cv = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(cv, steps, r0, sides), p = g.attributes.position, uv = g.attributes.uv, c = new THREE.Vector3(), len = cv.getLength();
  for (let i = 0; i < p.count; i++) { const t = uv.getX(i), k = lerp(1, r1 / r0, t); cv.getPointAt(clamp01(t), c); p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k); uv.setXY(i, uv.getY(i) * Math.max(1, Math.round(r0 * 9)), t * len * 0.55); }
  return g.toNonIndexed();
}

function treeModel(kind: TreeKind, seed: number, tall = false): Model {
  const r = rng(seed * 131 + kind.length), wood: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [], leaf: THREE.BufferGeometry[] = [], V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const turn = (e: THREE.Euler, at: THREE.Vector3) => new THREE.Matrix4().makeRotationFromEuler(e).setPosition(at);
  if (kind === 'palm') {
    const H = tall ? 8.6 + r() * 3.4 : 5.6 + r() * 2.6, bend = tall ? 0.1 + r() * 0.5 : 0.5 + r() * 1.1, top = V(bend, H, 0), n = tall ? 40 : 30; wood.push(limb([V(0, -0.3, 0), V(bend * 0.12, H * 0.33, 0), V(bend * 0.45, H * 0.7, 0), top], tall ? 0.23 : 0.17, tall ? 0.15 : 0.09, 8, 9));
    if (tall) { for (let i = 0; i < n; i++) { const t = i / n; leaf.push(frond(top, i * 2.4 + r() * 0.4, 1.3 - t * 1.55, 1.35 + r() * 0.5 + t * 0.35, 2.75 + r() * 0.75, 1.15, 1.05 - 0.45 * t)); } for (let i = 0; i < 9; i++) leaf.push(frond(V(top.x, top.y - 0.12, top.z), i * 0.7 + r() * 0.4, -0.75, 0.75, 1.5 + r() * 0.5, 0.8, 0.36)); return { wood: merge(wood), leaf: merge(leaf), tex: 'palm' }; }
    for (let i = 0; i < n; i++) { const a = i * 2.4 + r() * 0.4, up = 1.25 - (i / n) * (tall ? 2.1 : 1.75), L = (tall ? 2.7 : 2.5) + r() * 0.8; const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - up)).multiply(new THREE.Matrix4().makeTranslation(0, L / 2, 0)); leaf.push(card(1.05, L, new THREE.Matrix4().makeTranslation(top.x, top.y, top.z).multiply(m), (p) => 0.55 + 0.5 * clamp01((p.y - top.y + 1.2) / 2.2), 1)); }
    return { wood: merge(wood), leaf: merge(leaf), tex: 'palm' };
  }
  if (kind === 'banana') {
    wood.push(limb([V(0, -0.2, 0), V(0.05, 0.9, 0), V(0.08, 1.7, 0)], 0.13, 0.07, 7, 3));
    for (let i = 0; i < 9; i++) { const a = i * 2.4 + r() * 0.5, up = 1.15 - (i / 9) * 1.1, L = 1.7 + r() * 0.6; const m = new THREE.Matrix4().makeTranslation(0.08, 1.45 + i * 0.035, 0).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - up)).multiply(new THREE.Matrix4().makeTranslation(0, L / 2, 0)); leaf.push(card(0.66, L, m, (p) => 0.5 + 0.35 * clamp01(p.y / 2.6), 0.9)); }
    return { wood: merge(wood), leaf: merge(leaf), tex: 'banana' };
  }
  if (kind === 'bamboo') {
    for (let i = 0; i < 13; i++) {
      const a = r() * 6.283, q = 0.15 + r() * 0.55, H = 4.6 + r() * 3.2, out = 0.5 + r() * 1.9, at = (t: number) => V(Math.cos(a) * (q + out * t * t), H * t * (1 - 0.13 * t * t), Math.sin(a) * (q + out * t * t));
      wood.push(limb([at(0), at(0.35), at(0.7), at(1)], 0.035, 0.012, 5, 6));
      for (let k = 0; k < 9; k++) { const t = 0.38 + (k / 9) * 0.62, c = at(t), z = 0.75 + r() * 0.5; for (let j = 0; j < 2; j++) leaf.push(card(z, z, turn(new THREE.Euler(r() * 0.8 - 0.4, r() * 6, r() - 0.5), V(c.x + (r() - 0.5) * 0.6, c.y - 0.15, c.z + (r() - 0.5) * 0.6)), (p) => 0.5 + 0.55 * clamp01(p.y / 6.5))); }
    }
    return { wood: merge(wood), leaf: merge(leaf), tex: 'bamboo' };
  }
  if (kind === 'pine') {
    const H = 6.5 + r() * 2; wood.push(limb([V(0, -0.3, 0), V(0.03, H * 0.5, 0), V(0, H * 0.98, 0)], 0.15, 0.025, 6, 5));
    const rows = 15;
    for (let i = 0; i < rows; i++) { const t = i / rows, y = 0.75 + t * (H - 0.9), R = (1 - t) ** 0.85 * 1.75 + 0.18, n = Math.max(4, Math.round(8 * (1 - t) + 3)); for (let k = 0; k < n; k++) { const a = (k / n) * 6.283 + i * 0.9 + r() * 0.4, L = R * (0.85 + r() * 0.3); leaf.push(card(L * 0.95, L, new THREE.Matrix4().makeTranslation(0, y, 0).multiply(new THREE.Matrix4().makeRotationY(a)).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 + 0.28 - t * 0.5)).multiply(new THREE.Matrix4().makeRotationY((r() - 0.5) * 1.1)).multiply(new THREE.Matrix4().makeTranslation(0, L * 0.45, 0)), (p) => 0.35 + 0.62 * clamp01(Math.hypot(p.x, p.z) / (R + 0.1)) + 0.12 * t)); } }
    return { wood: merge(wood), leaf: merge(leaf), tex: 'pine' };
  }
  if (kind === 'cypress') {
    const H = 5.4 + r() * 1.6; wood.push(limb([V(0, -0.2, 0), V(0, 0.8, 0)], 0.1, 0.08, 6, 2));
    for (let i = 0; i < 95; i++) { const t = r(), R = Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI * 0.86) * 0.52, a = r() * 6.283, z = 0.6 + r() * 0.3; leaf.push(card(z * 0.7, z, turn(new THREE.Euler(-0.15 + r() * 0.3, a, (r() - 0.5) * 0.4), V(Math.sin(a) * R, 0.45 + t * H, Math.cos(a) * R)), (p) => 0.4 + 0.6 * clamp01(Math.hypot(p.x, p.z) / 0.6))); }
    return { wood: merge(wood), leaf: merge(leaf), tex: 'ash' };
  }
  const tex: LeafKind = kind === 'cherry' ? 'blossom' : kind === 'maple' ? 'aspen' : kind === 'fern' ? 'ash' : kind === 'broad' ? (seed % 2 ? 'ash' : 'oak') : 'ash', ends: { at: THREE.Vector3; size: number }[] = [];
  if (kind === 'bush' || kind === 'fern') {
    const n = kind === 'fern' ? 20 : 26;
    for (let i = 0; i < n; i++) { const a = r() * 6.283, q = Math.sqrt(r()) * 0.85, y = 0.18 + r() * 0.72 * (1.15 - q); ends.push({ at: V(Math.cos(a) * q, y, Math.sin(a) * q), size: 0.5 + r() * 0.34 }); }
    for (let i = 0; i < 5; i++) { const a = r() * 6.283; wood.push(limb([V(0, -0.1, 0), V(Math.cos(a) * 0.3, 0.35, Math.sin(a) * 0.3), V(Math.cos(a) * 0.55, 0.75, Math.sin(a) * 0.55)], 0.022, 0.008, 4, 3)); }
  } else {
    // Trunk splits into limbs, limbs into twigs; every twig end carries a spray.
    const lush = kind === 'broad', round = kind === 'maple' || kind === 'cherry', grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, level: number) => {
      const pts = [from.clone()], d = dir.clone(), q = from.clone(), wild = kind === 'oak' ? 0.62 : 0.34;
      for (let i = 0; i < 4; i++) { d.x += (r() - 0.5) * wild + (kind === 'oak' ? 0.05 : 0); d.z += (r() - 0.5) * wild; d.y += level ? 0.05 : 0.14; d.normalize(); q.addScaledVector(d, len / 4); pts.push(q.clone()); }
      wood.push(limb(pts, rad, rad * 0.5, level > 1 ? 4 : level ? 5 : 8, level > 1 ? 3 : 6)); if (level < 2) far.push(limb(pts, rad, rad * 0.5, level ? 3 : 5, 4));
      if (level >= 2) { for (const k of [2, 3, 4]) if (k === 4 || r() < (lush || round ? 0.95 : 0.7)) ends.push({ at: pts[k].clone(), size: (kind === 'oak' ? 0.72 : kind === 'cherry' ? 1.2 : 0.92) * (0.8 + r() * 0.5) }); return; }
      const kids = level ? (kind === 'oak' ? 4 : 5) : kind === 'oak' ? 5 : 6;
      for (let i = 0; i < kids; i++) { const a = (i / kids) * 6.283 + r() * 1.3, nd = V(Math.cos(a), (round ? 0.75 : 0.42) + r() * 0.55, Math.sin(a)).normalize(); grow(pts[level ? 1 + (i % 4) : 2 + (i % 3)], nd.lerp(d, 0.22).normalize(), len * (0.5 + r() * 0.24), rad * 0.5, level + 1); }
    };
    grow(V(0, -0.35, 0), V(kind === 'oak' ? 0.2 : 0.04, 1, 0.05).normalize(), kind === 'oak' ? 2.7 : 3.1, kind === 'oak' ? 0.13 : 0.16, 0);
  }
  const box = new THREE.Box3(); for (const e of ends) box.expandByPoint(e.at); const mid = box.getCenter(V(0, 0, 0)), half = box.getSize(V(0, 0, 0)).multiplyScalar(0.5).addScalar(0.25);
  // Darker towards the inside and underside of the crown.
  const shade = (p: THREE.Vector3) => { const out = Math.hypot((p.x - mid.x) / half.x, (p.y - mid.y) / half.y, (p.z - mid.z) / half.z); return 0.3 + 0.5 * clamp01(out) + 0.24 * clamp01((p.y - mid.y) / half.y * 0.5 + 0.5); };
  for (const e of ends) for (let i = 0; i < 3; i++) leaf.push(card(e.size, e.size, turn(new THREE.Euler(r() * 3, r() * 6, r() * 3), V(e.at.x + (r() - 0.5) * e.size * 0.7, e.at.y + (r() - 0.4) * e.size * 0.5, e.at.z + (r() - 0.5) * e.size * 0.7)), shade));
  return { wood: merge(wood), far: far.length ? merge(far) : undefined, leaf: merge(leaf), tex };
}

const leafMaterial = (map: THREE.Texture) => backlit(new THREE.MeshLambertMaterial({ map, alphaTest: 0.36, alphaToCoverage: true, side: THREE.DoubleSide, vertexColors: true }), 'leaf', /* glsl */ `
  vTip = .35; transformed += .03 * vec3(sin(time*2.7+position.y*3.+root.x), .6*sin(time*3.3+position.x*4.), cos(time*2.3+position.z*3.));`, 0.8);

/** Tall street palms, each where it is told to stand. */
export function buildPalms(spots: { s: number; x: number; y: number; z: number; size: number; yaw: number }[], tint: [string, string]) {
  const group = new THREE.Group(), models = [1, 2, 3, 4].map((i) => treeModel('palm', i, true)), wood = new Scatter(110), leaf = new Scatter(110), white = new THREE.Color('white'), a = new THREE.Color(tint[0]), b = new THREE.Color(tint[1]), map = leafSheet('palm');
  spots.forEach((q, i) => { const m = place(q.x, q.y, q.z, q.yaw, q.size); wood.add(q.s, i % 4, m, white); leaf.add(q.s, i % 4, m, mute(a.clone().lerp(b, (i * 0.37) % 1).multiplyScalar(0.8 + ((i * 0.71) % 1) * 0.35), 0.2)); });
  wood.build(models.map((m) => m.wood!), new THREE.MeshStandardMaterial({ map: texture('bark'), color: '#a39684', roughness: 1 }), true, group, undefined, () => 900); leaf.build(models.map((m) => m.leaf), leafMaterial(map), true, group, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.36 }), () => 900); return group;
}

export function buildTrees(land: Land, density: number) {
  const group = new THREE.Group(), track = land.track, T = land.theme, r = rng(21), p = { x: 0, y: 0, z: 0 }, white = new THREE.Color('white');
  const bark = new THREE.MeshStandardMaterial({ map: texture('bark'), color: T.light.power < 3 ? '#8f8a84' : '#a2948a', roughness: 1 });
  const kinds = new Set(T.plants.map((q) => q.kind));
  for (const kind of kinds) {
    const small = kind === 'bush' || kind === 'fern', models = (small ? [1, 2] : [1, 2, 3]).map((i) => treeModel(kind, i)), wood = new Scatter(200), leaves = [new Scatter(200), new Scatter(200)];
    for (const q of T.plants) if (q.kind === kind) {
      const a = new THREE.Color(q.tint[0]), b = new THREE.Color(q.tint[1]);
      for (let s = -50; s < track.end + 10; s += (q.every / density) * (0.6 + r() * 0.8)) {
        const side = q.side || (r() < 0.5 ? -1 : 1), d = side * (ROAD_HALF + q.near + Math.pow(r(), 1.6) * (q.far - q.near)), at = s + r() * 4;
        track.point(at, d, p); const y = land.height(p.x, p.z); if (y < 3 || (!small && land.bare(p.x, p.z))) continue;
        if (Math.abs(track.nearest(p.x, p.z).d) < ROAD_HALF + Math.min(q.near, 3) - 0.4) continue;
        const k = Math.floor(r() * models.length), size = q.size[0] + r() * (q.size[1] - q.size[0]), m = place(p.x, y - 0.1, p.z, r() * 6.283, size, size * (0.85 + r() * 0.3), small ? 0 : 0.05);
        if (!small) wood.add(at, k, m, white);
        leaves[models[k].tex === models[0].tex ? 0 : 1].add(at, k, m, kind === 'cherry' ? a.clone().lerp(b, r()) : mute(a.clone().lerp(b, r()).multiplyScalar(0.72 + r() * 0.34), 0.26));
      }
    }
    const reach = () => (small ? 260 : 650); wood.build(models.map((m) => m.wood!), bark, true, group, undefined, reach, models.map((m) => m.far ?? null));
    leaves.forEach((sc, i) => { const tex = models.find((m) => (m.tex === models[0].tex) === !i)?.tex; if (!tex) return; const map = leafSheet(tex); sc.build(models.map((m) => m.leaf), leafMaterial(map), true, group, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.36 }), reach); });
  }
  return group;
}

/** Dry brush and low growth in patches along the banks. Light enough to use by the thousand. */
export function buildScrub(land: Land, density: number) {
  const group = new THREE.Group(), T = land.theme, own = T.plants.filter((q) => q.kind === 'bush' || q.kind === 'fern'); if (!own.length || T.road.kerb) return group;
  const track = land.track, r = rng(63), p = { x: 0, y: 0, z: 0 }, sc = new Scatter(90), a = new THREE.Color(own[0].tint[0]), b = new THREE.Color(own[0].tint[1]), dry = new THREE.Color(T.grass?.a ?? own[0].tint[1]);
  const models = [1, 2, 3].map((seed) => {
    const q = rng(seed * 17), cards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 13; i++) { const t = q() * 6.283, d = Math.sqrt(q()) * 0.6, z = 0.5 + q() * 0.34, y = 0.16 + q() * 0.5 * (1.1 - d); cards.push(card(z, z, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((q() - 0.5) * 1.1, q() * 6.283, (q() - 0.5) * 0.8)).setPosition(Math.cos(t) * d, y, Math.sin(t) * d), (v) => 0.26 + 0.42 * clamp01(v.y / 0.8) + 0.34 * clamp01(Math.hypot(v.x, v.z) / 0.8))); }
    return merge(cards);
  });
  for (let i = 0; i < 3400 * density; i++) {
    const s = -50 + r() * (track.end + 50), side = r() < 0.5 ? -1 : 1, d = side * (ROAD_HALF + 1.9 + Math.pow(r(), 1.5) * 44); track.point(s, d, p);
    if (noise2(p.x * 0.055 + 5, p.z * 0.055) < 0.36 + r() * 0.16 || Math.abs(track.nearest(p.x, p.z).d) < ROAD_HALF + 1.7) continue;
    const y = land.height(p.x, p.z); if (y < 3) continue; const edge = smoothstep(ROAD_HALF + 1.5, ROAD_HALF + 8, Math.abs(d)), size = (0.55 + r() * r() * 1.5) * (0.6 + 0.5 * edge);
    sc.add(s, i % 3, place(p.x, y - 0.06, p.z, r() * 6.283, size, size * (0.75 + r() * 0.5)), mute(a.clone().lerp(b, r()).lerp(dry, r() < 0.4 ? 0.55 : 0.12).multiplyScalar(0.6 + r() * 0.36), 0.28));
  }
  const map = leafSheet('ash'); sc.build(models, leafMaterial(map), true, group, new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.36 }), () => 170);
  return group;
}

/** Four whole trees painted on one picture, for woods in the distance. */
function treePicture(kind: 'broad' | 'maple' | 'pine' | 'oak') {
  const key = 'far-' + kind, had = leafTex.get(key); if (had) return had;
  const N = 512, [c, g] = sheet(N * 2), spray = leafSheet(kind === 'pine' ? 'pine' : kind === 'maple' ? 'aspen' : 'oak').image as HTMLCanvasElement;
  for (let v = 0; v < 4; v++) {
    const r = rng(77 + v * 13); g.save(); g.beginPath(); g.rect((v % 2) * N, (v >> 1) * N, N, N); g.clip(); g.translate((v % 2) * N, (v >> 1) * N);
    const stamp = (x: number, y: number, s: number) => { x = Math.max(s * 0.45, Math.min(N - s * 0.45, x)); y = Math.max(s * 0.45, y); g.save(); g.translate(x, y); g.rotate(r() * 6.283); g.drawImage(spray, -s / 2, -s / 2, s, s); g.restore(); };
    g.strokeStyle = g.fillStyle = '#5a4e42'; g.lineCap = 'round';
    if (kind === 'pine') { g.fillRect(250, 60, 12, 452); const full = 0.8 + r() * 0.45, gap = r(); for (let i = 0; i < 150; i++) { const t = i / 150, w = (14 + t * 165) * full * (0.72 + 0.4 * Math.abs(Math.sin(t * 17 + gap * 6))); stamp(256 + (r() - 0.5) * w * 1.4, 26 + t * 420, 36 + t * 58); } }
    else {
      // Limbs first, then a loose clump of leaves on each, with sky between them.
      const n = 6 + Math.floor(r() * 4), low = kind === 'oak' ? 270 : 330; g.lineWidth = 17; g.beginPath(); g.moveTo(256, 512); g.lineTo(256 + (r() - 0.5) * 40, low + 60); g.stroke();
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (1.08 + (i / (n - 1)) * 0.84) + (r() - 0.5) * 0.3, q = 80 + r() * 88, x = 256 + Math.cos(a) * q * 1.12, y = low + Math.sin(a) * q * (kind === 'oak' ? 0.85 : 1.15) + 26, size = 50 + r() * 42;
        g.lineWidth = 7; g.beginPath(); g.moveTo(256, low + 80); g.quadraticCurveTo(256 + (x - 256) * 0.3, y + 50, x, y); g.stroke();
        for (let k = 0; k < 17; k++) { const b = r() * 6.283, e = Math.sqrt(r()) * size; stamp(x + Math.cos(b) * e * 1.2, y + Math.sin(b) * e * 0.72, 48 + r() * 40); }
      }
      for (let k = 0; k < 20; k++) stamp(256 + (r() - 0.5) * 170, low - 30 + (r() - 0.5) * 120, 66 + r() * 40);
    }
    g.restore();
  }
  return done(c, key);
}

/** A picture that turns to face you, lit as if it were a round tree: bright rim against the sun, dark belly. */
function farTreeMaterial(map: THREE.Texture) {
  return patch(new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }), 'far-tree', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW2, vRight, vTo; varying vec2 vQ;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 foot = instanceMatrix[3].xyz; float pick = floor(fract(foot.x*.731+foot.z*.377)*4.); vQ = uv; float flip = fract(foot.x*1.37+foot.z*.91) < .5 ? uv.x : 1.-uv.x;
        vMapUv = (vec2(flip, uv.y)*.992+.004 + vec2(mod(pick,2.), floor(pick*.5)))*.5;`)
      .replace('#include <begin_vertex>', `vec3 toCam = cameraPosition - foot; toCam.y = 0.; toCam = normalize(toCam); vec3 across = vec3(toCam.z, 0., -toCam.x);
        vec3 transformed = across*position.x + vec3(0.,position.y,0.); vRight = across; vTo = toCam; vW2 = (instanceMatrix * vec4(transformed,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 AMB; varying vec3 vW2, vRight, vTo; varying vec2 vQ;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(SUN,0.)).xyz);')
      .replace('#include <opaque_fragment>', `
        vec2 q = (vQ-vec2(.5,.62))*vec2(2.,2.3); vec3 n = normalize(vRight*q.x + vec3(0.,q.y+.15,0.) + vTo*sqrt(max(0.,1.-dot(q,q)*.8)));
        float into = pow(max(dot(normalize(vW2-cameraPosition),SUN),0.),4.), day = dot(n,SUN);
        outgoingLight = reflectedLight.directDiffuse*(.05+.62*smoothstep(-.25,.95,day)+into*.42*smoothstep(.2,1.1,length(q))) + diffuseColor.rgb*AMB*(.42+.75*clamp(n.y*.6+.4,0.,1.));
        #include <opaque_fragment>`);
  });
}

/** Woods on the hillsides: pictures of trees, thousands of them for very little work. */
export function buildForest(land: Land, count: number) {
  const group = new THREE.Group(), F = land.theme.forest; if (!F) return group;
  const track = land.track, r = rng(91), p = { x: 0, y: 0, z: 0 }, sc = new Scatter(260), a = new THREE.Color(F.tint[0]), b = new THREE.Color(F.tint[1]);
  const quad = new THREE.PlaneGeometry(1, 1.06).translate(0, 0.5, 0), tall = F.kind === 'pine' ? 9.5 : 7.5;
  for (let i = 0; i < count * F.amount; i++) {
    const s = -90 + r() * (track.end + 160), side = F.side || (r() < 0.5 ? -1 : 1), d = side * (F.near + Math.pow(r(), 1.8) * 560);
    track.point(s, d, p); if (noise2(p.x * 0.014 + 3, p.z * 0.014) < 0.3 + r() * 0.12) continue;
    const q = track.nearest(p.x, p.z); if (Math.abs(q.d) < F.near * 0.8) continue;
    const y = land.height(p.x, p.z); if (y < 4 || land.bare(p.x, p.z) || (land.theme.hills.snow !== undefined && y > track.course.endHeight + land.theme.hills.snow * 0.75)) continue;
    const h = tall * (0.7 + r() * 0.7), w = h * (F.kind === 'pine' ? 0.8 : 1.05);
    sc.add(s, 0, new THREE.Matrix4().compose(new THREE.Vector3(p.x, y - 0.8, p.z), new THREE.Quaternion(), new THREE.Vector3(w, h, w)), mute(a.clone().lerp(b, r()).multiplyScalar(0.55 + r() * 0.36), 0.3));
  }
  sc.build([quad], farTreeMaterial(treePicture(F.kind)), false, group); return group;
}

/** Weathered boulder: a ball cut by random planes, then roughened. */
export function boulder(seed: number, detail: number, cuts = 13) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('normal').deleteAttribute('uv')), p = g.attributes.position as THREE.BufferAttribute, r = rng(seed), v = new THREE.Vector3();
  const planes = Array.from({ length: cuts }, () => ({ n: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.9, r() - 0.5).normalize(), d: 0.52 + r() * 0.3 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let l = 1;
    for (const q of planes) { const k = v.dot(q.n); if (k > 0.01) l = Math.min(l, q.d / k); }
    l *= 0.95 + 0.13 * noise3(v.x * 3 + seed, v.y * 3, v.z * 3) + 0.06 * noise3(v.x * 9, v.y * 9 + seed, v.z * 9);
    p.setXYZ(i, v.x * l, v.y * l, v.z * l);
  }
  g.computeVertexNormals(); return g;
}

export function rockMaterial(colour: string) {
  return patch(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95, envMapIntensity: 0.8 }), 'rock', (s) => {
    Object.assign(s.uniforms, { rockT: { value: texture('rock') }, rockN: { value: texture('rock-n') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vWN;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vW = (modelMatrix * instanceMatrix * vec4(position,1.)).xyz; vWN = mat3(instanceMatrix) * normal;
      #else
        vW = (modelMatrix * vec4(position,1.)).xyz; vWN = normal;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW, vWN; uniform sampler2D rockT, rockN; vec3 tw;
      vec4 tri(sampler2D t, float k){ return texture2D(t,vW.zy*k)*tw.x+texture2D(t,vW.xz*k)*tw.y+texture2D(t,vW.xy*k)*tw.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        tw=pow(abs(normalize(vWN)),vec3(4.)); tw/=tw.x+tw.y+tw.z;
        vec3 a=tri(rockT,.34).rgb, b=tri(rockT,.075).rgb; diffuseColor.rgb*=clamp(dot(a*b,vec3(.33))*11.,.25,2.)*(.72+.4*clamp(vWN.y,-.4,1.));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 x=texture2D(rockN,vW.zy*.34).xy*2.-1., y=texture2D(rockN,vW.xz*.34).xy*2.-1., z=texture2D(rockN,vW.xy*.34).xy*2.-1.;
          vec3 g=vec3(0.,x.y,x.x)*tw.x+vec3(y.x,0.,y.y)*tw.y+vec3(z.x,z.y,0.)*tw.z; normal=normalize(normal+(viewMatrix*vec4(g*1.3*exp(-length(vW-cameraPosition)*.012),0.)).xyz); }`);
  });
}

export function buildRocks(land: Land, density: number) {
  const group = new THREE.Group(), track = land.track, T = land.theme, R = T.rocks, r = rng(31), p = { x: 0, y: 0, z: 0 }, sc = new Scatter(120);
  if (R.amount) {
    density *= R.amount;
    // Detail follows size: pebbles, stones, boulders.
    const geos = [1, 3, 5].flatMap((detail) => [1, 2, 3, 4].map((s) => boulder(s, detail))), white = new THREE.Color('white');
    const add = (s: number, d: number, size: number, tall = 1) => {
      size *= R.size; track.point(s, d, p); if (Math.abs(track.nearest(p.x, p.z).d) < ROAD_HALF + size * 0.95 + 0.9) return;
      const y = land.height(p.x, p.z); if (y < 0) return;
      sc.add(s, Math.floor(r() * 2) + (size < 0.3 ? 0 : size < 1.1 ? 4 : 8), place(p.x, y + size * 0.12 * tall, p.z, r() * 6.283, size, size * tall, (r() - 0.5) * 0.4), white.clone().multiplyScalar(0.8 + r() * 0.4));
    };
    if (R.wall) {
      for (let s = -60; s < track.end; s += 0.95 / density) { if (noise2(s * 0.017, 2) < 0.36) continue; add(s, ROAD_HALF + 3.4 + r() * 17, 1 + r() * r() * 4.2, 0.85 + r() * 0.7); }
      for (let s = -60; s < track.end; s += 9) add(s, -(ROAD_HALF + 2.5 + r() * 40), 0.4 + r() * 1.3);
    } else {
      for (let s = -60; s < track.end; s += 6 / density) add(s, ROAD_HALF + 2.4 + r() * 26, 0.3 + r() * r() * 2);
      for (let s = -60; s < track.end; s += 9 / density) add(s, -(ROAD_HALF + 2 + r() * 26), 0.25 + r() * r() * 1.4);
    }
    for (let s = -60; s < track.end; s += 1.9 / density) add(s, (r() < 0.5 ? -1 : 1) * (ROAD_HALF + 1 + r() * 2.7), 0.05 + r() * 0.13);
    sc.build(geos, rockMaterial(R.color), true, group, undefined, (k) => [70, 210, 900][k >> 2]);
  }
  if (T.extras?.includes('stacks')) group.add(seaStacks(track));
  return group;
}

/** Arches and stacks standing in the sea ahead of the finish. */
function seaStacks(track: Track) {
  const parts: THREE.BufferGeometry[] = [], X = track.x[track.n - 1], Z = track.z[track.n - 1], ex = 0, ez = 0;
  const blob = (x: number, y: number, z: number, sx: number, sy: number, sz: number, seed: number) =>
    parts.push(boulder(seed, 9, 10).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seed, 0)), new THREE.Vector3(sx, sy, sz))));
  const arch = (x: number, z: number, k: number, seed: number) => {
    const legs = 9;
    for (let i = 0; i <= legs; i++) {
      const a = (i / legs) * Math.PI, wide = 1 + 0.5 * Math.abs(Math.cos(a));
      blob(x - Math.cos(a) * 20 * k, Math.sin(a) * 25 * k, z + Math.sin(i * 2.1) * 2.5 * k, 9.5 * k * wide, 10 * k, 11 * k, seed + i);
    }
    blob(x - 25 * k, 5 * k, z, 15 * k, 24 * k, 13 * k, seed + 20); blob(x - 9 * k, 29 * k, z, 17 * k, 7 * k, 11 * k, seed + 21);
  };
  const stack = (x: number, z: number, w: number, h: number, seed: number) => { blob(x, 0, z, w, h, w * 0.9, seed); blob(x + w * 0.55, 0, z + 4, w * 0.7, h * 0.55, w * 0.7, seed + 1); };
  arch(ex - 70, ez - 430, 1, 3); stack(ex + 15, ez - 520, 13, 50, 40); stack(ex - 300, ez - 640, 22, 27, 44); stack(ex - 348, ez - 600, 9, 38, 47);
  arch(ex - 640, ez - 700, 0.95, 60); stack(ex - 570, ez - 660, 8, 15, 50); stack(ex - 130, ez - 330, 7, 9, 52); stack(ex - 460, ez - 380, 12, 15, 54);
  arch(ex - 980, ez + 260, 1.1, 80); stack(ex - 900, ez + 420, 16, 34, 57);
  const near = mergeGeometries(parts)!, rock = rockMaterial('#5e5044'), group = new THREE.Group();
  // One family off the finish, and another below the upper road, big enough to read from high on the hill.
  const put = (x: number, z: number, size: number, turn: number) => { const m = new THREE.Mesh(near, rock); m.position.set(x, 0, z); m.rotation.y = turn; m.scale.setScalar(size); group.add(m); };
  const up = track.point(track.length * 0.45, -900, { x: 0, y: 0, z: 0 }); put(X, Z - 120, 1.7, 0); put(up.x, up.z - 250, 2.3, 0.5);
  return group;
}
