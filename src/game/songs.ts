import type { CourseId } from '../core/courses';

/** Who carries the tune. */
export type Voice = 'keys' | 'nylon' | 'steel' | 'flute' | 'bell' | 'synth';
/** One letter per sixteenth: x = hit, o = soft hit, . = rest. */
export interface Beat { kick: string; snare: string; hat: string; low?: string; high?: string; hand?: 'tabla' | 'darbuka' | 'conga' }
export interface Song {
  title: string; bpm: number; /** how far every second sixteenth is delayed, 0 to 0.33 */ swing: number;
  /** MIDI note of the home key, and its scale in semitones */ key: number; scale: number[];
  /** four bars: [semitones above the key, notes of the chord above that root] */ chords: [number, number[]][];
  /** evens out loudness between tunes */ level?: number; lead: Voice; comp: Voice; beat: Beat; bass: string;
  /** four bars of melody: "sixteenth:scale step:length", steps count from the key, 7 = one octave up */ tune: string[];
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], HIJAZ = [0, 1, 4, 5, 7, 8, 10];
const maj7 = [0, 4, 7, 11], maj9 = [0, 4, 7, 11, 14], add9 = [0, 4, 7, 14], maj = [0, 4, 7, 12], min7 = [0, 3, 7, 10], min9 = [0, 3, 7, 10, 14], dom7 = [0, 4, 7, 10], sus = [0, 5, 7, 12], six = [0, 4, 7, 9];

