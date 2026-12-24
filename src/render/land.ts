import * as THREE from 'three';
import type { Side, Theme } from '../core/courses';
import { clamp01, fbm2, lerp, noise2, ridge2, smoothstep } from '../core/math';
import { LEAD_IN, ROAD_HALF, type Track } from '../core/track';
import { texture } from './assets';
import { patch } from './shared';

export const EDGE = ROAD_HALF + 0.5;

/** Ground height everywhere, shaped around the road. */
export class Land {
  readonly theme: Theme;
  private q = { s: 0, d: 0, over: 0 };
  private p = { x: 0, y: 0, z: 0 };
  constructor(readonly track: Track) { this.theme = track.course.theme; }

  height(x: number, z: number) {
    const q = this.track.nearest(x, z, this.q);
    return this.profile(q.s, q.d, q.over, x, z);
  }
  heightAt(s: number, d: number) {
    const p = this.track.point(s, d, this.p);
    return this.profile(s, d, 0, p.x, p.z);
  }

  private m = { s: 0, y: 0 };
  /** Place along the road and road height, averaged over all stretches about equally near. */
  private around(x: number, z: number) {
    const t = this.track, D = this.near; let best = Infinity, k = 0, sum = 0, s = 0, y = 0;
    for (let i = 0; i < t.n; i += 12) { const v = Math.hypot(x - t.x[i], z - t.z[i]); D[k++] = v; if (v < best) best = v; }
    for (let i = 0; i < k; i++) { const far = D[i] - best; if (far > 130) continue; const w = Math.exp(-far / 16); sum += w; s += w * (i * 12 - LEAD_IN); y += w * t.y[i * 12]; }
    this.m.s = s / sum; this.m.y = y / sum; return this.m;
  }
  private near = new Float64Array(1024);

  private profile(s: number, d: number, over: number, x: number, z: number) {
    const T = this.theme, t = this.track, e = Math.abs(d) - EDGE; let y = t.frame(s).y;
    if (e <= 0 && !over) return y - 0.07;
    // Between two bends the nearest stretch changes abruptly. Averaging them there keeps the hills free of steps.
    const mix = smoothstep(22, 75, e); if (mix && !over) { const a = this.around(x, z); s = lerp(s, a.s, mix); y = lerp(y, a.y, mix); }
    const side = d < 0 ? T.left : T.right, shelf = side.shelf ?? 0, u = Math.max(0, e - shelf);
    const n = fbm2(x * 0.021, z * 0.021, 4) - 0.5, fine = fbm2(x * 0.14, z * 0.14, 3) - 0.5;
    const bump = fine * 1.3 * clamp01((shelf ? u : e) / 9) + n * 9 * clamp01((u - 3) / 30);
    const level = y + (T.road.kerb ? 0.13 * clamp01(e / 0.3) : -Math.min(e, shelf || e) * 0.02);
    const hills = side.kind === 'sea' ? 0 : smoothstep(T.hills.from, T.hills.to, e) * (0.16 + ridge2(x * 0.0009 + 4, z * 0.0009, 6)) * T.hills.height;
    let h = this.shape(side, s, u, level, y, x, z, bump) + hills;
    if (T.sea) {
      if (T.left.kind === 'sea' && d > 0) { // the hillside opens to the sea at the end
        const fall = smoothstep(t.length + 30, t.end + 40, s) * smoothstep(0, 60, e);
        h = lerp(h, lerp(y * 0.35, -14, smoothstep(0, 300, e - 60)), fall);
      }
      if (over) h = lerp(h, -14, smoothstep(0, 90, over));
      if (T.extras?.includes('headland')) h = Math.max(h, this.headland(x, z));
    }
    return h;
  }

  private shape(side: Side, s: number, u: number, level: number, y: number, x: number, z: number, bump: number) {
    const [lo, hi] = side.amp ?? [1, 12];
    if (side.kind === 'sea') {
      const run = 20 + y * 1.15 + noise2(s * 0.012, 4) * 34, drop = smoothstep(0.02, 1, Math.max(0, u - 1) / run);
      return lerp(level, -14, drop) + bump * (1 - drop * 0.5);
    }
    if (side.kind === 'valley') {
      // Above a harbour town the slope runs all the way down to sea level.
      const deep = this.theme.sea ? Math.max(side.drop ?? 60, y * 0.8 - 4) : side.drop ?? 60, drop = smoothstep(0, 1, Math.max(0, u - 2) / (side.run ?? 170));
      return level - drop * deep + bump * (1 + drop) + ridge2(x * 0.006, z * 0.006, 4) * deep * 0.5 * smoothstep(40, 200, u);
    }
    const ridge = smoothstep(0.22, 0.78, noise2(s * 0.012, side.kind === 'wall' ? 3 : 9)), t = this.track;
    const open = this.theme.sea ? 1 - smoothstep(t.length - 160, t.length - 10, s) : 1, amp = lo + (hi - lo) * ridge * open;
    if (side.kind === 'bank') return level + amp * (1 - Math.exp(-Math.max(0, u - 1) / (amp * 0.95 + 3))) + bump + u * 0.05 * open;
    const ledge = Math.floor(noise2(x * 0.09, z * 0.09) * 4) * 1.1 * clamp01((u - 5) / 8);
    return level + amp * (1 - Math.exp(-Math.max(0, u - 1.5) / (amp * 0.62))) + bump * 1.2 + ledge + u * 0.1;
  }

  /** The long point across the bay that the sun sets behind. */
  private headland(x: number, z: number) {
    const t = this.track, u = x - t.x[t.n - 1], w = -(z - t.z[t.n - 1]);
    let h = -20;
    if (w > 250 && u > 120) {
      const across = (w - 900 - u * 0.12) / (190 + u * 0.24), rise = smoothstep(170, 1500, u);
      h = Math.exp(-across * across) * (34 + rise * 250 * (0.55 + ridge2(x * 0.0016, z * 0.0016, 4) * 0.7)) - 20 + fbm2(x * 0.01, z * 0.01, 3) * 14 * rise;
    }
    if (w > 1500 && u > 300) {
      const across = (w - 3200 + u * 0.1) / 700;
      h = Math.max(h, Math.exp(-across * across) * smoothstep(300, 2600, u) * (260 + 330 * ridge2(x * 0.0008, z * 0.0008, 4)) - 20);
    }
    return h;
  }
}

const COLS = [0, 0.35, 1.1, 2.1, 3.6, 5.6, 8, 11, 15, 20, 26, 33, 42, 53, 67, 85, 108, 122, 137, 155, 175, 199, 225, 256, 290, 327, 365];
const LAT = [...COLS.map((c) => -EDGE - c).reverse(), ...COLS.map((c) => EDGE + c)];
export const CHUNK = 96;

