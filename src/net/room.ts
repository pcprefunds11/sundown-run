import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { CourseId } from '../core/courses';
import { JOIN_SECS, MAX_RIDERS, PROTOCOL, SEND_HZ, cleanCourse, cleanLook, cleanName, countdown, newCode, readPose, type Finish, type Go, type PlayerInfo, type Pose, type RoomState, type ToGuest, type ToHost } from './protocol';

const PREFIX = `sundown-run-v${PROTOCOL}-`;
const OPEN_ROOMS = 12;
const START_DELAY = 4200;

type Answer = 'ok' | 'missing' | 'full' | 'version' | 'busy';

export interface RoomEvents {
  /** Computer riders for the places nobody took. */
  fill(players: PlayerInfo[]): PlayerInfo[];
  room(r: RoomState): void;
  go(g: Go): void;
  pose(id: string, p: Pose): void;
  done(f: Finish): void;
  closed(why: string): void;
}

/** Signalling server settings. Empty = the free public PeerJS service. */
function peerOptions(): PeerOptions {
  const h = import.meta.env.VITE_PEER_HOST as string | undefined;
  if (!h) return {};
  const [host, port] = h.split(':');
  return { host, port: Number(port ?? 443), path: '/', secure: !/^(localhost|127\.)/.test(host) };
}

/**
 * One browser hosts the room and passes messages between the others, so no
 * game server is needed. Everybody simulates their own rider.
 */
export class Room {
  state!: RoomState;
  me = '';
  private peer: Peer | null = null;
  private guests = new Map<string, { conn: DataConnection; info: PlayerInfo | null }>();
  private up: DataConnection | null = null;
  private poses: Record<string, Pose> = {};
  private racing = new Set<string>();
  private timer = 0; private lag = 60; private left = false;

  private constructor(private ev: RoomEvents, private self: { name: string; look: number }) {}
  get isHost() { return !!this.state && this.state.host === this.me; }

  static async create(ev: RoomEvents, self: { name: string; look: number }, course: CourseId) {
    for (let i = 0; i < 4; i++) {
      const room = new Room(ev, self);
      if (await room.host(newCode(), false, course)) return room;
    }
    throw new Error('Could not make a room. Please try again.');
  }
  static async join(ev: RoomEvents, self: { name: string; look: number }, code: string) {
    const room = new Room(ev, self), r = await room.connect(PREFIX + code, false);
    if (r === 'ok') return room;
    room.leave();
    throw new Error(r === 'full' ? 'That room is full.' : r === 'version' ? 'That room runs a different version. Refresh the page and try again.' : `No room found with code ${code}.`);
  }
  /** Finds a public room with space that is not racing yet, or opens one. */
  static async quick(ev: RoomEvents, self: { name: string; look: number }, course: CourseId) {
    for (let n = 1; n <= OPEN_ROOMS; n++) for (let attempt = 0; attempt < 3; attempt++) {
      const guest = new Room(ev, self), r = await guest.connect(`${PREFIX}open-${n}`, true);
      if (r === 'ok') return guest;
      guest.leave();
      if (r !== 'missing') break;
      const own = new Room(ev, self);
      if (await own.host(`open-${n}`, true, course)) return own;
      own.leave(); // somebody opened it a moment earlier: join them
    }
    throw new Error('All public rooms are full right now. Make your own room instead.');
  }

  private host(code: string, open: boolean, course: CourseId) {
    return new Promise<boolean>((resolve, reject) => {
      const p = (this.peer = new Peer(PREFIX + code, peerOptions()));
      const fail = setTimeout(() => reject(new Error(OFFLINE)), 12000);
      p.on('open', (id) => {
        clearTimeout(fail); this.me = id;
        this.state = { code: open ? 'Public' : code, open, phase: 'lobby', course, host: id, players: [{ id, ...this.self }], startsIn: null };
        this.timer = window.setInterval(() => this.tick(), 1000 / SEND_HZ);
        resolve(true); queueMicrotask(() => this.publish());
      });
      p.on('error', (e) => { if (e.type === 'unavailable-id') { clearTimeout(fail); p.destroy(); resolve(false); } else if (!this.state) { clearTimeout(fail); reject(new Error(OFFLINE)); } });
      // Losing the signalling server only stops new riders joining; try to get it back.
      p.on('disconnected', () => { if (!this.left && this.state) setTimeout(() => { if (!this.left && !p.destroyed && p.disconnected) p.reconnect(); }, 3000); });
      p.on('connection', (conn) => this.welcome(conn));
    });
  }

