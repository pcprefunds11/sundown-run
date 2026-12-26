import { COURSE_LIST, isCourse, type CourseId } from '../core/courses';
import type { Rider } from '../game/physics';

export const PROTOCOL = 7;
export const MAX_RIDERS = 4;
/** Seconds others can join before a race starts. */
export const JOIN_SECS = 10;
/** Once every place is taken there is nobody left to wait for. */
export const FULL_SECS = 3;
export const SEND_HZ = 15;

export interface PlayerInfo { id: string; name: string; look: number }
export interface Finish { id: string; time: number; points: number }
export type Phase = 'lobby' | 'racing';
/** `riders` are computer riders, driven by the host in public races when places stay empty. */
export interface Go { course: CourseId; seed: number; grid: string[]; riders: PlayerInfo[]; inMs: number }
export interface RoomState { code: string; open: boolean; phase: Phase; course: CourseId; host: string; players: PlayerInfo[]; startsIn: number | null }

/** race time, metres ridden over all laps, d, v, psi, lat, slide × direction, tuck, push, crash, nitro flame */
export type Pose = [number, number, number, number, number, number, number, number, number, number, number, number];

export type ToHost =
  | { k: 'hello'; p: number; name: string; look: number; now: boolean }
  | { k: 'pose'; pose: Pose }
  | { k: 'done'; time: number; points: number }
  | { k: 'ping'; at: number };
export type ToGuest =
  | { k: 'room'; you: string; room: RoomState }
  | ({ k: 'go' } & Go)
  | { k: 'poses'; all: Record<string, Pose> }
  | { k: 'done'; f: Finish }
  | { k: 'pong'; at: number }
  | { k: 'no'; why: 'full' | 'version' | 'busy' };

const r = (x: number, m: number) => Math.round(x * m) / m;
export const packPose = (t: number, a: Rider, total: number): Pose => [r(t, 1000), r(total, 100), r(a.d, 100), r(a.v, 100), r(a.psi, 1000), r(a.lat, 10), r(a.slide * a.slideDir, 100), r(a.tuck, 100), r(a.push, 10), r(a.crash, 10), r(a.boost, 10), r(a.h, 100)];

/** Everything from another browser is checked before use. */
export function readPose(x: unknown): Pose | null {
  if (!Array.isArray(x) || x.length !== 12 || !x.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const [t, s, d, v] = x as number[], h = x[11] as number;
  if (Math.abs(t) > 3600 || s < -200 || s > 1e4 || Math.abs(d) > 60 || v < 0 || v > 90 || h < 0 || h > 30) return null;
  return x as Pose;
}
export function cleanName(x: unknown) {
  const s = typeof x === 'string' ? x.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) : '';
  return s || 'Rider';
}
export const cleanLook = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 8 ? x : 0);

export const cleanCourse = (x: unknown): CourseId => (isCourse(x) ? x : COURSE_LIST[0].id);

/**
 * What the countdown should show now, given what it shows (null = not running).
 * After a race the full time always runs, so everybody can read the results.
 * Public rooms count as soon as they open, then after each race while somebody
 * is there to race. Any room also counts once the host presses Start.
 */
export function countdown(now: number | null, r: { open: boolean; riders: number; raced: boolean }): number | null {
  const wanted = now !== null || (r.open && (r.riders > 1 || !r.raced));
  if (!wanted) return null;
  return Math.min(now ?? JOIN_SECS, r.riders >= MAX_RIDERS && !r.raced ? FULL_SECS : JOIN_SECS);
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = (rand = Math.random) => Array.from({ length: 5 }, () => LETTERS[Math.floor(rand() * LETTERS.length)]).join('');
export const cleanCode = (x: string) => x.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
