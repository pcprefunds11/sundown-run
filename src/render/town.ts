import * as THREE from 'three';
import type { Guard, TownStyle } from '../core/courses';
import { noise2, rng } from '../core/math';
import { LEAD_IN, ROAD_HALF } from '../core/track';
import type { Land } from './land';
import { CHUNK } from './land';
import { boulder, rockMaterial } from './plants';
import { patch } from './shared';

type G2 = CanvasRenderingContext2D;
interface Style { floor: number; bay: number; roof: 'flat' | 'gable'; walls: string[]; roofs: string[]; trim: string; lit: number; balcony: number; tank?: boolean; dome?: boolean; signs?: string[]; paint: (g: G2, m: G2, v: number, ground: boolean, r: () => number) => void }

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
function shutter(g: G2, m: G2, c: string) { fill(g, c, 14, 62, 228, 194); fill(m, NONE, 14, 62, 228, 194); for (let y = 62; y < 256; y += 9) fill(g, 'rgba(0,0,0,.24)', 14, y, 228, 3); }
function shop(g: G2, m: G2, r: () => number, glow: string) {
  fill(g, '#17130f', 12, 66, 232, 190); fill(m, GREEN, 12, 66, 232, 190); const gr = g.createLinearGradient(0, 66, 0, 256); gr.addColorStop(0, glow); gr.addColorStop(1, '#2a1c12'); g.fillStyle = gr; g.fillRect(16, 70, 224, 186);
  for (let y = 0; y < 4; y++) for (let x = 18; x < 236; ) { const w = 7 + r() * 17, h = 14 + r() * 20; g.fillStyle = `hsl(${r() < 0.7 ? 8 + r() * 45 : r() * 360},${14 + r() * 34}%,${20 + r() * 34}%)`; g.fillRect(x, 112 + y * 42 - h, w, h); x += w + 1.5; }
  g.fillStyle = 'rgba(20,14,10,.75)'; for (let y = 0; y < 4; y++) g.fillRect(16, 112 + y * 42, 224, 4);
}

