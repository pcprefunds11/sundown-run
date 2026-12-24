import type { CourseId } from '../core/courses';
import { clamp01 } from '../core/math';
import { Music, makeKit, type Kit } from './music';
import { SONGS, hz, pitchOf } from './songs';

/** What the air is full of on each road. */
interface Air { sea?: number; rain?: number; howl?: number; hum?: number; birds?: 'gulls' | 'song' | 'jungle'; crickets?: number }
const AIR: Record<CourseId, Air> = {
  coast: { sea: 1, birds: 'gulls' }, canyon: { howl: .5, crickets: .7 }, bandarban: { birds: 'jungle', crickets: 1 }, chattogram: { hum: 1, sea: .3 }, tokyo: { rain: 1, hum: .8 }, rio: { sea: .6, birds: 'jungle', hum: .4 },
  sanfran: { hum: .7, sea: .3, birds: 'gulls' }, alps: { birds: 'song', howl: .2 }, santorini: { sea: .8, birds: 'gulls' }, iceland: { howl: 1 }, morocco: { howl: .5, crickets: .6 }, cabot: { sea: .6, birds: 'song' },
};
/** The vehicle closest to you: metres ahead, how fast the gap closes, metres to your right. */
export interface Passing { id: number; gap: number; closing: number; side: number; big: boolean; inYourWay: boolean }
export interface Ride { v: number; tuck: number; slide: number; rough: boolean; boost: number; push: number; riding: boolean; muffled: boolean; racing: boolean; combo: number; car: Passing | null }
interface Layer { src: AudioBufferSourceNode; flt: BiquadFilterNode; g: GainNode; pan: StereoPannerNode }

/** Every sound is made in the browser: nothing to download, nothing to license. */
export class Sound {
  private ctx: AudioContext | null = null; private master!: GainNode; private out!: GainNode; private air!: GainNode; private kit!: Kit; private music!: Music;
  private wind!: Layer; private gust!: Layer; private roll!: Layer; private tar!: Layer; private skid!: Layer; private squeal!: Layer; private cloth!: Layer; private jet!: Layer; private carAir!: Layer; private motor!: { a: OscillatorNode; b: OscillatorNode; g: GainNode; pan: StereoPannerNode; flt: BiquadFilterNode };
  private beds: AudioScheduledSourceNode[] = []; private place: CourseId = 'coast'; private bird = 2; private seam = 0; private last = 0; private lastCar = -1; private honked = -1; private lit = false; private stage: { drop: CourseId; secs: number } | null = null;
  constructor(public muted: boolean, private vol: { music: number; fx: number }) {}

