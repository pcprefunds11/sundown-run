import type { BirdKind, CourseId, VehicleKind } from '../core/courses';
import { clamp01 } from '../core/math';
import { Music, makeKit, type Kit } from './music';
import { CLIPS, loadClips, type Clip } from './sfx';
import { TRACKS, hz, pitchOf } from './tracks';

/** What the air is full of on each road. */
interface Air { sea?: number; rain?: number; howl?: number; hum?: number; birds?: 'gulls' | 'song' | 'jungle' | 'eagle'; crickets?: number; /** horns far off in the streets */ horns?: number }
const AIR: Record<CourseId, Air> = {
  coast: { sea: 1, birds: 'gulls' }, canyon: { howl: .5, crickets: .7, birds: 'eagle' }, bandarban: { birds: 'jungle', crickets: 1 }, chattogram: { hum: 1, sea: .2, birds: 'jungle', horns: 1 }, tokyo: { hum: .9, crickets: .5 }, rio: { sea: .6, birds: 'jungle', hum: .5, horns: .3 },
  sanfran: { hum: .8, sea: .3, birds: 'gulls', horns: .4 }, alps: { birds: 'song', howl: .2 }, santorini: { sea: .8, birds: 'gulls' }, iceland: { howl: .7, sea: .5 }, morocco: { howl: .5, crickets: .6 }, cabot: { sea: .9, birds: 'gulls' },
};
/** The vehicle closest to you: metres ahead, how fast the gap closes, metres to your right. */
export interface Passing { id: number; gap: number; closing: number; side: number; kind: VehicleKind; inYourWay: boolean }
export interface Ride { v: number; tuck: number; slide: number; rough: boolean; boost: number; push: number; riding: boolean; muffled: boolean; racing: boolean; combo: number; car: Passing | null; /** wheels off the road */ air?: boolean }
interface Layer { src: AudioBufferSourceNode; flt: BiquadFilterNode; g: GainNode; pan: StereoPannerNode }

/** Wind, cloth and small signals are made in the browser; cars, horns, wheels, nitro and birds are recordings (sfx.ts), and so are the songs (tracks.ts). */
export class Sound {
  private ctx: AudioContext | null = null; private master!: GainNode; private out!: GainNode; private air!: GainNode; private kit!: Kit; private music!: Music;
  private wind!: Layer; private gust!: Layer; private roll!: Layer; private tar!: Layer; private skid!: Layer; private squeal!: Layer; private cloth!: Layer; private jet!: Layer; private carAir!: Layer;
  private clips: AudioBuffer | null = null; private loops: { roll: Layer; skid: Layer; nitro: Layer; engine: Layer } | null = null;
  private beds: AudioScheduledSourceNode[] = []; private place: CourseId = 'coast'; private bird = 2; private seam = 0; private last = 0; private passed = new Map<number, number>(); private honked = new Map<number, number>(); private lit = false; private stride = 0; private fled = -9; private far = 4; private stage: { drop: CourseId; secs: number } | null = null;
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
    loadClips().then((b) => { // until then, and without a connection, the synthetic sounds do the work
      this.clips = b; this.loops = { roll: this.repeat('roll', 3000), skid: this.repeat('skid', 9000), nitro: this.repeat('nitro', 11000), engine: this.repeat('engine', 900) }; this.scenery(this.place);
    }).catch(() => {});
    this.last = c.currentTime; this.scenery(this.place);
    if (this.stage) { this.drop(this.stage.drop, this.stage.secs - (performance.now() - this.stagedAt) / 1000); this.stage = null; } else this.music.calm();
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

