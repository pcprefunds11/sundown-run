import { clamp01 } from '../core/math';

/** All sound is synthesised: wind, wheels on tarmac, slides, passing cars. */
export class Sound {
  private ctx: AudioContext | null = null; private out!: GainNode; private wind!: Layer; private roll!: Layer; private skid!: Layer; private car!: Layer; private jet!: Layer;
  constructor(public muted: boolean) {}
  /** Browsers only allow sound after a tap or key press. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()); this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const layer = (type: BiquadFilterType, f: number, q: number): Layer => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(flt).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { flt, g }; };
    this.wind = layer('bandpass', 500, 0.6); this.roll = layer('lowpass', 160, 1.2); this.skid = layer('bandpass', 1500, 2.2); this.car = layer('bandpass', 210, 0.9); this.jet = layer('bandpass', 700, 0.8);
  }
  set mute(m: boolean) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  frame(v: number, tuck: number, slide: number, rough: boolean, carNear: number, on: boolean, boost = 0) {
    if (!this.ctx) return; const t = this.ctx.currentTime, k = clamp01(v / 36), a = on ? 1 : 0.25;
    const set = (l: Layer, g: number, f: number) => { l.g.gain.setTargetAtTime(g * a, t, 0.07); l.flt.frequency.setTargetAtTime(f, t, 0.09); };
    set(this.wind, k * k * 0.5 * (1 - tuck * 0.3), 320 + k * 900); set(this.roll, k * 0.55 * (rough ? 1.6 : 1), 90 + k * 230);
    set(this.skid, slide * clamp01(v / 14) * 0.42, 900 + v * 34); set(this.car, carNear * 0.75, 170 + carNear * 160); set(this.jet, boost * 0.75, 420 + boost * 700);
  }
  tone(f: number, len = 0.16, gain = 0.2, delay = 0, type: OscillatorType = 'triangle') {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  }
  count() { this.tone(392); } go() { this.tone(784, 0.5, 0.22); } points() { this.tone(880, 0.12, 0.07); this.tone(1175, 0.16, 0.06, 0.06); }
  /** The nitro catches, and the tank is full again. */
  ignite() { this.tone(95, 0.35, 0.4, 0, 'sine'); this.tone(190, 0.3, 0.12, 0, 'sawtooth'); } full() { this.tone(660, 0.1, 0.07); this.tone(990, 0.2, 0.07, 0.08); }
  crash() { this.tone(70, 0.4, 0.6, 0, 'sine'); this.tone(48, 0.5, 0.5, 0.05, 'sine'); }
  finish(won: boolean) { (won ? [392, 494, 587, 784] : [392, 370, 330]).forEach((f, i) => this.tone(f, 0.7, 0.13, i * 0.11)); }
}
interface Layer { flt: BiquadFilterNode; g: GainNode }
