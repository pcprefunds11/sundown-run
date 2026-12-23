import * as THREE from 'three';

/** A tapered limb/body piece attached to one bone. `flat` squashes it front to back. */
export interface Blob { a: [number, number, number]; b: [number, number, number]; ra: number; rb: number; bone: number; flat?: number }
export interface Part { blobs: Blob[]; blend: number; cell: number; rough?: number; roughScale?: number; cut?: (x: number, y: number, z: number) => number }

function blobDist(q: Blob, x: number, y: number, z: number) {
  const f = q.flat ?? 1;
  const ax = q.a[0], ay = q.a[1], az = q.a[2] * 1;
  const bx = q.b[0] - ax, by = q.b[1] - ay, bz = q.b[2] - az;
  const px = x - ax, py = y - ay, pz = z - az;
  const l = bx * bx + by * by + bz * bz;
  const t = l > 0 ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l)) : 0;
  const dx = px - bx * t, dy = py - by * t, dz = (pz - bz * t) * f;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (q.ra + (q.rb - q.ra) * t);
}

const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const wob = (x: number, y: number, z: number) => Math.sin(x * 1.7 + y * 2.3 + Math.sin(z * 1.9 + y)) * Math.sin(y * 1.3 - z * 2.1 + Math.sin(x * 2.2)) + 0.5 * Math.sin(x * 3.1 - y * 4.7 + z * 2.7);

/** Turns blobs into one smooth skinned surface ("surface nets"). */
export function sculpt(p: Part): THREE.BufferGeometry {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const q of p.blobs) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], q.a[i] - q.ra, q.b[i] - q.rb) ; hi[i] = Math.max(hi[i], q.a[i] + q.ra, q.b[i] + q.rb);
  }
  const c = p.cell, pad = 3 * c;
  const nx = Math.ceil((hi[0] - lo[0] + 2 * pad) / c), ny = Math.ceil((hi[1] - lo[1] + 2 * pad) / c), nz = Math.ceil((hi[2] - lo[2] + 2 * pad) / c);
  const ox = lo[0] - pad, oy = lo[1] - pad, oz = lo[2] - pad;
  const dist = (x: number, y: number, z: number) => {
    let d = 1e9;
    for (const q of p.blobs) d = smin(d, blobDist(q, x, y, z), p.blend);
    if (p.rough && Math.abs(d) < 0.06) { const s = p.roughScale ?? 22; d += p.rough * wob(x * s, y * s, z * s); }
    return p.cut ? Math.max(d, p.cut(x, y, z)) : d;
  };
  const sx = nx + 1, sy = ny + 1, F = new Float32Array(sx * sy * (nz + 1));
  for (let k = 0, i = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let l = 0; l <= nx; l++, i++) F[i] = dist(ox + l * c, oy + j * c, oz + k * c);

  const id = new Int32Array(F.length).fill(-1), pos: number[] = [], idx: number[] = [];
  const at = (x: number, y: number, z: number) => (z * sy + y) * sx + x;
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const v = [0, 1, 2, 3, 4, 5, 6, 7].map((q) => F[at(x + (q & 1), y + ((q >> 1) & 1), z + (q >> 2))]);
    let inside = 0; for (const q of v) if (q < 0) inside++;
    if (!inside || inside === 8) continue;
    let mx = 0, my = 0, mz = 0, n = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) {
      const t = v[a] / (v[a] - v[b]);
      mx += (a & 1) + ((b & 1) - (a & 1)) * t; my += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; mz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    id[at(x, y, z)] = pos.length / 3;
    pos.push(ox + (x + mx / n) * c, oy + (y + my / n) * c, oz + (z + mz / n) * c);
  }
  const face = (a: number, b: number, cc: number, d: number, flip: boolean) => { if (flip) idx.push(a, cc, b, a, d, cc); else idx.push(a, b, cc, a, cc, d); };
  for (let z = 1; z < nz; z++) for (let y = 1; y < ny; y++) for (let x = 1; x < nx; x++) {
    const s = F[at(x, y, z)] < 0;
    if (s !== F[at(x + 1, y, z)] < 0) face(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !s);
    if (s !== F[at(x, y + 1, z)] < 0) face(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !s);
    if (s !== F[at(x, y, z + 1)] < 0) face(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !s);
  }

  const n = pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const by = new Map<number, number>();
    for (const q of p.blobs) {
      const w = Math.pow(1 / (Math.max(0, blobDist(q, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])) + 0.014), 3);
      by.set(q.bone, Math.max(by.get(q.bone) ?? 0, w));
    }
    const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, b) => a + b[1], 0);
    top.forEach(([b, w], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = w / sum; });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
