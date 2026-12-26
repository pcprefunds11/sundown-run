import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './ui/style.css';
import * as THREE from 'three';
import { COURSES, COURSE_LIST, type CourseId } from './core/courses';
import { clamp01, damp } from './core/math';
import { Sound, type Passing } from './game/audio';
import { CREDITS, SONGS } from './game/tracks';
import { Chatter, type Mood } from './game/chatter';
import { Encounter, SCRAMBLE, keepApart, type Meeting } from './game/contact';
import { Controls } from './game/input';
import { LAPS, NO_INPUT, crashRider, finished, newRider, placeAt, ridden, steady, stepRider, type Input, type Rider } from './game/physics';
import { RIVALS, computerRiders, cpuSkill, driveRival, laneFor } from './game/rivals';
import { better, medalFor, medalTimes, type Medal } from './game/medals';
import { Scoring, ending, parTime } from './game/scoring';
import { RAMP, Traffic, untilDown } from './game/traffic';
import type { Room } from './net/room';
import { JOIN_SECS, MAX_RIDERS, cleanCode, cleanName, packPose, type Finish, type Go, type PlayerInfo, type Pose, type RoomState } from './net/protocol';
import { loadAssets } from './render/assets';
import { LOOKS, type Ending } from './render/riderModel';
import { Stage, type Quality } from './render/stage';
import { $, clock, h, secs } from './ui/dom';
import { Hud } from './ui/hud';
import { save, store } from './ui/save';

const STEP = 1 / 120;
type Mode = 'menu' | 'race' | 'done';
interface Other { id: string; name: string; look: number; r: Rider; pose: Pose | null; at: number; finish: number | null; tag: HTMLElement }
/** Something a rider calls out, from one race time to another. */
interface Shout { text: string; from: number; until: number }

/** A rider this browser drives by itself. */
interface Cpu { id: string; skill: number; r: Rider; input: Input; finish: number | null }

const pictures = import.meta.glob('./assets/maps/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const picture = (c: CourseId) => pictures[`./assets/maps/${c}.webp`];

const params = new URLSearchParams(location.search);
const online = !import.meta.env.VITE_SOLO;

const out = (text: string, href: string) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
class Game {
  stage: Stage; hud = new Hud(); sound = new Sound(save.muted, save); controls: Controls;
  mode: Mode = 'menu'; paused = false;
  me = newRider(); input: Input = { ...NO_INPUT }; scoring = new Scoring(); traffic!: Traffic;
  t = 0; seed = 1; finish: number | null = null;
  cpus: Cpu[] = [];
  /** Which rival you race one against one, or null in a race for four. */
  duel: number | null = null;
  others = new Map<string, Other>(); room: Room | null = null; results: Finish[] = []; grid: PlayerInfo[] = [];
  private acc = 0; private last = 0; private angle = 0; private count = 9; private sendIn = 0; private startAt = 0; private screen: 'menu' | 'room' | 'pause' | 'result' | 'busy' | '' = '';
  private meetings = new Map<string, Encounter>(); private chatter = new Chatter(); private shouts = new Map<string, Shout>(); private quiet = 0; private myTag = h('div', {}, h('b', { class: 'say' }));
  /** The page stood still for a moment while an online race went on. */
  private away = false; private coast = 0; private error = ''; private notice = ''; private lapAt = 0;

  constructor(beat: number) {
    // Automatic starts at the best and steps down only on devices that cannot keep up.
    const small = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4, q = save.quality !== 'auto' ? save.quality : save.level ?? (small ? 'medium' : 'high');
    this.stage = new Stage($<HTMLCanvasElement>('view'), (params.get('q') as Quality) || q);
    this.stage.onFlutter = (kind, side) => { if (this.mode === 'race') this.sound.wings(kind, side); };
    this.stage.beat = beat;
    this.stage.onStruggle = () => { const now = this.stage.quality; if (save.quality !== 'auto' || now === 'low') return; const next = now === 'high' ? 'medium' : 'low'; store({ level: next }); this.stage.lighten(next); };
    // Out of graphics memory: come back with a lighter setting. Phones also do this to pages left in the background, which is no fault of the setting.
    $('view').addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!document.hidden) this.stage.onStruggle(); if (document.hidden || this.stage.quality !== q) location.reload(); });
    this.controls = new Controls($('pad'), $('t-tuck'), $('t-slide'), $('t-nitro'), $('knob'));
    const touch = () => document.body.classList.toggle('touching', this.controls.touch); this.controls.onTouch = touch; touch();
    $('t-pause').addEventListener('click', () => this.pause(true));
    for (const e of ['pointerdown', 'pointerup', 'touchend']) addEventListener(e, () => this.sound.unlock()); addEventListener('keydown', (e) => this.key(e));
    document.addEventListener('visibilitychange', () => { this.sound.sleep(document.hidden); if (document.hidden && this.mode === 'race' && !this.room) this.pause(true); });
    $('tags').append(this.myTag); addEventListener('pagehide', () => this.room?.leave());
    this.load(save.course);
  }

  private load(c: CourseId) { this.stage.setCourse(c); this.sound.at(c); if (this.mode === 'menu') this.sound.calm(); this.traffic = new Traffic(this.stage.world.track, this.seed); this.stage.setTraffic(this.traffic); }
  get track() { return this.stage.world.track; }
  get course() { return this.track.course.id; }

  // ---- Starting a ride ----
  private begin(c: CourseId, seed: number, lane: number, inSecs: number) {
    this.startAt = performance.now() + inSecs * 1000; this.seed = seed; if (c !== this.course) this.stage.setCourse(c);
    this.traffic = new Traffic(this.track, seed); this.stage.setTraffic(this.traffic);
    this.me = newRider(lane); this.scoring = new Scoring(); this.finish = null; this.results = []; this.t = -inSecs; this.count = Math.ceil(inSecs) + 1; this.acc = 0; this.coast = 0; this.lapAt = 0; this.meetings.clear(); this.shouts.clear(); this.quiet = 0; this.hud.lap(0, LAPS);
    this.mode = 'race'; this.paused = false; this.controls.clear(); this.hud.best(save.best[c]?.time); this.hud.place(''); this.hud.big(''); this.show(''); this.sound.drop(c, this.room ? (this.startAt - performance.now()) / 1000 : inSecs);
  }
  solo(i = Math.min(save.beaten, RIVALS.length - 1), c: CourseId = save.course) {
    if (c !== this.course || this.stage.stale) { store({ course: c }); this.setCourse(c, () => this.solo(i, c)); return; }
    store({ course: c }); this.clearOthers(); this.begin(c, 1 + Math.floor(Math.random() * 1e6), laneFor(1), 3);
    this.duel = i; this.addCpu('rival', RIVALS[i].name, i + 1, RIVALS[i].skill, 0, 1.2); this.stage.clearRiders(new Set(['me', 'rival']));
  }
  /** Four on the road without a connection: you and three computer riders. */
  pack(c: CourseId = save.course) {
    if (c !== this.course || this.stage.stale) { store({ course: c }); this.setCourse(c, () => this.pack(c)); return; }
    const me = { id: 'me', name: cleanName(save.name), look: save.look }, riders = computerRiders([me], MAX_RIDERS);
    store({ course: c }); this.clearOthers(); this.duel = null; this.grid = [me, ...riders]; this.begin(c, 1 + Math.floor(Math.random() * 1e6), laneFor(3), 3);
    riders.forEach((p, i) => this.addCpu(p.id, p.name, p.look, cpuSkill(p.id), i)); this.stage.clearRiders(new Set(this.grid.map((p) => p.id)));
  }
  private again(c: CourseId = this.course) { if (this.duel === null) this.pack(c); else this.solo(this.duel, c); }
  private addCpu(id: string, name: string, look: number, skill: number, lane: number, s = 0) { const r = newRider(laneFor(lane), s); this.cpus.push({ id, skill, r, input: { ...NO_INPUT }, finish: null }); this.addOther(id, name, look, r); }
  private addOther(id: string, name: string, look: number, r: Rider) {
    const tag = h('div', {}, h('b', { class: 'say', hidden: true }), h('span', {}, name)); $('tags').append(tag);
    const o: Other = { id, name, look, r, pose: null, at: 0, finish: null, tag }; this.others.set(id, o); return o;
  }
  private dropOther(id: string) { const o = this.others.get(id); if (!o) return; o.tag.remove(); this.others.delete(id); this.stage.removeRider(id); }
  private clearOthers() { for (const id of [...this.others.keys()]) this.dropOther(id); this.cpus = []; }

  // ---- Online ----
  private events = {
    room: (r: RoomState) => {
      for (const o of [...this.others.values()]) if (this.room && !o.id.startsWith('cpu-') && !r.players.some((p) => p.id === o.id)) this.dropOther(o.id);
      // Everybody is down: the computer riders still on the road get the time they would have made.
      if (r.phase === 'lobby' && this.mode === 'done' && this.room?.isHost) for (const q of this.cpus) if (q.finish === null) this.room.cpuDone({ id: q.id, time: (q.finish = this.forecast(q)), points: 0 });
      // While only the countdown changes, update the line of text and leave the buttons alone.
      if (this.mode === 'menu' && r.phase === 'lobby') this.setCourse(r.course);
      const look = JSON.stringify({ ...r, startsIn: r.startsIn !== null }), same = look === this.lobbyLook && $('room-status'); this.lobbyLook = look;
      if (same && this.mode !== 'race' && this.screen === (this.mode === 'menu' ? 'room' : 'result')) { $('room-status').textContent = this.mode === 'menu' ? this.lobbyStatus() : this.nextStatus(); const n = $('room-count'); if (n) n.textContent = String(r.startsIn ?? ''); } else if (this.mode === 'menu') this.show('room'); else if (this.mode === 'done') this.show('result');
      if (this.mode === 'race' && r.phase === 'lobby' && this.finish === null) { this.mode = 'menu'; this.show('room'); }
    },
    fill: (players: PlayerInfo[]) => computerRiders(players, MAX_RIDERS),
    go: (g: Go) => {
      const room = this.room; if (!room) return; const mine = g.grid.indexOf(room.me); if (mine < 0) return;
      this.clearOthers(); this.duel = null; this.grid = [...room.state.players, ...g.riders]; this.begin(g.course, g.seed, laneFor(mine), g.inMs / 1000);
      g.grid.forEach((id, i) => { const p = this.grid.find((q) => q.id === id); if (!p || id === room.me) return; if (room.isHost && g.riders.includes(p)) this.addCpu(id, p.name, p.look, cpuSkill(id), i); else this.addOther(id, p.name, p.look, newRider(laneFor(i))); });
      this.stage.clearRiders(new Set(['me', ...this.others.keys()]));
    },
    pose: (id: string, p: Pose) => { const o = this.others.get(id); if (o && (!o.pose || p[0] >= o.pose[0])) { o.pose = p; } },
    done: (f: Finish) => { if (!this.results.some((x) => x.id === f.id)) this.results.push(f); const o = this.others.get(f.id); if (o) o.finish = f.time; if (this.mode === 'done') this.show('result'); },
    closed: (why: string) => { this.room = null; this.error = why; if (this.mode === 'race' && this.finish === null) { this.hud.place(why); } else this.toMenu(); },
  };
  private async connect(what: string, make: (R: typeof Room, self: { name: string; look: number }) => Promise<Room>, otherwise?: () => void) {
    this.error = this.notice = ''; this.busy = what; this.show('busy'); const token = ++this.attempt;
    try {
      const { Room } = await import('./net/room');
      const room = await make(Room, { name: cleanName(save.name), look: save.look });
      if (token !== this.attempt) { room.leave(); return; }
      this.clearOthers(); this.room = room; this.show('room');
    } catch (e) { if (token === this.attempt && otherwise) otherwise(); else if (token === this.attempt) { this.error = (e as Error).message; this.show('menu'); } }
  }
  private lobbyLook = ''; private busy = ''; private attempt = 0;
  /** The main button: a race for four with whoever is there. Without a connection the computer riders step in. */
  quick() {
    this.notice = ''; if (!online) { this.pack(); return; }
    void this.connect('Looking for other riders…', (R, me) => R.quick(this.events, me, save.course), () => { this.notice = 'Could not reach other riders, so you race the computer.'; this.pack(); });
  }
  create() { void this.connect('Making your room…', (R, me) => R.create(this.events, me, save.course)); }
  join(code: string) { const c = cleanCode(code); if (c.length !== 5) { this.error = 'Room codes have five letters.'; this.show('menu'); return; } void this.connect(`Joining ${c}…`, (R, me) => R.join(this.events, me, c)); }
  leaveRoom() { this.room?.leave(); this.room = null; this.toMenu(); }

  toMenu() {
    this.sound.calm(); if (this.room) { this.mode = 'menu'; this.hud.big(''); this.show('room'); return; }
    this.mode = 'menu'; this.paused = false; this.clearOthers(); this.hud.big(''); this.hud.place(''); this.t = 0; this.show('menu');
  }
  next() { if (this.room) { if (this.room.isHost && this.room.state.phase === 'lobby') this.room.start(); else this.toMenu(); } else if (this.duel === null) this.quick(); else this.solo(); }
  pause(on: boolean) { if (this.mode !== 'race') return; this.paused = on; this.controls.clear(); this.show(on ? 'pause' : ''); }

  private key(e: KeyboardEvent) {
    this.sound.unlock(); const el = e.target as HTMLElement; if (e.repeat || el.tagName === 'INPUT') return;
    if (e.code === 'KeyM') { this.mute(); return; }
    if (this.mode === 'race') { if (e.code === 'Escape' || e.code === 'KeyP') this.pause(!this.paused); else if (e.code === 'KeyR' && !this.room) this.again(); }
    else if (this.mode === 'done' && this.coast > 0.7) {
      if (e.code === 'Space' && el.tagName !== 'BUTTON') { e.preventDefault(); this.next(); } else if (e.code === 'KeyN' && !this.room) this.onward(); else if (e.code === 'Escape') this.toMenu();
    }
  }
  private onward() { const c = after(this.course); if (this.duel === null) this.pack(c); else this.solo(undefined, c); }
  mute() { store({ muted: !save.muted }); this.sound.mute = save.muted; if (this.screen) this.show(this.screen); }

  // ---- Every frame ----
  frame = (now: number) => {
    requestAnimationFrame(this.frame); const dt = Math.min(0.1, Math.max(0.001, (now - this.last) / 1000)); this.last = now;
    if (document.hidden) return; this.tick(dt);
  };
  tick(dt: number) {
    if (this.mode === 'menu') { this.menuFrame(dt); return; }
    const frozen = this.paused && !this.room;
    if (!frozen) {
      this.controls.read(this.input); if (this.paused || this.mode === 'done') Object.assign(this.input, NO_INPUT);
      if (this.room) { // online everyone follows the same clock, even after a stutter
        const behind = (performance.now() - this.startAt) / 1000 - this.t; if (this.t < 0) { this.t += behind; this.acc = 0; } else { this.away = behind > 0.5; if (behind > 20) this.t += behind - 20; this.acc = Math.min(behind, 20); }
      } else { this.acc += dt; this.away = false; }
      while (this.acc >= STEP) { this.acc -= STEP; this.step(); }
      const c = Math.ceil(-this.t); if (this.t < 0 && c < this.count && c <= 3 && c > 0) { this.count = c; this.hud.big(String(c)); this.sound.count(); } else if (this.t >= 0 && this.count > 0) { this.count = 0; this.hud.big('Go'); this.sound.go(); }
    }
    const v = frozen ? 0.0001 : dt; this.draw(v);
    this.net(dt);
  }

  private step() {
    this.t += STEP; if (this.t < 0) return;
    const { me, track, traffic, t } = this;
    if (this.finish === null) {
      let draft = 0; for (const o of this.others.values()) { const gap = o.r.s - me.s; if (gap > 1 && gap < 14 && Math.abs(o.r.d - me.d) < 1.1) draft = Math.max(draft, 1 - gap / 16); }
      const lap = me.lap, before = me.crashes, was = this.scoring.note, lit = me.burning, tank = me.nitro;
      if (this.away) driveRival(me, 0.4, track, traffic, t, this.input, this.near()); // the phone was busy: keep to the road until it is back
      stepRider(me, this.input, track, STEP, draft, true); const up = me.air > 0; traffic.lift(me, t, STEP);
      if (up !== me.air > 0) { if (up) { const k = Math.min(1, me.landed / 1.4); this.sound.land(k); this.stage.bump(0.25 + 0.4 * k); if (me.landed > 0.35) navigator.vibrate?.(30 + 50 * k); } else this.sound.leap(); }
      if (traffic.hits(me, t)) crashRider(me);
      if (me.crashes > before) { this.sound.crash(); this.stage.bump(1); }
      this.scoring.step(me, traffic, t, STEP); if (this.scoring.note && this.scoring.note !== was) this.sound.points(this.scoring.note.times);
      if (me.burning && !lit) { this.sound.ignite(); this.stage.bump(0.35); } if (tank < 1 && me.nitro >= 1) this.sound.full();
      if (me.lap > lap) this.newLap(); else if (finished(me, track)) this.crossLine();
    } else { // roll out: arms up for the winner, head down for the rest
      this.coast += STEP; const stop = track.end - 130 - me.s; me.v = Math.max(0, damp(me.v, stop > 60 ? 11 : Math.max(0, stop * 0.16), 0.9, STEP));
      me.d = damp(me.d, 1.9 * Math.sign(me.d || 1), 0.7, STEP); me.psi = damp(me.psi, 0, 4, STEP); me.lat = damp(me.lat, 0, 4, STEP); me.slide = damp(me.slide, 0, 6, STEP); me.tuck = damp(me.tuck, 0, 4, STEP); me.boost = damp(me.boost, 0, 6, STEP); me.burning = false; me.crash = 0; me.s += me.v * STEP; traffic.lift(me, t, STEP);
    }
    const near = this.near(); for (const q of this.cpus) {
      if (q.finish === null) { driveRival(q.r, q.skill, track, traffic, t, q.input, near); stepRider(q.r, q.input, track, STEP); traffic.lift(q.r, t, STEP); if (traffic.hits(q.r, t)) crashRider(q.r); if (finished(q.r, track)) { q.finish = t; const o = this.others.get(q.id); if (o) o.finish = t; if (this.room) this.room.cpuDone({ id: q.id, time: t, points: 0 }); else this.events.done({ id: q.id, time: t, points: 0 }); } }
      else { traffic.lift(q.r, t, STEP); q.r.v = damp(q.r.v, q.r.s > track.end - 150 ? 0 : 9, 0.8, STEP); q.r.s += q.r.v * STEP; q.r.slide = q.r.tuck = q.r.boost = 0; q.r.lat = damp(q.r.lat, 0, 3, STEP); q.r.d = damp(q.r.d, laneFor(this.cpus.indexOf(q)) * 1.3, 0.6, STEP); }
    }
    if (this.room) for (const o of this.others.values()) if (!this.cpus.some((q) => q.r === o.r)) this.follow(o);
    this.meet();
  }
  /** Where the touch buttons begin, for something that reaches this far to the right. */
  private buttonsTop(right: number) { if ($('touch').hidden) return null; const b = $('t-nitro').getBoundingClientRect(); return right > b.left - 6 ? b.top - 8 : null; }
  private near() { return [this.me, ...[...this.others.values()].map((o) => o.r)]; }

  // ---- Riders among each other ----
  /** Nobody rides through anybody. Every browser moves its own rider, and the host the computer riders. */
  private meet() {
    this.quiet -= STEP; const room = this.track.free - 0.25, own = new Set(this.cpus.map((q) => q.r)), all = [{ id: 'me', r: this.me, mine: true, done: this.finish !== null }, ...[...this.others.values()].map((o) => ({ id: o.id, r: o.r, mine: own.has(o.r), done: o.finish !== null }))];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]; if ((!a.mine && !b.mine) || Math.abs(a.r.s - b.r.s) > 40) continue; const share = !a.mine ? 0 : !b.mine ? 1 : i === 0 ? 0.35 : 0.5;
      if (a.done || b.done) { keepApart(a.r, b.r, share, STEP, room); continue; }
      const key = a.id + ' ' + b.id; let e = this.meetings.get(key); if (!e) this.meetings.set(key, (e = new Encounter(room))); const m = e.step(a.r, b.r, share, STEP, { a: a.mine, b: b.mine }, this.t < SCRAMBLE); if (m) this.react(m, a.id, b.id);
    }
  }
  private react(m: Meeting, a: string, b: string) {
    const mine = a === 'me', seen = (id: string) => { if (id === 'me') return true; const r = this.others.get(id)!.r, gap = r.s - this.me.s; return gap > -0.8 && gap < 45; };
    if (mine && m.kind !== 'close') { const down = !!m.fell?.a; this.sound.touch(m.hard); if (down) this.sound.crash(); this.stage.bump(down ? 1 : 0.15 + 0.3 * m.hard); navigator.vibrate?.(down ? 220 : 35 + 60 * m.hard); }
    if (m.kind !== 'fall' && this.quiet > 0) return; const [hit, came] = m.fromBehind ? [b, a] : [a, b], pick = (...ids: string[]) => ids.filter(seen)[Math.floor(Math.random() * ids.filter(seen).length)];
    const tell = (id: string | undefined, mood: Mood, wait = 0) => { if (id) { this.shouts.set(id, { text: this.chatter.say(mood), from: this.t + wait, until: this.t + wait + 1.9 }); this.quiet = 2.6 + wait; } };
    if (m.fell) { const { fell } = m; if (fell.a !== fell.b) { const up = fell.a ? b : a; if (seen(up)) tell(up, 'spared', 0.35); } const low = fell.a && fell.b ? pick(a, b) : fell.a ? a : b; if (low && seen(low)) tell(low, 'down', 1.35); } else if (m.kind === 'close') tell(pick(a, b), 'close');
    else if (Math.abs(this.gap(a, b)) < 0.6) tell(pick(a, b), 'rub'); else if (seen(hit)) { tell(hit, 'bumped'); if (seen(came) && Math.random() < 0.5) tell(came, 'sorry', 1); } else tell(pick(came), 'sorry');
  }
  private gap(a: string, b: string) { const at = (id: string) => (id === 'me' ? this.me : this.others.get(id)!.r).s; return at(b) - at(a); }

  /** Remote riders: carry on from their last message, easing towards it. */
  private follow(o: Other) {
    const p = o.pose, r = o.r; steady(r, STEP); if (!p) return; const age = Math.min(0.6, Math.max(0, this.t - p[0]));
    const s = p[1] + p[3] * Math.cos(p[4]) * age, d = p[2] + p[3] * Math.sin(p[4]) * age;
    const at = ridden(r, this.track) + p[3] * STEP; r.v = p[3]; placeAt(r, Math.abs(s - at) > 12 ? s : damp(at, s, 7, STEP), this.track); r.d = damp(r.d, d, 9, STEP);
    r.psi = damp(r.psi, p[4], 9, STEP); r.lat = damp(r.lat, p[5], 9, STEP); r.slide = Math.abs(p[6]); if (p[6]) r.slideDir = Math.sign(p[6]); r.tuck = p[7]; r.push = p[8]; r.crash = p[9]; r.boost = clamp01(p[10]);
    const h = r.h; r.h = damp(h, p[11], 12, STEP); r.up = damp(r.up, (r.h - h) / STEP, 14, STEP); r.air = p[11] > RAMP.high * 0.95 || (r.air > 0 && p[11] > 0.02) ? r.air + STEP : 0; // before that they are still on the ramp
  }

  /** The finish time a computer rider is heading for. */
  private forecast(q: Cpu) {
    const r = { ...q.r }, i = { ...q.input }; let t = Math.max(0, this.t); const limit = t + 90;
    while (!finished(r, this.track) && t < limit) { driveRival(r, q.skill, this.track, this.traffic, t, i); stepRider(r, i, this.track, STEP); this.traffic.lift(r, t, STEP); if (this.traffic.hits(r, t)) crashRider(r); t += STEP; }
    return t;
  }
  private newLap() {
    const lap = this.me.lap, last = lap === LAPS - 1; this.stage.cut(); this.hud.lap(lap, LAPS, this.t - this.lapAt); this.lapAt = this.t;
    this.hud.flash(); this.hud.big(last ? 'Final lap' : `Lap ${lap + 1}`); this.sound.lap(last);
  }

  private crossLine() {
    this.finish = this.t; this.mode = 'done'; this.coast = 0; const c = this.course, time = this.t; this.scoring.finish(time, parTime(this.track.length));
    const old = save.best[c]; this.record = !old || time < old.time; this.topPoints = !old || this.scoring.points > old.points;
    this.medal = medalFor(this.track, time);
    store({ best: { ...save.best, [c]: { time: Math.min(time, old?.time ?? 1e9), points: Math.max(this.scoring.points, old?.points ?? 0), medal: better(this.medal, old?.medal) } } });
    let won = true; const q = this.cpus[0];
    if (this.duel !== null && q) {
      if (q.finish !== null) this.rivalTime = q.finish;
      else this.rivalTime = this.forecast(q);
      won = time < this.rivalTime; if (won) store({ beaten: Math.max(save.beaten, this.duel + 1) });
    } else if (!this.room && this.cpus.length) { won = !this.results.length; this.results.push({ id: 'me', time, points: this.scoring.points }); for (const c of this.cpus) if (c.finish === null) this.results.push({ id: c.id, time: this.forecast(c), points: 0 }); }
    if (this.room) { won = !this.results.length; this.room.sendDone(time, this.scoring.points); }
    this.sound.finish(won); this.show('result');
  }
  private medal: Medal | null = null; private record = false; private topPoints = false; private rivalTime = 0;

  private net(dt: number) {
    if (!this.room || this.t < 0) return; this.sendIn -= dt;
    if (this.sendIn <= 0) { this.sendIn = Math.max(this.sendIn + 1 / 15, 0); this.room.sendPose(packPose(this.t, this.me, ridden(this.me, this.track))); if (this.room.isHost) for (const q of this.cpus) this.room.sendCpu(q.id, packPose(this.t, q.r, ridden(q.r, this.track))); }
  }

  private motion(r: Rider, end: Ending) { const wait = this.t < 0, aloft = r.air > 0 ? r.air : 0; return { v: wait ? 0 : r.v, lat: r.lat, steer: r.steer, tuck: r.tuck, slide: r.slide, slideDir: r.slideDir, push: r.push, crash: r.crash, side: r.d > 0 ? -1 : 1, boost: r.boost, wobble: r.wobble, sway: r.sway, air: r.air > 0.12 ? 1 : 0, climb: r.h > 0 && r.air <= 0 ? Math.max(0, r.up) / Math.max(6, r.v) : 0, aloft, airtime: aloft ? aloft + untilDown(r.h, r.up) : 0, end, idle: wait }; }
  private spot = new THREE.Vector3();

  private draw(dt: number) {
    const { me, stage } = this, rest = [...this.others.values()].map((o) => o.finish), all = [this.finish, ...rest]; stage.placeRider('me', save.look, me, this.motion(me, ending(this.finish, rest)), dt);
    let ahead = 0; const mine = ridden(me, this.track);
    for (const o of this.others.values()) {
      const model = stage.placeRider(o.id, o.look, o.r, this.motion(o.r, ending(o.finish, all)), dt); if (ridden(o.r, this.track) > mine || (o.finish !== null && this.finish === null)) ahead++;
      model.root.visible = Math.abs(o.r.s - me.s) < 500 && model.root.position.distanceTo(stage.camera.position) > 2.1; // never fill the whole view
    }
    stage.chase({ s: me.s, d: me.d, v: this.t < 0 ? 0 : me.v, psi: me.psi, lat: me.lat, slide: me.slide, boost: me.boost, h: me.h }, dt, this.finish !== null ? 1.15 : 0);
    stage.render(dt, Math.max(0, this.t), me.s);
    const tags: { tag: HTMLElement; gap: number; half: number; tall: number; x: number; y: number }[] = [];
    // A name over a rider, and above it what the rider calls out.
    const label = (id: string, tag: HTMLElement, gap: number, name: string, p: THREE.Vector3) => {
      const s = this.shouts.get(id), say = tag.firstElementChild as HTMLElement, words = s && this.t >= s.from && this.t < s.until ? s.text : ''; if (say.textContent !== words) say.textContent = words; say.hidden = !words;
      const half = Math.max(name.length * 4.3, words ? words.length * 4.6 + 12 : 0); let x = ((p.x + 1) / 2) * innerWidth; if (words) x = Math.min(innerWidth - half - 6, Math.max(half + 6, x));
      let y = ((1 - p.y) / 2) * innerHeight; const under = words ? this.buttonsTop(x + half) : null; if (under !== null) y = Math.min(y, under - (name ? 0 : 6)); // words never hide behind the buttons
      tag.hidden = !name && !words; if (!tag.hidden) tags.push({ tag, gap, half, tall: (name ? 20 : 0) + (words ? 40 : 0), x, y });
    };
    label('me', this.myTag, 0, '', stage.rider('me', save.look).headAnchor.getWorldPosition(this.spot).project(stage.camera));
    for (const o of this.others.values()) {
      const gap = o.r.s - me.s, p = stage.rider(o.id, o.look).headAnchor.getWorldPosition(this.spot).project(stage.camera), on = p.z < 1 && gap > -1.5 && gap < 320 && Math.abs(p.x) < 1.1;
      o.tag.hidden = !on; if (on) { const text = gap > 25 ? `${o.name}  ${Math.round(gap)} m` : o.name, span = o.tag.lastElementChild!; if (span.textContent !== text) span.textContent = text; label(o.id, o.tag, gap, text, p); }
    }
    // Names of riders close together are stacked, the nearest one lowest, so that each can be read.
    tags.sort((a, b) => a.gap - b.gap).forEach((a, i) => {
      for (let k = 0; k < i; k++) { const b = tags[k]; if (Math.abs(a.x - b.x) < a.half + b.half && a.y > b.y - b.tall && b.y > a.y - a.tall) { a.y = b.y - b.tall; k = -1; } }
      a.tag.style.transform = `translate(${a.x}px, ${a.y}px) translate(-50%, -100%)`;
    });
    if (this.finish === null) { this.hud.update(me, this.scoring, this.t); this.hud.map(this.track, me, this.traffic, Math.max(0, this.t), [...this.others.values()].map((o) => o.r)); if (this.others.size && (this.room || this.t > 0)) this.hud.place(this.t < 0 ? this.notice : `${ordinal(ahead + 1)} of ${this.others.size + 1}`); }
    this.sound.frame({ v: this.t < 0 || (this.paused && !this.room) ? 0 : me.v, tuck: me.tuck, slide: me.crash > 0 ? 0 : me.slide, rough: me.offroad || me.crash > 0, boost: me.boost, push: me.push, riding: this.t >= 0 && !(this.paused && !this.room), muffled: this.paused || me.crash > 0, racing: this.mode === 'race', combo: this.mode === 'race' ? this.scoring.times : 1, car: this.nearestCar(), air: me.air > 0 });
  }

  private nearestCar(): Passing | null {
    const t = Math.max(0, this.t), me = this.me; let best: Passing | null = null;
    this.traffic.cars.forEach((c, id) => { const gap = this.traffic.at(c, t) - me.s; if (!best || Math.abs(gap) < Math.abs(best.gap)) best = { id, gap, closing: me.v - c.speed, side: c.d - me.d, kind: c.kind, inYourWay: Math.abs(c.d - me.d) < 1.7 }; });
    return best;
  }

  private menuFrame(dt: number) {
    this.angle += dt * 0.07; const wide = innerWidth > 700;
    this.stage.clearRiders(new Set(['me']));
    this.stage.placeRider('me', save.look, { s: 24, d: 1.3, psi: 0 }, { v: 0, lat: 0, steer: 0, tuck: 0, slide: 0, slideDir: 1, push: 0, crash: 0, idle: true }, dt);
    this.stage.showcase(24, 1.3, 0.28 + Math.sin(this.angle) * 0.3, wide ? 3.3 : 4, 0.8, wide ? -0.95 : 0); this.stage.render(dt, 0, 24);
    this.sound.frame({ v: 3, tuck: 0, slide: 0, rough: false, boost: 0, push: 0, riding: false, muffled: false, racing: false, combo: 1, car: null });
  }

  // ---- Screens ----
  private show(s: Game['screen']) {
    this.screen = s; const ui = $('ui'), typing = (document.activeElement as HTMLElement | null)?.id, riding = this.mode === 'race';
    this.hud.show(riding || this.mode === 'done' ? this.mode !== 'done' : false); $('touch').hidden = !(riding && this.controls.touch && !this.paused); $('tags').hidden = this.mode === 'menu';
    ui.replaceChildren(...(s === 'menu' ? [this.menu()] : s === 'room' ? [this.lobby()] : s === 'pause' ? [this.pauseMenu()] : s === 'result' ? [this.result()] : s === 'busy' ? [this.wait()] : []));
    if (typing) document.getElementById(typing)?.focus();
  }
  private btn(text: string, on: () => void, cls = 'btn', extra: Record<string, unknown> = {}) { return h('button', { class: cls, type: 'button', onclick: () => { this.sound.unlock(); this.sound.click(); on(); }, ...extra }, text); }
  /** Twelve picture cards: a grid on a computer, a strip to swipe on a phone. */
  private courses(pick: (c: CourseId) => void, cur: CourseId, off = false) {
    const at = $('maps')?.scrollLeft, list = h('div', { class: 'maps', id: 'maps', role: 'group', 'aria-label': 'Choose a road' }, ...COURSE_LIST.map((c) => {
      const b = save.best[c.id];
      return h('button', { type: 'button', id: 'map-' + c.id, 'aria-pressed': cur === c.id, disabled: off, onclick: () => pick(c.id), style: picture(c.id) ? `background-image:url("${picture(c.id)}")` : '' },
        b?.medal ? h('i', { class: 'medal ' + b.medal, title: `${b.medal} medal` }) : null, h('b', {}, c.name), h('small', {}, b ? `Best ${clock(b.time)}` : c.place));
    }));
    const c = COURSES[cur];
    requestAnimationFrame(() => { if (!list.isConnected || list.scrollWidth <= list.clientWidth) return; if (at !== undefined) list.scrollLeft = at; const e = $('map-' + cur); if (e) list.scrollTo({ left: e.offsetLeft - list.offsetLeft - (list.clientWidth - e.offsetWidth) / 2, behavior: at === undefined ? 'auto' : 'smooth' }); });
    return h('div', { class: 'pick' }, list, h('p', {}, `${c.blurb} `, h('span', { class: 'level' }, ['', 'Easy', 'Medium', 'Hard'][c.level])));
  }
  private setCourse(c: CourseId, then?: () => void) {
    if (c === this.course && !this.stage.stale) { then?.(); return; } if (this.loading === c) return; this.loading = c;
    $('load-text').textContent = `Driving to ${COURSES[c].name}…`; $('load').classList.remove('off');
    setTimeout(() => { if (this.loading !== c) return; this.loading = null; if (c !== this.course || this.stage.stale) this.load(c); this.last = performance.now(); $('load').classList.add('off'); then?.(); }, 90);
  }
  private loading: CourseId | null = null;

  private menu() {
    const r = Math.min(save.beaten, RIVALS.length - 1), rv = RIVALS[r], code = h('input', { id: 'code', maxlength: 5, placeholder: 'Code', 'aria-label': 'Room code', autocomplete: 'off', autocapitalize: 'characters', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') this.join(code.value); } });
    return h('section', { class: 'screen' },
      h('h1', {}, 'Sundown Run'), h('p', {}, `Twelve steep roads, ${LAPS} laps, and a bottle of nitro in each hand.`),
      this.error && h('p', { class: 'error', role: 'alert' }, this.error),
      this.courses((c) => { store({ course: c }); this.setCourse(c); this.show('menu'); }, save.course),
      h('div', { class: 'row' }, this.btn('Race now', () => this.quick(), 'btn go'), h('p', {}, online ? `Joins you with anyone who wants to race, up to ${MAX_RIDERS} riders. Computer riders take the empty places.` : 'You against three computer riders. Racing other people works in the full version.')),
      online ? h('h2', {}, 'Race your friends') : null,
      online ? h('div', { class: 'row' }, this.btn('Make a room', () => this.create()), code, this.btn('Join', () => this.join(code.value))) : null,
      h('h2', {}, 'One against one'),
      h('div', { class: 'row' }, this.btn(`Race ${rv.name}`, () => this.solo(r)), h('p', {}, save.beaten >= RIVALS.length ? 'You have beaten everyone. Go faster.' : `${rv.line}. Rival ${r + 1} of ${RIVALS.length}.`)),
      h('div', { class: 'row', style: 'align-items:end;gap:18px' },
        h('label', {}, 'Your name', h('input', { id: 'name', maxlength: 14, value: save.name, placeholder: 'Rider', autocomplete: 'off', oninput: (e: Event) => store({ name: (e.target as HTMLInputElement).value }) })),
        h('label', {}, 'Rider', h('div', { class: 'shirts' }, ...LOOKS.map((l, i) => h('button', { type: 'button', style: `background:linear-gradient(${l.shirt} 62%,${l.stripe} 62%)`, 'aria-label': `Rider ${i + 1}`, 'aria-pressed': save.look === i, onclick: () => { store({ look: i }); this.stage.removeRider('me'); this.show('menu'); } }))))),
      h('div', { class: 'grow' }), this.keys(), this.settings(), this.credits());
  }
  private credits() {
    return h('details', { class: 'credits' }, h('summary', {}, 'Music and sound credits'), ...CREDITS.map((c) => h('p', {}, Object.values(SONGS).filter((t) => t.by === c.by).map((t) => t.title).join(', '), ' by ', out(c.by, c.link), ', ', out(c.licence, c.terms), ', edited')), h('p', {}, 'Eagle calls by ', out('pla1554alaska', 'http://www.youtube.com/user/pla1554alaska'), ', ', out('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/'), ', edited'), h('p', {}, 'Rolling wheels: Office Chair Roll Sfx by ', out('Nicole Marie T', 'https://opengameart.org/content/office-chair-roll-sfx-sound-effect'), ', ', out('CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'), ', edited'));
  }
  private keys() {
    return h('div', {}, h('div', { class: 'keys' }, ...([['A D', 'steer'], ['W', 'tuck'], ['S', 'slide'], ['Shift', 'nitro'], ['R', 'restart']] as const).map(([k, t]) => h('span', {}, h('kbd', {}, k), t))),
      h('p', { class: 'only-touch' }, 'Drag your left thumb to steer. Hold Tuck to go faster, Slide to brake into bends and Nitro to fire the bottles in your hands.'), h('p', { class: 'tip' }, 'Nitro refills while you ride. Slides and close passes fill it faster.'));
  }
  private volumes() {
    const bar = (text: string, k: 'music' | 'fx') => { const i: HTMLInputElement = h('input', { type: 'range', id: 'vol-' + k, min: 0, max: 100, step: 5, value: String(Math.round(save[k] * 100)), oninput: () => { store({ [k]: Number(i.value) / 100 }); this.sound.unlock(); this.sound.volume(save.music, save.fx); }, onchange: () => { if (k === 'fx') this.sound.click(); } }); return h('label', { class: 'vol' }, text, i); };
    return [this.btn(save.muted ? 'Sound off' : 'Sound on', () => this.mute(), 'btn text'), ...(save.muted ? [] : [bar('Music', 'music'), bar('Effects', 'fx')])];
  }
  private settings() {
    const q = (['auto', 'low', 'medium', 'high'] as const), cur = save.quality;
    return h('div', { class: 'row' }, ...this.volumes(),
      this.btn(`Graphics ${cur}`, () => { store({ quality: q[(q.indexOf(cur) + 1) % q.length] }); location.reload(); }, 'btn text'));
  }
  private wait() { return h('section', { class: 'screen' }, h('h1', {}, 'Sundown Run'), h('p', { role: 'status' }, this.busy), h('div', { class: 'row' }, this.btn('Cancel', () => { this.attempt++; this.show('menu'); }))); }

  private lobbyStatus() {
    const room = this.room!, st = room.state, n = st.players.length, free = MAX_RIDERS - n;
    return st.phase === 'racing' ? 'A ride is under way. You join the next one.' : st.startsIn !== null ? (free ? `seconds to join. ${free === 1 ? 'One place' : `${free} places`} left.` : 'All four are here.') : n < 2 ? (st.open ? 'Waiting for another rider.' : 'Send the code or link to your friends.') : room.isHost ? `Start when you are ready. Friends then get ${JOIN_SECS} seconds to join.` : 'Waiting for the host to start.';
  }
  private nextStatus() {
    const room = this.room!, st = room.state;
    return st.phase !== 'lobby' ? 'Riders are still coming down.' : st.startsIn !== null ? `Next ride in ${st.startsIn}` : room.isHost ? (st.open && st.players.length < 2 ? 'Nobody else is here yet.' : '') : 'Waiting for the host.';
  }
  private lobby() {
    const room = this.room; if (!room?.state) return this.wait(); const st = room.state, host = room.isHost, link = `${location.origin}${location.pathname}?room=${st.code}`;
    const share = this.btn('Copy invite link', async () => {
      try { if (navigator.share && this.controls.touch) await navigator.share({ title: 'Sundown Run', text: `Race me. Room ${st.code}`, url: link }); else { await navigator.clipboard.writeText(link); share.textContent = 'Copied'; } } catch { share.textContent = link; }
    });
    return h('section', { class: 'screen' }, st.open ? h('h1', {}, 'Public race') : h('div', {}, h('p', {}, 'Room code'), h('div', { class: 'codebig' }, st.code)),
      !st.open && h('div', { class: 'row' }, share),
      this.courses((c) => { room.setCourse(c); store({ course: c }); }, st.course, !host || st.phase !== 'lobby'),
      h('ul', { class: 'riders' }, ...st.players.map((p) => h('li', {}, h('i', { style: `background:${LOOKS[p.look].shirt}` }), h('span', {}, p.name), h('small', {}, [p.id === room.me ? 'you' : '', p.id === st.host ? 'host' : ''].filter(Boolean).join(', ')))), ...Array.from({ length: MAX_RIDERS - st.players.length }, () => h('li', { class: 'free' }, h('i'), h('span', {}, 'Free place'), st.open && h('small', {}, 'or a computer rider')))),
      h('div', { class: 'joining' }, st.startsIn !== null && h('b', { id: 'room-count' }, String(st.startsIn)), h('p', { role: 'status', id: 'room-status' }, this.lobbyStatus())), h('div', { class: 'row' }, host && this.btn(st.startsIn !== null ? 'Start now' : 'Start', () => room.start(), 'btn go', { disabled: st.phase !== 'lobby' }), this.btn('Leave', () => this.leaveRoom())), h('div', { class: 'grow' }), this.keys());
  }
  private pauseMenu() {
    return h('section', { class: 'screen' }, h('h1', {}, this.room ? 'Still racing' : 'Paused'), h('div', { class: 'row' }, this.btn('Carry on', () => this.pause(false), 'btn go'), !this.room && this.btn('Restart', () => this.again()), this.btn(this.room ? 'Leave room' : 'Menu', () => (this.room ? this.leaveRoom() : this.toMenu()))), this.keys(),
      h('div', { class: 'row' }, ...this.volumes()), h('p', {}, `Song of this road: ${this.sound.title}`));
  }
  private board(list: Finish[], me: string) { return h('ol', { class: 'board' }, ...list.map((f, i) => h('li', { class: f.id === me ? 'me' : '' }, h('span', {}, String(i + 1)), h('span', {}, this.grid.find((p) => p.id === f.id)?.name ?? 'Rider'), h('span', {}, clock(f.time, 2)), h('span', {}, f.points ? f.points.toLocaleString('en-US') : '')))); }
  private result() {
    const time = this.finish ?? 0, goal = medalTimes(this.track), next = this.medal === 'gold' ? null : this.medal === 'silver' ? 0 : this.medal === 'bronze' ? 1 : 2;
    const stats = h('div', { class: 'stats' }, h('div', { class: 'won' }, h('i', { class: 'medal big ' + (this.medal ?? 'none') }), h('span', {}, this.medal ? `${this.medal[0].toUpperCase() + this.medal.slice(1)} medal` : 'No medal yet', h('small', {}, next === null ? 'the best there is' : `${['gold', 'silver', 'bronze'][next]} at ${clock(goal[next])}`))),
      h('div', {}, clock(time), h('small', { class: this.record ? 'new' : '' }, this.record ? 'your best time' : `best ${clock(save.best[this.course]?.time ?? time)}`)),
      h('div', {}, Math.round(this.scoring.points).toLocaleString('en-US'), h('small', { class: this.topPoints ? 'new' : '' }, this.topPoints ? 'points, your most' : 'points')),
      h('div', {}, `${Math.round(this.scoring.topSpeed)} mph`, h('small', {}, 'top speed')),
      this.scoring.bestCombo > 1 && h('div', {}, `×${this.scoring.bestCombo}`, h('small', {}, 'best combo')));
    if (this.room) {
      const room = this.room, st = room.state, list = this.results.slice().sort((a, b) => a.time - b.time), place = list.findIndex((f) => f.id === room.me) + 1, ready = st.phase === 'lobby';
      return h('section', { class: 'screen result' }, h('h1', {}, this.grid.length > 1 && place === 1 ? 'You won' : this.grid.length > 1 && place ? `You came ${ordinal(place)}` : 'Finished'), stats,
        this.board(list, room.me),
        h('p', { role: 'status', id: 'room-status' }, this.nextStatus()),
        h('div', { class: 'row' }, room.isHost && this.btn(st.startsIn !== null ? 'Start now' : 'Next ride', () => room.start(), 'btn go', { disabled: !ready }), this.btn('Room', () => this.toMenu()), this.btn('Leave', () => this.leaveRoom())));
    }
    if (this.duel === null && this.results.some((f) => f.id === 'me')) {
      const list = this.results.slice().sort((a, b) => a.time - b.time), place = list.findIndex((f) => f.id === 'me') + 1;
      return h('section', { class: 'screen result' }, h('h1', {}, place === 1 ? 'You won' : `You came ${ordinal(place)}`), this.notice && h('p', {}, this.notice), stats, this.board(list, 'me'),
        h('div', { class: 'row' }, this.btn('Race again', () => this.quick(), 'btn go'), this.btn(COURSES[after(this.course)].name, () => this.onward()), this.btn('Menu', () => this.toMenu())));
    }
    if (this.duel === null) return h('section', { class: 'screen result' }, h('h1', {}, 'Finished'), h('p', {}, 'The host left, so this ride has no final standings.'), stats, h('div', { class: 'row' }, this.btn('Menu', () => this.toMenu(), 'btn go')));
    const rv = RIVALS[this.duel], gap = this.rivalTime - time, won = gap > 0, more = won && this.duel + 1 < RIVALS.length;
    return h('section', { class: 'screen result' }, h('div', {}, h('h1', {}, won ? `You beat ${rv.name}` : `${rv.name} beat you`), h('p', { style: 'font-size:21px;margin-top:6px' }, `by ${secs(Math.abs(gap))} s`)), stats,
      h('div', { class: 'row' }, this.btn(more ? `Race ${RIVALS[this.duel + 1].name}` : 'Next ride', () => this.solo(), 'btn go'), this.btn(COURSES[after(this.course)].name, () => this.solo(undefined, after(this.course))), this.btn('Menu', () => this.toMenu())),
      h('div', { class: 'keys' }, h('span', {}, h('kbd', {}, 'space'), 'next ride'), h('span', {}, h('kbd', {}, 'N'), COURSES[after(this.course)].name.toLowerCase())));
  }
  start() {
    this.show('menu'); $('load').classList.add('off'); this.last = performance.now(); requestAnimationFrame(this.frame);
    const code = params.get('room'); if (online && code) { history.replaceState(null, '', location.pathname); this.join(code); }
  }
}
const after = (c: CourseId): CourseId => COURSE_LIST[(COURSE_LIST.findIndex((x) => x.id === c) + 1) % COURSE_LIST.length].id;
const ordinal = (n: number) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th');

/** Seconds between frames with nothing to draw: tells a slow device from one that is only allowed 30 a second. */
const heartbeat = () => new Promise<number>((done) => {
  const gaps: number[] = []; let last = 0; setTimeout(() => done(1 / 60), 900);
  const next = (now: number) => { if (last) gaps.push(now - last); last = now; if (gaps.length < 11) requestAnimationFrame(next); else { gaps.sort((a, b) => a - b); done(Math.min(gaps[5], 34) / 1000); } };
  requestAnimationFrame(next);
});
const boot = async () => {
  const say = (t: string) => { $('load-text').textContent = t; };
  try { await loadAssets((k) => say(`Loading riders ${Math.round(k * 100)}%`)); }
  catch (e) { console.error(e); say('Some files did not arrive. Check your connection and reload the page.'); return; }
  say(`Driving to ${COURSES[save.course].name}…`); await new Promise((r) => setTimeout(r, 60)); const beat = await heartbeat();
  try { const g = new Game(beat); g.start(); if (import.meta.env.DEV) Object.assign(window, { game: g }); }
  catch (e) { console.error(e); say('This browser could not start 3D graphics. Try an up-to-date Chrome, Safari or Firefox.'); }
};
// Give the loading screen and the lettering for the shirts a moment to appear first.
void Promise.race([document.fonts.load('700 46px "Barlow Condensed"'), new Promise((r) => setTimeout(r, 1500))]).then(() => requestAnimationFrame(() => setTimeout(boot, 30)));
