import * as THREE from 'three';

const urls = import.meta.glob('../assets/*.{webp,bin}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (file: string) => { const u = urls[`../assets/${file}`]; if (!u) throw new Error(`Missing file ${file}`); return u; };

export type BodyKind = 'm' | 'f';
export interface Body { parts: Record<string, THREE.BufferGeometry>; joints: Record<string, [number, number, number]> }

const images = new Map<string, HTMLImageElement>();
export const bodies = {} as Record<BodyKind, Body>;

async function bytes(u: string) {
  if (u.startsWith('data:')) { const s = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }
  const r = await fetch(u); if (!r.ok) throw new Error(`Could not load ${u}`); return r.arrayBuffer();
}

interface PartInfo { n: number; i: number; lo: number[]; hi: number[]; pos: number; nor: number; uv: number; si: number; sw: number; idx: number }

/** Skinned mesh parts packed by the export script: a JSON header, then raw arrays. */
function readBody(buf: ArrayBuffer): Body {
  const size = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as { joints: Body['joints']; parts: Record<string, PartInfo> };
  const base = 4 + size, parts: Body['parts'] = {};
  for (const [name, p] of Object.entries(meta.parts)) {
    const q = new Uint16Array(buf, base + p.pos, p.n * 4), pos = new Float32Array(p.n * 3);
    for (let i = 0; i < p.n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = p.lo[k] + (q[i * 4 + k] / 65535) * (p.hi[k] - p.lo[k]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + p.nor, p.n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, base + p.uv, p.n * 2), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, base + p.si, p.n * 4), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, base + p.sw, p.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, base + p.idx, p.i), 1));
    g.computeBoundingBox(); parts[name] = g;
  }
  return { parts, joints: meta.joints };
}

/** Loads every picture and model. Call once, before building the stage. */
export async function loadAssets(progress: (part: number) => void = () => {}) {
  const files = Object.keys(urls).map((k) => k.slice(k.lastIndexOf('/') + 1)); let done = 0;
  await Promise.all(files.map(async (f) => {
    if (f.endsWith('.bin')) bodies[f.includes('-f') ? 'f' : 'm'] = readBody(await bytes(url(f)));
    else { const i = new Image(); i.src = url(f); await i.decode(); images.set(f.replace('.webp', ''), i); }
    progress(++done / files.length);
  }));
}

export const image = (name: string) => { const i = images.get(name); if (!i) throw new Error(`Picture ${name} is not loaded`); return i; };

const textures = new Map<string, THREE.Texture>();
/** Shared texture. Colour pictures are sRGB; names ending in -n or -ao hold plain numbers. */
export function texture(name: string) {
  let t = textures.get(name);
  if (!t) {
    t = new THREE.Texture(image(name)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true;
    if (!/-(n|ao)$/.test(name)) t.colorSpace = THREE.SRGBColorSpace;
    textures.set(name, t);
  }
  return t;
}
