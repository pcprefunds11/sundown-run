import type { CourseId } from '../core/courses';

/** Seconds of lead-in: every file begins with the last bit of its loop, so the seam can never be heard. */
export const LEAD = 0.3;
export interface Track { title: string; by: string; file: string; bpm: number; /** MIDI note of the home key (major), so rewards ring in tune */ key: number; /** seconds: where the loop ends, and the big moment that lands on "Go" */ end: number; go: number }

const song = (title: string, by: string, file: string, bpm: number, key: number, go: number, end: number): Track => ({ title, by, file: `music/${file}.mp3`, bpm, key, go, end });
const FAR = 'Of Far Different Nature', KEVIN = 'Kevin MacLeod';
export const SONGS = {
  vengeance: song('Vengeance Electro', FAR, 'vengeance-electro', 128, 60, 34.05, 64.04998),
  victory: song('Victory Party', FAR, 'victory-party', 128, 60, 15.3, 45.3),
  noTime: song('No Time', FAR, 'no-time', 130, 60, 7.6846, 96.3),
  raving: song('Raving Energy', KEVIN, 'raving-energy', 134, 58, 71.9418, 114.92687),
  whatWeDo: song('What We Do', FAR, 'what-we-do', 140, 60, 27.7286, 75.72857),
  ezdnb: song('EZDNB3', FAR, 'ezdnb3', 176, 60, 11.2091, 33.02728),
  overdrive: song('Maximum Overdrive', 'Bogart VGM', 'maximum-overdrive', 95, 60, 71.0368, 101.35263),
  vadodora: song('Vadodora Chill Mix', KEVIN, 'vadodora-chill-mix', 97, 67, 86.8979, 99.26907),
} satisfies Record<string, Track>;

/** The song of every road. Licences and credits are in the README and on the menu. */
export const TRACKS: Record<CourseId, Track> = {
  coast: SONGS.vengeance, canyon: SONGS.whatWeDo, bandarban: SONGS.vadodora, chattogram: SONGS.victory, tokyo: SONGS.overdrive, rio: SONGS.raving,
  sanfran: SONGS.noTime, alps: SONGS.ezdnb, santorini: SONGS.victory, iceland: SONGS.whatWeDo, morocco: SONGS.vadodora, cabot: SONGS.raving,
};
export const MENU = SONGS.overdrive;
/** These licences ask for credit wherever the songs are heard. All songs were trimmed, looped and levelled for this game. */
export const CREDITS = [
  { by: FAR, link: 'https://fardifferent.carrd.co', licence: 'CC BY 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/' },
  { by: KEVIN, link: 'https://incompetech.com', licence: 'CC BY 4.0', terms: 'https://creativecommons.org/licenses/by/4.0/' },
  { by: SONGS.overdrive.by, link: 'https://www.facebook.com/BogartVGM/', licence: 'CC BY 3.0', terms: 'https://creativecommons.org/licenses/by/3.0/' },
];

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/** MIDI note of a step on the major scale, counting on through the octaves. */
export const pitchOf = (key: number, step: number) => key + 12 * Math.floor(step / 7) + MAJOR[((step % 7) + 7) % 7];
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** Where a looping song is `secs` after playing from `from`. */
export function wrap(t: Track, from: number, secs: number) { const p = from + secs; return p < t.end ? p : LEAD + ((p - LEAD) % (t.end - LEAD)); }
