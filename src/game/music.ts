import type { CourseId } from '../core/courses';
import { clamp01, rng } from '../core/math';
import { SONGS, bassNote, hz, melody, voicing, type Song, type Voice } from './songs';

const AHEAD = 0.4;
/** Every tune has a relaxed pace in the menu and a fast one on the road. */
export const raceTempo = (s: Song) => Math.min(128, Math.max(112, s.bpm * 1.26));
/** Rhythm of the power chords, in two bars. */
const POWER = ['x..x..x...x.x...', 'x..x..x...x..xx.'];

/** White noise, a small bright hall and two plucked strings, made once. */
export function makeKit(c: BaseAudioContext) {
  const r = rng(4), rate = c.sampleRate, noise = c.createBuffer(1, rate * 3, rate), nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
  const hall = c.createBuffer(2, Math.floor(rate * 2.4), rate);
  for (let ch = 0; ch < 2; ch++) { const d = hall.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / rate; lp += ((r() * 2 - 1) - lp) * (0.55 * Math.exp(-t * 1.6) + 0.04); d[i] = lp * Math.exp(-t * 2.9) * Math.min(1, t * 90); } }
  // Karplus-Strong: a burst of noise circling in a delay line, a little duller each time round.
  const string = (dull: number, ring: number) => {
    const b = c.createBuffer(1, Math.floor(rate * 2.2), rate), d = b.getChannelData(0), n = Math.round(rate / 220), line = new Float32Array(n); let s = 0;
    for (let i = 0; i < n; i++) { s += ((r() * 2 - 1) - s) * dull; line[i] = s; } let mean = 0; for (const x of line) mean += x / n; for (let i = 0; i < n; i++) line[i] -= mean;
    let top = 0; for (let i = 0; i < d.length; i++) { const k = i % n, next = line[(k + 1) % n]; d[i] = line[k]; line[k] = (line[k] * 0.5 + next * 0.5) * ring; top = Math.max(top, Math.abs(d[i])); }
    for (let i = 0; i < d.length; i++) d[i] *= (0.9 / top) * Math.min(1, (d.length - i) / (rate * 0.1)); return { b, f: rate / (n + 0.5) };
  };
  return { noise, hall, nylon: string(0.22, 0.9965), steel: string(0.75, 0.998) };
}
export type Kit = ReturnType<typeof makeKit>;

/** Plays the tune of a map live, note by note, so it can follow the ride. */
export class Music {
  private song: Song = SONGS.coast; private id: CourseId | null = null; private r = rng(9); private level: GainNode;
  private step = 0; private next = 0; private race = false; private drive = 0; private bpm = 90; private grit: GainNode;
  /** Semitones the whole band has moved up: two on the last lap. */
  lift = 0;
  private tone: BiquadFilterNode; private duck: GainNode; private bed: GainNode; private drums: GainNode; private front: GainNode; private spark: GainNode; private echo: DelayNode; private wet: GainNode;

  constructor(private c: BaseAudioContext, readonly out: GainNode, private kit: Kit) {
    const g = (v: number, to: AudioNode) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 2600; this.tone.Q.value = 0.4; // Less boom, more bite: phone speakers play almost nothing below 250 Hz.
    const eq = (type: BiquadFilterType, f: number, db: number, to: AudioNode) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = 0.6; n.gain.value = db; n.connect(to); return n; };
    this.level = g(1, eq('lowshelf', 130, -4, eq('peaking', 1300, 5, eq('highshelf', 3000, 8, out)))); this.tone.connect(this.level);
    this.duck = g(1, this.tone); this.bed = g(1, this.duck); this.drums = g(0, this.tone); this.front = g(0.9, this.tone); this.spark = g(0, this.tone);
    const hall = c.createConvolver(); hall.buffer = kit.hall; hall.connect(g(0.5, this.tone)); this.wet = g(1, hall);
    this.echo = c.createDelay(1.5); const back = g(0.36, this.echo), dull = c.createBiquadFilter(); dull.type = 'lowpass'; dull.frequency.value = 2400; this.echo.connect(dull); dull.connect(back); dull.connect(g(0.45, this.tone)); dull.connect(g(0.25, this.wet));
    // Power chords and driven bass go through an overdriven amplifier with a speaker's soft top end.
    const amp = c.createWaveShaper(), box = c.createBiquadFilter(), curve = new Float32Array(1025); for (let i = 0; i <= 1024; i++) curve[i] = Math.tanh(((i - 512) / 512) * 4); amp.curve = curve; amp.oversample = '2x'; box.type = 'lowpass'; box.frequency.value = 4200;
    this.grit = c.createGain(); this.grit.connect(amp); amp.connect(box); box.connect(g(0.17, this.duck)); box.connect(g(0.05, this.wet));
  }
  get playing() { return this.song; }

  /** Calm version of a map's tune, for the menu. */
  calm(id: CourseId) { this.race = false; this.lift = 0; if (id !== this.id || this.bpm !== this.song.bpm) this.begin(id, this.c.currentTime + 0.15, 0); }
  /** Hold one chord through the countdown; the beat lands exactly on "Go". */
  drop(id: CourseId, at: number) { this.race = true; this.lift = 0; this.begin(id, at, 4); const t = this.c.currentTime; if (at - t > 0.5) { this.pad(3, t + 0.05, at - t); this.riser(at - 1.6, 1.6); } }
  /** Last lap: everything two steps higher and a little faster, straight into the biggest part. */
  lastLap() { this.lift = 2; this.bpm *= 1.05; this.step = 6 * 64 + (this.step % 16); this.crash(this.c.currentTime + 0.02); }
  private begin(id: CourseId, at: number, bar: number) { this.id = id; this.song = SONGS[id]; this.bpm = this.race ? raceTempo(this.song) : this.song.bpm; this.step = bar * 16; this.next = at; this.r = rng(9); this.level.gain.setTargetAtTime(this.song.level ?? 1, this.c.currentTime, 0.1); this.echo.delayTime.setTargetAtTime((60 / this.bpm) * 0.75, this.c.currentTime, 0.01); }

  /** Called every frame: how the ride feels right now, and time to write the next notes. */
  frame(m: { racing: boolean; speed: number; boost: number; muffled: boolean; combo: number }) {
    const t = this.c.currentTime, to = (p: AudioParam, v: number, s = 0.35) => p.setTargetAtTime(v, t, s), k = clamp01(m.speed / 32); this.race = m.racing; this.drive = m.racing ? 0.45 + k * 0.55 : 0;
    to(this.tone.frequency, m.muffled ? 420 : m.racing ? 7000 + k * k * 9000 + m.boost * 4000 : 3400, m.muffled ? 0.06 : 0.3);
    to(this.drums.gain, m.racing && !m.muffled ? 1.15 + 0.35 * k : 0, m.racing ? 0.12 : 0.5); to(this.spark.gain, m.racing ? clamp01(m.boost * 0.9 + (m.combo - 1) * 0.18) : 0, 0.25);
    this.write(t + AHEAD);
  }
  write(until: number) {
    const now = this.c.currentTime; if (!this.id) return;
    while (this.next < until) {
      const s = this.song, len = 15 / this.bpm; if (this.next >= now - 0.01) this.play(this.step, this.next + (this.step % 2 ? s.swing * len : 0), len);
      this.step++; this.next += len; if (this.lift && this.step === 7 * 64) this.step = 2 * 64; // no pause for breath on the last lap
    }
  }

  private play(n: number, t: number, len: number) {
    const s = this.song, q = n % 16, bar = Math.floor(n / 16), part = Math.floor(bar / 4) % 8, race = this.race, hit = (l: string | undefined) => (l ? (l[q] === 'x' ? 1 : l[q] === 'o' ? 0.45 : 0) : 0);
    // Eight parts of four bars: opening, groove, tune, tune again, space, reply, everything, breath.
    const breath = part === 7 && race, sing = race ? [2, 3, 5, 6].includes(part) : part % 4 >= 2, answer = part === 5 || (!race && part % 4 === 3);
    if (q === 0) this.pad(bar, t, len * 16);
    this.comp(bar, q, t, len, race && !breath ? 1 : 0.8);
    if (sing) for (const m of melody(s, bar, answer)) if (m.at === q) this.voice(s.lead, m.pitch + (s.key < 60 ? 12 : 0), t, m.len * len, race ? 0.95 : 0.7, this.front);
    if (race) {
      const b = hit(s.bass); if (b) { const f = bassNote(s, bar) + (q > 8 && this.r() < 0.3 ? 12 : 0); this.bass(f, t, len * (b === 1 ? 2.6 : 1.4), b * (breath ? 0.6 : 1)); }
      // The engine of the race: driven eighths under everything, power chords and claps in the big parts, a kick on every beat.
      const root = bassNote(s, bar), big = part === 3 || part === 6 || part === 2, full = part === 6;
      if (!breath && q % 2 === 0) this.chug(root + 12 + (q % 8 === 6 ? 7 : 0), t, len * 1.5, part === 0 ? 0.35 : big ? 0.8 : 0.6);
      if (big && POWER[bar % 2][q] === 'x') this.power(root + 12, t, len * (q === 0 ? 5 : 2.2), full ? 0.75 : 0.55);
      if (!breath && q % 4 === 0 && s.beat.kick[q] === '.') this.kick(t, 0.8);
      if (!breath && q % 8 === 4) this.clap(t, big ? 1 : 0.7);
      if (!breath && q % 4 === 2) this.hat(t, big ? 1 : 0.6, big);
      if (part !== 7 && bar % 4 === 3 && q === 8) this.riser(t, len * 8);
      if (q === 0 && bar % 4 === 0 && big) this.crash(t);
      const B = s.beat, k = hit(B.kick), sn = hit(B.snare), h = hit(B.hat), low = hit(B.low), high = hit(B.high), last = bar % 4 === 3 && q >= 12;
      if (k && !breath) this.kick(t, k); if (sn) this.snare(t, sn * (breath ? 0.5 : 1), !!B.hand || s === SONGS.rio); if (h) this.hat(t, h * (0.8 + this.r() * 0.4), q === 14 && bar % 2 === 1);
      if (low) this.hand(B.hand!, false, t, low); if (high) this.hand(B.hand!, true, t, high * (0.75 + this.r() * 0.4));
      if (last && !breath && q !== 13) this.snare(t, 0.22 + (q - 12) * 0.09, true); if (bar % 16 === 4 && q === 0) this.crash(t);
      // Sparkling runs that nitro and combos bring to the front.
      const v = voicing(s, bar, 74), run = [0, 1, 2, 3, 2, 1, 3, 2][q % 8]; this.voice('bell', v[run % v.length] + (q % 16 > 7 ? 12 : 0), t, len, 0.34, this.spark);
    }
  }

  // ---- The band ----
  private env(to: AudioNode, t: number, peak: number, attack: number, decay: number) { const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + attack, decay / 4); g.connect(to); return g; }
  private osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode | AudioParam, detune = 0) { const o = this.c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(to as AudioNode); o.start(t); o.stop(end); return o; }
  private hiss(t: number, len: number, type: BiquadFilterType, f: number, q: number, to: AudioNode) { const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(); s.buffer = this.kit.noise; b.type = type; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(to); s.start(t, this.r() * 2, len); return b; }

  private pad(bar: number, t: number, len: number) {
    const f = this.c.createBiquadFilter(), g = this.c.createGain(), end = t + len + 0.9; f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(900 + this.drive * 700, t + len * 0.6); f.frequency.linearRampToValueAtTime(500, end);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.052, t + Math.min(0.6, len * 0.4)); g.gain.setValueAtTime(0.052, t + len * 0.92); g.gain.linearRampToValueAtTime(0, end); f.connect(g); g.connect(this.bed); g.connect(this.wet);
    for (const p of voicing(this.song, bar)) for (const d of [-7, 7]) this.osc('sawtooth', hz(p + this.lift), t, end, f, d + this.r() * 3);
  }
  private comp(bar: number, q: number, t: number, len: number, loud: number) {
    const s = this.song, v = voicing(s, bar);
    if (s.comp === 'keys') { if (q === 0 || (q === 6 && bar % 2) || (q === 10 && !(bar % 2))) v.forEach((p, i) => this.voice('keys', p, t + i * 0.012, len * (q ? 4 : 7), (q ? 0.3 : 0.42) * loud, this.bed)); }
    else { const run = [0, -1, 2, 1, 3, -1, 2, 1, 0, -1, 2, 3, 1, -1, 2, -1][q]; if (run >= 0) this.voice(s.comp, v[run % v.length] + (s.comp === 'steel' ? 12 : 0), t, len * 3, (q % 4 ? 0.3 : 0.42) * loud, this.bed); }
  }
  private voice(kind: Voice, pitch: number, t: number, len: number, loud: number, to: AudioNode) {
    const f = hz(pitch + this.lift), c = this.c;
    if (kind === 'nylon' || kind === 'steel') { const k = this.kit[kind], s = c.createBufferSource(), g = c.createGain(), end = t + Math.max(0.5, len * 1.6) + 0.5; s.buffer = k.b; s.playbackRate.value = f / k.f; g.gain.setValueAtTime(loud * (kind === 'steel' ? 0.42 : 0.5), t); g.gain.setTargetAtTime(0, t + len * 1.3, 0.16); s.connect(g); this.place(g, to, 0.3); s.start(t); s.stop(end); return; }
    if (kind === 'keys') { const e = this.env(to, t, loud * 0.2, 0.006, 0.7 + len * 1.4), end = t + 1.4 + len * 2; e.connect(this.wet); const a = this.osc('sine', f, t, end, e), m = this.env(a.frequency as unknown as AudioNode, t, f * 1.5 * (0.5 + loud), 0.002, 0.7), tine = this.env(e, t, 0.18, 0.001, 0.1); this.osc('sine', f, t, end, m); this.osc('sine', f * 7, t, t + 0.4, tine); return; }
    if (kind === 'bell') { const e = this.env(to, t, loud * 0.19, 0.002, 1.5), a = this.osc('sine', f, t, t + 2, e), m = this.env(a.frequency as unknown as AudioNode, t, f * 1.1, 0.001, 0.5); this.osc('sine', f * 3.01, t, t + 2, m); e.connect(this.echo); e.connect(this.wet); return; }
    const end = t + len + 0.35, g = c.createGain(), vib = c.createGain(); vib.gain.setValueAtTime(0, t); vib.gain.linearRampToValueAtTime(f * 0.007, t + 0.35); this.osc('sine', 5.2, t, end, vib);
    if (kind === 'flute') {
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * 0.2, t + 0.07); g.gain.setTargetAtTime(loud * 0.16, t + 0.1, 0.2); g.gain.setTargetAtTime(0, t + len * 0.92, 0.07); this.place(g, to, 0.5);
      for (const [n, k] of [[1, 1], [2, 0.22], [3, 0.09]]) { const h = c.createGain(); h.gain.value = k; h.connect(g); const o = this.osc('sine', f * n, t, end, h); o.frequency.setValueAtTime(f * n * 0.965, t); o.frequency.setTargetAtTime(f * n, t, 0.022); vib.connect(o.frequency); }
      const air = c.createGain(); air.gain.setValueAtTime(0.5, t); air.gain.setTargetAtTime(0.09, t + 0.03, 0.04); air.connect(g); this.hiss(t, len + 0.2, 'bandpass', f * 2, 3, air); return;
    }
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.5; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.setTargetAtTime(f * 2.4, t, 0.18);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud * 0.17, t + 0.02); g.gain.setTargetAtTime(loud * 0.125, t + 0.05, 0.2); g.gain.setTargetAtTime(0, t + len * 0.9, 0.09); lp.connect(g); this.place(g, to, 0.4);
    for (const d of [-6, 6]) vib.connect(this.osc('sawtooth', f, t, end, lp, d).frequency); this.osc('square', f / 2, t, end, lp);
  }
  private place(g: GainNode, to: AudioNode, wet: number) { g.connect(to); const w = this.c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.wet); w.connect(this.echo); }
  private bass(p: number, t: number, len: number, loud: number) {
    const f = hz(p + this.lift), g = this.c.createGain(), lp = this.c.createBiquadFilter(), end = t + len + 0.2; lp.type = 'lowpass'; lp.frequency.setValueAtTime(700 + this.drive * 500, t); lp.frequency.setTargetAtTime(260, t, 0.09);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.165 * loud, t + 0.008); g.gain.setTargetAtTime(0.11 * loud, t + 0.02, 0.15); g.gain.setTargetAtTime(0, t + len, 0.04); lp.connect(g); g.connect(this.duck);
    this.osc('sine', f, t, end, g); const h = this.c.createGain(); h.gain.value = 0.85; h.connect(lp); this.osc('sawtooth', f, t, end, h); // overtones, so small phone speakers can carry the line
  }
  private chug(p: number, t: number, len: number, v: number) { const end = t + len + 0.08, e = this.env(this.grit, t, 0.3 * v, 0.004, len * 2.2), f = this.c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(1500 + this.drive * 1300, t); f.frequency.setTargetAtTime(420, t, 0.05); f.connect(e); for (const d of [-8, 8]) this.osc('sawtooth', hz(p + this.lift), t, end, f, d); }
  private power(p: number, t: number, len: number, v: number) { const end = t + len + 0.25, e = this.env(this.grit, t, 0.2 * v, 0.006, len * 3); for (const [n, d] of [[0, -5], [7, 4], [12, 7]]) this.osc('sawtooth', hz(p + n + this.lift), t, end, e, d); }
  private clap(t: number, v: number) { for (const d of [0, 0.011, 0.024]) this.hiss(t + d, 0.16, 'bandpass', 1500, 0.9, this.env(this.drums, t + d, (d === 0.024 ? 0.32 : 0.2) * v, 0.001, d === 0.024 ? 0.2 : 0.02)); }
  private kick(t: number, v: number) {
    const e = this.env(this.drums, t, 0.44 * v, 0.002, 0.36), o = this.osc('sine', 48, t, t + 0.5, e); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.09); this.hiss(t, 0.02, 'lowpass', 3200, 0.5, this.env(this.drums, t, 0.2 * v, 0.001, 0.02));
    this.duck.gain.setValueAtTime(1 - 0.3 * v * this.drive, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.26);
  }
  private snare(t: number, v: number, rim: boolean) {
    if (rim) { this.osc('triangle', 1720, t, t + 0.08, this.env(this.drums, t, 0.13 * v, 0.001, 0.05)); this.hiss(t, 0.05, 'bandpass', 2600, 1.5, this.env(this.drums, t, 0.16 * v, 0.001, 0.05)); return; }
    const e = this.env(this.drums, t, 0.25 * v, 0.001, 0.26); this.hiss(t, 0.3, 'highpass', 1500, 0.5, e); e.connect(this.wet); const o = this.osc('triangle', 185, t, t + 0.2, this.env(this.drums, t, 0.28 * v, 0.001, 0.14)); o.frequency.setValueAtTime(260, t); o.frequency.exponentialRampToValueAtTime(180, t + 0.04);
  }
  private hat(t: number, v: number, open: boolean) { this.hiss(t, open ? 0.3 : 0.08, 'highpass', 8200, 0.7, this.env(this.drums, t, 0.13 * v, 0.001, open ? 0.3 : 0.06)); }
  private crash(t: number) { this.hiss(t, 2, 'highpass', 5200, 0.4, this.env(this.drums, t, 0.11, 0.002, 1.8)); }
  private hand(kind: 'tabla' | 'darbuka' | 'conga', high: boolean, t: number, v: number) {
    const [f, bend, ring] = high ? { tabla: [392, 1, 0.3], darbuka: [540, 1, 0.07], conga: [330, 0.97, 0.16] }[kind] : { tabla: [98, 1.45, 0.5], darbuka: [82, 0.85, 0.34], conga: [196, 0.93, 0.26] }[kind];
    const e = this.env(this.drums, t, (high ? 0.19 : 0.27) * v, 0.002, ring), o = this.osc('sine', f, t, t + ring + 0.3, e); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * bend, t + ring * 0.7);
    if (high) { const h = this.c.createGain(); h.gain.value = 0.35; h.connect(e); this.osc('sine', f * 2.02, t, t + ring, h); } this.hiss(t, 0.03, 'bandpass', high ? 2800 : 900, 1, this.env(this.drums, t, (high ? 0.17 : 0.08) * v, 0.001, 0.03)); e.connect(this.wet);
  }
  private riser(t: number, len: number) { const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.05); g.connect(this.out); const f = this.hiss(t, len + 0.05, 'bandpass', 500, 1.2, g); f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(6500, t + len); }
}