  private welcome(conn: DataConnection) {
    this.guests.set(conn.peer, { conn, info: null });
    conn.on('data', (raw) => {
      const m = raw as ToHost, g = this.guests.get(conn.peer); if (!m || typeof m !== 'object' || !g) return;
      if (m.k === 'hello' && !g.info) {
        const no = m.p !== PROTOCOL ? 'version' : this.state.players.length >= MAX_RIDERS ? 'full' : m.now && this.state.phase === 'racing' ? 'busy' : null;
        if (no) { conn.send({ k: 'no', why: no } satisfies ToGuest); setTimeout(() => conn.close(), 500); this.guests.delete(conn.peer); return; }
        g.info = { id: conn.peer, name: cleanName(m.name), look: cleanLook(m.look) };
        this.state.players.push(g.info); this.publish();
      } else if (!g.info) return;
      else if (m.k === 'pose') { const p = readPose(m.pose); if (p && this.racing.has(conn.peer)) { this.poses[conn.peer] = p; this.ev.pose(conn.peer, p); } }
      else if (m.k === 'done') { if (Number.isFinite(m.time) && m.time > 10 && Number.isFinite(m.points)) this.finished({ id: conn.peer, time: m.time, points: Math.max(0, Math.round(m.points)) }); }
      else if (m.k === 'ping') conn.send({ k: 'pong', at: Number(m.at) } satisfies ToGuest);
    });
    const gone = () => {
      if (!this.guests.delete(conn.peer)) return;
      this.state.players = this.state.players.filter((p) => p.id !== conn.peer); delete this.poses[conn.peer]; this.racing.delete(conn.peer);
      this.checkOver(); this.publish();
    };
    conn.on('close', gone); conn.on('error', gone);
    conn.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') gone(); });
  }

  /** `now`: only if the next race is about to start, not to watch one that is under way. */
  private connect(id: string, now: boolean) {
    return new Promise<Answer>((resolve, reject) => {
      const p = (this.peer = new Peer(peerOptions())); let settled = false;
      const end = (r: Answer) => { if (!settled) { settled = true; clearTimeout(limit); resolve(r); } };
      const limit = setTimeout(() => { if (p.open) end('missing'); else { settled = true; p.destroy(); reject(new Error(OFFLINE)); } }, 12000);
      p.on('error', (e) => { if (e.type === 'peer-unavailable') end('missing'); else if (!settled && !p.open) { settled = true; clearTimeout(limit); reject(new Error(OFFLINE)); } });
      p.on('open', () => {
        const c = (this.up = p.connect(id, { reliable: true, serialization: 'json' }));
        c.on('open', () => c.send({ k: 'hello', p: PROTOCOL, now, ...this.self } satisfies ToHost));
        c.on('data', (raw) => {
          const m = raw as ToGuest; if (!m || typeof m !== 'object') return;
          if (m.k === 'no') end(m.why);
          else if (m.k === 'room') {
            this.me = m.you; this.state = { ...m.room, course: cleanCourse(m.room.course), players: m.room.players.slice(0, MAX_RIDERS).map((q) => ({ id: String(q.id), name: cleanName(q.name), look: cleanLook(q.look) })) };
            if (!settled) { this.timer = window.setInterval(() => c.open && c.send({ k: 'ping', at: performance.now() } satisfies ToHost), 2000); c.send({ k: 'ping', at: performance.now() } satisfies ToHost); }
            end('ok'); queueMicrotask(() => this.ev.room(this.state));
          } else if (m.k === 'go') this.ev.go({ course: cleanCourse(m.course), seed: Number(m.seed) | 0, grid: m.grid.map(String).slice(0, MAX_RIDERS), riders: m.riders.slice(0, MAX_RIDERS).map((q) => ({ id: String(q.id), name: cleanName(q.name), look: cleanLook(q.look) })), inMs: Math.max(500, Number(m.inMs) - this.lag / 2) });
          else if (m.k === 'poses') { for (const [k, v] of Object.entries(m.all)) { const q = readPose(v); if (q && k !== this.me) this.ev.pose(k, q); } }
          else if (m.k === 'done') this.ev.done(m.f);
          else if (m.k === 'pong') this.lag = this.lag * 0.7 + (performance.now() - m.at) * 0.3;
        });
        const lost = () => { if (!settled) end('missing'); else if (!this.left) { this.leave(); this.ev.closed('The host left the room.'); } };
        c.on('close', lost); c.on('error', lost);
        c.on('iceStateChanged', (s) => { if (s === 'failed') lost(); });
      });
    });
  }

