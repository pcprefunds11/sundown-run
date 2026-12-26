import type { VehicleKind } from './courses';
import { rng } from './math';
import type { Track } from './track';

/** A car standing at the kerb. `dir` is the way it faces: 1 = down the hill. */
export interface Parked { s: number; d: number; dir: 1 | -1; kind: VehicleKind; color: number }

/** The pieces of street between two crossings, kerb to kerb, from behind the start to where the houses end. */
export function blocksOf(track: Track): { from: number; to: number; /** a street crosses at this end */ open: [boolean, boolean] }[] {
  const S = track.course.theme.street!, stop = streetEnd(track), out: ReturnType<typeof blocksOf> = []; let from = -136, open = false;
  for (const c of track.crossings) { if (c > stop) break; out.push({ from, to: c - S.cross, open: [open, true] }); from = c + S.cross; open = true; }
  out.push({ from, to: stop, open: [open, false] }); return out;
}
/** The last house: here the street runs out onto the waterfront. */
export const streetEnd = (track: Track) => track.length + 74;

/** The same cars stand there in every race, so everybody sees them and they can be drawn all at once. */
export function parkedCars(track: Track): Parked[] {
  const T = track.course.theme, S = T.street; if (!S) return []; const r = rng(track.course.seed * 53 + 7), out: Parked[] = [];
  const kinds: VehicleKind[] = ['sedan', 'coupe', 'estate', 'hatch', 'sedan', 'taxi', 'pickup', 'suv', 'coupe', 'van', 'estate', 'hatch', 'sedan', 'van'], long: Partial<Record<VehicleKind, number>> = { pickup: 5.9, van: 5.3 };
  for (const b of blocksOf(track)) for (const side of [-1, 1] as const) for (let s = b.from + 9.5; s < b.to - 10;) {
    const kind = kinds[Math.floor(r() * kinds.length)], len = long[kind] ?? 5.35; if (r() < 0.2 || s + len > b.to - 7) { s += 2.5 + r() * 5; continue; }
    out.push({ s: s + len / 2, d: side * (S.park + (r() - 0.5) * 0.14), dir: side, kind, color: Math.floor(r() * T.paints.length) }); s += len + 0.35 + r() * 0.8;
  }
  return out.sort((a, b) => a.s - b.s);
}
