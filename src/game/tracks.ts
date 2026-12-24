import type { CourseId } from '../core/courses';

/** One sound file. Every file begins with 0.3 seconds of what comes before the loop, so the seam can never be heard. */
export interface Clip { file: string; bpm: number; /** seconds: where the endless part starts and ends */ loop: [number, number] }
export interface Track { title: string; by: string; /** MIDI note of the home key (major), so rewards ring in tune */ key: number; race: Clip; /** the faster version for the last lap */ last?: Clip }
/** Seconds into a file where the music itself begins. */
export const START = 0.3;

const clip = (file: string, bpm: number, end: number, from = START): Clip => ({ file: `music/${file}.mp3`, bpm, loop: [from, end] });
const minto = (title: string, key: number, file: string, bpm: number, end: number, fast: number, fastEnd: number): Track => ({ title, by: 'MintoDog', key, race: clip(file, bpm, end), last: clip(file + '-final', fast, fastEnd) });

/** A song for every road. All are public domain (CC0) from opengameart.org; see README. */
export const TRACKS: Record<CourseId, Track> = {
  coast: minto('Fever Stadium', 63, 'fever-stadium', 165, 86.11819, 180, 78.96667),
  canyon: minto('Hot Roadway', 67, 'hot-roadway', 160, 120.3, 175, 111.38571),
  bandarban: minto('Joyful Jungle', 67, 'joyful-jungle', 140, 86.01431, 155, 77.71937),
  chattogram: minto('Sunny City', 65, 'sunny-city', 120, 80.3, 135, 71.41109),
  tokyo: minto('Neon Sign Circuit', 60, 'neon-sign-circuit', 145, 99.61036, 160, 90.30002),
  rio: { title: 'Joyfully', by: 'MintoDog', key: 61, race: clip('joyfully', 170, 93.47857) },
  sanfran: minto('Cool Highway', 67, 'cool-highway', 140, 89.44286, 155, 80.81615),
  alps: minto('Blossom Mountain', 67, 'blossom-mountain', 140, 103.15714, 155, 93.20322),
  santorini: minto('Sky Blue Street', 67, 'sky-blue-street', 165, 116.66365, 180, 106.96667),
  iceland: { title: 'Black Diamond', by: 'Joth', key: 60, race: clip('black-diamond', 143, 100.9993) },
  morocco: minto('Hot Roadway, night mix', 67, 'hot-roadway-night', 160, 120.3, 175, 110.01429),
  cabot: minto('Pure Raceway', 62, 'pure-raceway', 160, 96.3, 175, 88.07143),
};
export const MENU = clip('menu', 165, 116.66365);
/** A fanfare once, then music for the results. */
export const FINISH = { first: clip('finish-first', 132, 47.11819, 5.3), other: clip('finish', 130, 44.60766, 3.99229) };

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** MIDI note of a step on the major scale, counting on through the octaves. */
export const pitchOf = (key: number, step: number) => key + 12 * Math.floor(step / 7) + MAJOR[((step % 7) + 7) % 7];
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Where a looping file is `secs` after playing from `from`. */
export function wrap(c: Clip, from: number, secs: number) { const p = from + secs, [a, b] = c.loop; return p < b ? p : a + ((p - a) % (b - a)); }