  /** A recording that runs on for ever. */
  private repeat(k: Clip, f: number, side = 0, to: AudioNode = this.out): Layer {
    const c = this.ctx!, s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner(), [at, len] = CLIPS[k]; s.buffer = this.clips; s.loop = true; s.loopStart = at; s.loopEnd = at + len; flt.type = 'lowpass'; flt.frequency.value = f; g.gain.value = 0; pan.pan.value = side;
    s.connect(flt).connect(g).connect(pan).connect(to); s.start(0, at + Math.random() * len); return { src: s, flt, g, pan };
  }
  /** A recording played once. `skip` starts inside it, `far` takes the edge off. */
  private once(k: Clip, gain: number, o: { side?: number; rate?: number; delay?: number; skip?: number; far?: number } = {}) {
    const c = this.ctx; if (!c || !this.clips) return false; const [at, len] = CLIPS[k], rate = o.rate ?? 1, skip = o.skip ?? 0, t = c.currentTime + (o.delay ?? 0), s = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain(), pan = c.createStereoPanner();
    s.buffer = this.clips; s.playbackRate.value = rate; flt.type = 'lowpass'; flt.frequency.value = o.far ?? 14000; pan.pan.value = o.side ?? 0; g.gain.setValueAtTime(skip ? 0 : gain, t); if (skip) g.gain.linearRampToValueAtTime(gain, t + 0.08); s.connect(flt).connect(g).connect(pan).connect(this.out); s.start(t, at + skip, len - skip); return true;
  }

