import { clamp } from '../core/math';
import type { Input } from './physics';

const LEFT = ['ArrowLeft', 'KeyA'], RIGHT = ['ArrowRight', 'KeyD'], TUCK = ['ArrowUp', 'KeyW'], SLIDE = ['ArrowDown', 'KeyS', 'Space'], NITRO = ['ShiftLeft', 'ShiftRight', 'KeyE', 'Enter'];

/** One finger on the screen and the control it went down on. */
export interface Finger { id: number; x: number; y: number; on: 'steer' | 'tuck' | 'slide' | 'nitro' }
const REACH = 58;

/**
 * On-screen controls, worked out afresh from every finger that is really on the glass.
 * Phones do not always report that a finger was lifted, or drop one after an interruption.
 * Counting presses and lifts would then leave a control stuck and deaf for the rest of the race.
 */
export class Thumbs {
  steer = 0; tuck = false; slide = false; nitro = false; /** middle of the steering knob, null while nobody steers */ knob: { x: number; y: number } | null = null; private id = -1;
  update(fingers: Finger[]) {
    for (const k of ['tuck', 'slide', 'nitro'] as const) this[k] = fingers.some((f) => f.on === k);
    let f = fingers.find((q) => q.on === 'steer' && q.id === this.id);
    if (!f || !this.knob) { f = fingers.filter((q) => q.on === 'steer').pop(); if (!f) { this.steer = 0; this.knob = null; this.id = -1; return; } this.id = f.id; this.knob = { x: f.x, y: f.y }; }
    // The centre trails the thumb, so that changing direction is instant.
    const dx = f.x - this.knob.x; if (Math.abs(dx) > REACH) this.knob.x = f.x - Math.sign(dx) * REACH;
    const v = clamp(dx / REACH, -1, 1); this.steer = Math.sign(v) * Math.max(0, (Math.abs(v) - 0.06) / 0.94) ** 1.25;
  }
}

/** Keyboard, touch and gamepad merged into one set of controls. */
export class Controls {
  touch = matchMedia('(pointer: coarse)').matches;
  onTouch = () => {};
  private keys = new Set<string>(); private thumbs = new Thumbs(); private parts: readonly (readonly [Finger['on'], HTMLElement])[];

  constructor(pad: HTMLElement, tuck: HTMLElement, slide: HTMLElement, nitro: HTMLElement, private knob: HTMLElement) {
    this.parts = [['tuck', tuck], ['slide', slide], ['nitro', nitro], ['steer', pad]];
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') { this.keys.add(e.code); if (/^(Arrow|Space)/.test(e.code) && (e.target as HTMLElement).tagName !== 'BUTTON') e.preventDefault(); } });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touch) { this.touch = true; this.onTouch(); } }, true);
    for (const t of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) addEventListener(t, (e) => {
      if (this.on(e.target) && e.cancelable) e.preventDefault(); // no zoom, scroll or text loupe while riding
      const l: Finger[] = []; for (const q of Array.from(e.touches)) { const on = this.on(q.target); if (on) l.push({ id: q.identifier, x: q.clientX, y: q.clientY, on }); }
      this.thumbs.update(l); this.draw();
    }, { capture: true, passive: false });
    addEventListener('contextmenu', (e) => { if (this.touch) e.preventDefault(); });
  }
  /** The control a touch began on. */
  private on(t: EventTarget | null) { return this.parts.find(([, el]) => el.contains(t as Node))?.[0]; }
  private draw() {
    const t = this.thumbs, k = this.knob; k.classList.toggle('on', !!t.knob); if (t.knob) { k.style.left = t.knob.x + 'px'; k.style.top = t.knob.y + 'px'; k.style.setProperty('--x', String(t.steer)); }
    for (const [name, el] of this.parts) if (name !== 'steer') el.classList.toggle('on', t[name]);
  }
  /** Let go of everything. A finger that is still down counts again as soon as it moves. */
  clear() { this.keys.clear(); this.thumbs.update([]); this.draw(); }
  private pads() { try { return navigator.getGamepads?.() ?? []; } catch { return []; } } // blocked inside some embedded pages
  private any(l: string[]) { return l.some((k) => this.keys.has(k)); }

  read(out: Input) {
    let steer = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0) + this.thumbs.steer, tuck = this.any(TUCK) || this.thumbs.tuck, slide = this.any(SLIDE) || this.thumbs.slide, nitro = this.any(NITRO) || this.thumbs.nitro;
    for (const g of this.pads()) if (g?.connected) {
      const x = g.axes[0] ?? 0; if (Math.abs(x) > 0.12) steer += x;
      const b = (i: number) => (g.buttons[i]?.value ?? 0) > 0.3; tuck ||= b(7) || b(0); slide ||= b(6) || b(1); nitro ||= b(2) || b(5);
    }
    out.steer = clamp(steer, -1, 1); out.tuck = tuck; out.slide = slide; out.nitro = nitro; return out;
  }
}
