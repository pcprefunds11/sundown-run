import { describe, expect, it } from 'vitest';
import { COURSE_LIST } from '../src/core/courses';
import { Track } from '../src/core/track';
import { Land, strip } from '../src/render/land';

/** Every ground triangle is dropped onto the road: none may lie above it. */
function covered(land: Land) {
  const { pos, rows, W } = strip(land), track = land.track, CELL = 12, cells = new Map<string, { x: number; y: number; z: number; s: number }[]>(), bad = new Set<number>();
  for (let s = -100; s < track.end - 8; s += 3) for (const d of [-4, 0, 4]) { const p = track.point(s, d, { x: 0, y: 0, z: 0, s }), k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push(p); }
  const tri = (a: number, b: number, c: number) => {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [a, b, c].flatMap((i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-6) return;
    for (let i = Math.floor(Math.min(ax, bx, cx) / CELL); i <= Math.floor(Math.max(ax, bx, cx) / CELL); i++) for (let k = Math.floor(Math.min(az, bz, cz) / CELL); k <= Math.floor(Math.max(az, bz, cz) / CELL); k++) for (const p of cells.get(`${i},${k}`) ?? []) {
      const u = ((bz - cz) * (p.x - cx) + (cx - bx) * (p.z - cz)) / det, v = ((cz - az) * (p.x - cx) + (ax - cx) * (p.z - cz)) / det, w = 1 - u - v;
      if (u >= 0 && v >= 0 && w >= 0 && u * ay + v * by + w * cy > p.y - 0.01) bad.add(p.s);
    }
  };
  for (let r = 0; r < rows - 1; r++) for (let j = 0; j < W - 1; j++) { const a = r * W + j; tri(a, a + 1, a + W); tri(a + 1, a + W + 1, a + W); }
  return [...bad].sort((x, y) => x - y);
}

describe('ground', () => {
  it.each(COURSE_LIST.map((c) => c.id))('%s never covers the road', (id) => { expect(covered(new Land(new Track(id)))).toEqual([]); });
});
