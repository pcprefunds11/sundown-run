import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TownStyle } from '../core/courses';
import { rng } from '../core/math';
import { LEAD_IN, ROAD_HALF } from '../core/track';
import type { Land } from './land';
import { CHUNK } from './land';
import { patch } from './shared';

type G2 = CanvasRenderingContext2D;
interface Style { floor: number; bay: number; roof: 'flat' | 'gable'; walls: string[]; roofs: string[]; trim: string; lit: number; balcony: number; tank?: boolean; dome?: boolean; /** bay windows */ bow?: boolean; paint: (g: G2, m: G2, v: number, ground: boolean, r: () => number) => void }

// ---- Wall pictures: one bay wide, one floor high, 256 × 256. `m` marks glass (red), lamplight (green) and paintable wall (blue). ----
const fill = (g: G2, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const BLUE = '#0000ff', RED = '#ff0000', GREEN = '#00ff00', NONE = '#000000';
function wall(g: G2, m: G2, c = '#e4e0d8') { fill(g, c, 0, 0, 256, 256); fill(m, BLUE, 0, 0, 256, 256); }
function grime(g: G2, r: () => number, k: number) {
  for (let i = 0; i < 26; i++) { const x = r() * 256, w = 3 + r() * 20, h = 40 + r() * 190, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgba(52,44,34,${k * (0.3 + r() * 0.7)})`); gr.addColorStop(1, 'rgba(52,44,34,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, h); }
  const b = g.createLinearGradient(0, 190, 0, 256); b.addColorStop(0, 'rgba(50,42,34,0)'); b.addColorStop(1, `rgba(50,42,34,${k * 0.9})`); g.fillStyle = b; g.fillRect(0, 190, 256, 66);
}
function pane(g: G2, m: G2, x: number, y: number, w: number, h: number, frame: string, cols = 2, rows = 1, t = 7) {
  fill(g, frame, x - t, y - t, w + 2 * t, h + 2 * t); fill(m, NONE, x - t, y - t, w + 2 * t, h + 2 * t);
  const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h); gr.addColorStop(0, '#39444c'); gr.addColorStop(0.5, '#1b2126'); gr.addColorStop(1, '#0f1316'); g.fillStyle = gr; g.fillRect(x, y, w, h); fill(m, RED, x, y, w, h);
  for (let i = 1; i < cols; i++) { fill(g, frame, x + (w * i) / cols - 2.5, y, 5, h); fill(m, NONE, x + (w * i) / cols - 2.5, y, 5, h); }
  for (let i = 1; i < rows; i++) { fill(g, frame, x, y + (h * i) / rows - 2.5, w, 5); fill(m, NONE, x, y + (h * i) / rows - 2.5, w, 5); }
  g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x, y, w, 6); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x - t, y + h + t, w + 2 * t, 6);
}
const door = (g: G2, m: G2, x: number, y: number, w: number, h: number, c: string) => { fill(g, '#241f1a', x - 6, y - 6, w + 12, h + 6); fill(g, c, x, y, w, h); fill(m, NONE, x - 6, y - 6, w + 12, h + 6); g.fillStyle = 'rgba(0,0,0,.25)'; for (const [a, b] of [[0.14, 0.08], [0.14, 0.54]]) { g.fillRect(x + w * a, y + h * b, w * 0.3, h * 0.36); g.fillRect(x + w * 0.56, y + h * b, w * 0.3, h * 0.36); } };
const lines = (g: G2, step: number, c: string, up = false) => { g.fillStyle = c; for (let i = 0; i < 256; i += step) if (up) g.fillRect(i, 0, 2, 256); else g.fillRect(0, i, 256, 2); };
function shop(g: G2, m: G2, r: () => number, glow: string) {
  fill(g, '#17130f', 12, 66, 232, 190); fill(m, GREEN, 12, 66, 232, 190); const gr = g.createLinearGradient(0, 66, 0, 256); gr.addColorStop(0, glow); gr.addColorStop(1, '#2a1c12'); g.fillStyle = gr; g.fillRect(16, 70, 224, 186);
  for (let y = 0; y < 4; y++) for (let x = 18; x < 236; ) { const w = 7 + r() * 17, h = 14 + r() * 20; g.fillStyle = `hsl(${r() < 0.7 ? 8 + r() * 45 : r() * 360},${14 + r() * 34}%,${20 + r() * 34}%)`; g.fillRect(x, 112 + y * 42 - h, w, h); x += w + 1.5; }
  g.fillStyle = 'rgba(20,14,10,.75)'; for (let y = 0; y < 4; y++) g.fillRect(16, 112 + y * 42, 224, 4);
}

const STYLES: Record<TownStyle, Style> = {
  favela: {
    floor: 2.8, bay: 3, roof: 'flat', trim: '#d8cfc0', lit: 0.15, balcony: 0.2, tank: true, walls: ['#e07a4a', '#f0c24a', '#5aa9b8', '#e89a9a', '#7cb06a', '#f2e6cc', '#4a7fb5', '#c95a4a', '#e8b07a', '#b58ac0', '#f4f0e6'], roofs: ['#a85f42', '#8f877a', '#b0694a'],
    paint(g, m, v, ground, r) {
      wall(g, m); if (v % 4 === 3) { fill(m, NONE, 0, 0, 256, 256); fill(g, '#a85a3c', 0, 0, 256, 256); for (let y = 0; y < 16; y++) for (let x = 0; x < 9; x++) { const k = 0.8 + r() * 0.4; g.fillStyle = `rgb(${176 * k},${98 * k},${66 * k})`; g.fillRect(x * 30 - (y % 2) * 15, y * 16, 27, 13); } }
      if (ground) { door(g, m, 46, 82, 72, 174, ['#3f6a8a', '#7a3a2a', '#4a7a4a', '#e8e0d0'][v % 4]); pane(g, m, 158, 104, 62, 62, '#e8e0d0', 2, 1, 6); }
      else if (v % 2) { pane(g, m, 84, 82, 88, 80, '#ece6da', 2, 1, 8); } else { pane(g, m, 34, 88, 64, 74, '#ece6da', 2, 1, 7); pane(g, m, 158, 88, 64, 74, '#ece6da', 2, 1, 7); }
      grime(g, r, 0.42);
    },
  },
  victorian: {
    floor: 3.3, bay: 2.9, roof: 'gable', bow: true, trim: '#f4efe6', lit: 0.18, balcony: 0, walls: ['#d9a7a0', '#a9c0b0', '#e6d6a8', '#9db4c9', '#e8ddcf', '#c9a27a', '#b7a8c4', '#d9c0a0', '#8fa89a', '#e2b98f'], roofs: ['#4e4a48', '#5a4a42', '#444a50'],
    paint(g, m, v, ground, r) {
      wall(g, m, '#ece6dc'); lines(g, 13, 'rgba(0,0,0,.16)');
      if (ground) { if (v % 2) { fill(g, '#f2ede4', 24, 76, 208, 180); fill(m, NONE, 24, 76, 208, 180); fill(g, ['#8a4a3a', '#d8d2c4', '#4a5a6a', '#6a7a5a'][v >> 1], 36, 88, 184, 168); g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 4; i++) g.fillRect(36, 88 + i * 42, 184, 4); } else { door(g, m, 88, 66, 80, 160, ['#2c4a5a', '#7a2a24', '#3a5a3a', '#4a3a2a'][v >> 1]); fill(g, '#f4efe6', 66, 44, 124, 18); fill(g, '#cfc8bc', 70, 226, 116, 30); fill(m, NONE, 66, 44, 124, 18); fill(m, NONE, 70, 226, 116, 30); } }
      else { const two = v % 2; for (const x of two ? [34, 146] : [84]) { fill(g, '#faf6ee', x - 16, 40, (two ? 76 : 88) + 32, 16); fill(m, NONE, x - 16, 40, (two ? 76 : 88) + 32, 16); pane(g, m, x, 64, two ? 76 : 88, 142, '#faf6ee', 1, 2, 11); } fill(g, '#faf6ee', 0, 238, 256, 18); fill(m, NONE, 0, 238, 256, 18); fill(g, 'rgba(0,0,0,.28)', 0, 0, 256, 6); }
      grime(g, r, 0.12);
    },
  },
  apartments: {
    floor: 3.4, bay: 3, roof: 'flat', bow: true, trim: '#e9e3d6', lit: 0.18, balcony: 0, walls: ['#d9d2c4', '#c9c0b0', '#e6e0d4', '#bfb8ac', '#d8c6ae', '#cfd0cc', '#c8b49c'], roofs: ['#8d8880', '#7c7872'],
    paint(g, m, v, ground, r) {
      wall(g, m, '#ece8e0'); if (ground) { for (let y = 60; y < 256; y += 32) fill(g, 'rgba(0,0,0,.18)', 0, y, 256, 3); } else lines(g, 64, 'rgba(0,0,0,.05)');
      if (ground) { if (v % 3 === 0) { fill(g, '#f0ece2', 34, 60, 188, 196); fill(m, NONE, 34, 60, 188, 196); fill(g, ['#5a4636', '#4a5a5e', '#7c7a72'][v % 3], 46, 72, 164, 184); g.fillStyle = 'rgba(0,0,0,.22)'; for (let i = 0; i < 5; i++) g.fillRect(46, 72 + i * 37, 164, 4); } else if (v % 3 === 1) { fill(g, '#f0ece2', 64, 40, 128, 216); fill(m, NONE, 64, 40, 128, 216); door(g, m, 84, 70, 88, 186, ['#3a2c22', '#2c3a44'][v & 1]); } else pane(g, m, 62, 84, 132, 106, '#efeae0', 2, 2, 10); }
      else { const two = v % 2; for (const x of two ? [40, 146] : [78]) { const w = two ? 70 : 100; fill(g, '#f6f2ea', x - 16, 40, w + 32, 14); fill(m, NONE, x - 16, 40, w + 32, 14); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 14, 54, w + 28, 5); pane(g, m, x, 66, w, 134, '#f3efe6', two ? 1 : 2, 2, 9); fill(g, '#e6e0d4', x - 14, 208, w + 28, 9); } fill(g, 'rgba(0,0,0,.14)', 0, 246, 256, 10); fill(g, 'rgba(255,255,255,.25)', 0, 238, 256, 6); }
      grime(g, r, 0.3);
    },
  },
  chalet: {
    floor: 2.8, bay: 3, roof: 'gable', trim: '#5a3c24', lit: 0.2, balcony: 1, walls: ['#8a5a34', '#73482a', '#9c6c42', '#6a4630'], roofs: ['#4a4644', '#5c4a3e', '#6a6460'],
    paint(g, m, v, ground, r) {
      if (ground) { fill(g, '#ece7dc', 0, 0, 256, 256); fill(m, NONE, 0, 0, 256, 256); if (v % 3) pane(g, m, 78, 84, 100, 92, '#5a3c24', 2, 2, 9); else door(g, m, 84, 74, 88, 182, '#5a3a22'); grime(g, r, 0.16); return; }
      wall(g, m, '#d8cfc4'); lines(g, 24, 'rgba(0,0,0,.36)'); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(30,18,8,${r() * 0.16})`; g.fillRect(r() * 200, r() * 256, 40 + r() * 80, 2); }
      pane(g, m, 84, 70, 88, 98, '#efe8da', 2, 2, 8); const s = ['#3f6a3a', '#8a2a24', '#3f6a3a', '#e6dcc8'][v % 4]; for (const x of [42, 180]) { fill(g, s, x, 64, 34, 110); fill(m, NONE, x, 64, 34, 110); g.fillStyle = 'rgba(0,0,0,.2)'; for (let y = 70; y < 170; y += 10) g.fillRect(x + 4, y, 26, 3); }
      for (let i = 0; i < 70; i++) { g.fillStyle = r() < 0.55 ? `hsl(${350 + r() * 20},75%,${45 + r() * 15}%)` : '#3d6a2c'; g.beginPath(); g.arc(80 + r() * 96, 176 + r() * 18, 4 + r() * 4, 0, 7); g.fill(); } fill(m, NONE, 74, 170, 108, 30);
    },
  },
  cyclades: {
    floor: 2.9, bay: 3.2, roof: 'flat', trim: '#fbf8f2', lit: 0.2, balcony: 0.1, dome: true, walls: ['#fbf8f2', '#f8f3ea', '#fdfbf6', '#f4e6d2', '#f2d9c4'], roofs: ['#f4f0e8', '#ece6da'],
    paint(g, m, v, ground, r) {
      wall(g, m, '#fbf9f4'); const b = ['#2a62a8', '#e9e4da', '#3f86b0', '#8a7456'][v % 4]; if (!ground && v % 4 === 3) { g.fillStyle = 'rgba(60,54,50,.55)'; g.beginPath(); g.moveTo(66, 236); g.lineTo(66, 130); g.arc(128, 130, 62, Math.PI, 0); g.lineTo(190, 236); g.fill(); fill(m, NONE, 60, 60, 136, 180); pane(g, m, 100, 112, 56, 122, '#2a62a8', 2, 3, 6); }
      if (ground && v % 2 === 0) { g.fillStyle = b; g.beginPath(); g.moveTo(92, 256); g.lineTo(92, 118); g.arc(128, 118, 36, Math.PI, 0); g.lineTo(164, 256); g.fill(); fill(m, NONE, 90, 82, 76, 174); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(126, 90, 4, 166); } else if (v % 4 !== 3) { pane(g, m, 104, 92, 48, 70, b, 2, 2, 6); if (v % 4 === 0) for (const x of [66, 164]) { fill(g, b, x, 86, 26, 86); fill(m, NONE, x, 86, 26, 86); } }
      grime(g, r, 0.05);
    },
  },
  bamboo: {
    floor: 2.6, bay: 2.8, roof: 'gable', trim: '#8a6a3c', lit: 0.1, balcony: 0, walls: ['#c9a566', '#b8925a', '#d8b87c', '#8fb0a0', '#c98a6a'], roofs: ['#9aa0a4', '#a8623e', '#7f8f96', '#b0a898'],
    paint(g, m, v, ground, r) {
      wall(g, m, '#e6dcc4'); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? 'rgba(80,52,20,.26)' : `rgba(255,240,200,${r() * 0.2})`; g.fillRect(x * 16, y * 16, 15, 15); }
      for (const x of [0, 246]) { fill(g, '#6a4a28', x, 0, 10, 256); fill(m, NONE, x, 0, 10, 256); }
      if (v % 3 === 0) door(g, m, 88, 66, 82, 190, '#6b4a2c'); else if (v % 3 === 1) shop(g, m, r, '#d89a55'); else { fill(g, '#1f1812', 78, 84, 100, 76); fill(m, RED, 78, 84, 100, 76); fill(g, '#8a6a3c', 72, 78, 112, 7); }
      void ground;
    },
  },
  nordic: {
    floor: 2.8, bay: 2.9, roof: 'gable', trim: '#f0f0ee', lit: 0.75, balcony: 0, walls: ['#a8322a', '#e8e6e0', '#33495a', '#c9973a', '#8a2a24'], roofs: ['#2c3036', '#7a2a24', '#3a4a44'],
    paint(g, m, v, ground, r) { wall(g, m, '#ece8e2'); lines(g, 14, 'rgba(0,0,0,.2)', true); if (ground && v % 3 === 0) door(g, m, 90, 78, 76, 178, '#e8e4da'); else pane(g, m, 86, 84, 84, 88, '#f6f4ee', 2, 2, 9); grime(g, r, 0.08); },
  },
};