  /** Browsers only allow sound after a tap or key press. */
  unlock() {
    this.audible();
    if (this.ctx) { if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' })), gain = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 8; limit.attack.value = 0.004; limit.release.value = 0.18; 
    // The very loudest moments are rounded off instead of crackling. It works on signals up to twice full scale, so they go in at half.
    const soft = c.createWaveShaper(), curve = new Float32Array(2049); for (let i = 0; i <= 2048; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.36 * Math.tanh((a - 0.6) / 0.36)); } soft.curve = curve; soft.connect(c.destination); limit.connect(gain(0.45, soft));
    this.master = gain(this.muted ? 0 : 1, limit); this.out = gain(this.vol.fx * FX, this.master); this.air = gain(1, this.out); this.kit = makeKit(c); this.music = new Music(c, gain(this.vol.music * MUSIC, this.master), this.kit);
    this.wind = this.layer('bandpass', 500, 0.6, -0.55); this.gust = this.layer('bandpass', 700, 0.7, 0.55); this.roll = this.layer('lowpass', 160, 1.2); this.tar = this.layer('bandpass', 2300, 0.5); this.skid = this.layer('bandpass', 1500, 1.6); this.squeal = this.layer('bandpass', 980, 14); this.cloth = this.layer('bandpass', 620, 0.8); this.jet = this.layer('bandpass', 700, 0.8); this.carAir = this.layer('bandpass', 260, 0.7);
    // The shirt beats in the wind: a fast, uneven flutter.
    for (const [f, k] of [[13, 0.5], [21.7, 0.4]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.value = 0; o.connect(g); g.connect(this.cloth.g.gain); o.start(); this.flutter.push({ g, k }); }
    { const flt = c.createBiquadFilter(), g = gain(0, this.out), pan = c.createStereoPanner(); g.disconnect(); flt.type = 'lowpass'; flt.frequency.value = 420; const a = c.createOscillator(), b = c.createOscillator(); a.type = 'sawtooth'; b.type = 'square'; a.connect(flt); b.connect(flt); flt.connect(g); g.connect(pan); pan.connect(this.out); a.start(); b.start(); this.motor = { a, b, g, pan, flt }; }
    this.last = c.currentTime; this.scenery(this.place);
    if (this.stage) { this.drop(this.stage.drop, this.stage.secs - (performance.now() - this.stagedAt) / 1000); this.stage = null; } else this.music.calm(this.place);
  }
  /**
   * iPhones silence web pages while the ring switch is off, unless the page says it plays music.
   * Older ones only believe a page that really has an audio element running.
   */
  private audible() {
    const s = (navigator as { audioSession?: { type: string } }).audioSession, want = this.muted ? 'ambient' : 'playback';
    if (s) { try { if (s.type !== want) s.type = want; } catch { /* not allowed here */ } return; }
    if (!/iP(hone|ad|od)/.test(navigator.userAgent)) return;
    if (!this.hush) { const a = (this.hush = new Audio(silence())); a.loop = true; a.setAttribute('playsinline', ''); }
    if (this.muted) this.hush.pause(); else if (this.hush.paused) void this.hush.play().catch(() => {});
  }
  private hush: HTMLAudioElement | null = null;
  private stagedAt = 0; private flutter: { g: GainNode; k: number }[] = [];
  private layer(type: BiquadFilterType, f: number, q: number, side = 0, to: AudioNode = this.out): Layer {
    const c = this.ctx!, s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner(); s.buffer = this.kit.noise; s.loop = true; flt.type = type; flt.frequency.value = f; flt.Q.value = q; g.gain.value = 0; pan.pan.value = side;
    s.connect(flt).connect(g).connect(pan).connect(to); s.start(0, Math.random() * 2.5); return { src: s, flt, g, pan };
  }

  // ---- Volume ----
  set mute(m: boolean) { this.muted = m; this.audible(); if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05); }
  volume(music: number, fx: number) { this.vol = { music, fx }; if (!this.ctx) return; const t = this.ctx.currentTime; this.music.out.gain.setTargetAtTime(music * MUSIC, t, 0.05); this.out.gain.setTargetAtTime(fx * FX, t, 0.05); }
  get title() { return SONGS[this.place].title; }
  /** Silent while the page is out of sight. */
  sleep(hidden: boolean) { if (hidden) this.hush?.pause(); else if (this.hush && !this.muted) void this.hush.play().catch(() => {}); if (this.ctx) void (hidden ? this.ctx.suspend() : this.ctx.resume()); }