function groundMaterial(noise: THREE.Texture, T: Theme) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.75 });
  const shrub = new THREE.Color(T.ground.shrub);
  return patch(m, 'ground' + (T.road.kerb ? 'k' : ''), (s) => {
    Object.assign(s.uniforms, { nz: { value: noise }, soil: { value: texture('soil') }, soilN: { value: texture('soil-n') }, rockT: { value: texture('rock') }, rockN: { value: texture('rock-n') }, shrubC: { value: shrub }, shrubs: { value: T.ground.shrubs } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 info; varying vec3 vW, vN3, vI;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position,1.)).xyz; vN3 = normal; vI = info;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vN3, vI; uniform sampler2D nz, soil, soilN, rockT, rockN; uniform vec3 shrubC; uniform float shrubs; float gRock; vec2 gUv, gSide;')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float dist=length(vW-cameraPosition), far=smoothstep(25.,140.,dist);
        vec4 b=texture2D(nz,vW.xz*.031), c=texture2D(nz,vW.xz*.0043);
        vec3 an=abs(vN3); gSide=an.x>an.z?vec2(vW.z,vW.y):vec2(vW.x,vW.y);
        gRock=smoothstep(.35,.65,vI.z+(b.g-.5)*.5);
        vec3 s1=texture2D(soil,vW.xz*.42).rgb, s2=texture2D(soil,vW.zx*.093+.3).rgb;
        float l=dot(mix(s1*s2*7.,s2*2.4,far),vec3(.3,.5,.2))*2.4;
        vec3 r1=texture2D(rockT,gSide*.16).rgb, r2=texture2D(rockT,gSide.yx*.037+.4).rgb;
        float rl=dot(mix(r1*r2*4.4,r2*2.1,far),vec3(.33));
        float tex=mix(mix(l,1.,.3),rl*2.0,gRock);
        #ifdef PAVED
          float pave=smoothstep(3.75,3.7,vI.x); vec2 slab=abs(fract(vec2(vI.x*1.6,vI.y*1.6))-.5); float joint=smoothstep(.5,.47,max(slab.x,slab.y));
          tex=mix(tex,(.72+.3*b.r)*(.6+.4*mix(1.,joint,exp(-dist*.05)))*(.75+.4*c.g),pave);
        #endif
        diffuseColor.rgb *= clamp(tex,.15,2.4)*(.74+b.g*.52)*(.76+c.b*.48);
        float sh=smoothstep(.58,.66, b.r*.55+c.g*.5)*smoothstep(60.,190.,dist)*(1.-gRock*.6);
        diffuseColor.rgb=mix(diffuseColor.rgb, shrubC*(.6+b.g*.8), sh*shrubs*smoothstep(.62,.34,dot(vColor.rgb,vec3(.33))));`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        { vec2 g=(texture2D(soilN,vW.xz*.42).xy*2.-1.)*.9; vec3 bump=vec3(g.x,0.,g.y);
          vec2 k=(texture2D(rockN,gSide*.16).xy*2.-1.)*1.5; vec3 rb=an.x>an.z?vec3(0.,k.y,k.x):vec3(k.x,k.y,0.);
          #ifdef PAVED
            bump*=smoothstep(3.7,3.8,vI.x);
          #endif
          normal=normalize(normal+(viewMatrix*vec4(mix(bump,rb,gRock)*exp(-dist*.014),0.)).xyz); }`);
    if (T.road.kerb) s.fragmentShader = '#define PAVED\n' + s.fragmentShader;
  });
}

const STRIP = 4;
/** Corner points of the ground beside the road: rows along it, columns across it. */
export function strip(land: Land) {
  const track = land.track, p = { x: 0, y: 0, z: 0 }, q = { s: 0, d: 0, over: 0 }, W = LAT.length, rows = Math.floor((track.end + LEAD_IN - 4) / STRIP) + 1, pos = new Float32Array(rows * W * 3);
  // One column past the meeting line stays level, so that the crest between two stretches has no notches.
  const gap = LAT.map((_, j) => 0.5 + Math.abs(LAT[j]) - Math.min(Math.abs(LAT[j]), Math.abs(LAT[j - 1] ?? 1e9), Math.abs(LAT[j + 1] ?? 1e9)));
  for (let r = 0; r < rows; r++) for (let j = 0; j < W; j++) {
    const i = (r * W + j) * 3, far = Math.abs(LAT[j]); track.point(-LEAD_IN + r * STRIP, LAT[j], p); pos[i] = p.x; pos[i + 2] = p.z;
    if (far <= EDGE) { pos[i + 1] = p.y - 0.09; continue; }
    // On the inside of a bend the outer columns reach across to another stretch of road. They dive under it there.
    track.nearest(p.x, p.z, q); const crossed = q.over ? 0 : far - Math.abs(q.d);
    pos[i + 1] = land.height(p.x, p.z) - (j === 0 || j === W - 1 ? 14 : 0) - Math.min(70, Math.max(0, crossed - gap[j]) * 0.9);
  }
  return { pos, rows, W };
}