function facades(st: Style) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = 1024; return [c, c.getContext('2d')!] as const; }, [ca, g] = mk(), [cb, m] = mk(), r = rng(st.floor * 100 + st.walls.length);
  for (let i = 0; i < 16; i++) { for (const q of [g, m]) { q.save(); q.beginPath(); q.rect((i % 4) * 256, (i >> 2) * 256, 256, 256); q.clip(); q.translate((i % 4) * 256, (i >> 2) * 256); } st.paint(g, m, i % 8, i >= 8, r); g.restore(); m.restore(); }
  const t = (c: HTMLCanvasElement, srgb: boolean) => { const x = new THREE.CanvasTexture(c); x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
  return [t(ca, true), t(cb, false)] as const;
}

/** Collects quads for one stretch of town. */
class Mesh3 {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; b: number[] = [];
  private a = new THREE.Vector3(); private c = new THREE.Vector3();
  quad(p: THREE.Vector3[], uv: number[], col: THREE.Color, info: readonly number[]) {
    this.a.subVectors(p[1], p[0]); this.c.subVectors(p[3], p[0]); this.a.cross(this.c).normalize();
    for (const i of [0, 1, 2, 0, 2, 3]) { const q = p[i]; this.pos.push(q.x, q.y, q.z); this.nor.push(this.a.x, this.a.y, this.a.z); this.uv.push(uv[i * 2], uv[i * 2 + 1]); this.col.push(col.r, col.g, col.b); this.b.push(info[0], info[1], info[2], info[3]); }
  }
  build(mat: THREE.Material, extra = true) {
    const g = new THREE.BufferGeometry(), at = (n: string, a: number[], k: number) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); at('position', this.pos, 3); at('normal', this.nor, 3); at('uv', this.uv, 2); at('color', this.col, 3); if (extra) at('bld', this.b, 4);
    const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; return o;
  }
}
const PLAIN = [-1, -1, 0, 0] as const, UV0 = [0, 0, 0, 0, 0, 0, 0, 0];

