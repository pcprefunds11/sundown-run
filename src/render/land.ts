import * as THREE from 'three';
import { clamp01, fbm2, lerp, noise2, ridge2, smoothstep } from '../core/math';
import { LEAD_IN, ROAD_HALF, type Track } from '../core/track';
import { patch } from './shared';

const EDGE = ROAD_HALF + 0.5;

/** Ground height everywhere, shaped around the road. */
export class Land {
  private q = { s: 0, d: 0, over: 0 };
  private p = { x: 0, y: 0, z: 0 };
  constructor(readonly track: Track) {}

  height(x: number, z: number) {
    const q = this.track.nearest(x, z, this.q);
    return this.profile(q.s, q.d, q.over, x, z);
  }
  heightAt(s: number, d: number) {
    const p = this.track.point(s, d, this.p);
    return this.profile(s, d, 0, p.x, p.z);
  }

  private profile(s: number, d: number, over: number, x: number, z: number) {
    const t = this.track, y = t.frame(s).y, a = Math.abs(d), e = a - EDGE;
    if (e <= 0 && !over) return y - 0.07;
    const n = fbm2(x * 0.021, z * 0.021, 4) - 0.5;
    const fine = fbm2(x * 0.14, z * 0.14, 3) - 0.5;
    const near = clamp01(e / 9);
    const bump = fine * 1.3 * near + n * 9 * clamp01((e - 3) / 30);
    if (t.course.id === 'coast') {
      const endFall = smoothstep(t.length + 30, t.end + 40, s) * smoothstep(0, 60, e);
      let h: number;
      if (d < 0) {
        const run = 20 + y * 1.15 + noise2(s * 0.012, 4) * 34;
        const drop = smoothstep(0.02, 1, Math.max(0, e - 1) / run);
        h = lerp(y - e * 0.03, -14, drop) + bump * (1 - drop * 0.5);
      } else {
        const open = 1 - smoothstep(t.length - 160, t.length - 10, s);
        const amp = 1 + (3 + 15 * smoothstep(0.25, 0.8, noise2(s * 0.0115, 9))) * open;
        const far = smoothstep(90, 1000, e);
        h = y + amp * (1 - Math.exp(-Math.max(0, e - 1) / (amp * 0.95 + 3))) + bump
          + e * 0.045 * open + far * ridge2(x * 0.0011, z * 0.0011, 5) * 330;
        h = lerp(h, lerp(y * 0.35, -14, smoothstep(0, 300, e - 60)), endFall);
      }
      if (over) h = lerp(h, -14, smoothstep(0, 90, over));
      return Math.max(h, this.headland(x, z));
    }
    // Canyon: valley to the left, broken rock wall to the right.
    const far = smoothstep(230, 1300, e);
    const mtn = far * (90 + ridge2(x * 0.0009 + 4, z * 0.0009, 6) * 560);
    if (d < 0) {
      const drop = smoothstep(0, 1, Math.max(0, e - 2) / 170);
      return y - e * 0.02 - drop * 62 + bump * (1 + drop) + mtn + ridge2(x * 0.006, z * 0.006, 4) * 34 * smoothstep(40, 200, e) - 0;
    }
    const amp = 7 + 26 * smoothstep(0.2, 0.75, noise2(s * 0.0125, 3));
    const ledge = Math.floor(noise2(x * 0.09, z * 0.09) * 4) * 1.1 * clamp01((e - 5) / 8);
    return y + amp * (1 - Math.exp(-Math.max(0, e - 1.5) / (amp * 0.62))) + bump * 1.2 + ledge + e * 0.1 + mtn;
  }

  /** The long point across the bay that the sun sets behind. */
  private headland(x: number, z: number) {
    const t = this.track, ex = t.x[t.n - 1], ez = t.z[t.n - 1];
    const u = x - ex, w = -(z - ez);
    let h = -20;
    if (w > 250 && u > 120) {
      const across = (w - 900 - u * 0.12) / (190 + u * 0.24);
      const rise = smoothstep(170, 1500, u);
      h = Math.exp(-across * across) * (34 + rise * 250 * (0.55 + ridge2(x * 0.0016, z * 0.0016, 4) * 0.7)) - 20 + fbm2(x * 0.01, z * 0.01, 3) * 14 * rise;
    }
    if (w > 1500 && u > 300) {
      const across = (w - 3200 + u * 0.1) / 700;
      h = Math.max(h, Math.exp(-across * across) * smoothstep(300, 2600, u) * (260 + 330 * ridge2(x * 0.0008, z * 0.0008, 4)) - 20);
    }
    return h;
  }
}

const COLS = [0, 0.4, 1.1, 2.1, 3.6, 5.6, 8, 11, 15, 20, 26, 33, 42, 53, 67, 85, 108, 137, 175, 225, 290, 365];
const LAT = [...COLS.map((c) => -EDGE - c).reverse(), ...COLS.map((c) => EDGE + c)];
export const CHUNK = 96;

