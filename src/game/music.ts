import type { CourseId } from '../core/courses';
import { clamp01, rng } from '../core/math';
import { FINISH, MENU, START, TRACKS, wrap, type Clip, type Track } from './tracks';

/** White noise, made once and shared by every sound effect. */
export function makeKit(c: BaseAudioContext) {
  const r = rng(4), noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  return { noise };
}
export type Kit = ReturnType<typeof makeKit>;

interface Deck { src: AudioBufferSourceNode; g: GainNode; clip: Clip; from: number; at: number; rate: number }

/** Plays the songs: softly in the menu, the first beat exactly on "Go", a faster version for the last lap and a fanfare at the finish. */
export class Music {
  /** Semitones the song has moved up: one on the last lap, for songs without a faster version. */
  lift = 0;
  private track: Track = TRACKS.coast; private deck: Deck | null = null; private wanted: Clip | null = null; private tone: BiquadFilterNode; private level: GainNode; private order = 0; private files = new Map<string, Promise<AudioBuffer>>();

  constructor(private c: BaseAudioContext, readonly out: GainNode, private kit: Kit) {
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 20000; this.tone.Q.value = 0.5; this.level = c.createGain(); this.level.gain.value = 0.6; this.tone.connect(this.level).connect(out);
  }
  get playing() { return this.track; }

  calm() { this.lift = 0; if (this.wanted !== MENU) this.play(MENU, START, this.c.currentTime + 0.05, 1, 0.6); }
  /** A race starts at `at`: a rush of air through the countdown, then the song. */
  drop(id: CourseId, at: number) {
    const now = this.c.currentTime, t = (this.track = TRACKS[id]); this.lift = 0; this.stop(Math.min(0.8, (at - now) / 2)); if (at - now > 0.6) this.riser(Math.max(now, at - 2.4), at);
    this.play(t.race, START, at, 1, 0.004); if (t.last) void this.file(t.race).then(() => { if (this.track === t) return this.file(t.last!); }).catch(() => {});
  }
  /** The last lap changes on the next beat, so nobody trips. */
  lastLap() {
    const t = this.track, d = this.deck, now = this.c.currentTime + 0.03; let at = now;
    if (d) { const beat = 60 / d.clip.bpm, pos = (now - d.at) * d.rate + d.from - START; at = now + (Math.ceil(pos / beat) * beat - pos) / d.rate; }
    if (t.last) { this.play(t.last, START, at, 1, 0.004); return; }
    this.lift = 1; this.play(t.race, START, at, 2 ** (1 / 12), 0.004);
  }
  finish(first: boolean) { this.lift = 0; this.play(first ? FINISH.first : FINISH.other, START, this.c.currentTime + 0.05, 1, 0.004); }

  /** Fetch and unpack a song. Three stay ready; unpacked at 32 kHz each takes about 25 MB. */
  private file(k: Clip) {
    let f = this.files.get(k.file); if (f) { this.files.delete(k.file); this.files.set(k.file, f); return f; }
    f = fetch(k.file).then((r) => { if (!r.ok) throw new Error(`Music: ${r.status}`); return r.arrayBuffer(); }).then((b) => new OfflineAudioContext(2, 1, 32000).decodeAudioData(b)); this.files.set(k.file, f); f.catch(() => this.files.delete(k.file));
    while (this.files.size > 3) this.files.delete(this.files.keys().next().value!); return f;
  }
  private play(k: Clip, from: number, at: number, rate: number, fade: number) {
    const n = ++this.order, c = this.c; this.wanted = k;
    this.file(k).then((buffer) => {
      if (n !== this.order) return; const now = c.currentTime, start = Math.max(at, now + 0.01), src = c.createBufferSource(), g = c.createGain(), pos = wrap(k, from, (start - at) * rate); // a late file joins where the song would be by now
      src.buffer = buffer; src.loop = true; [src.loopStart, src.loopEnd] = k.loop; src.playbackRate.value = rate; if (start > at) fade = Math.max(fade, 0.2);
      g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(1, start + fade); src.connect(g).connect(this.tone); src.start(start, pos); this.end(start, Math.max(0.02, fade)); this.deck = { src, g, clip: k, from: pos, at: start, rate };
    }).catch(() => { if (n === this.order) this.wanted = null; /* no connection: the race goes on without music */ });
  }
  private end(at: number, fade: number) { const d = this.deck; if (!d) return; d.g.gain.setTargetAtTime(0, at, fade / 3); d.src.stop(at + fade * 2); this.deck = null; }
  private stop(fade: number) { this.order++; this.end(this.c.currentTime, Math.max(0.02, fade)); }

  /** Called every frame: how the ride feels right now. */
  frame(m: { racing: boolean; boost: number; muffled: boolean }) {
    const t = this.c.currentTime, to = (p: AudioParam, v: number, s: number) => p.setTargetAtTime(v, t, s);
    to(this.tone.frequency, m.muffled ? 500 : 20000, m.muffled ? 0.06 : 0.25); to(this.level.gain, m.muffled ? 0.7 : m.racing ? 0.94 + 0.1 * clamp01(m.boost) : 0.62, 0.3);
  }
  private riser(t: number, end: number) {
    const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.kit.noise; f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(7000, end);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, end - 0.05); g.gain.linearRampToValueAtTime(0, end); s.connect(f).connect(g).connect(this.out); s.start(t, 0, end - t + 0.05);
  }
}