  private broadcast(m: ToGuest) { for (const g of this.guests.values()) if (g.info && g.conn.open) g.conn.send(m); }
  private publish() {
    if (this.left) return;
    for (const g of this.guests.values()) if (g.info && g.conn.open) g.conn.send({ k: 'room', you: g.info.id, room: this.state } satisfies ToGuest);
    this.ev.room(this.state);
  }

  private clock = 0; private raced = false;
  private tick() {
    if (this.state.phase === 'racing') { if (Object.keys(this.poses).length) this.broadcast({ k: 'poses', all: this.poses }); return; }
    const was = this.state.startsIn, now = countdown(was, { open: this.state.open, riders: this.state.players.length, raced: this.raced });
    if (now !== was) { this.state.startsIn = now; this.clock = performance.now(); this.publish(); return; }
    if (now === null || performance.now() - this.clock < 1000) return;
    this.clock += 1000; this.state.startsIn = now - 1; if (this.state.startsIn <= 0) this.go(); else this.publish();
  }

  // ---- used by the game ----
  setCourse(c: CourseId) { if (this.isHost && this.state.phase === 'lobby') { this.state.course = c; this.publish(); } }
  /** The host's Start: gives friends time to join. Pressed again, or with every place taken, it starts at once. */
  start() {
    if (!this.isHost || this.state.phase !== 'lobby') return;
    if (this.state.startsIn !== null || this.state.players.length >= MAX_RIDERS) { this.go(); return; }
    this.state.startsIn = JOIN_SECS; this.clock = performance.now(); this.publish();
  }
  private go() {
    this.raced = true; this.state.phase = 'racing'; this.state.startsIn = null; this.poses = {};
    const ids = this.state.players.map((p) => p.id); this.racing = new Set(ids); this.publish();
    const riders = this.state.open ? this.ev.fill(this.state.players) : [];
    const go: Go = { course: this.state.course, seed: Math.floor(Math.random() * 1e6), grid: [...ids, ...riders.map((q) => q.id)], riders, inMs: START_DELAY };
    this.broadcast({ k: 'go', ...go }); this.ev.go(go);
  }
  sendPose(p: Pose) { if (this.isHost) this.poses[this.me] = p; else if (this.up?.open) this.up.send({ k: 'pose', pose: p } satisfies ToHost); }
  sendDone(time: number, points: number) { if (this.isHost) this.finished({ id: this.me, time, points }); else this.up?.send({ k: 'done', time, points } satisfies ToHost); }
  /** Computer riders live in the host's browser and are passed on like everybody else. */
  sendCpu(id: string, p: Pose) { if (this.isHost) this.poses[id] = p; }
  cpuDone(f: Finish) { if (this.isHost) { this.broadcast({ k: 'done', f }); this.ev.done(f); } }
  private overTimer = 0;
  private finished(f: Finish) {
    if (!this.racing.delete(f.id)) return;
    this.broadcast({ k: 'done', f }); this.ev.done(f);
    clearTimeout(this.overTimer); this.overTimer = window.setTimeout(() => { this.racing.clear(); this.checkOver(); }, 90000);
    this.checkOver();
  }
  private checkOver() {
    if (this.state.phase !== 'racing' || this.racing.size) return;
    clearTimeout(this.overTimer); this.state.phase = 'lobby'; this.state.startsIn = null; this.poses = {}; this.publish();
  }
  leave() { this.left = true; clearInterval(this.timer); clearTimeout(this.overTimer); this.peer?.destroy(); this.peer = null; }
}
const OFFLINE = 'Could not reach the matchmaking service. Check your connection and try again.';