  // ---- Where you are ----
  at(c: CourseId) { if (c === this.place) return; this.place = c; if (this.ctx) this.scenery(c); }
  /** Back to the menu: the same tune, without the drums. */
  calm() { this.stage = null; if (this.ctx) this.music.calm(this.place); }
  /** A race starts in so many seconds: hold the breath, then the beat lands on "Go". */
  drop(c: CourseId, secs: number) { this.at(c); if (!this.ctx) { this.stage = { drop: c, secs }; this.stagedAt = performance.now(); return; } this.music.drop(c, this.ctx.currentTime + Math.max(0.05, secs)); }
  private scenery(id: CourseId) {
    const c = this.ctx!, t = c.currentTime, a = AIR[id], old = this.beds; this.beds = []; this.bird = 1.5;
    if (old.length) { const g = this.air; g.gain.setTargetAtTime(0, t, 0.1); setTimeout(() => g.disconnect(), 800); this.air = c.createGain(); this.air.connect(this.out); }
    const slow = (to: AudioParam, hzz: number, depth: number) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hzz; g.gain.value = depth; o.connect(g); g.connect(to); o.start(); this.beds.push(o); };
    const bed = (type: BiquadFilterType, f: number, q: number, v: number, side = 0) => { const l = this.layer(type, f, q, side, this.air); l.g.gain.value = v; this.beds.push(l.src); return l; };
    if (a.sea) { const x = bed('lowpass', 520, 0.4, 0.085 * a.sea, -0.5), y = bed('bandpass', 1500, 0.4, 0.028 * a.sea, -0.3); slow(x.g.gain, 0.11, 0.055 * a.sea); slow(x.g.gain, 0.073, 0.03 * a.sea); slow(y.g.gain, 0.11, 0.024 * a.sea); }
    if (a.rain) { bed('highpass', 3200, 0.3, 0.05 * a.rain, -0.3); bed('bandpass', 1100, 0.4, 0.035 * a.rain, 0.3); }
    if (a.howl) { const x = bed('bandpass', 420, 7, 0.16 * a.howl, 0.35), y = bed('bandpass', 700, 9, 0.09 * a.howl, -0.4); slow(x.flt.frequency, 0.09, 130); slow(y.flt.frequency, 0.13, 190); slow(x.g.gain, 0.17, 0.09 * a.howl); }
    if (a.hum) bed('lowpass', 210, 0.5, 0.16 * a.hum);
    if (a.crickets) { const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.frequency.value = 4300; g.gain.value = 0; p.pan.value = 0.4; o.connect(g); g.connect(p); p.connect(this.air); o.start(); this.beds.push(o); slow(g.gain, 17, 0.006 * a.crickets); slow(g.gain, 0.8, 0.004 * a.crickets); }
    for (const n of old) n.stop(t + 0.8);
  }
  private birds(dt: number, quiet: number) {
    const kind = AIR[this.place].birds; if (!kind || (this.bird -= dt) > 0) return; this.bird = kind === 'gulls' ? 3 + Math.random() * 6 : 1 + Math.random() * 3.2;
    const side = Math.random() * 1.6 - 0.8, v = (0.02 + Math.random() * 0.03) * quiet, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) if (kind === 'gulls') this.sweep(1250 - i * 60, 820, 0.3, v * 0.9, i * 0.36, side, 'sawtooth'); else { const f = (kind === 'song' ? 2900 : 1900) + Math.random() * 1300; this.sweep(f, f * (Math.random() < 0.5 ? 1.35 : 0.75), 0.07 + Math.random() * 0.08, v, i * (0.1 + Math.random() * 0.07), side); }
  }

  // ---- Every frame ----
  frame(r: Ride) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, dt = Math.min(0.1, t - this.last); this.last = t; const k = clamp01(r.v / 36), on = r.riding ? 1 : 0, wob = Math.sin(t * 2.1) * Math.sin(t * 0.83);
    const set = (l: Layer, g: number, f: number) => { l.g.gain.setTargetAtTime(Math.max(0, g), t, 0.07); l.flt.frequency.setTargetAtTime(f, t, 0.09); };
    this.music.frame({ racing: r.racing, speed: r.v, boost: r.boost, muffled: r.muffled, combo: r.combo }); this.birds(dt, 1 - k * 0.6);
    const blow = k * k * 0.34 * (1 - r.tuck * 0.35) + 0.012; set(this.wind, blow * (1 + wob * 0.3), 320 + k * 900 + wob * 90); set(this.gust, blow * 0.8 * (1 - wob * 0.35), 460 + k * 1100 - wob * 120);
    set(this.roll, on * k * 0.5 * (r.rough ? 1.7 : 1) * (1 - r.slide * 0.5), 90 + k * 230); set(this.tar, on * k * (r.rough ? 0.24 : 0.12), r.rough ? 1300 : 1900 + k * 1700);
    const bite = on * r.slide * clamp01(r.v / 14); set(this.skid, bite * 0.27, 900 + r.v * 34); set(this.squeal, bite * 0.75 * (0.7 + 0.3 * Math.sin(t * 23)), 760 + r.v * 13 + 60 * Math.sin(t * 31));
    const flap = on * k * k * (1 - r.tuck * 0.55) * 0.11; set(this.cloth, flap, 480 + k * 420); for (const f of this.flutter) f.g.gain.setTargetAtTime(flap * f.k, t, 0.07);
    set(this.jet, on * r.boost * 0.42, 420 + r.boost * 900); if (this.lit && r.boost < 0.4) { this.burst(1800, 300, 0.35, 0.16); this.lit = false; } else if (r.boost > 0.7) this.lit = true;
    // Truck wheels tick over the seams in the road, front pair first.
    if (on && !r.rough && r.slide < 0.3 && r.v > 3 && (this.seam -= r.v * dt) < 0) { this.seam = 7 + Math.random() * 9; for (const q of [0, 0.72 / r.v]) this.burst(420, 160, 0.05, 0.07 + k * 0.09, q); }
    this.traffic(r.riding ? r.car : null, t);
  }
  /** Engine and tyre roar, bent in pitch as it comes and goes. */
  private traffic(p: Passing | null, t: number) {
    const m = this.motor, near = p ? clamp01(1 - Math.abs(p.gap) / 48) : 0, g = near * near, bend = p ? 343 / (343 - Math.max(-60, Math.min(60, p.gap > 0 ? p.closing : -p.closing)) * 1.6) : 1, base = p?.big ? 43 : 58 + ((p?.id ?? 0) % 5) * 5, side = p ? Math.max(-0.9, Math.min(0.9, (p.side / 5) * (0.4 + near))) : 0;
    m.g.gain.setTargetAtTime(g * (p?.big ? 0.26 : 0.17), t, 0.05); m.a.frequency.setTargetAtTime(base * bend, t, 0.05); m.b.frequency.setTargetAtTime(base * 1.505 * bend, t, 0.05); m.flt.frequency.setTargetAtTime((260 + 420 * near) * bend, t, 0.06); m.pan.pan.setTargetAtTime(side, t, 0.05);
    this.carAir.g.gain.setTargetAtTime(g * 0.36, t, 0.05); this.carAir.flt.frequency.setTargetAtTime((230 + 330 * near) * bend, t, 0.05); this.carAir.pan.pan.setTargetAtTime(side, t, 0.05);
    if (!p) return;
    if (p.gap < 1.5 && p.id !== this.lastCar) { this.lastCar = p.id; if (p.gap > -8) this.burst(1500, 260, 0.4, 0.05 + Math.min(0.3, Math.abs(p.closing) * 0.008), 0, side); }
    if (p.inYourWay && p.closing > 12 && p.gap > 8 && p.gap < 62 && p.id !== this.honked) { this.honked = p.id; this.horn(p.big, bend, side); }
  }
  private horn(big: boolean, bend: number, side: number) { for (const f of big ? [185, 233] : [392, 494]) for (const [at, len] of [[0, 0.16], [0.24, 0.55]]) this.sweep(f * bend, f * (at ? 0.93 : 1) * bend, len, 0.075, at, side, 'sawtooth', true); }

  // ---- One-off sounds ----
  private tone(f: number, len = 0.16, gain = 0.2, delay = 0, type: OscillatorType = 'triangle') { this.sweep(f, f, len, gain, delay, 0, type); }
  private sweep(f0: number, f1: number, len: number, gain: number, delay = 0, side = 0, type: OscillatorType = 'sine', hold = false) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = type === 'sawtooth' ? 2600 : 12000; o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len); p.pan.value = side;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); if (hold) g.gain.setValueAtTime(gain, t + len * 0.8); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(l).connect(g).connect(p).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  private burst(f0: number, f1: number, len: number, gain: number, delay = 0, side = 0, q = 0.9) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + delay, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = this.kit.noise; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + len); p.pan.value = side;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.012, len * 0.2)); g.gain.exponentialRampToValueAtTime(0.0006, t + len); s.connect(b).connect(g).connect(p).connect(this.out); s.start(t, Math.random() * 2, len + 0.02);
  }
  /** A note of the tune that is playing, so rewards always fit the music. */
  private note(step: number) { return hz(pitchOf(this.music.playing, step) + this.music.lift + (this.music.playing.key < 60 ? 24 : 12)); }
  click() { this.tone(1150, 0.05, 0.06); this.burst(2600, 1500, 0.03, 0.06); }
  count() { if (!this.ctx) return; this.tone(this.note(0) / 2, 0.22, 0.2); this.burst(1800, 900, 0.05, 0.12); }
  go() { if (!this.ctx) return; for (const s of [0, 2, 4, 7]) this.tone(this.note(s), 0.7, 0.09); this.burst(3000, 700, 0.5, 0.12); }
  /** Over the line and back to the top. The band goes up a gear for the last lap. */
  lap(last: boolean) { if (!this.ctx) return; this.burst(300, 5200, 0.55, 0.4); this.sweep(90, 40, 0.7, 0.5); this.crowd(last ? 0.9 : 0.55); (last ? [0, 4, 7, 9, 11] : [0, 4, 7]).forEach((s, i) => this.tone(this.note(s), 0.5, 0.1, i * 0.07)); if (last) this.music.lastLap(); }
  /** Climbs with the combo. */
  points(combo: number) { if (!this.ctx) return; const s = [0, 2, 4, 7, 9][combo - 1] ?? 0; this.tone(this.note(s), 0.14, 0.09); this.tone(this.note(s + 4), 0.3, 0.08, 0.07); if (combo > 2) this.tone(this.note(s + 7), 0.4, 0.06, 0.14); }
  ignite() { this.sweep(150, 42, 0.5, 0.42); this.burst(500, 3800, 0.38, 0.4); this.sweep(420, 1500, 0.45, 0.03, 0.03, 0, 'sawtooth'); }
  full() { if (!this.ctx) return; this.tone(this.note(4), 0.12, 0.07); this.tone(this.note(7), 0.3, 0.08, 0.09); }
  /** Thump, cloth on tarmac, and the board clattering away. */
  crash() { this.sweep(110, 38, 0.45, 0.6); this.burst(260, 120, 0.25, 0.7); this.burst(1700, 420, 1.1, 0.28, 0.05, 0, 0.6); for (let i = 0, t = 0.18; i < 6; i++, t += 0.09 + Math.random() * 0.14) { const f = 260 + Math.random() * 380, side = 0.2 + i * 0.12; this.sweep(f, f * 0.8, 0.07, 0.2 / (1 + i * 0.4), t, side, 'triangle'); this.burst(1500, 700, 0.04, 0.2 / (1 + i * 0.4), t, side); } }
  finish(won: boolean) {
    if (!this.ctx) return; (won ? [0, 2, 4, 7, 9, 11] : [4, 2, 0]).forEach((s, i) => { this.tone(this.note(s) / (won ? 1 : 2), 0.9, 0.1, i * 0.1); }); this.crowd(won ? 1 : 0.35);
  }
  private crowd(k: number) {
    const c = this.ctx!, t = c.currentTime; for (const [f, q, v] of [[620, 2.5, 0.3], [1150, 3, 0.24], [2500, 1.5, 0.07]]) { const l = c.createGain(), s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.kit.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * 0.85, t); b.frequency.linearRampToValueAtTime(f * 1.12, t + 0.7); b.frequency.linearRampToValueAtTime(f * 0.9, t + 3); l.gain.setValueAtTime(0, t); l.gain.linearRampToValueAtTime(v * k, t + 0.35); l.gain.setTargetAtTime(0, t + 1.2, 0.8); s.connect(b).connect(l).connect(this.out); s.start(t, Math.random()); s.stop(t + 5); }
    for (let i = 0; i < 46 * k; i++) this.burst(1300 + Math.random() * 900, 900, 0.03, 0.05 + Math.random() * 0.07, 0.2 + Math.random() * 2.8, Math.random() * 1.6 - 0.8); if (k === 1) { this.sweep(1500, 2700, 0.28, 0.05, 0.5, 0.5); this.sweep(2700, 1700, 0.3, 0.05, 0.78, 0.5); }
  }
}
/** At full music volume the band still leaves room for the road. */
const MUSIC = 1, FX = 1.6;
/** A fifth of a second of nothing, as a sound file. */
function silence() {
  const n = 1600, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), put = (at: number, s: string) => [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); put(36, 'data'); v.setUint32(40, n, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