  // ---- Volume ----
  set mute(m: boolean) { this.muted = m; this.audible(); if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05); }
  volume(music: number, fx: number) { this.vol = { music, fx }; if (!this.ctx) return; const t = this.ctx.currentTime; this.music.out.gain.setTargetAtTime(music * MUSIC, t, 0.05); this.out.gain.setTargetAtTime(fx * FX, t, 0.05); }
  get title() { const t = TRACKS[this.place]; return `${t.title} by ${t.by}`; }
  /** Silent while the page is out of sight. */
  sleep(hidden: boolean) { if (hidden) this.hush?.pause(); else if (this.hush && !this.muted) void this.hush.play().catch(() => {}); if (this.ctx) void (hidden ? this.ctx.suspend() : this.ctx.resume()); }

  // ---- Where you are ----
  at(c: CourseId) { if (c === this.place) return; this.place = c; if (this.ctx) this.scenery(c); }
  /** Back to the menu music. */
  calm() { this.stage = null; if (this.ctx) this.music.calm(); }
  /** A race starts in so many seconds: hold the breath, then the song starts on "Go". */
  drop(c: CourseId, secs: number) { this.at(c); if (!this.ctx) { this.stage = { drop: c, secs }; this.stagedAt = performance.now(); return; } this.music.drop(c, this.ctx.currentTime + Math.max(0.05, secs)); }
  private scenery(id: CourseId) {
    const c = this.ctx!, t = c.currentTime, a = AIR[id], old = this.beds; this.beds = []; this.bird = 1.5;
    if (old.length) { const g = this.air; g.gain.setTargetAtTime(0, t, 0.1); setTimeout(() => g.disconnect(), 800); this.air = c.createGain(); this.air.connect(this.out); }
    const slow = (to: AudioParam, hzz: number, depth: number) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = hzz; g.gain.value = depth; o.connect(g); g.connect(to); o.start(); this.beds.push(o); };
    const bed = (type: BiquadFilterType, f: number, q: number, v: number, side = 0) => { const l = this.layer(type, f, q, side, this.air); l.g.gain.value = v; this.beds.push(l.src); return l; };
    if (a.sea) { const x = bed('lowpass', 520, 0.4, 0.085 * a.sea, -0.5), y = bed('bandpass', 1500, 0.4, 0.028 * a.sea, -0.3); slow(x.g.gain, 0.11, 0.055 * a.sea); slow(x.g.gain, 0.073, 0.03 * a.sea); slow(y.g.gain, 0.11, 0.024 * a.sea); }
    if (a.rain) { bed('highpass', 3200, 0.3, 0.05 * a.rain, -0.3); bed('bandpass', 1100, 0.4, 0.035 * a.rain, 0.3); }
    if (a.howl) { const x = bed('bandpass', 420, 7, 0.16 * a.howl, 0.35), y = bed('bandpass', 700, 9, 0.09 * a.howl, -0.4); slow(x.flt.frequency, 0.09, 130); slow(y.flt.frequency, 0.13, 190); slow(x.g.gain, 0.17, 0.09 * a.howl); }
    if (a.hum) { bed('lowpass', 210, 0.5, (this.clips ? 0.05 : 0.16) * a.hum); if (this.clips) { const l = this.repeat('street', 2600, 0.15, this.air); l.g.gain.value = 0.5 * a.hum; this.beds.push(l.src); } }
    if (a.crickets) { const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.frequency.value = 4300; g.gain.value = 0; p.pan.value = 0.4; o.connect(g); g.connect(p); p.connect(this.air); o.start(); this.beds.push(o); slow(g.gain, 17, 0.006 * a.crickets); slow(g.gain, 0.8, 0.004 * a.crickets); }
    for (const n of old) n.stop(t + 0.8);
  }
  private birds(dt: number, quiet: number) {
    const a = AIR[this.place]; if (a.horns && (this.far -= dt) < 0) { this.far = (3 + Math.random() * 9) / a.horns; this.once((['horn', 'beep', 'truckhorn', 'beep'] as const)[Math.floor(Math.random() * 4)], 0.05 + Math.random() * 0.05, { side: Math.random() * 1.6 - 0.8, rate: 0.9 + Math.random() * 0.2, far: 700 + Math.random() * 900 }); }
    const kind = a.birds; if (!kind || (this.bird -= dt) > 0) return; this.bird = kind === 'gulls' ? 3 + Math.random() * 6 : kind === 'eagle' ? 9 + Math.random() * 14 : 1 + Math.random() * 3.2;
    const side = Math.random() * 1.6 - 0.8, v = (0.02 + Math.random() * 0.03) * quiet, n = 2 + Math.floor(Math.random() * 4);
    if (kind === 'gulls') { if (!this.once((['gull1', 'gull2', 'gull3'] as const)[Math.floor(Math.random() * 3)], v * 7, { side, rate: 0.9 + Math.random() * 0.18 })) for (let i = 0; i < n; i++) this.sweep(1250 - i * 60, 820, 0.3, v * 0.9, i * 0.36, side, 'sawtooth'); return; }
    if (kind === 'eagle') { this.once('eagle', v * 6, { side, rate: 0.86 + Math.random() * 0.12 }); return; }
    for (let i = 0; i < n; i++) { const f = (kind === 'song' ? 2900 : 1900) + Math.random() * 1300; this.sweep(f, f * (Math.random() < 0.5 ? 1.35 : 0.75), 0.07 + Math.random() * 0.08, v, i * (0.1 + Math.random() * 0.07), side); }
  }
  /** Birds leave the barrier as you rush by. */
  wings(kind: BirdKind, side: number) { const t = this.ctx?.currentTime ?? 0; if (t - this.fled < 1.6) return; this.fled = t; this.once('wings', 0.55, { side: side * 0.7, rate: kind === 'gull' ? 0.85 : 1.1 }); if (kind === 'gull') this.once('gull1', 0.22, { side: side * 0.7, delay: 0.25, rate: 1.05 }); }

  // ---- Every frame ----
  frame(r: Ride) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, dt = Math.min(0.1, t - this.last); this.last = t; const k = clamp01(r.v / 36), on = r.riding ? 1 : 0, down = r.air ? 0 : on, wob = Math.sin(t * 2.1) * Math.sin(t * 0.83);
    const set = (l: Layer, g: number, f: number) => { l.g.gain.setTargetAtTime(Math.max(0, g), t, 0.07); l.flt.frequency.setTargetAtTime(f, t, 0.09); };
    this.music.frame({ racing: r.racing, boost: r.boost, muffled: r.muffled }); this.birds(dt, 1 - k * 0.6);
    const blow = k * k * 0.34 * (1 - r.tuck * 0.35) + 0.012; set(this.wind, blow * (1 + wob * 0.3), 320 + k * 900 + wob * 90); set(this.gust, blow * 0.8 * (1 - wob * 0.35), 460 + k * 1100 - wob * 120);
    const L = this.loops, half = L ? 0.5 : 1; if (L) {
      const w = down * Math.min(1, r.v / 5); set(L.roll, w * ROLL * (0.42 + k * 0.62) * (r.rough ? 1.2 : 1) * (1 - r.slide * 0.45), r.rough ? 1900 : 3200 + k * 9000); L.roll.src.playbackRate.setTargetAtTime(0.62 + k * 0.72 + wob * 0.02 - (r.rough ? 0.15 : 0), t, 0.08);
      set(L.skid, on * r.slide * clamp01(r.v / 14) * 0.62, 4200 + r.v * 170); L.skid.src.playbackRate.setTargetAtTime(0.78 + r.v / 80 + 0.04 * Math.sin(t * 9), t, 0.05);
      set(L.nitro, on * r.boost * 0.72, 2600 + r.boost * 8000); L.nitro.src.playbackRate.setTargetAtTime(0.82 + r.boost * 0.34 + wob * 0.03, t, 0.1);
      // The kicking foot scrapes the road once a stroke.
      if (on && r.push > 0.5 && (this.stride -= dt) < 0) { this.stride = 0.82; this.once('push', 0.5, { rate: 0.9 + Math.random() * 0.25, side: -0.1 }); } else if (r.push < 0.2) this.stride = 0.1;
    }
    set(this.roll, half * down * k * 0.5 * (r.rough ? 1.7 : 1) * (1 - r.slide * 0.5), 90 + k * 230); set(this.tar, half * down * k * (r.rough ? 0.24 : 0.12), r.rough ? 1300 : 1900 + k * 1700);
    const bite = on * r.slide * clamp01(r.v / 14); set(this.skid, half * bite * 0.27, 900 + r.v * 34); set(this.squeal, half * 0.6 * bite * 0.75 * (0.7 + 0.3 * Math.sin(t * 23)), 760 + r.v * 13 + 60 * Math.sin(t * 31));
    const flap = on * k * k * (1 - r.tuck * 0.55) * 0.11; set(this.cloth, flap, 480 + k * 420); for (const f of this.flutter) f.g.gain.setTargetAtTime(flap * f.k, t, 0.07);
    set(this.jet, half * on * r.boost * 0.42, 420 + r.boost * 900); if (this.lit && r.boost < 0.4) { if (!this.once('vent', 0.5)) this.burst(1800, 300, 0.35, 0.16); this.lit = false; } else if (r.boost > 0.7) this.lit = true;
    // Truck wheels tick over the seams in the road, front pair first.
    if (down && !r.rough && r.slide < 0.3 && r.v > 3 && (this.seam -= r.v * dt) < 0) { this.seam = 9 + Math.random() * 16; const hard = 0.16 + k * 0.2 + Math.random() * 0.1; for (const q of [0, 0.72 / r.v]) if (!this.once('seam', hard, { rate: 0.92 + Math.random() * 0.2, delay: q })) this.burst(420, 160, 0.05, 0.07 + k * 0.09, q); }
    this.traffic(r.riding ? r.car : null, t);
  }
  /** Engine and tyre roar, bent in pitch as a car comes and goes; the rush of a real one going by; and its horn. */
  private traffic(p: Passing | null, t: number) {
    const near = p ? clamp01(1 - Math.abs(p.gap) / 48) : 0, g = near * near, big = p?.kind === 'bus' || p?.kind === 'truck' || p?.kind === 'lorry' || p?.kind === 'ramp' || p?.kind === 'tram', bend = p ? 343 / (343 - Math.max(-60, Math.min(60, p.gap > 0 ? p.closing : -p.closing)) * 1.6) : 1, side = p ? Math.max(-0.9, Math.min(0.9, (p.side / 5) * (0.4 + near))) : 0;
    this.carAir.g.gain.setTargetAtTime(g * (this.loops ? 0.18 : 0.36), t, 0.05); this.carAir.flt.frequency.setTargetAtTime((230 + 330 * near) * bend, t, 0.05); this.carAir.pan.pan.setTargetAtTime(side, t, 0.05);
    const e = this.loops?.engine; if (e) { e.g.gain.setTargetAtTime(g * (big ? 0.62 : 0.42), t, 0.05); e.src.playbackRate.setTargetAtTime((big ? 0.6 : p?.kind === 'cng' || p?.kind === 'kei' ? 1.35 : 0.88 + ((p?.id ?? 0) % 5) * 0.06) * bend, t, 0.05); e.flt.frequency.setTargetAtTime((420 + 2600 * near) * bend, t, 0.06); e.pan.pan.setTargetAtTime(side, t, 0.05); }
    if (!p) return; const fresh = (m: Map<number, number>, secs: number) => { if (t - (m.get(p.id) ?? -99) < secs) return false; m.set(p.id, t); return true; }, meet = p.gap * p.closing > 0 ? p.gap / p.closing : 99;
    // The recording is started so that its loudest moment falls on the moment you meet.
    const rate = Math.max(0.8, Math.min(1.45, Math.abs(p.closing) / 20)) * (big ? 0.8 : 1), clip = (['pass1', 'pass2', 'pass3'] as const)[p.id % 3], peak = CLIPS[clip][2]!;
    if (this.clips) { if (meet < peak / rate && Math.abs(p.closing) > 3 && fresh(this.passed, 7)) this.once(clip, (big ? 0.95 : 0.75) * Math.min(1, 0.45 + Math.abs(p.closing) / 40), { rate, side: Math.max(-0.8, Math.min(0.8, p.side / 4)), skip: Math.max(0, peak - meet * rate) }); }
    else if (Math.abs(p.gap) < 3 && fresh(this.passed, 7)) this.burst(1500, 260, 0.4, 0.05 + Math.min(0.3, Math.abs(p.closing) * 0.008), 0, side);
    // A horn when you are in the way, and from some drivers when it gets tight.
    if (((p.inYourWay && p.closing > 12 && p.gap > 8 && p.gap < 62) || (Math.abs(p.side) < 3.3 && meet < 1.5 && p.closing > 16 && p.id % 2 === 0)) && fresh(this.honked, 7)) this.horn(p.kind, p.id, bend, side);
  }
  private horn(kind: VehicleKind, id: number, bend: number, side: number) {
    const clip: Clip = kind === 'tram' ? 'bell' : kind === 'bus' || kind === 'truck' || kind === 'lorry' || kind === 'ramp' ? 'truckhorn' : kind === 'cng' || kind === 'kei' || kind === 'jeep' ? 'beep' : 'horn'; if (this.once(clip, 0.42, { side, rate: bend * (0.94 + (id % 7) * 0.02) })) return;
    for (const f of clip === 'truckhorn' ? [185, 233] : [392, 494]) for (const [at, len] of [[0, 0.16], [0.24, 0.55]]) this.sweep(f * bend, f * (at ? 0.93 : 1) * bend, len, 0.075, at, side, 'sawtooth', true);
  }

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
  private note(step: number) { return hz(pitchOf(this.music.playing.key, step) + this.music.lift + 12); }
  click() { this.tone(1150, 0.05, 0.06); this.burst(2600, 1500, 0.03, 0.06); }
  count() { if (!this.ctx) return; this.tone(this.note(0) / 2, 0.22, 0.2); this.burst(1800, 900, 0.05, 0.12); }
  go() { if (!this.ctx) return; for (const s of [0, 2, 4, 7]) this.tone(this.note(s), 0.7, 0.09); this.burst(3000, 700, 0.5, 0.12); }
  /** Over the line and back to the top. The band goes up a gear for the last lap. */
  lap(last: boolean) { if (!this.ctx) return; this.burst(300, 5200, 0.55, 0.4); this.sweep(90, 40, 0.7, 0.5); this.crowd(last ? 0.9 : 0.55); (last ? [0, 4, 7, 9, 11] : [0, 4, 7]).forEach((s, i) => this.tone(this.note(s), 0.5, 0.1, i * 0.07)); if (last) this.music.lastLap(); }
  /** Climbs with the combo. */
  points(combo: number) { if (!this.ctx) return; const s = [0, 2, 4, 7, 9][combo - 1] ?? 0; this.tone(this.note(s), 0.14, 0.09); this.tone(this.note(s + 4), 0.3, 0.08, 0.07); if (combo > 2) this.tone(this.note(s + 7), 0.4, 0.06, 0.14); }
  ignite() { if (this.once('ignite', 0.62)) { this.sweep(120, 38, 0.6, 0.22); return; } this.sweep(150, 42, 0.5, 0.42); this.burst(500, 3800, 0.38, 0.4); this.sweep(420, 1500, 0.45, 0.03, 0.03, 0, 'sawtooth'); }
  full() { if (!this.ctx) return; this.tone(this.note(4), 0.12, 0.07); this.tone(this.note(7), 0.3, 0.08, 0.09); }
  /** Two riders knock into each other: a dull thud, boards clacking, wheels chirping. `hard` 0 to 1. */
  touch(hard: number) { if (!this.ctx) return; const k = 0.45 + 0.55 * hard; this.sweep(165, 62, 0.16, 0.5 * k); this.burst(520, 190, 0.1, 0.55 * k); for (const [i, t] of [0.02, 0.09, 0.17].entries()) if (i < 1 + 2 * k) { this.sweep(640 - i * 90, 470 - i * 80, 0.05, 0.2 * k, t, i * 0.2 - 0.2, 'triangle'); this.burst(1500, 800, 0.03, 0.22 * k, t); } this.burst(2100, 1500, 0.12 + 0.2 * hard, 0.13 * k, 0.05); }
  /** Off the edge of the ramp: the wheels go quiet and air takes over. */
  leap() { if (!this.ctx) return; this.burst(700, 2600, 0.55, 0.3); this.sweep(240, 420, 0.1, 0.16, 0, 0, 'triangle'); }
  /** All four wheels back on the road. */
  land(k: number) { if (!this.ctx) return; this.sweep(150, 48, 0.2, 0.35 + 0.4 * k); this.burst(420, 160, 0.12, 0.35 + 0.35 * k); for (const [i, t] of [0.01, 0.07].entries()) { this.sweep(560 - i * 120, 380, 0.05, 0.22, t, i * 0.3 - 0.15, 'triangle'); this.burst(1700, 900, 0.04, 0.24, t); } this.burst(2200, 1300, 0.16, 0.1 * (0.5 + k), 0.03); }
  /** In step with the fall: the board kicks away, hands and shoulder land, the back follows, cloth scrapes along, and the board clatters down. */
  crash() {
    this.burst(900, 300, 0.09, 0.4); this.sweep(520, 300, 0.07, 0.22, 0, 0, 'triangle');
    this.sweep(120, 40, 0.3, 0.6, 0.3); this.burst(300, 130, 0.2, 0.7, 0.3); this.burst(1500, 700, 0.3, 0.2, 0.33); this.sweep(100, 38, 0.32, 0.55, 0.62); this.burst(240, 110, 0.22, 0.6, 0.62);
    this.burst(1900, 520, 0.95, 0.27, 0.74, 0, 0.6);
    for (const [i, t] of [0.42, 0.8, 0.9, 0.98].entries()) { const f = 300 + Math.random() * 320, side = -0.15 - i * 0.1; this.sweep(f, f * 0.8, 0.07, 0.22 / (1 + i * 0.35), t, side, 'triangle'); this.burst(1500, 700, 0.04, 0.22 / (1 + i * 0.35), t, side); }
  }
  finish(won: boolean) {
    if (!this.ctx) return; this.music.finish(); (won ? [0, 2, 4, 7, 9, 11] : [4, 2, 0]).forEach((s, i) => this.tone(this.note(s) / (won ? 1 : 2), 0.9, 0.1, i * 0.1)); this.crowd(won ? 1 : 0.35);
  }
  private crowd(k: number) {
    const c = this.ctx!, t = c.currentTime; for (const [f, q, v] of [[620, 2.5, 0.3], [1150, 3, 0.24], [2500, 1.5, 0.07]]) { const l = c.createGain(), s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.kit.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * 0.85, t); b.frequency.linearRampToValueAtTime(f * 1.12, t + 0.7); b.frequency.linearRampToValueAtTime(f * 0.9, t + 3); l.gain.setValueAtTime(0, t); l.gain.linearRampToValueAtTime(v * k, t + 0.35); l.gain.setTargetAtTime(0, t + 1.2, 0.8); s.connect(b).connect(l).connect(this.out); s.start(t, Math.random()); s.stop(t + 5); }
    for (let i = 0; i < 46 * k; i++) this.burst(1300 + Math.random() * 900, 900, 0.03, 0.05 + Math.random() * 0.07, 0.2 + Math.random() * 2.8, Math.random() * 1.6 - 0.8); if (k === 1) { this.sweep(1500, 2700, 0.28, 0.05, 0.5, 0.5); this.sweep(2700, 1700, 0.3, 0.05, 0.78, 0.5); }
  }
}
/** At full music volume the band still leaves room for the road. */
const MUSIC = 1, FX = 1.6, /** the wheels are what you hear most of, also over the music and on a phone */ ROLL = 0.65;
/** A fifth of a second of nothing, as a sound file. */
function silence() {
  const n = 1600, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer), put = (at: number, s: string) => [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); put(36, 'data'); v.setUint32(40, n, true);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
