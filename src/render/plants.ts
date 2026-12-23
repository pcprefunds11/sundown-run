import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, noise2, noise3, rng, smoothstep } from '../core/math';
import { ROAD_HALF } from '../core/track';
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
      .replace('#include <common>', '#include <common>\nvarying vec3 vW2; varying float vTip;')
      // Face every leaf to the sun so shadows still apply, then shape the light ourselves.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nvec3 facing = normal; normal = normalize((viewMatrix * vec4(SUN,0.)).xyz);')
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec3 view = normalize(vW2 - cameraPosition);
        float t = pow(max(dot(view, SUN), 0.), 3.);
        float side = abs(dot(facing, normal));
        outgoingLight = reflectedLight.directDiffuse * (.20 + .34*side + t*${through.toFixed(2)}) + diffuseColor.rgb * vec3(.40,.46,.58) * (.55 + .45*vTip);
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
  build(geos: THREE.BufferGeometry[], mat: THREE.Material, shadow: boolean, group: THREE.Group, depth?: THREE.Material) {
    for (const [k, list] of this.cells) {
      const mesh = new THREE.InstancedMesh(geos[+k.split('|')[1]], mat, list.length);
      list.forEach((it, i) => { mesh.setMatrixAt(i, it.m); mesh.setColorAt(i, it.c); });
      mesh.computeBoundingSphere(); mesh.castShadow = shadow; mesh.receiveShadow = true;
      if (depth) mesh.customDepthMaterial = depth;
      group.add(mesh);
    }
  }
}

const place = (x: number, y: number, z: number, yaw: number, sx: number, sy = sx, tilt = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, tilt * 0.6)), new THREE.Vector3(sx, sy, sx));

export function buildGrass(land: Land, count: number) {
  const group = new THREE.Group(), track = land.track, canyon = track.course.id === 'canyon', r = rng(5), sc = new Scatter(60), p = { x: 0, y: 0, z: 0 };
  const geos = [tuft(17, 1), tuft(20, 2), tuft(15, 3)], c = new THREE.Color();
  const span = track.end + 60;
  for (let i = 0; i < count; i++) {
    const s = -60 + r() * span, side = r() < 0.5 ? -1 : 1, d = side * (ROAD_HALF + 0.75 + Math.pow(r(), 1.9) * 30);
    track.point(s, d, p);
    const patchy = noise2(p.x * 0.16, p.z * 0.16);
    if (patchy < (canyon ? 0.38 : 0.2) + (Math.abs(d) < 6 ? 0.16 : 0)) continue;
    const y = land.heightAt(s, d); if (y < 2) continue;
    const near = smoothstep(ROAD_HALF + 0.6, ROAD_HALF + 3.5, Math.abs(d)), size = (0.42 + r() * 0.5) * (0.42 + 0.72 * near) * (0.65 + patchy * 0.75);
    const green = smoothstep(0.55, 0.8, noise2(p.x * 0.03 + 9, p.z * 0.03));
    c.setRGB(0.5, 0.29, 0.115).lerp(new THREE.Color(0.6, 0.42, 0.22), r() * 0.8).lerp(new THREE.Color(0.30, 0.33, 0.10), green * 0.6 * r());
    sc.add(s, i % 3, place(p.x, y - 0.05, p.z, r() * 6.283, size * 1.5, size), c.clone());
  }
  const mat = backlit(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'grass', /* glsl */ `
    vTip = clamp(position.y, 0., 1.);
    float g = sin(time*2.1 + root.x*.35 + root.z*.22) + .5*sin(time*5.3 + root.x*1.7);
    transformed.xz += vec2(.085,.055) * g * vTip * vTip;`, 1.5);
  sc.build(geos, mat, false, group);
  group.name = 'grass';
  return group;
}

function leafTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!, r = rng(8);
  for (let i = 0; i < 95; i++) {
    const a = r() * 6.283, q = Math.sqrt(r()) * 104, x = 128 + Math.cos(a) * q, y = 128 + Math.sin(a) * q, l = 9 + r() * 11, k = 90 + r() * 110;
    g.save(); g.translate(x, y); g.rotate(r() * 6.283); g.fillStyle = `rgb(${k},${k},${k * 0.9})`;
    g.beginPath(); g.ellipse(0, 0, l, l * 0.42, 0, 0, 6.283); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** A gnarled, wind-shaped oak: [trunk and limbs, leaf cards]. bush = no trunk. */
function tree(seed: number, bush: boolean): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const r = rng(seed), wood: THREE.BufferGeometry[] = [], leaf: THREE.BufferGeometry[] = [];
  const cluster = (at: THREE.Vector3, size: number) => {
    for (let i = 0; i < 4; i++) {
      const g = new THREE.PlaneGeometry(size, size), o = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(size * 0.75);
      g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r() * 3, r() * 6, r() * 3))); g.translate(at.x + o.x, at.y + o.y * 0.6, at.z + o.z);
      leaf.push(g);
    }
  };
  if (bush) {
    for (let i = 0; i < 9; i++) { const a = r() * 6.283, q = r() * 0.75; cluster(new THREE.Vector3(Math.cos(a) * q, 0.28 + r() * 0.6 * (1.1 - q), Math.sin(a) * q), 0.7 + r() * 0.35); }
    wood.push(new THREE.CylinderGeometry(0.02, 0.05, 0.5, 4).translate(0, 0.2, 0));
  } else {
    const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, rad: number, level: number) => {
      const pts = [from.clone()], d = dir.clone(), q = from.clone();
      for (let i = 0; i < 4; i++) { d.x += (r() - 0.5) * 0.55 + 0.05; d.z += (r() - 0.5) * 0.55; d.y += level ? 0.04 : 0.12; d.normalize(); q.addScaledVector(d, len / 4); pts.push(q.clone()); }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 7, rad, 6), pa = g.attributes.position, uv = g.attributes.uv, cv = new THREE.CatmullRomCurve3(pts), ctr = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) { const t = uv.getX(i), k = 1 - 0.55 * t; cv.getPointAt(clamp01(t), ctr); pa.setXYZ(i, ctr.x + (pa.getX(i) - ctr.x) * k, ctr.y + (pa.getY(i) - ctr.y) * k, ctr.z + (pa.getZ(i) - ctr.z) * k); }
      wood.push(g);
      if (level >= 2) { cluster(q, 0.85 + r() * 0.5); if (r() < 0.6) cluster(pts[2], 0.7 + r() * 0.4); return; }
      const kids = level ? 3 : 4;
      for (let i = 0; i < kids; i++) {
        const a = (i / kids) * 6.283 + r(), nd = new THREE.Vector3(Math.cos(a), 0.42 + r() * 0.5, Math.sin(a)).normalize();
        grow(pts[level ? 2 + (i % 3) : 3 + (i % 2)], nd.lerp(d, 0.25).normalize(), len * (0.58 + r() * 0.2), rad * 0.52, level + 1);
      }
    };
    grow(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0.16, 1, 0.05).normalize(), 2.3, 0.15, 0);
  }
  const strip = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)))!;
  return [strip(wood), strip(leaf)];
}

export function buildTrees(land: Land, density: number) {
  const group = new THREE.Group(), track = land.track, canyon = track.course.id === 'canyon', r = rng(21), p = { x: 0, y: 0, z: 0 };
  const kinds = [tree(1, false), tree(2, false), tree(5, false), tree(4, true), tree(9, true)];
  const wood = new Scatter(200), leaf = new Scatter(200), white = new THREE.Color('white');
  const add = (s: number, d: number, bush: boolean, size: number) => {
    track.point(s, d, p); const y = land.height(p.x, p.z); if (y < 3) return;
    const q = track.nearest(p.x, p.z); if (Math.abs(q.d) < ROAD_HALF + 1.6) return;
    const k = bush ? 3 + Math.floor(r() * 2) : Math.floor(r() * 3), m = place(p.x, y - 0.12, p.z, r() * 6.283, size, size * (0.8 + r() * 0.35), 0.06);
    const c = new THREE.Color(0.17, 0.20, 0.065).lerp(new THREE.Color(0.32, 0.24, 0.08), r() * 0.8);
    wood.add(s, k, m, white); leaf.add(s, k, m, c);
  };
  for (let s = -40; s < track.end + 10; s += (canyon ? 30 : 17) / density) {
    const left = -(ROAD_HALF + 5.5 + Math.pow(r(), 1.7) * 42), right = ROAD_HALF + 7 + r() * 50;
    if (r() < 0.8) add(s + r() * 12, left, false, 1 + r() * 0.85);
    if (r() < 0.45) add(s + r() * 12, right, false, 0.7 + r() * 0.7);
  }
  for (let s = -40; s < track.end + 30; s += 4.6 / density) {
    const side = r() < 0.58 ? -1 : 1;
    add(s + r() * 5, side * (ROAD_HALF + 3.2 + Math.pow(r(), 1.5) * 50), true, 0.6 + r() * 1.35);
  }
  const map = leafTexture();
  wood.build(kinds.map((k) => k[0]), new THREE.MeshStandardMaterial({ color: '#2a2019', roughness: 1 }), true, group);
  const mat = backlit(new THREE.MeshLambertMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide }), 'leaf', /* glsl */ `
    vTip = .5; transformed += .035 * vec3(sin(time*2.7+position.y*3.+root.x), sin(time*3.3+position.x*4.), cos(time*2.3+position.z*3.));`, 0.95);
  leaf.build(kinds.map((k) => k[1]), mat, true, group,
    new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42 }));
  return group;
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

export function rockMaterial(noise: THREE.Texture, colour: string) {
  return patch(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95, envMapIntensity: 0.8 }), 'rock', (s) => {
    s.uniforms.nz = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vW = (modelMatrix * instanceMatrix * vec4(position,1.)).xyz;
      #else
        vW = (modelMatrix * vec4(position,1.)).xyz;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D nz;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float a=texture2D(nz,vec2(vW.x+vW.z,vW.y*1.6)*.09).r, b=texture2D(nz,vec2(vW.x-vW.z,vW.y*.5)*.035).g, c=texture2D(nz,vW.xz*.3).r;
        diffuseColor.rgb*=(.5+a*.95)*(.6+b*.8)*(.75+c*.5);`);
  });
}

export function buildRocks(land: Land, noise: THREE.Texture, density: number) {
  const group = new THREE.Group(), track = land.track, canyon = track.course.id === 'canyon', r = rng(31), p = { x: 0, y: 0, z: 0 }, sc = new Scatter(120);
  // Detail follows size: pebbles, stones, boulders.
  const geos = [1, 3, 5].flatMap((detail) => [1, 2, 3, 4].map((s) => boulder(s, detail))), white = new THREE.Color('white');
  const add = (s: number, d: number, size: number, tall = 1) => {
    track.point(s, d, p); if (Math.abs(track.nearest(p.x, p.z).d) < ROAD_HALF + size * 0.95 + 0.9) return;
    const y = land.height(p.x, p.z); if (y < 0) return;
    sc.add(s, Math.floor(r() * 4) + (size < 0.3 ? 0 : size < 1.1 ? 4 : 8), place(p.x, y + size * 0.12 * tall, p.z, r() * 6.283, size, size * tall, (r() - 0.5) * 0.4), white.clone().multiplyScalar(0.8 + r() * 0.4));
  };
  if (canyon) {
    for (let s = -60; s < track.end; s += 0.95 / density) {
      if (noise2(s * 0.017, 2) < 0.36) continue;
      const row = r(); add(s, ROAD_HALF + 3.4 + row * 17, 1 + r() * r() * 4.2, 0.85 + r() * 0.7);
    }
    for (let s = -60; s < track.end; s += 9) add(s, -(ROAD_HALF + 2.5 + r() * 40), 0.4 + r() * 1.3);
  } else {
    for (let s = -60; s < track.end; s += 6 / density) add(s, ROAD_HALF + 2.4 + r() * 26, 0.3 + r() * r() * 2);
    for (let s = -60; s < track.end; s += 9 / density) add(s, -(ROAD_HALF + 2 + r() * 26), 0.25 + r() * r() * 1.4);
  }
  for (let s = -60; s < track.end; s += 2.2 / density) add(s, (r() < 0.5 ? -1 : 1) * (ROAD_HALF + 1.2 + r() * 2.5), 0.06 + r() * 0.13);
  sc.build(geos, rockMaterial(noise, canyon ? '#c2a075' : '#9a876f'), true, group);

  if (!canyon) group.add(seaStacks(track.x[track.n - 1], track.z[track.n - 1], noise));
  return group;
}

/** Arches and stacks standing in the sea ahead of the finish. */
function seaStacks(ex: number, ez: number, noise: THREE.Texture) {
  const parts: THREE.BufferGeometry[] = [];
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
  return new THREE.Mesh(mergeGeometries(parts)!, rockMaterial(noise, '#4d4138'));
}
