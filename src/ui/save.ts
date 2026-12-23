import { isCourse, type CourseId } from '../core/courses';
import type { Medal } from '../game/medals';
import type { Quality } from '../render/stage';

interface Saved { name: string; look: number; beaten: number; course: CourseId; best: Partial<Record<CourseId, { time: number; points: number; medal?: Medal }>>; muted: boolean; quality: Quality | 'auto'; steady: boolean }
const KEY = 'sundown-run';
const fresh: Saved = { name: '', look: 0, beaten: 0, course: 'coast', best: {}, muted: false, quality: 'auto', steady: false };
function read(): Saved { try { const s: Saved = { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; if (!isCourse(s.course)) s.course = fresh.course; return s; } catch { return { ...fresh }; } }
export const save = read();
export function store(p: Partial<Saved> = {}) { Object.assign(save, p); try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } }
