import { clamp } from '../core/math';
import type { Input } from './physics';

const LEFT = ['ArrowLeft', 'KeyA'], RIGHT = ['ArrowRight', 'KeyD'], TUCK = ['ArrowUp', 'KeyW'], SLIDE = ['ArrowDown', 'KeyS', 'Space'], NITRO = ['ShiftLeft', 'ShiftRight', 'KeyE', 'Enter'];

/** Keyboard, touch and gamepad merged into one set of controls. */
export class Controls {
  touch = matchMedia('(pointer: coarse)').matches;
  onTouch = () => {};
  private keys = new Set<string>(); private stick = { id: -1, x0: 0, v: 0 }; private hold = { tuck: new Set<number>(), slide: new Set<number>(), nitro: new Set<number>() };

  constructor(pad: HTMLElement, tuck: HTMLElement, slide: HTMLElement, nitro: HTMLElement, private knob: HTMLElement) {
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).tagName !== 'INPUT') { this.keys.add(e.code); if (/^(Arrow|Space)/.test(e.code) && (e.target as HTMLElement).tagName !== 'BUTTON') e.preventDefault(); } });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touch) { this.touch = true; this.onTouch(); } }, true);
    pad.addEventListener('pointerdown', (e) => {
      if (this.stick.id >= 0) return; this.stick = { id: e.pointerId, x0: e.clientX, v: 0 }; pad.setPointerCapture(e.pointerId);
      knob.style.left = e.clientX + 'px'; knob.style.top = e.clientY + 'px'; knob.classList.add('on'); this.draw();
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stick.id) return; const reach = 58, dx = e.clientX - this.stick.x0;
      // Let the centre trail the thumb so that changing direction is instant.
      if (Math.abs(dx) > reach) { this.stick.x0 = e.clientX - Math.sign(dx) * reach; knob.style.left = this.stick.x0 + 'px'; }
      const v = clamp(dx / reach, -1, 1); this.stick.v = Math.sign(v) * Math.max(0, (Math.abs(v) - 0.06) / 0.94) ** 1.25; this.draw();
    });
    const up = (e: PointerEvent) => { if (e.pointerId === this.stick.id) { this.stick = { id: -1, x0: 0, v: 0 }; knob.classList.remove('on'); } };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    for (const [el, set] of [[tuck, this.hold.tuck], [slide, this.hold.slide], [nitro, this.hold.nitro]] as const) {
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); set.add(e.pointerId); el.classList.add('on'); });
      const off = (e: PointerEvent) => { set.delete(e.pointerId); if (!set.size) el.classList.remove('on'); };
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
    }
    addEventListener('contextmenu', (e) => { if (this.touch) e.preventDefault(); });
  }
  private draw() { this.knob.style.setProperty('--x', String(this.stick.v)); }
  clear() { this.keys.clear(); this.hold.tuck.clear(); this.hold.slide.clear(); this.hold.nitro.clear(); this.stick = { id: -1, x0: 0, v: 0 }; this.knob.classList.remove('on'); document.querySelectorAll('.pad.on').forEach((e) => e.classList.remove('on')); }
  private pads() { try { return navigator.getGamepads?.() ?? []; } catch { return []; } } // blocked inside some embedded pages
  private any(l: string[]) { return l.some((k) => this.keys.has(k)); }

  read(out: Input) {
    let steer = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0) + this.stick.v, tuck = this.any(TUCK) || this.hold.tuck.size > 0, slide = this.any(SLIDE) || this.hold.slide.size > 0, nitro = this.any(NITRO) || this.hold.nitro.size > 0;
    for (const g of this.pads()) if (g?.connected) {
      const x = g.axes[0] ?? 0; if (Math.abs(x) > 0.12) steer += x;
      const b = (i: number) => (g.buttons[i]?.value ?? 0) > 0.3; tuck ||= b(7) || b(0); slide ||= b(6) || b(1); nitro ||= b(2) || b(5);
    }
    out.steer = clamp(steer, -1, 1); out.tuck = tuck; out.slide = slide; out.nitro = nitro; return out;
  }
}