function facadeMaterial(st: Style, night: boolean) {
  const [map, mask] = facades(st), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, emissive: '#ffffff' });
  m.userData.own = [map, mask];
  return patch(m, 'facade' + night + !!st.dome, (s) => {
    Object.assign(s.uniforms, { atlas: { value: map }, marks: { value: mask }, litK: { value: st.lit }, power: { value: night ? 1 : 0.16 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 bld; varying vec4 vB; varying vec2 vF; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = bld; vF = uv; vW = position;')
      .replace('#include <uv_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vB; varying vec2 vF; varying vec3 vW; uniform sampler2D atlas, marks; uniform float litK, power; vec3 gMark, gLit; float h3(vec3 p){ p=fract(p*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }`)
      .replace('#include <color_fragment>', /* glsl */ `gMark=vec3(0.); gLit=vec3(0.);
        vec2 cell=floor(vF), f=fract(vF); vec3 tint=vColor.rgb;
        if(vB.x<-.5 || cell.y<0. || cell.y>=vB.z){ diffuseColor.rgb=tint*(vB.x<-.5?1.:cell.y<0.?${st.dome ? '.90' : '.62'}:.92); }
        else { float wB=floor(vB.w+.5), id=floor((cell.y<.5?vB.y:mod(floor(vB.x+.5)+floor(h3(vec3(cell.x,wB,7.))*2.)*4.,8.))+.5); vec2 at=(vec2(mod(id,4.),3.-floor(id/4.))+f*.984+.008)/4.;
          vec2 dx=dFdx(vF)/4., dy=dFdy(vF)/4.; vec3 c=textureGrad(atlas,at,dx,dy).rgb; gMark=textureGrad(marks,at,dx,dy).rgb;
          diffuseColor.rgb=c*mix(vec3(1.),tint,clamp(gMark.b,0.,1.));
          float on=step(h3(vec3(cell,wB)),litK); vec3 warm=mix(vec3(1.,.72,.40),vec3(.82,.92,1.),step(.72,h3(vec3(cell.yx,wB+3.))));
          gLit=warm*gMark.r*on*(.55+.45*f.y)*1.25*power+c*gMark.g*2.1*power; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,gMark.r); ')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=gLit;');
  });
}

export function buildTown(land: Land, reach = 1) {
  const group = new THREE.Group(), T = land.theme, track = land.track; if (!T.town) return group;
  const st = STYLES[T.town.style], night = !!T.sky.night, mat = facadeMaterial(st, night), r = rng(track.course.seed * 31 + 5), chunks = new Map<number, Mesh3>();
  const col = (h: string, k = 1) => new THREE.Color(h).multiplyScalar(k), V = THREE.Vector3, trim = col(st.trim), p = { x: 0, y: 0, z: 0 }, bell: THREE.BufferGeometry[] = [];
  const pick = <X,>(l: X[]) => l[Math.floor(r() * l.length)];
  const kept: { x: number; z: number; q: number }[] = [];

  for (const row of T.town.rows) for (const side of row.side ? [row.side] : [-1, 1]) for (let s = -130; s < track.end - 40; s += row.every) {
    if (r() > (row.chance ?? 0.9) || (row.d > 40 && r() > reach)) continue;
    const at = s + r() * row.every * 0.25, bays = Math.max(1, Math.round((row.every * (0.72 + r() * 0.24)) / st.bay)), w = Math.min(bays, 7) * st.bay * (row.every < 10 ? 0.98 : 0.94), deep = Math.max(5.2, st.bay * (2 + Math.floor(r() * 2)));
    const front = row.d + r() * row.spread, d = side * (ROAD_HALF + front + deep / 2), f = track.frame(at); track.point(at, d, p);
    if (at > track.length - 30 && T.sea && row.d > 20) continue;
    const near = track.nearest(p.x, p.z); if (Math.abs(near.d) < ROAD_HALF + Math.min(front, 7) + deep * 0.42) continue;
    const q = Math.max(w, deep) * 0.55; if (kept.some((k) => (k.x - p.x) ** 2 + (k.z - p.z) ** 2 < (k.q + q) ** 2 * (st.dome ? 0.46 : 0.72))) continue; kept.push({ x: p.x, z: p.z, q });
    const cx = p.x, cz = p.z, turn = row.d > 18 ? (r() - 0.5) * 0.25 : 0, hx = Math.cos(f.heading + turn), hz = Math.sin(f.heading + turn), fx = hz, fz = -hx; // right and forward of the road
    const out = (a: number, b: number, y: number) => new V(cx + fx * a - hx * side * b, y, cz + fz * a - hz * side * b); // a along the front, b towards the road
    const hs = [[-w / 2, -deep / 2], [w / 2, -deep / 2], [w / 2, deep / 2], [-w / 2, deep / 2]].map(([a, b]) => { const v = out(a, b, 0); return land.height(v.x, v.z); }), base = hs[2] * 0.5 + hs[3] * 0.5, low = Math.min(...hs), high = Math.max(...hs);
    if (low < 2 || (high - low > (st.dome ? 19 : 15))) continue;
    const y0 = Math.max(base, (base + high) / 2 - 1.2) + 0.05, dig = y0 - low + 1.5, floors = row.floors[0] + Math.floor(r() * (row.floors[1] - row.floors[0] + 1)), top = y0 + floors * st.floor, tint = col(pick(st.walls), 0.86 + r() * 0.2), seed = Math.floor(r() * 900), info = [Math.floor(r() * 8), 8 + Math.floor(r() * 8), floors, seed];
    const key = Math.floor((at + LEAD_IN) / CHUNK); let g = chunks.get(key); if (!g) chunks.set(key, (g = new Mesh3()));
    const flat = st.roof === 'flat', lid = flat ? 0.75 : 0, v0 = -dig / st.floor, v1 = floors + lid / st.floor, nb = Math.max(1, Math.round(w / st.bay)), nd = Math.max(1, Math.round(deep / st.bay));
    const C = (a: number, b: number, y: number) => out(a * w / 2, b * deep / 2, y);
    const face = (a0: number, b0: number, a1: number, b1: number, n: number) => g!.quad([C(a0, b0, y0 - dig), C(a1, b1, y0 - dig), C(a1, b1, top + lid), C(a0, b0, top + lid)], [0, v0, n, v0, n, v1, 0, v1], tint, info);
    face(-1, 1, 1, 1, nb); face(1, 1, 1, -1, nd); face(1, -1, -1, -1, nb); face(-1, -1, -1, 1, nd);
    const box = (a: number, b: number, y: number, x: number, z: number, h: number, c: THREE.Color) => {
      const P = (i: number, j: number, k: number) => out(a + (i * x) / 2, b + (j * z) / 2, y + k * h);
      for (const l of [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]]) g!.quad([P(l[0][0], l[0][1], 0), P(l[1][0], l[1][1], 0), P(l[1][0], l[1][1], 1), P(l[0][0], l[0][1], 1)], UV0, c, PLAIN);
      g!.quad([P(-1, 1, 1), P(1, 1, 1), P(1, -1, 1), P(-1, -1, 1)], UV0, c, PLAIN); g!.quad([P(-1, 1, 0), P(1, 1, 0), P(1, -1, 0), P(-1, -1, 0)], UV0, c.clone().multiplyScalar(0.6), PLAIN);
    };
    const roof = col(pick(st.roofs), 0.85 + r() * 0.3), close = row.d < 24;
    if (flat) {
      g.quad([C(-1, 1, top + 0.1), C(1, 1, top + 0.1), C(1, -1, top + 0.1), C(-1, -1, top + 0.1)], UV0, roof, PLAIN);
      if (st.tank && r() < 0.6) { const a = (r() - 0.5) * w * 0.5, b = (r() - 0.5) * deep * 0.5; if (T.town.style === 'favela') box(a, b, top + 0.1, 1.2, 1.2, 1.1, col('#3a6fa8')); else { box(a, b, top + 0.1, 2.2, 2.2, 2.3, tint.clone().multiplyScalar(0.9)); if (r() < 0.6) box(a, b, top + 2.4, 1.3, 1.3, 1.2, col('#24282c')); } }
      if (close) box(0, deep / 2 + 0.06, top + lid - 0.12, w + 0.16, 0.3, 0.16, trim);
      if (st.dome && r() < (row.d < 14 ? 0.34 : 0.2)) { // blue dome on a white drum, with a small cross
        const R = Math.min(w, deep) * 0.42, at2 = out(0, 0, top + 0.1), N2 = 20, ring = (q: number, y: number) => new V(at2.x + Math.cos(q) * R, at2.y + y, at2.z + Math.sin(q) * R), white = col('#fbf8f2', 0.94);
        for (let i = 0; i < N2; i++) { const a0 = (i / N2) * 6.2832, a1 = ((i + 1) / N2) * 6.2832; g.quad([ring(a1, 0), ring(a0, 0), ring(a0, R * 0.62), ring(a1, R * 0.62)], UV0, i % 5 === 2 ? col('#2b3a4c') : white, PLAIN); }
        bell.push(new THREE.SphereGeometry(R * 1.03, 24, 12, 0, 6.2832, 0, Math.PI / 2).translate(at2.x, at2.y + R * 0.62, at2.z)); box(0, 0, top + R * 1.62, 0.09, 0.09, 0.9, white); box(0, 0, top + R * 1.62 + 0.5, 0.5, 0.09, 0.09, white);
      }
    } else {
      const over = T.town.style === 'chalet' ? 1.1 : 0.45, rise = (T.town.style === 'victorian' ? 0.9 : T.town.style === 'chalet' ? 0.42 : 0.62) * w * 0.5, W2 = w / 2 + over, D2 = deep / 2 + over, drop = (rise * over) / (w / 2), th = 0.16;
      for (const y of [0, th]) { g.quad([out(-W2, D2, top - drop + y), out(0, D2, top + rise + y), out(0, -D2, top + rise + y), out(-W2, -D2, top - drop + y)], UV0, y ? roof : trim, PLAIN); g.quad([out(0, D2, top + rise + y), out(W2, D2, top - drop + y), out(W2, -D2, top - drop + y), out(0, -D2, top + rise + y)], UV0, y ? roof : trim, PLAIN); }
      for (const b of [D2, -D2]) for (const a of [-1, 1]) g.quad([out(a * W2, b, top - drop), out(0, b, top + rise), out(0, b, top + rise + th * 1.6), out(a * W2, b, top - drop + th * 1.6)], UV0, trim, PLAIN);
      for (const b of [1, -1]) g.quad([C(-1, b, top - 0.01), C(1, b, top - 0.01), out(0, (b * deep) / 2, top + rise), out(0, (b * deep) / 2, top + rise)], UV0, tint, PLAIN);
      if (r() < 0.6 && T.town.style !== 'bamboo') box(w * 0.22, -deep * 0.15, top, 0.7, 0.7, rise + 0.9, col('#8a6a5a'));
    }
    if (close) for (let i = 1; i < floors; i++) {
      const y = y0 + i * st.floor;
      if (st.balcony && r() < st.balcony) { const bw = T.town.style === 'chalet' ? w * 0.98 : st.bay * (1 + Math.floor(r() * nb)) * 0.95, a = T.town.style === 'chalet' ? 0 : (r() - 0.5) * (w - bw), depth = 1.1, rail = T.town.style === 'chalet' ? col('#6a4424') : trim; box(a, deep / 2 + depth / 2, y - 0.12, bw, depth, 0.14, trim.clone().multiplyScalar(0.8)); box(a, deep / 2 + depth, y + 0.86, bw, 0.07, 0.09, rail); for (let k = 0; k <= Math.floor(bw / 0.5); k++) box(a - bw / 2 + 0.03 + (k * (bw - 0.06)) / Math.floor(bw / 0.5), deep / 2 + depth, y, 0.05, 0.05, 0.88, rail); }
      if (st.bow && i === 1) { const a = (r() < 0.5 ? -1 : 1) * w * 0.22, h = (floors - 1) * st.floor, x = 2.7, z = 0.95, P = (i2: number, j: number, yy: number) => out(a + (i2 * x) / 2, deep / 2 + j * z, yy); g.quad([P(-0.62, 1, y), P(0.62, 1, y), P(0.62, 1, y + h), P(-0.62, 1, y + h)], [0, 1, 1, 1, 1, floors, 0, floors], tint, info); for (const k of [-1, 1]) g.quad(k < 0 ? [P(-1, 0, y), P(-0.62, 1, y), P(-0.62, 1, y + h), P(-1, 0, y + h)] : [P(0.62, 1, y), P(1, 0, y), P(1, 0, y + h), P(0.62, 1, y + h)], [0.25, 1, 0.75, 1, 0.75, floors, 0.25, floors], tint, info); box(a, deep / 2 + 0.5, y - 0.2, x + 0.2, 1.2, 0.2, trim); box(a, deep / 2 + 0.5, y + h, x + 0.3, 1.25, 0.22, trim); }
    }
    if (close && st.bow) box(0, deep / 2 + 0.12, top - 0.25, w + 0.25, 0.5, 0.35, trim);
    if (close && T.town.style === 'bamboo') { box(0, deep / 2 + 0.9, y0 + 2.2, w + 0.6, 1.9, 0.06, roof); for (const a of [-1, 1]) box((a * w) / 2, deep / 2 + 1.7, y0 - 1.2, 0.09, 0.09, 3.4, col('#7a5a34')); }
  }
  for (const g of chunks.values()) group.add(g.build(mat));
  if (bell.length) { const m = new THREE.MeshPhysicalMaterial({ color: '#2a68b0', roughness: 0.35, clearcoat: 0.5 }); const o = new THREE.Mesh(mergeGeometries(bell)!, m); o.castShadow = true; group.add(o); }
  return group;
}

/** Soft patch of light lying on the road. */
function glowMaterial() {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vU; varying vec3 vC; varying float vD; void main(){ vU=uv; vC=color; vec4 p=modelViewMatrix*vec4(position,1.); vD=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying vec2 vU; varying vec3 vC; varying float vD; void main(){ vec2 p=vU*2.-1.; float a=exp(-p.x*p.x*3.2-p.y*p.y*2.6)-.045; gl_FragColor=vec4(vC*max(a,0.)*.62*exp(-vD*.006),1.); }' });
  return m;
}

export interface Lamp { s: number; at: THREE.Vector3 }
export function buildLamps(land: Land): { group: THREE.Group; lamps: Lamp[] } {
  const group = new THREE.Group(), lamps: Lamp[] = [], T = land.theme, track = land.track; if (!T.lamps) return { group, lamps };
  const c = new THREE.Color(T.lampColor ?? '#ffd9a0'), pools = new Mesh3(), p = { x: 0, y: 0, z: 0 }, parts = new Mesh3(), V = THREE.Vector3, steel = new THREE.Color('#5a5e64'); let k = 0;
  const heads = new Mesh3();
  for (let s = -80; s < track.end; s += T.lamps, k++) {
    const side = k % 2 ? 1 : -1, h = track.frame(s).heading, rx = Math.cos(h), rz = Math.sin(h), fx = Math.sin(h), fz = -Math.cos(h), at = (d: number, y: number, a = 0) => { track.point(s, side * d, p); return new V(p.x + fx * a, p.y + y, p.z + fz * a); };
    const bar = (a: THREE.Vector3, b: THREE.Vector3, w: number) => { for (const [x, z] of [[rx, rz], [fx, fz]]) parts.quad([a.clone().add(new V(-x * w, 0, -z * w)), a.clone().add(new V(x * w, 0, z * w)), b.clone().add(new V(x * w, 0, z * w)), b.clone().add(new V(-x * w, 0, -z * w))], UV0, steel, PLAIN); };
    bar(at(ROAD_HALF + 1.2, -0.2), at(ROAD_HALF + 1.2, 6.4), 0.06); bar(at(ROAD_HALF + 1.2, 6.35), at(3.5, 6.75), 0.045);
    heads.quad([at(3.2, 6.7, -0.14), at(4.2, 6.62, -0.14), at(4.2, 6.62, 0.14), at(3.2, 6.7, 0.14)], UV0, c, PLAIN);
    const P = (ds: number, d: number) => { track.point(s + ds, side * d, p); return new V(p.x, p.y + 0.014, p.z); }; pools.quad([P(-11, -4.6), P(-11, 7), P(11, 7), P(11, -4.6)], [0, 0, 1, 0, 1, 1, 0, 1], c.clone().multiplyScalar(0.34), PLAIN);
    lamps.push({ s, at: at(3.4, 6.3) });
  }
  group.add(parts.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), false), heads.build(new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 6.5), side: THREE.DoubleSide }), false), pools.build(glowMaterial(), false));
  return { group, lamps };
}

/** Banner over the road at the start and the finish, and paper flags in Bangladesh. */
export function buildBanners(land: Land) {
  const group = new THREE.Group(), track = land.track, p = { x: 0, y: 0, z: 0 }, V = THREE.Vector3;
  const banner = (s: number, text: string, sub: string) => {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 220; const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 2048, 0); gr.addColorStop(0, '#f4501c'); gr.addColorStop(1, '#ff9a2e'); g.fillStyle = gr; g.fillRect(0, 0, 2048, 220);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { g.fillStyle = (x + y) % 2 ? '#f3ead8' : '#161412'; g.fillRect(x * 44, y * 44, 44, 44); g.fillRect(2048 - 220 + x * 44, y * 44, 44, 44); }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 150px "Barlow Condensed", Arial Narrow, sans-serif'; g.fillText(text, 1024, 102); g.font = '600 44px Barlow, sans-serif'; g.fillText(sub, 1024, 192);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: land.theme.sky.night ? 0.8 : 0.25, roughness: 0.8 }); m.userData.own = [t];
    const f = track.frame(s), o = new THREE.Group(); o.position.set(f.x, f.y, f.z); o.rotation.y = -f.heading; const W = 2 * track.half + 3.4, h = W / 9.3, steel = new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.5, metalness: 0.5 });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(W, h), m); plate.position.y = 5.6; o.add(plate); const back = plate.clone(); back.rotation.y = Math.PI; back.position.z = -0.12; o.add(back);
    for (const x of [-1, 1]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 8.2, 8), steel); q.position.set((x * W) / 2, 2.4, -0.06); q.castShadow = true; o.add(q); } plate.castShadow = true; group.add(o);
  };
  banner(-7, track.course.name.toUpperCase(), track.course.place); banner(track.length, 'FINISH', 'SUNDOWN RUN');
  if (land.theme.extras?.includes('bunting')) {
    const g = new Mesh3(), cols = ['#0b7a4a', '#d8232a', '#f2b01e', '#2468b0', '#e8e4d8', '#c83a8a'].map((x) => new THREE.Color(x)), cord = new THREE.Color('#2a2622'); let k = 0;
    for (let s = 60; s < track.length - 60; s += 95) { const at = (t: number) => { track.point(s + t * 3, (t * 2 - 1) * (ROAD_HALF + 3), p); return new V(p.x, p.y + 5.9 - 4 * t * (1 - t) * 0.75, p.z); }; const N = 30; for (let i = 0; i < N; i++) { const a = at(i / N), b = at((i + 1) / N), m = at((i + 0.5) / N); m.y -= 0.42; g.quad([a, b, m, m], UV0, cols[k++ % 6], PLAIN); const u = new V(0, 0.02, 0); g.quad([a, b, b.clone().add(u), a.clone().add(u)], UV0, cord, PLAIN); } }
    group.add(g.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), false));
  }
  return group;
}