const LAZY: Beat = { kick: 'x......x..x.....', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.oo' };
const DRIVE: Beat = { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.' };
const HALF: Beat = { kick: 'x.........x.....', snare: '........x.......', hat: 'x.o.o.o.x.o.o.o.' };

/** Every road has its own easy-going tune, written for this game. */
export const SONGS: Record<CourseId, Song> = {
  coast: { title: 'Golden Hour', bpm: 92, swing: .08, key: 62, scale: MAJOR, chords: [[7, maj7], [9, sus], [-3, min9], [5, maj9]], lead: 'synth', comp: 'keys', beat: LAZY, bass: 'x.....x...x...o.',
    tune: ['0:4:3 3:6:3 6:8:6 14:7:2', '0:5:6 8:4:4 12:2:4', '0:2:3 3:4:3 6:6:6 14:5:2', '0:4:10'] },
  canyon: { title: 'Dry Lightning', bpm: 84, swing: .14, key: 64, scale: DORIAN, chords: [[0, min7], [-2, add9], [5, dom7], [0, min9]], lead: 'steel', comp: 'keys', beat: { ...LAZY, kick: 'x.....x.x.......' }, bass: 'x..x....x..o....',
    tune: ['0:7:2 2:6:2 4:4:6 12:3:4', '0:4:3 4:3:2 6:1:8', '0:3:3 3:5:3 6:7:4 12:5:3', '0:4:4 6:2:2 8:0:8'] },
  bandarban: { title: 'Above the Clouds', bpm: 88, swing: .06, key: 57, scale: MINOR, chords: [[0, min9], [-4, maj7], [3, add9], [-2, six]], lead: 'flute', comp: 'steel', beat: { ...HALF, hand: 'tabla', low: 'x.....x...x.....', high: '..o.x..o..o.x.o.' }, bass: 'x.......x...o...',
    tune: ['0:7:4 4:9:2 6:10:6 12:9:4', '0:7:6 8:9:2 10:7:2 12:6:4', '0:4:4 4:6:2 6:7:8', '0:6:3 3:4:3 6:3:2 8:4:8'] },
  chattogram: { title: 'Port City Evening', bpm: 98, swing: .1, key: 62, scale: DORIAN, chords: [[0, min7], [5, dom7], [0, min7], [-2, maj7]], lead: 'steel', comp: 'keys', beat: { kick: 'x.......x.x.....', snare: '....o.......x...', hat: '..o...o...o...o.', hand: 'tabla', low: 'x..x..x.x..x....', high: '.o.ox.o..o.ox.oo' }, bass: 'x..x..x.x.......',
    tune: ['0:4:2 2:4:2 4:6:2 6:7:4 12:6:2 14:4:2', '0:5:4 4:4:2 6:3:4 12:1:4', '0:2:2 2:3:2 4:4:4 8:6:2 10:4:2 12:3:4', '0:1:2 2:2:2 4:1:2 6:0:8'] },
  tokyo: { title: 'Last Train Home', level: .85, bpm: 100, swing: .04, key: 60, scale: MAJOR, chords: [[5, maj9], [7, dom7], [4, min7], [9, min9]], lead: 'synth', comp: 'keys', beat: { ...DRIVE, hat: 'o.x.o.x.o.x.o.xo' }, bass: 'x..x..x.x..x.x..',
    tune: ['0:9:3 3:7:3 6:4:4 12:7:4', '0:8:6 8:7:2 10:8:4', '0:9:3 3:8:3 6:6:6 14:4:2', '0:7:4 6:5:2 8:4:8'] },
  rio: { title: 'Morro Breeze', level: .72, bpm: 104, swing: .03, key: 60, scale: MAJOR, chords: [[2, min9], [7, dom7], [0, maj9], [9, min7]], lead: 'flute', comp: 'nylon', beat: { kick: 'x..xx..xx..xx..x', snare: 'x..x..x...x..x..', hat: 'oooooooooooooooo', hand: 'conga', low: '......xx......x.', high: '..x.......x.....' }, bass: 'x..xx..xx..xx..x',
    tune: ['0:8:3 3:7:3 6:5:6 14:7:2', '0:6:4 6:4:2 8:3:6', '0:4:3 3:6:3 6:8:4 12:6:4', '0:7:4 6:4:2 8:2:6'] },
  sanfran: { title: 'Fog Rolls In', bpm: 82, swing: .24, key: 58, scale: MAJOR, chords: [[5, maj9], [4, min7], [2, min9], [0, maj7]], lead: 'keys', comp: 'keys', beat: { kick: 'x..x......x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.xo' }, bass: 'x..o......x...o.',
    tune: ['2:9:2 4:8:2 6:7:4 12:4:4', '2:6:2 4:7:2 6:6:6', '2:5:2 4:7:2 6:8:4 12:7:2 14:5:2', '0:6:3 4:4:8'] },
  alps: { title: 'Snowline', bpm: 90, swing: .06, key: 67, scale: MAJOR, chords: [[0, add9], [7, sus], [-3, min7], [5, maj9]], lead: 'bell', comp: 'nylon', beat: HALF, bass: 'x.......x.....o.',
    tune: ['0:4:4 4:2:4 8:4:8', '0:1:4 4:4:4 8:6:8', '0:5:4 4:4:4 8:2:8', '0:3:4 4:4:2 6:2:2 8:0:8'] },
  santorini: { title: 'Blue Domes', bpm: 94, swing: .05, key: 57, scale: MINOR, chords: [[0, min7], [-2, add9], [-4, maj7], [-5, min7]], lead: 'steel', comp: 'nylon', beat: { kick: 'x.....x...x.....', snare: '....o.......x...', hat: 'x.oox.oox.oox.oo' }, bass: 'x.....x...x.....',
    tune: ['0:9:2 2:8:2 4:7:4 8:8:2 10:9:6', '0:8:2 2:7:2 4:6:8', '0:7:2 2:6:2 4:5:4 8:6:2 10:7:6', '0:6:3 3:5:3 6:4:10'] },
  iceland: { title: 'Green Sky', level: 1.25, bpm: 76, swing: 0, key: 61, scale: MINOR, chords: [[0, min9], [-4, maj7], [3, add9], [-2, six]], lead: 'bell', comp: 'keys', beat: { kick: 'x...............', snare: '........o.......', hat: '..o...o...o...o.' }, bass: 'x...............',
    tune: ['0:4:8 8:7:8', '0:9:6 8:7:8', '0:6:8 8:4:8', '0:3:4 4:4:12'] },
  morocco: { title: 'Red Earth', bpm: 92, swing: .08, key: 62, scale: HIJAZ, chords: [[0, maj], [1, maj7], [-2, min7], [0, sus]], lead: 'steel', comp: 'nylon', beat: { kick: 'x.......x.......', snare: '................', hat: '..o...o...o...o.', hand: 'darbuka', low: 'x.....x.x.......', high: '..x.x.o...x.xoo.' }, bass: 'x.....x.x.......',
    tune: ['0:4:3 3:5:1 4:4:2 6:3:2 8:2:6', '0:3:3 3:4:1 4:3:2 6:2:2 8:1:8', '0:3:2 2:4:2 4:6:4 8:5:2 10:3:6', '0:2:2 2:1:2 4:0:10'] },
  cabot: { title: 'Maple Letters', bpm: 90, swing: .1, key: 62, scale: MAJOR, chords: [[0, add9], [5, maj7], [-3, min7], [7, sus]], lead: 'flute', comp: 'nylon', beat: { ...LAZY, hat: 'o.x.o.x.o.x.o.x.' }, bass: 'x.....o.x.......',
    tune: ['0:4:3 3:5:1 4:7:4 8:4:8', '0:5:3 3:4:1 4:2:4 8:3:8', '0:2:3 3:3:1 4:4:4 8:7:6 14:5:2', '0:4:4 4:3:2 6:1:8'] },
};

export interface Note { at: number; pitch: number; len: number }
/** MIDI note for a scale step, counting on through the octaves. */
export const pitchOf = (s: Song, step: number) => s.key + 12 * Math.floor(step / s.scale.length) + s.scale[((step % s.scale.length) + s.scale.length) % s.scale.length];
/** Chord notes gathered around middle C, so changes glide instead of jump. */
export function voicing(s: Song, bar: number, centre = 61) {
  const [root, notes] = s.chords[bar % 4];
  return notes.map((n) => { let p = s.key + root + n; while (p > centre + 6) p -= 12; while (p < centre - 6) p += 12; return p; }).sort((a, b) => a - b).filter((p, i, l) => p !== l[i - 1]);
}
export function bassNote(s: Song, bar: number) { let p = s.key + s.chords[bar % 4][0]; while (p > 45) p -= 12; while (p < 33) p += 12; return p; }
/** The melody of one bar. `answer` plays the reply: the same shape, started lower and closed differently. */
export function melody(s: Song, bar: number, answer = false): Note[] {
  const chord = s.chords[bar % 4][1].map((n) => (s.key + s.chords[bar % 4][0] + n + 120) % 12);
  return s.tune[(answer ? bar + 2 : bar) % 4].split(' ').map((q) => {
    const [at, step, len] = q.split(':').map(Number); let pitch = pitchOf(s, step);
    // Long notes settle on the chord underneath them.
    if (len >= 4 && !chord.includes(pitch % 12)) { const near = [1, -1, 2, -2].find((d) => chord.includes((pitch + d + 120) % 12) && s.scale.includes((pitch + d - s.key + 120) % 12)); if (near) pitch += near; }
    return { at, pitch, len };
  });
}
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