export function buildLand(land: Land, noise: THREE.Texture) {
  const group = new THREE.Group(), track = land.track, T = land.theme, G = T.ground, C = (x: string) => new THREE.Color(x);
  const mat = groundMaterial(noise, T);
  const base = C(G.base), alt = C(G.alt), dirt = C(G.dirt), verge = C(G.verge), rock = C(G.rock), green = C(G.green), snow = C('#dfe8f0'), wall = T.right.kind === 'wall';
  const c = new THREE.Color(), end = track.course.endHeight;
  const colour = (h: number, slope: number, e: number, right: boolean, x: number, z: number) => {
    const n = noise2(x * 0.05, z * 0.05), m = noise2(x * 0.012 + 7, z * 0.012);
    c.copy(base).lerp(alt, n * 0.7).lerp(green, smoothstep(0.55, 0.85, m) * 0.55).lerp(dirt, smoothstep(0.35, 0.8, slope) * 0.7);
    let r = smoothstep(0.7, 1.15, slope + (wall && right ? 0.12 : 0));
    if (T.sea) r = Math.max(r, smoothstep(9, 1, h));
    c.lerp(rock, r);
    if (T.hills.snow !== undefined) { const k = smoothstep(-60, 110, h - end - T.hills.snow + (n - 0.5) * 90) * smoothstep(1.5, 0.7, slope); c.lerp(snow, k); r *= 1 - k * 0.8; }
    if (e < 3.6) c.lerp(verge, T.road.kerb ? 1 : smoothstep(2.6 + n, 0.3, e));
    return r;
  };

  // Detailed strip beside the road, in chunks so that off-screen parts are skipped.
  const W = LAT.length, STEP = STRIP, { pos, rows } = strip(land), col = new Float32Array(rows * W * 3), info = new Float32Array(rows * W * 3);
  const nor = new Float32Array(pos.length), A = new THREE.Vector3(), B = new THREE.Vector3();
  const at = (r: number, j: number) => (Math.max(0, Math.min(rows - 1, r)) * W + Math.max(0, Math.min(W - 1, j))) * 3;
  for (let r = 0; r < rows; r++) for (let j = 0; j < W; j++) {
    const i = at(r, j), a = at(r + 1, j), b = at(r - 1, j), l = at(r, j - 1), k = at(r, j + 1), e = Math.abs(LAT[j]) - EDGE;
    A.set(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]);
    B.set(pos[k] - pos[l], pos[k + 1] - pos[l + 1], pos[k + 2] - pos[l + 2]);
    A.crossVectors(B, A).normalize(); if (A.y < 0) A.negate();
    nor[i] = A.x; nor[i + 1] = A.y; nor[i + 2] = A.z;
    info[i] = e; info[i + 1] = r * STEP; info[i + 2] = colour(pos[i + 1], (1 - A.y) * 2.6, e, LAT[j] > 0, pos[i], pos[i + 2]); c.toArray(col, i);
  }
  const per = CHUNK / STEP;
  for (let r0 = 0; r0 < rows - 1; r0 += per) {
    const r1 = Math.min(rows - 1, r0 + per), g = new THREE.BufferGeometry(), idx: number[] = [];
    for (let r = 0; r < r1 - r0; r++) for (let j = 0; j < W - 1; j++) {
      const a = r * W + j, b = a + 1, d = a + W, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    const cut = (s: Float32Array) => new THREE.BufferAttribute(s.slice(r0 * W * 3, (r1 + 1) * W * 3), 3);
    g.setAttribute('position', cut(pos)); g.setAttribute('normal', cut(nor)); g.setAttribute('color', cut(col)); g.setAttribute('info', cut(info)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; group.add(m);
  }

  // Coarse land out to the horizon.
  const N = 190, SIZE = 9000, mid = track.frame(track.length / 2), head = T.extras?.includes('headland'), ox = mid.x + (head ? 1200 : 0), oz = mid.z - (head ? 900 : 0);
  const g = new THREE.PlaneGeometry(SIZE, SIZE, N, N); g.rotateX(-Math.PI / 2);
  const gp = g.attributes.position as THREE.BufferAttribute, q = { s: 0, d: 0, over: 0 }, right: boolean[] = [];
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i) + ox, z = gp.getZ(i) + oz;
    track.nearest(x, z, q); right.push(q.d > 0);
    const e = Math.abs(q.d), under = !q.over && q.s > -LEAD_IN + 1 ? smoothstep(362, 285, e) : 0; // sinks gently below the detailed strip, so the join does not show on the skyline
    gp.setXYZ(i, x, land.height(x, z) - under * (34 + 50 * (1 - e / 370)), z);
  }
  g.computeVertexNormals();
  const gn = g.attributes.normal, gc = new Float32Array(gp.count * 3), gi = new Float32Array(gp.count * 3);
  for (let i = 0; i < gp.count; i++) { gi[i * 3] = 999; gi[i * 3 + 2] = colour(gp.getY(i), (1 - gn.getY(i)) * 2.2, 99, false, gp.getX(i), gp.getZ(i)); c.toArray(gc, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(gc, 3)); g.setAttribute('info', new THREE.BufferAttribute(gi, 3));
  group.add(new THREE.Mesh(g, mat));
  return group;
}
