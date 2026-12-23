import * as THREE from 'three';
import { LEAD_IN, ROAD_HALF, type Track } from '../core/track';
import { rng } from '../core/math';
import { patch } from './shared';
import { CHUNK } from './land';

const TILE = 24;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!] as const;
}

/** Asphalt with worn paint; colour in one image, shine in the other. */
function asphalt() {
  const W = 1024, H = 2048, [c, g] = canvas(W, H), r = rng(3), px = (m: number) => ((m + ROAD_HALF) / (2 * ROAD_HALF)) * W;
  g.fillStyle = '#4b4743'; g.fillRect(0, 0, W, H);
  // Tyre tracks polished darker, lane centres and edges lighter.
  for (const lane of [-2.1, 2.1]) for (const wheel of [-0.8, 0.8]) {
    const x = px(lane + wheel), gr = g.createLinearGradient(x - 60, 0, x + 60, 0);
    gr.addColorStop(0, 'rgba(28,26,25,0)'); gr.addColorStop(0.5, 'rgba(28,26,25,.34)'); gr.addColorStop(1, 'rgba(28,26,25,0)');
    g.fillStyle = gr; g.fillRect(x - 60, 0, 120, H);
  }
  for (let i = 0; i < 46; i++) {
    const x = r() * W, y = r() * H, s = 30 + r() * 150;
    for (const oy of [-H, 0, H]) {
      const gr = g.createRadialGradient(x, y + oy, 0, x, y + oy, s), k = r() > 0.5 ? '118,108,98' : '30,28,27';
      gr.addColorStop(0, `rgba(${k},.16)`); gr.addColorStop(1, `rgba(${k},0)`); g.fillStyle = gr; g.fillRect(x - s, y + oy - s, s * 2, s * 2);
    }
  }
  const line = (m: number, w: number, colour: string) => { g.fillStyle = colour; g.fillRect(px(m) - (w * W) / (4 * ROAD_HALF), 0, (w * W) / (2 * ROAD_HALF), H); };
  line(-0.13, 0.12, '#c98a1c'); line(0.13, 0.12, '#c98a1c');
  line(-4.2, 0.11, '#c9c2b4'); line(4.2, 0.11, '#c9c2b4');
  const im = g.getImageData(0, 0, W, H), d = im.data;
  const [rc, rg] = canvas(W / 2, H / 2), ri = rg.createImageData(W / 2, H / 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, n = r(), paint = d[i] > 150;
    let k = 0.78 + n * 0.44; if (n > 0.985) k = 1.75; if (n < 0.03) k = 0.45;
    if (paint && r() < 0.16) { d[i] = 84; d[i + 1] = 78; d[i + 2] = 72; }
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
    if (!(x & 1) && !(y & 1)) {
      const j = ((y >> 1) * (W >> 1) + (x >> 1)) * 4;
      ri.data[j] = 0; ri.data[j + 1] = paint ? 135 : 118 + n * 62 + (d[i] > 80 ? 14 : 0); ri.data[j + 2] = 0; ri.data[j + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0); rg.putImageData(ri, 0, 0);
  const tex = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv); t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  return { map: tex(c, true), rough: tex(rc, false) };
}

export function buildRoad(track: Track, noise: THREE.Texture) {
  const group = new THREE.Group(), { map, rough } = asphalt();
  const mat = new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0, envMapIntensity: 0.85 });
  patch(mat, 'road', (s) => {
    s.uniforms.nz = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D nz;')
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        float w1=texture2D(nz,vW.xz*.021).g, w2=texture2D(nz,vW.xz*.0053).b;
        roughnessFactor=clamp(roughnessFactor*(.72+w1*.5),.3,1.);
        diffuseColor.rgb*=.66+w1*.34+w2*.36;`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        { float e=.01; vec2 q=vW.xz*.9; float h0=texture2D(nz,q).r; vec3 g=vec3(texture2D(nz,q+vec2(e,0.)).r-h0,0.,texture2D(nz,q+vec2(0.,e)).r-h0);
          normal=normalize(normal-(viewMatrix*vec4(g*.55*exp(-length(vW-cameraPosition)*.02),0.)).xyz); }`);
  });

  const XS = [-ROAD_HALF - 0.25, -ROAD_HALF, -2.4, 0, 2.4, ROAD_HALF, ROAD_HALF + 0.25], W = XS.length, STEP = 2;
  const p = { x: 0, y: 0, z: 0 }, first = -LEAD_IN, rows = Math.floor((track.end + LEAD_IN) / STEP);
  for (let r0 = 0; r0 < rows; r0 += CHUNK / STEP) {
    const r1 = Math.min(rows, r0 + CHUNK / STEP), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = r0; r <= r1; r++) for (let j = 0; j < W; j++) {
      const s = first + r * STEP, lip = j === 0 || j === W - 1;
      track.point(s, XS[j], p); pos.push(p.x, p.y - (lip ? 0.16 : 0), p.z); uv.push((XS[j] + ROAD_HALF) / (2 * ROAD_HALF), s / TILE);
      if (r < r1 && j < W - 1) { const a = (r - r0) * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
  }

  // Tar repairs: thin dark lines wandering along the lanes.
  const r = rng(77), pos: number[] = [], idx: number[] = [];
  for (let s = -60; s < track.end - 60;) {
    const len = 12 + r() * 42, a0 = r() * 9, across = r() < 0.3;
    let d = (r() - 0.5) * 7;
    const base = pos.length / 3;
    const count = Math.floor(len / 0.5);
    for (let i = 0; i <= count; i++) {
      const w = 0.018 + 0.014 * r();
      if (across) { d = -ROAD_HALF + (i / count) * 2 * ROAD_HALF; } else d += (Math.sin(i * 0.23 + a0) * 0.07 + (r() - 0.5) * 0.12);
      d = Math.max(-4.5, Math.min(4.5, d));
      const at = across ? s + Math.sin(i * 0.4 + a0) * 0.25 + i * 0.05 : s + i * 0.5;
      for (const k of [-1, 1]) { track.point(at + (across ? k * w : 0), d + (across ? 0 : k * w), p); pos.push(p.x, p.y + 0.004, p.z); }
      if (i < count) { const b = base + i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    s += 9 + r() * 34;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const tar = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#0d0c0c', roughness: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  tar.receiveShadow = true; group.add(tar);

  group.add(chequer(track, 0, 0.6), chequer(track, track.length, 1.2));
  return group;
}

function chequer(track: Track, s: number, depth: number) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], n = 20, w = (2 * 4.1) / n, p = { x: 0, y: 0, z: 0 };
  const rows = Math.max(2, Math.round(depth / w));
  for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) {
    const b = pos.length / 3, k = (r + j) % 2 ? 0.62 : 0.03;
    for (const [a, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { track.point(s + (r + a) * w, -4.1 + (j + c) * w, p); pos.push(p.x, p.y + 0.006, p.z); col.push(k, k, k * 0.95); }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.receiveShadow = true; return m;
}
