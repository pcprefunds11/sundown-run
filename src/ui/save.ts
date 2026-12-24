import { isCourse, type CourseId } from '../core/courses';
import type { Medal } from '../game/medals';
import type { Quality } from '../render/stage';

interface Saved { name: string; look: number; beaten: number; course: CourseId; best: Partial<Record<CourseId, { time: number; points: number; medal?: Medal }>>; muted: boolean; /** volumes, 0 to 1 */ music: number; fx: number; quality: Quality | 'auto'; /** what automatic settled on for this device */ level: Quality | null; /** which shape and length of race the best times were set on */ roads: number }
const KEY = 'sundown-run', ROADS = 3;
const fresh: Saved = { name: '', look: 0, beaten: 0, course: 'coast', best: {}, muted: false, music: 0.7, fx: 0.8, quality: 'auto', level: null, roads: ROADS };
function read(): Saved { try { const s: Saved = { ...fresh, roads: 1, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; if (s.roads !== ROADS) { s.best = {}; s.roads = ROADS; } for (const k of ['music', 'fx'] as const) if (!(s[k] >= 0 && s[k] <= 1)) s[k] = fresh[k]; if (!['high', 'medium', 'low'].includes(s.level as string)) s.level = null; if (!['auto', 'high', 'medium', 'low'].includes(s.quality)) s.quality = 'auto'; if (!isCourse(s.course)) s.course = fresh.course; return s; } catch { return { ...fresh }; } }
export const save = read();
export function store(p: Partial<Saved> = {}) { Object.assign(save, p); try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } }
