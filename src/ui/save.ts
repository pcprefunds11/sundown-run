import type { CourseId } from '../core/courses';
import type { Quality } from '../render/stage';

interface Saved { name: string; look: number; beaten: number; course: CourseId; best: Partial<Record<CourseId, { time: number; points: number }>>; muted: boolean; quality: Quality | 'auto'; steady: boolean }
const KEY = 'sundown-run';
const fresh: Saved = { name: '', look: 0, beaten: 0, course: 'coast', best: {}, muted: false, quality: 'auto', steady: false };
function read(): Saved { try { return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...fresh }; } }
export const save = read();
export function store(p: Partial<Saved> = {}) { Object.assign(save, p); try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode: play on without saving */ } }