function groundMaterial(noise: THREE.Texture, canyon: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.75 });
  return patch(m, 'ground' + canyon, (s) => {
    s.uniforms.nz = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D nz;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 a=texture2D(nz,vW.xz*.23), b=texture2D(nz,vW.xz*.031), c=texture2D(nz,vW.xz*.0043);
        float dist=length(vW-cameraPosition);
        diffuseColor.rgb *= (.62+a.r*.75)*(.6+b.g*.8)*(.72+c.b*.56);
        float shrub=smoothstep(${canyon ? '.56,.64' : '.60,.68'}, b.r*.55+c.g*.5)*smoothstep(40.,160.,dist);
        diffuseColor.rgb=mix(diffuseColor.rgb, vec3(.040,.043,.018), shrub*.8);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        { float e=.012; vec2 q=vW.xz*.11; float h0=texture2D(nz,q).r; vec3 g=vec3(texture2D(nz,q+vec2(e,0.)).r-h0,0.,texture2D(nz,q+vec2(0.,e)).r-h0);
          normal=normalize(normal-(viewMatrix*vec4(g*2.2*exp(-dist*.012),0.)).xyz); }`);
  });
}

export function buildLand(land: Land, noise: THREE.Texture) {
  const group = new THREE.Group(), track = land.track, canyon = track.course.id === 'canyon';
  const mat = groundMaterial(noise, canyon);
  const gold = new THREE.Color(canyon ? '#9a7440' : '#a5803f'), pale = new THREE.Color('#b99a60'), dirt = new THREE.Color('#6d4c2c'),
    gravel = new THREE.Color('#6b5b48'), rock = new THREE.Color(canyon ? '#8d7253' : '#4a4038'), green = new THREE.Color('#4c4b20');
  const c = new THREE.Color();
  const colour = (h: number, slope: number, e: number, x: number, z: number) => {
    const n = noise2(x * 0.05, z * 0.05), m = noise2(x * 0.012 + 7, z * 0.012);
    c.copy(gold).lerp(pale, n * 0.7).lerp(green, smoothstep(0.55, 0.85, m) * 0.55).lerp(dirt, smoothstep(0.35, 0.8, slope) * 0.7);
    c.lerp(rock, smoothstep(0.75, 1.15, slope + (canyon ? 0.1 : 0)));
    if (!canyon) c.lerp(rock, smoothstep(9, 1, h));
    if (e < 3) c.lerp(gravel, smoothstep(2.6 + n, 0.3, e));
    return c;
  };

  // Detailed strip beside the road, in chunks so that off-screen parts are skipped.
  const p = { x: 0, y: 0, z: 0 }, W = LAT.length, STEP = 4;
  const rows = Math.floor((track.end + LEAD_IN - 4) / STEP) + 1;
  const pos = new Float32Array(rows * W * 3), col = new Float32Array(rows * W * 3);
  for (let r = 0; r < rows; r++) for (let j = 0; j < W; j++) {
    track.point(-LEAD_IN + r * STEP, LAT[j], p);
    const i = (r * W + j) * 3;
    pos[i] = p.x; pos[i + 2] = p.z;
    const outer = j === 0 || j === W - 1;
    pos[i + 1] = Math.abs(LAT[j]) <= EDGE ? p.y - 0.09 : land.height(p.x, p.z) - (outer ? 14 : 0);
  }
  const nor = new Float32Array(pos.length), A = new THREE.Vector3(), B = new THREE.Vector3();
  const at = (r: number, j: number) => (Math.max(0, Math.min(rows - 1, r)) * W + Math.max(0, Math.min(W - 1, j))) * 3;
  for (let r = 0; r < rows; r++) for (let j = 0; j < W; j++) {
    const i = at(r, j), a = at(r + 1, j), b = at(r - 1, j), l = at(r, j - 1), k = at(r, j + 1);
    A.set(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]);
    B.set(pos[k] - pos[l], pos[k + 1] - pos[l + 1], pos[k + 2] - pos[l + 2]);
    A.crossVectors(B, A).normalize(); if (A.y < 0) A.negate();
    nor[i] = A.x; nor[i + 1] = A.y; nor[i + 2] = A.z;
    colour(pos[i + 1], (1 - A.y) * 2.6, Math.abs(LAT[j]) - EDGE, pos[i], pos[i + 2]).toArray(col, i);
  }
  const per = CHUNK / STEP;
  for (let r0 = 0; r0 < rows - 1; r0 += per) {
    const r1 = Math.min(rows - 1, r0 + per), g = new THREE.BufferGeometry(), idx: number[] = [];
    for (let r = 0; r < r1 - r0; r++) for (let j = 0; j < W - 1; j++) {
      const a = r * W + j, b = a + 1, d = a + W, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    const cut = (s: Float32Array) => new THREE.BufferAttribute(s.slice(r0 * W * 3, (r1 + 1) * W * 3), 3);
    g.setAttribute('position', cut(pos)); g.setAttribute('normal', cut(nor)); g.setAttribute('color', cut(col)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; group.add(m);
  }

  // Coarse land out to the horizon.
  const N = 150, SIZE = 9000, mid = track.frame(track.length / 2), ox = mid.x + (canyon ? 0 : 1200), oz = mid.z - (canyon ? 0 : 900);
  const g = new THREE.PlaneGeometry(SIZE, SIZE, N, N); g.rotateX(-Math.PI / 2);
  const gp = g.attributes.position as THREE.BufferAttribute, q = { s: 0, d: 0, over: 0 };
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + ox, z = gp.getZ(i) + oz;
    track.nearest(x, z, q);
    const under = Math.abs(q.d) < 370 && !q.over && q.s > -LEAD_IN + 1;
    gp.setXYZ(i, x, land.height(x, z) - (under ? 26 + 40 * (1 - Math.abs(q.d) / 370) : 0), z);
  }
  g.computeVertexNormals();
  const gn = g.attributes.normal, gc = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) colour(gp.getY(i), (1 - gn.getY(i)) * 2.2, 99, gp.getX(i), gp.getZ(i)).toArray(gc, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(gc, 3));
  group.add(new THREE.Mesh(g, mat));
  return group;
}