const STYLES: Record<TownStyle, Style> = {
  dhaka: {
    floor: 3.1, bay: 3.1, roof: 'flat', trim: '#cfc7b8', lit: 0.2, balcony: 0.5, tank: true, walls: ['#e8d9b4', '#d99a7c', '#a9c4b4', '#e6e0d2', '#c9b28e', '#d9b0b0', '#93aebf', '#cdbfa8', '#e0c27a', '#b9b4aa'], roofs: ['#8f877a', '#9c9486'],
    signs: ['ফার্মেসি', 'মিষ্টি', 'চা', 'বই ঘর', 'টেলিকম', 'দর্জি', 'হোটেল', 'মুদি দোকান'],
    paint(g, m, v, ground, r) {
      if (ground) { wall(g, m); if (v % 3 === 0) shutter(g, m, ['#4f6f86', '#7d8f7c', '#8c5a3c'][v % 3]); else if (v % 3 === 1) shop(g, m, r, '#e8b465'); else shutter(g, m, ['#51705a', '#a8a49a', '#345a78'][(v >> 1) % 3]); fill(g, '#8d857a', 0, 44, 256, 14); fill(m, NONE, 0, 44, 256, 14); grime(g, r, 0.45); return; }
      wall(g, m); if (v % 4 === 3) { fill(g, '#4b443c', 20, 46, 216, 168); fill(m, NONE, 20, 46, 216, 168); pane(g, m, 146, 70, 62, 140, '#5a4a3a', 1, 2, 5); fill(g, '#b7b0a4', 12, 206, 232, 12); g.strokeStyle = '#c9c4b8'; g.lineWidth = 4; for (let x = 18; x < 242; x += 13) { g.beginPath(); g.moveTo(x, 146); g.lineTo(x, 206); g.stroke(); } fill(g, '#d9d4c8', 12, 142, 232, 7); g.fillStyle = `hsl(${r() * 360},55%,55%)`; g.fillRect(44, 152, 32, 46); g.fillStyle = `hsl(${r() * 360},50%,65%)`; g.fillRect(84, 152, 24, 38); }
      else { const w = v % 4 === 1 ? 150 : 96, x = 128 - w / 2; pane(g, m, x, 78, w, 104, '#7a6a55', v % 4 === 1 ? 3 : 2, 2, 6); g.strokeStyle = 'rgba(190,184,172,.8)'; g.lineWidth = 2.5; for (let q = x + 9; q < x + w; q += 13) { g.beginPath(); g.moveTo(q, 78); g.lineTo(q, 182); g.stroke(); } fill(g, '#c4bcae', x - 20, 56, w + 40, 12); fill(g, 'rgba(0,0,0,.3)', x - 20, 68, w + 40, 9); if (v % 4 === 2) { fill(g, '#d8d6d0', 198, 150, 44, 32); fill(m, NONE, 198, 150, 44, 32); g.fillStyle = '#6a6a68'; g.beginPath(); g.arc(218, 166, 12, 0, 7); g.fill(); } }
      grime(g, r, 0.5); fill(g, 'rgba(70,62,52,.5)', 0, 0, 256, 6);
    },
  },
  tokyo: {
    floor: 3.2, bay: 3, roof: 'flat', trim: '#8a8a8c', lit: 0.52, balcony: 0.25, tank: true, walls: ['#b8b4ae', '#9aa0a6', '#c9c2b6', '#8d8580', '#a8a49e', '#74787e', '#b59f8c', '#d0ccc4'], roofs: ['#55555a', '#626266'],
    signs: ['ラーメン', '居酒屋', '酒', 'カラオケ', '薬', '珈琲', '寿司', 'ホテル'],
    paint(g, m, v, ground, r) {
      if (ground) { wall(g, m, '#c8c4be'); if (v % 4 === 3) shutter(g, m, '#8c9094'); else shop(g, m, r, ['#ffe9c0', '#d8f0ff', '#ffd9a0'][v % 3]); if (v % 4 === 1) { fill(g, '#e8f2f8', 172, 96, 64, 160); fill(m, GREEN, 172, 96, 64, 160); for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) { g.fillStyle = `hsl(${r() * 360},75%,50%)`; g.fillRect(178 + x * 11, 104 + y * 26, 8, 19); } } fill(g, ['#b3262a', '#1f4f7a', '#2c6a4a', '#d8a32a'][v % 4], 0, 24, 256, 36); fill(m, GREEN, 0, 24, 256, 36); return; }
      wall(g, m, '#d6d2cc'); lines(g, 16, 'rgba(0,0,0,.07)'); lines(g, 32, 'rgba(0,0,0,.06)', true);
      if (v % 4 === 0) pane(g, m, 10, 70, 236, 120, '#5a5e62', 3, 1, 5); else if (v % 4 === 1) pane(g, m, 4, 30, 248, 206, '#3c4248', 2, 2, 4); else if (v % 4 === 2) { pane(g, m, 60, 60, 136, 176, '#74787c', 2, 1, 5); fill(g, '#b9b7b2', 0, 176, 256, 64); fill(m, BLUE, 0, 176, 256, 64); fill(g, 'rgba(0,0,0,.25)', 0, 172, 256, 5); } else { pane(g, m, 38, 78, 70, 92, '#6a6e72', 1, 1, 5); pane(g, m, 150, 78, 70, 92, '#6a6e72', 1, 1, 5); }
      grime(g, r, 0.22);
    },
  },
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
    floor: 3.3, bay: 2.9, roof: 'gable', trim: '#f4efe6', lit: 0.18, balcony: 0, walls: ['#d9a7a0', '#a9c0b0', '#e6d6a8', '#9db4c9', '#e8ddcf', '#c9a27a', '#b7a8c4', '#d9c0a0', '#8fa89a', '#e2b98f'], roofs: ['#4e4a48', '#5a4a42', '#444a50'],
    paint(g, m, v, ground, r) {
      wall(g, m, '#ece6dc'); lines(g, 13, 'rgba(0,0,0,.16)');
      if (ground) { if (v % 2) { fill(g, '#f2ede4', 24, 76, 208, 180); fill(m, NONE, 24, 76, 208, 180); fill(g, ['#8a4a3a', '#d8d2c4', '#4a5a6a', '#6a7a5a'][v >> 1], 36, 88, 184, 168); g.fillStyle = 'rgba(0,0,0,.2)'; for (let i = 0; i < 4; i++) g.fillRect(36, 88 + i * 42, 184, 4); } else { door(g, m, 88, 66, 80, 160, ['#2c4a5a', '#7a2a24', '#3a5a3a', '#4a3a2a'][v >> 1]); fill(g, '#f4efe6', 66, 44, 124, 18); fill(g, '#cfc8bc', 70, 226, 116, 30); fill(m, NONE, 66, 44, 124, 18); fill(m, NONE, 70, 226, 116, 30); } }
      else { const two = v % 2; for (const x of two ? [34, 146] : [84]) { fill(g, '#faf6ee', x - 16, 40, (two ? 76 : 88) + 32, 16); fill(m, NONE, x - 16, 40, (two ? 76 : 88) + 32, 16); pane(g, m, x, 64, two ? 76 : 88, 142, '#faf6ee', 1, 2, 11); } fill(g, '#faf6ee', 0, 238, 256, 18); fill(m, NONE, 0, 238, 256, 18); fill(g, 'rgba(0,0,0,.28)', 0, 0, 256, 6); }
      grime(g, r, 0.12);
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
      wall(g, m, '#fbf9f4'); const b = ['#2a62a8', '#2f74b8', '#3f86b0', '#245a94'][v % 4];
      if (ground && v % 2 === 0) { g.fillStyle = b; g.beginPath(); g.moveTo(92, 256); g.lineTo(92, 118); g.arc(128, 118, 36, Math.PI, 0); g.lineTo(164, 256); g.fill(); fill(m, NONE, 90, 82, 76, 174); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(126, 90, 4, 166); } else if (v % 4 !== 3) { pane(g, m, 100, 92, 56, 74, b, 2, 2, 7); for (const x of [66, 164]) { fill(g, b, x, 86, 26, 86); fill(m, NONE, x, 86, 26, 86); } }
      grime(g, r, 0.05);
    },
  },
  kasbah: {
    floor: 3, bay: 3.2, roof: 'flat', trim: '#b87a52', lit: 0.12, balcony: 0, walls: ['#c98a5c', '#b8754a', '#d29a6c', '#c07f56', '#d8a880'], roofs: ['#b57a50', '#a86c44'],
    paint(g, m, v, ground, r) {
      wall(g, m, '#e8dccc'); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,50,24' : '255,235,210'},${r() * 0.13})`; g.fillRect(r() * 256, r() * 256, 5 + r() * 34, 2 + r() * 7); }
      if (ground && v % 3 === 0) { g.fillStyle = '#4a2c1a'; g.beginPath(); g.moveTo(88, 256); g.lineTo(88, 124); g.arc(128, 124, 40, Math.PI, 0); g.lineTo(168, 256); g.fill(); fill(m, NONE, 88, 84, 80, 172); } else if (v % 3 !== 2) { pane(g, m, 108, 100, 40, 58, '#8a5a38', 1, 2, 6); } else { fill(g, 'rgba(70,36,16,.6)', 60, 96, 24, 34); fill(g, 'rgba(70,36,16,.6)', 172, 96, 24, 34); }
      if (!ground && v % 2) { g.fillStyle = 'rgba(80,42,20,.5)'; for (let x = 8; x < 250; x += 24) { g.beginPath(); g.moveTo(x, 30); g.lineTo(x + 9, 16); g.lineTo(x + 18, 30); g.lineTo(x + 9, 44); g.fill(); } }
      grime(g, r, 0.2);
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
  cottage: {
    floor: 2.8, bay: 2.9, roof: 'gable', trim: '#f4f0e8', lit: 0.2, balcony: 0, walls: ['#f0ebe0', '#d8c48a', '#9fb4b8', '#b55a44', '#c9d0c0'], roofs: ['#5a4a42', '#4a4e54', '#6a3a30'],
    paint(g, m, v, ground, r) { wall(g, m, '#efeae0'); lines(g, 12, 'rgba(0,0,0,.15)'); if (ground && v % 3 === 0) door(g, m, 90, 70, 76, 186, '#7a3a2a'); else { pane(g, m, 88, 76, 80, 100, '#fbf8f0', 1, 2, 9); for (const x of [50, 176]) { fill(g, '#3f5a4a', x, 70, 26, 112); fill(m, NONE, x, 70, 26, 112); } } grime(g, r, 0.08); },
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
  return patch(m, 'facade' + night, (s) => {
    Object.assign(s.uniforms, { atlas: { value: map }, marks: { value: mask }, litK: { value: st.lit }, power: { value: night ? 1 : 0.16 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 bld; varying vec4 vB; varying vec2 vF; varying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = bld; vF = uv; vW = position;')
      .replace('#include <uv_vertex>', '');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec4 vB; varying vec2 vF; varying vec3 vW; uniform sampler2D atlas, marks; uniform float litK, power; vec3 gMark, gLit; float h3(vec3 p){ p=fract(p*vec3(.1031,.11369,.13787)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }`)
      .replace('#include <color_fragment>', /* glsl */ `gMark=vec3(0.); gLit=vec3(0.);
        vec2 cell=floor(vF), f=fract(vF); vec3 tint=vColor.rgb;
        if(vB.x<-.5 || cell.y<0. || cell.y>=vB.z){ diffuseColor.rgb=tint*(vB.x<-.5?1.:cell.y<0.?.62:.92); }
        else { float wB=floor(vB.w+.5), id=floor((cell.y<.5?vB.y:mod(floor(vB.x+.5)+floor(h3(vec3(cell.x,wB,7.))*2.)*4.,8.))+.5); vec2 at=(vec2(mod(id,4.),3.-floor(id/4.))+f*.984+.008)/4.;
          vec2 dx=dFdx(vF)/4., dy=dFdy(vF)/4.; vec3 c=textureGrad(atlas,at,dx,dy).rgb; gMark=textureGrad(marks,at,dx,dy).rgb;
          diffuseColor.rgb=c*mix(vec3(1.),tint,clamp(gMark.b,0.,1.));
          float on=step(h3(vec3(cell,wB)),litK); vec3 warm=mix(vec3(1.,.72,.40),vec3(.82,.92,1.),step(.72,h3(vec3(cell.yx,wB+3.))));
          gLit=warm*gMark.r*on*(.55+.45*f.y)*1.25*power+c*gMark.g*2.1*power; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,gMark.r); ')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=gLit;');
  });
}

function signSheet(words: string[]) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d')!, r = rng(12), cols: string[] = [];
  const back = ['#c8202a', '#0f4f9a', '#f2f2ea', '#e8a51c', '#0f7a4a', '#16161a', '#d8357a', '#f4f0e0'], ink = ['#ffffff', '#ffe95a', '#c8202a', '#1a1a1a', '#ffffff', '#ff5a8a', '#ffffff', '#0f4f9a'];
  for (let i = 0; i < 8; i++) { // left half: wide boards, right half: tall ones
    const y = i * 128; g.fillStyle = back[i]; g.fillRect(0, y, 512, 128); g.strokeStyle = ink[i]; g.lineWidth = 8; g.strokeRect(8, y + 8, 496, 112); g.fillStyle = ink[i]; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = 88; do { g.font = `700 ${px}px "Noto Sans Bengali", "Noto Sans JP", "Hiragino Sans", sans-serif`; px -= 6; } while (g.measureText(words[i]).width > 440 && px > 20); g.fillText(words[i], 256, y + 68);
    const x = 512 + (i % 4) * 128, y1 = i < 4 ? 0 : 512; g.fillStyle = back[(i + 3) % 8]; g.fillRect(x, y1, 128, 512); g.fillStyle = ink[(i + 3) % 8]; const t = [...words[i]].slice(0, 5); g.font = '700 84px "Noto Sans JP", "Hiragino Sans", "Noto Sans Bengali", sans-serif'; if (/[\u0980-\u09ff]/.test(words[i])) { g.save(); g.translate(x + 64, y1 + 256); g.rotate(Math.PI / 2); g.fillText(words[i], 0, 0); g.restore(); } else t.forEach((ch, k) => g.fillText(ch, x + 64, y1 + 256 + (k - (t.length - 1) / 2) * 96)); cols.push(back[i]); void r;
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { t, cols, tall: back.map((_, i) => back[(i + 3) % 8]) };
}

export function buildTown(land: Land, reach = 1) {
  const group = new THREE.Group(), T = land.theme, track = land.track; if (!T.town) return group;
  const st = STYLES[T.town.style], night = !!T.sky.night, mat = facadeMaterial(st, night), r = rng(track.course.seed * 31 + 5), chunks = new Map<number, Mesh3>(), signs = new Mesh3(), glows = new Mesh3(), sheet = st.signs ? signSheet(st.signs) : null;
  const col = (h: string, k = 1) => new THREE.Color(h).multiplyScalar(k), V = THREE.Vector3, trim = col(st.trim), p = { x: 0, y: 0, z: 0 }, bell: THREE.BufferGeometry[] = [];
  const pick = <X,>(l: X[]) => l[Math.floor(r() * l.length)];
  const kept: { x: number; z: number; q: number }[] = [];

  for (const row of T.town.rows) for (const side of row.side ? [row.side] : [-1, 1]) for (let s = -130; s < track.end - 40; s += row.every) {
    if (r() > (row.chance ?? 0.9) || (row.d > 40 && r() > reach)) continue;
    const at = s + r() * row.every * 0.25, bays = Math.max(1, Math.round((row.every * (0.72 + r() * 0.24)) / st.bay)), w = Math.min(bays, 7) * st.bay * (row.every < 10 ? 0.98 : 0.94), deep = Math.max(5.2, st.bay * (2 + Math.floor(r() * 2)));
    const front = row.d + r() * row.spread, d = side * (ROAD_HALF + front + deep / 2), f = track.frame(at); track.point(at, d, p);
    if (at > track.length - 30 && T.sea && row.d > 20) continue;
    const near = track.nearest(p.x, p.z); if (Math.abs(near.d) < ROAD_HALF + Math.min(front, 7) + deep * 0.42) continue;
    const q = Math.max(w, deep) * 0.55; if (kept.some((k) => (k.x - p.x) ** 2 + (k.z - p.z) ** 2 < (k.q + q) ** 2 * 0.72)) continue; kept.push({ x: p.x, z: p.z, q });
    const cx = p.x, cz = p.z, turn = row.d > 18 ? (r() - 0.5) * 0.25 : 0, hx = Math.cos(f.heading + turn), hz = Math.sin(f.heading + turn), fx = hz, fz = -hx; // right and forward of the road
    const out = (a: number, b: number, y: number) => new V(cx + fx * a - hx * side * b, y, cz + fz * a - hz * side * b); // a along the front, b towards the road
    const hs = [[-w / 2, -deep / 2], [w / 2, -deep / 2], [w / 2, deep / 2], [-w / 2, deep / 2]].map(([a, b]) => { const v = out(a, b, 0); return land.height(v.x, v.z); }), base = hs[2] * 0.5 + hs[3] * 0.5, low = Math.min(...hs), high = Math.max(...hs);
    if (low < 2 || (high - low > 15)) continue;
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
      if (st.dome && r() < 0.16) bell.push(new THREE.SphereGeometry(Math.min(w, deep) * 0.36, 22, 12, 0, 6.2832, 0, Math.PI / 2).translate(...(out(0, 0, top + 0.2).toArray() as [number, number, number])));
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
      if (T.town.style === 'victorian' && i === 1) { const a = (r() < 0.5 ? -1 : 1) * w * 0.22, h = (floors - 1) * st.floor, x = 2.7, z = 0.95, P = (i2: number, j: number, yy: number) => out(a + (i2 * x) / 2, deep / 2 + j * z, yy); g.quad([P(-0.62, 1, y), P(0.62, 1, y), P(0.62, 1, y + h), P(-0.62, 1, y + h)], [0, 1, 1, 1, 1, floors, 0, floors], tint, info); for (const k of [-1, 1]) g.quad(k < 0 ? [P(-1, 0, y), P(-0.62, 1, y), P(-0.62, 1, y + h), P(-1, 0, y + h)] : [P(0.62, 1, y), P(1, 0, y), P(1, 0, y + h), P(0.62, 1, y + h)], [0.25, 1, 0.75, 1, 0.75, floors, 0.25, floors], tint, info); box(a, deep / 2 + 0.5, y - 0.2, x + 0.2, 1.2, 0.2, trim); box(a, deep / 2 + 0.5, y + h, x + 0.3, 1.25, 0.22, trim); }
    }
    if (close && T.town.style === 'victorian') box(0, deep / 2 + 0.12, top - 0.25, w + 0.25, 0.5, 0.35, trim);
    if (close && T.town.style === 'dhaka') box(0, deep / 2 + 0.55, y0 + st.floor - 0.1, w, 1.1, 0.12, trim);
    if (close && T.town.style === 'bamboo') { box(0, deep / 2 + 0.9, y0 + 2.2, w + 0.6, 1.9, 0.06, roof); for (const a of [-1, 1]) box((a * w) / 2, deep / 2 + 1.7, y0 - 1.2, 0.09, 0.09, 3.4, col('#7a5a34')); }
    // Shop boards, and at night their light on the wet road.
    if (sheet && row.d < 12) {
      const board = (a: number, b: number, y: number, x: number, h: number, i: number, tall: boolean, sideOn: boolean) => {
        const u0 = tall ? 0.5 + (i % 4) * 0.125 : 0, v2 = tall ? (i < 4 ? 0.5 : 0) : 1 - (i + 1) / 8, du = tall ? 0.125 : 0.5, dv = tall ? 0.5 : 0.125, uv = [u0, v2, u0 + du, v2, u0 + du, v2 + dv, u0, v2 + dv], c = col('#ffffff');
        if (sideOn) { for (const k of [1, -1]) signs.quad([out(a + k * 0.09, b + (k * x) / 2, y), out(a + k * 0.09, b - (k * x) / 2, y), out(a + k * 0.09, b - (k * x) / 2, y + h), out(a + k * 0.09, b + (k * x) / 2, y + h)], uv, c, PLAIN); } else signs.quad([out(a - (x / 2) * side, b, y), out(a + (x / 2) * side, b, y), out(a + (x / 2) * side, b, y + h), out(a - (x / 2) * side, b, y + h)], uv, c, PLAIN);
        if (night) { const c2 = col(tall ? sheet.tall[i] : sheet.cols[i]).lerp(col('#ffffff'), 0.08).multiplyScalar(tall ? 0.8 : 0.55), P = (ds: number, dd: number) => { track.point(at + ds, side * dd, p); return new V(p.x, p.y + 0.012, p.z); }; glows.quad([P(-13, 1.1), P(-13, 4.6), P(5, 4.6), P(5, 1.1)], [0, 0, 1, 0, 1, 1, 0, 1], c2, PLAIN); }
      };
      if (r() < 0.8) board(0, deep / 2 + (T.town.style === 'dhaka' ? 1.14 : 0.1), y0 + st.floor - 0.15, Math.min(w * 0.85, 5.2), Math.min(w * 0.85, 5.2) / 4, Math.floor(r() * 8), false, false);
      if (r() < (night ? 0.75 : 0.35) && floors > 1) board((r() < 0.5 ? -1 : 1) * w * 0.42, deep / 2 + 0.62, y0 + st.floor + 0.3, 0.95, 3.8, Math.floor(r() * 8), true, true);
    }
  }
  for (const g of chunks.values()) group.add(g.build(mat));
  if (signs.pos.length && sheet) { const m = new THREE.MeshStandardMaterial({ map: sheet.t, emissiveMap: sheet.t, emissive: '#ffffff', emissiveIntensity: night ? 2.1 : 0.12, roughness: 0.6, side: THREE.DoubleSide }); m.userData.own = [sheet.t]; group.add(signs.build(m, false)); }
  if (glows.pos.length) group.add(glows.build(glowMaterial(), false));
  if (bell.length) { const m = new THREE.MeshPhysicalMaterial({ color: '#2a68b0', roughness: 0.35, clearcoat: 0.5 }); for (const b of bell) { const o = new THREE.Mesh(b, m); o.castShadow = true; group.add(o); } }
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

export function buildGuards(land: Land) {
  const group = new THREE.Group(), track = land.track, T = land.theme, p = { x: 0, y: 0, z: 0 }, V = THREE.Vector3;
  const make = (kind: Guard, side: number) => {
    const g = new Mesh3(), d0 = ROAD_HALF + 2.75, at = (s: number, d: number, y: number) => { track.point(s, side * d, p); return new V(p.x, land.heightAt(s, side * d0) + y, p.z); };
    const strip = (s0: number, s1: number, prof: [number, number][], c: THREE.Color[]) => { for (let i = 0; i < prof.length - 1; i++) g.quad([at(s0, prof[i][0], prof[i][1]), at(s1, prof[i][0], prof[i][1]), at(s1, prof[i + 1][0], prof[i + 1][1]), at(s0, prof[i + 1][0], prof[i + 1][1])], UV0, c[i % c.length], PLAIN); };
    const block = (s: number, len: number, wide: number, h0: number, h1: number, c: THREE.Color) => { strip(s - len / 2, s + len / 2, [[d0 - wide / 2, h0], [d0 - wide / 2, h1], [d0 + wide / 2, h1], [d0 + wide / 2, h0]], [c]); for (const e of [-1, 1]) g.quad([at(s + (e * len) / 2, d0 - wide / 2, h0), at(s + (e * len) / 2, d0 + wide / 2, h0), at(s + (e * len) / 2, d0 + wide / 2, h1), at(s + (e * len) / 2, d0 - wide / 2, h1)], UV0, c, PLAIN); };
    const C = (x: string) => new THREE.Color(x);
    if (kind === 'rail') { const a = C('#a8acb0'), b = C('#7e8286'); for (let s = -120; s < track.end - 6; s += 4) { strip(s, s + 4, [[d0, 0.36], [d0 - 0.07, 0.43], [d0 - 0.07, 0.5], [d0, 0.55], [d0 - 0.07, 0.6], [d0 - 0.07, 0.67], [d0, 0.74]], [a, a, b, b, a, a]); block(s, 0.1, 0.12, -0.4, 0.66, b); } }
    else if (kind === 'wall') for (let s = -120; s < track.end - 6; s += 4) { const c = C(T.town?.style === 'cyclades' ? '#f6f2ea' : '#c9bca8'); strip(s, s + 4, [[d0 - 0.18, -0.6], [d0 - 0.18, 0.62], [d0 - 0.24, 0.62], [d0 - 0.24, 0.74], [d0 + 0.24, 0.74], [d0 + 0.18, 0.62], [d0 + 0.18, -1.6]], [c]); }
    else if (kind === 'stone') for (let s = -120; s < track.end - 6; s += 2.6) { const k = 0.8 + noise2(s * 3.1, 2) * 0.4; block(s, 1.5, 0.42, -0.5, 0.62 + noise2(s * 1.7, 5) * 0.12, C('#a8a49a').multiplyScalar(k)); }
    else if (kind === 'posts') { const red = C('#b8241c'), white = C('#e9e5da'); for (let s = -120; s < track.end - 6; s += Math.abs(track.frame(s).curve) > 0.006 ? 3.2 : 7) for (let i = 0; i < 4; i++) block(s, 0.17, 0.17, i ? i * 0.24 : -0.5, (i + 1) * 0.24, i % 2 ? red : white); }
    group.add(g.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'rail' ? 0.4 : 0.9, metalness: kind === 'rail' ? 0.6 : 0, side: THREE.DoubleSide }), false));
  };
  if (T.guard.left) make(T.guard.left, -1); if (T.guard.right) make(T.guard.right, 1);
  return group;
}

/** Banner over the road at the start and the finish, and paper flags in Bangladesh. */
export function buildBanners(land: Land) {
  const group = new THREE.Group(), track = land.track, p = { x: 0, y: 0, z: 0 }, V = THREE.Vector3;
  const banner = (s: number, text: string, sub: string) => {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 220; const g = c.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 2048, 0); gr.addColorStop(0, '#f4501c'); gr.addColorStop(1, '#ff9a2e'); g.fillStyle = gr; g.fillRect(0, 0, 2048, 220);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { g.fillStyle = (x + y) % 2 ? '#f3ead8' : '#161412'; g.fillRect(x * 44, y * 44, 44, 44); g.fillRect(2048 - 220 + x * 44, y * 44, 44, 44); }
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 150px "Barlow Condensed", Arial Narrow, sans-serif'; g.fillText(text, 1024, 102); g.font = '600 44px Barlow, sans-serif'; g.fillText(sub, 1024, 192);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: land.theme.sky.night ? 0.8 : 0.25, roughness: 0.8 }); m.userData.own = [t];
    const f = track.frame(s), o = new THREE.Group(); o.position.set(f.x, f.y, f.z); o.rotation.y = -f.heading; const W = 2 * ROAD_HALF + 3.4, h = W / 9.3, steel = new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.5, metalness: 0.5 });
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

/** The one thing you remember about a place. */
export function buildLandmarks(land: Land) {
  const group = new THREE.Group(), T = land.theme, t = land.track, ex = t.x[t.n - 1], ez = t.z[t.n - 1], h = t.heading[t.n - 1], X = T.extras ?? [];
  const ahead = (a: number, b: number) => [ex + Math.sin(h) * a + Math.cos(h) * b, ez - Math.cos(h) * a + Math.sin(h) * b] as const, M = (c: string, rough = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
  const put = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = false; group.add(o); return o; };
  if (X.includes('bridge')) { // red suspension bridge across the bay
    const red = M('#b23a22'), yaw = -h + 0.18, L = 1900, [cx, cz] = ahead(1500, -60), g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = yaw; group.add(g); const add = (b: THREE.BufferGeometry, x: number, y: number, z = 0) => { const o = new THREE.Mesh(b, red); o.position.set(x, y, z); g.add(o); };
    add(new THREE.BoxGeometry(L * 1.3, 5, 16), 0, 62); for (const x of [-420, 420]) { for (const z of [-9, 9]) add(new THREE.BoxGeometry(9, 230, 6), x, 112, z); for (const y of [95, 135, 172, 208]) add(new THREE.BoxGeometry(8, 9, 20), x, y); }
    const cable: number[] = []; for (const z of [-9, 9]) { const y = (x: number) => { const u = Math.abs(x); return u <= 420 ? 72 + (152 * u * u) / (420 * 420) : Math.max(64, 224 - ((u - 420) / 420) * 160); }; for (let x = -840; x < 840; x += 14) for (const k of [0, 1.2, 2.4]) cable.push(x, y(x) + k, z, x + 14, y(x + 14) + k, z); for (let x = -826; x < 840; x += 14) cable.push(x, y(x), z, x, 62, z); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3)); g.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: '#8f3020' })));
  }
  if (X.includes('sugarloaf')) { const m = rockMaterial('#6f7358'); for (const [a, b, w, y, s] of [[1250, 260, 170, 330, 3], [1330, 560, 260, 170, 5], [1900, -420, 420, 210, 7], [900, -760, 120, 60, 9]] as const) { const [x, z] = ahead(a, b); put(boulder(s, 14, 8).applyMatrix4(new THREE.Matrix4().makeScale(w, y, w * 0.9)), m, x, 0, z); } }
  if (X.includes('windmill')) { const white = M('#f6f2ea'), wood = M('#6a4c30'), roof = M('#8a6a48'), r = rng(4); for (let i = 0; i < 5; i++) { const s = 140 + i * (t.length / 5.4), d = i % 2 ? 26 + r() * 8 : 20 + r() * 6, p = t.point(s, d, { x: 0, y: 0, z: 0 }), y = land.height(p.x, p.z), g = new THREE.Group(); g.position.set(p.x, y - 0.8, p.z); g.rotation.y = -t.frame(s).heading - 0.9; const add = (b: THREE.BufferGeometry, m: THREE.Material, py: number, pz = 0, rz = 0) => { const o = new THREE.Mesh(b, m); o.position.set(0, py, pz); o.rotation.z = rz; o.castShadow = true; g.add(o); }; add(new THREE.CylinderGeometry(2.1, 2.6, 7, 20), white, 3.5); add(new THREE.ConeGeometry(2.5, 2.2, 20), roof, 8.1); for (let k = 0; k < 6; k++) { add(new THREE.BoxGeometry(0.09, 8.6, 0.09), wood, 7, 2.9, (k * Math.PI) / 6); } add(new THREE.CircleGeometry(3.4, 12), new THREE.MeshStandardMaterial({ color: '#efe8da', side: THREE.DoubleSide, transparent: true, opacity: 0.55 }), 7, 2.95); group.add(g); } }
  if (T.town?.style === 'dhaka') { // ships and cranes in the harbour
    const hull = [M('#2c3a4a'), M('#8a2f24'), M('#24503f')], deck = M('#d8d4c8'), box = ['#b5452c', '#2d5d8f', '#c8a02a', '#3f7a52', '#8a8a86'].map((c) => M(c)), steel = M('#c8542a'), r = rng(9);
    for (let i = 0; i < 6; i++) { const [x, z] = ahead(330 + i * 150, (i % 2 ? -1 : 1) * (60 + r() * 330)), g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = r() * 3; const add = (w: number, y1: number, d: number, px: number, py: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, y1, d), m); o.position.set(px, py, 0); g.add(o); }; add(110, 13, 18, 0, 5, hull[i % 3]); add(12, 20, 16, -44, 20, deck); for (let k = 0; k < 9; k++) add(9, 3 + Math.floor(r() * 4) * 3, 16, -30 + k * 9.6, 15, box[Math.floor(r() * 5)]); group.add(g); }
    for (let i = 0; i < 4; i++) { const [x, z] = ahead(215, -230 + i * 62), y = 3, g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = -h; const add = (w: number, y1: number, d: number, px: number, py: number, pz: number, rx = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, y1, d), steel); o.position.set(px, py, pz); o.rotation.x = rx; g.add(o); }; for (const a of [-9, 9]) for (const b of [-8, 8]) add(1.4, 46, 1.4, a, 23, b); add(20, 2, 18, 0, 44, 0); add(3, 2.4, 92, 0, 47, -22); add(1.4, 26, 1.4, 0, 58, 4); add(0.7, 0.7, 60, 0, 58, -24, 0.42); group.add(g); }
  }
  return group;
}
