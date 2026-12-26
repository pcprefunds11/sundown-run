import { MPH, TUNE, type Rider } from '../game/physics';
import type { Scoring } from '../game/scoring';
import type { Track } from '../core/track';
import type { Traffic } from '../game/traffic';
import { $, clock } from './dom';

export class Hud {
  private g = $<HTMLCanvasElement>('map').getContext('2d')!; private last: Record<string, string> = {}; private bigTimer = 0; private fuel = -1; private mode = '';
  show(on: boolean) { $('hud').hidden = !on; if (!on) { $('lines').classList.remove('on'); this.mode = ''; } }
  private text(id: string, s: string) { if (this.last[id] !== s) { this.last[id] = s; $(id).textContent = s; } }
  best(t: number | undefined) { this.text('best', t ? `best ${clock(t)}` : ''); }
  place(s: string) { this.text('place', s); }
  big(s: string, hold = false) { const e = $('big'); clearTimeout(this.bigTimer); e.textContent = s; e.classList.remove('pop'); if (!s) return; void e.offsetWidth; if (!hold) { e.classList.add('pop'); this.bigTimer = window.setTimeout(() => (e.textContent = ''), 820); } }

  lap(n: number, of: number, last?: number) { this.text('lap', `Lap ${n + 1} of ${of}`); this.text('lap-time', last ? `last lap ${clock(last)}` : ''); }
  /** A burst of sunlight hides the jump back to the top. */
  flash() { const e = $('flash'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }

  update(r: Rider, sc: Scoring, t: number) {
    this.text('time', clock(Math.max(0, t))); this.text('mph', String(t < 0 ? 0 : Math.round(r.v * MPH)));
    this.text('score', Math.round(sc.points).toLocaleString('en-US')); this.text('times', sc.times > 1 ? `×${sc.times}` : '');
    const fuel = Math.round(r.nitro * 100), mode = r.burning ? 'burn' : r.nitro >= 0.995 ? 'full' : r.nitro >= TUNE.boostMin ? 'some' : 'low';
    if (fuel !== this.fuel) { this.fuel = fuel; $('fuel').style.transform = `scaleX(${fuel / 100})`; $('t-nitro').style.setProperty('--n', fuel + '%'); }
    if (mode !== this.mode) { this.mode = mode; $('tank').className = $('t-nitro').dataset.mode = mode; this.text('tank-text', mode === 'full' ? 'Nitro full' : mode === 'low' ? 'Nitro refilling' : 'Nitro'); $('lines').classList.toggle('on', mode === 'burn'); }
    const down = r.crash > 0, live = sc.slideFeet > 12, on = down || live || sc.noteAge < 1.6;
    if (down) this.text('note', 'Getting back up'); else if (live) this.text('note', `${Math.round(sc.slideFeet)} ft +${Math.round(sc.slidePoints)}`); else if (sc.note && on) this.text('note', `${sc.note.text}${sc.note.times > 1 ? ` ×${sc.note.times}` : ''}${sc.note.more ? `  ·  ${sc.note.more}` : ''}  +${sc.note.points}`);
    $('note').classList.toggle('on', on);
  }

  /** The road ahead, cars in red, other riders in teal. */
  map(track: Track, me: Rider, traffic: Traffic, t: number, others: { s: number; d: number }[]) {
    const g = this.g, W = 160, H = 260, k = 0.62, f = track.frame(me.s), cx = 104, cy = 212, c = Math.cos(-f.heading), s = Math.sin(-f.heading), p = { x: 0, y: 0, z: 0 };
    const at = (a: number, d: number): [number, number] => { track.point(a, d, p); const x = p.x - f.x, z = p.z - f.z; return [cx + (x * c - z * s) * k, cy + (x * s + z * c) * k]; };
    g.clearRect(0, 0, W, H); g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (w: number, col: string) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); for (let a = me.s - 45; a <= Math.min(track.length, me.s + 330); a += 9) g.lineTo(...at(a, 0)); g.stroke(); };
    const wide = track.half / 4.8; line(4 + 7 * wide, 'rgba(15,15,15,.6)'); line(7 * wide, '#fff'); line(7 * wide - 3.5, '#55534f');
    const dot = (a: number, d: number, col: string, r: number) => { if (a < me.s - 45 || a > Math.min(track.length, me.s + 330)) return; g.fillStyle = col; g.beginPath(); g.arc(...at(a, d * 1.4), r, 0, 7); g.fill(); };
    if (track.length < me.s + 330) { const [a, b] = [at(track.length, -11), at(track.length, 11)]; g.lineWidth = 4; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
    for (const q of traffic.cars) dot(traffic.at(q, t), q.d, '#ff4a34', 5); for (const o of others) dot(o.s, o.d, '#33d6b5', 6);
    const [x, y] = at(me.s, me.d); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y - 13); g.lineTo(x + 9, y + 9); g.lineTo(x, y + 4); g.lineTo(x - 9, y + 9); g.closePath(); g.stroke(); g.fill();
  }
}
