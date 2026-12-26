import { type Frame, type Track } from '../core/track';
import { clamp, clamp01, damp, lerp, smoothstep } from '../core/math';

/** All handling numbers live here so the feel can be tuned in one place. */
export const TUNE = {
  gravity: 12.8, roll: 0.25,
  dragTuck: 0.00235, dragStand: 0.0046,
  gripTuck: 7, gripCarve: 11.5, gripSlide: 16.5,
  slideBrake: 7.5, carveScrub: 0.045,
  roadAssist: 0.55, settle: 1.5,
  offroadBrake: 7, offroadGrip: 0.6, edge: 1.6,
  pushBelow: 9, pushPower: 4.5,
  crashTime: 2.4, respawnSpeed: 9,
  // Help for people: steering always wins over the bend, and pays for it with speed.
  aidFrom: 0.62, aidPull: 5, aidBrake: 1.15,
  startSpeed: 6,
  // Riders touching. Only a hit of at least `bumpFall` m/s, at a speed of at least `bumpSpeed` m/s, throws somebody off the board:
  // whoever caused it. The other one, and everybody after a lighter touch, only leans away once
  // and finds the balance again within 1 / `bumpCalm` seconds. No swinging to and fro: that looks like a spring.
  bumpFall: 6, bumpSpeed: 14, bumpCalm: 1.3,
  // Nitro: a full tank burns for 2.8 s and refills in about 20 s of riding, sooner with slides and close passes.
  boostPower: 5.6, boostBurn: 1 / 2.8, boostRefill: 1 / 20, boostSlideRefill: 1 / 10, boostMin: 0.2, boostAtStart: 0.5,
};

export interface Input { steer: number; tuck: boolean; slide: boolean; nitro: boolean }
export const NO_INPUT: Input = { steer: 0, tuck: false, slide: false, nitro: false };

/** Every race is this many runs down the hill. Crossing the line takes you straight back to the top, at the same speed. */
export const LAPS = 3;
/** Seconds after the jump back to the top in which cars cannot hit you: time to see the road. */
const GRACE = 1.6;

export interface Rider {
  /** laps completed, and seconds of safety left */
  lap: number; safe: number;
  /** along, across, speed, angle to the road */
  s: number; d: number; v: number; psi: number;
  steer: number; tuck: number; slide: number; slideDir: number;
  /** sideways acceleration in m/s², + = right; drives lean */
  lat: number;
  push: number; offroad: boolean;
  /** nitro left in the tank, 0 to 1, and how hard it is burning right now */
  nitro: number; boost: number; burning: boolean;
  /** seconds left on the ground, 0 = riding */
  crash: number; crashes: number;
  /** pushed by another rider: 0 = steady, 1 = nearly off the board; and how far through the lean away and back */
  wobble: number; sway: number;
  /** height above the road, how fast it grows, seconds in the air (0 = wheels down), and how long the last jump was, until it is counted */
  h: number; up: number; air: number; landed: number;
}

export const newRider = (d = 0, s = 0): Rider => ({
  lap: 0, safe: 0, s, d, v: TUNE.startSpeed, psi: 0, steer: 0, tuck: 0, slide: 0, slideDir: 1, lat: 0,
  push: 0, offroad: false, nitro: TUNE.boostAtStart, boost: 0, burning: false, crash: 0, crashes: 0, wobble: 0, sway: 0, h: 0, up: 0, air: 0, landed: 0,
});

/** Metres ridden since the start, over all laps. */
export const ridden = (r: Rider, track: Track) => r.lap * track.length + r.s;
export const finished = (r: Rider, track: Track) => r.lap >= LAPS - 1 && r.s >= track.length;
/** Puts a rider so many metres into the race. */
export function placeAt(r: Rider, total: number, track: Track) { r.lap = Math.min(LAPS - 1, Math.max(0, Math.floor(total / track.length))); r.s = total - r.lap * track.length; }
function round(r: Rider, track: Track) { if (r.s >= track.length && r.lap < LAPS - 1) { r.s -= track.length; r.lap++; r.safe = GRACE; } }

const f: Frame = { x: 0, y: 0, z: 0, heading: 0, curve: 0, grade: 0 };

export function crashRider(r: Rider) {
  if (r.crash > 0) return;
  r.crash = TUNE.crashTime; r.crashes++; r.slide = 0; r.tuck = 0; r.boost = 0; r.burning = false; r.wobble = 0;
}
/** Finds the balance again after a bump. */
export function steady(r: Rider, dt: number) { if (r.wobble <= 0) return; r.wobble = Math.max(0, r.wobble - TUNE.bumpCalm * dt); r.sway += 5 * dt; }

/**
 * Advance one rider. Pure maths: the same code drives you and the rivals.
 * With `aid` a rider who comes into a bend too fast stands up and brakes when you steer against it.
 * Without it the board would run wide however far you steer, which feels as if the controls had died.
 */
export function stepRider(r: Rider, input: Input, track: Track, dt: number, draft = 0, aid = false) {
  track.frame(r.s, f);
  r.safe = Math.max(0, r.safe - dt);
  if (r.crash > 0) {
    r.crash -= dt;
    // Rolls and slides to a stop, crawls to the board, and pushes off again at the very end.
    const slide = r.crash - TUNE.crashTime * 0.42, off = 1 - r.crash / (TUNE.crashTime * 0.12);
    r.v = slide > 0 ? r.v * Math.max(0, 1 - dt / (slide + dt)) : off > 0 ? Math.max(r.v, TUNE.respawnSpeed * Math.min(1, off * off * (3 - 2 * off))) : 0.4;
    r.s += r.v * dt; round(r, track);
    r.d = damp(r.d, clamp(r.d, -track.free, track.free), 2, dt);
    r.lat = 0;
    if (r.crash <= 0) {
      const city = track.half > track.free; r.crash = 0; r.v = city ? TUNE.respawnSpeed * 1.4 : TUNE.respawnSpeed; r.psi = 0; r.steer = 0;
      r.d = clamp(r.d, -track.free + 1.2, track.free - 1.2); if (city) r.safe = Math.max(r.safe, 2.4); // the next car is never far here
    }
    return;
  }
  if (r.air > 0) { fly(r, track, dt); return; }
  r.steer = damp(r.steer, clamp(input.steer, -1, 1), 9, dt);
  if (r.wobble > 0) { steady(r, dt); r.psi += r.wobble * 0.12 * Math.cos(r.sway) * dt; }
  const sliding = input.slide && r.v > 7;
  if (sliding && r.slide < 0.15) {
    r.slideDir = Math.abs(input.steer) > 0.15 ? Math.sign(input.steer) : Math.sign(f.curve) || r.slideDir;
  } else if (sliding && Math.abs(input.steer) > 0.5 && Math.sign(input.steer) !== r.slideDir) {
    // Switching direction swings the board back through straight first.
    r.slide = damp(r.slide, 0, 12, dt);
  }
  r.slide = damp(r.slide, sliding ? 1 : 0, sliding ? 8 : 6, dt);
  r.offroad = Math.abs(r.d) > track.half;
  const v = Math.max(r.v, 7), roadYaw = f.curve * r.v * Math.cos(r.psi), dirt = r.offroad ? TUNE.offroadGrip : 1;
  // How hard the bend pushes the rider away from where the player steers, and how firmly the player steers.
  const push = roadYaw * r.v * Math.sign(r.steer), will = aid ? smoothstep(0.35, 0.8, Math.abs(r.steer)) : 0;
  const upright = will > 0.3 && push > TUNE.gripTuck * dirt * TUNE.aidFrom;
  r.tuck = damp(r.tuck, input.tuck && !sliding && !upright ? 1 : 0, 6, dt);

  let grip = lerp(lerp(TUNE.gripCarve, TUNE.gripTuck, r.tuck), TUNE.gripSlide, r.slide) * dirt, borrowed = 0;
  if (will > 0 && push > 0) { const need = lerp(grip, Math.max(grip, push + TUNE.aidPull), will); borrowed = Math.max(0, need - Math.max(grip, TUNE.gripCarve * dirt)); grip = need; }
  let yaw = (r.steer * grip) / v + roadYaw * TUNE.roadAssist;
  yaw = clamp(yaw * v, -grip, grip) / v;
  r.lat = yaw * r.v;
  r.psi += (yaw - roadYaw) * dt;
  r.psi -= r.psi * TUNE.settle * (1 - Math.abs(r.steer)) * dt;
  r.psi = clamp(r.psi, -0.55, 0.55);

  // A small reserve is needed to light it, then it burns until released or empty.
  r.burning = input.nitro && !sliding && !r.offroad && (r.burning ? r.nitro > 0 : r.nitro >= TUNE.boostMin);
  r.boost = damp(r.boost, r.burning ? 1 : 0, r.burning ? 9 : 6, dt);
  if (r.burning) r.nitro = Math.max(0, r.nitro - TUNE.boostBurn * dt);
  else if (r.v > 8) r.nitro = Math.min(1, r.nitro + (TUNE.boostRefill + TUNE.boostSlideRefill * r.slide) * dt);

  const drag = lerp(TUNE.dragStand, TUNE.dragTuck, r.tuck) * (1 - 0.28 * clamp01(draft));
  let a = TUNE.gravity * f.grade - TUNE.roll - drag * r.v * r.v;
  a -= TUNE.carveScrub * Math.abs(r.lat) + TUNE.slideBrake * r.slide * clamp01(r.v / 12);
  a -= TUNE.aidBrake * borrowed;
  if (r.offroad) a -= TUNE.offroadBrake * clamp01(r.v / 8);
  a += TUNE.boostPower * r.boost;
  const pushing = !sliding && r.v < TUNE.pushBelow;
  if (pushing) a += TUNE.pushPower;
  r.push = damp(r.push, pushing ? 1 : 0, 8, dt);
  r.v = Math.max(0.5, r.v + a * dt);
  r.d += r.v * Math.sin(r.psi) * dt;
  r.s += (r.v * Math.cos(r.psi) * dt) / Math.max(0.4, 1 - f.curve * r.d);
  round(r, track);
  if (track.half > track.free) kerb(r, track); else if (Math.abs(r.d) > track.half + TUNE.edge) crashRider(r);
}
/** A kerb holds the board on the street. It only costs speed. */
function kerb(r: Rider, track: Track) {
  const edge = track.half - 0.35, side = Math.sign(r.d); if (Math.abs(r.d) <= edge) return;
  r.d = side * edge; if (r.psi * side > 0) { r.v *= 1 - Math.min(0.5, Math.abs(r.psi)); r.psi = 0; }
}
/** In the air: no wheels to steer or brake with, only the wind. */
function fly(r: Rider, track: Track, dt: number) {
  r.steer = damp(r.steer, 0, 6, dt); r.slide = damp(r.slide, 0, 8, dt); r.tuck = damp(r.tuck, 1, 5, dt); r.boost = damp(r.boost, 0, 6, dt); r.burning = false; r.push = 0; r.lat = damp(r.lat, 0, 6, dt); r.offroad = false;
  r.psi = damp(clamp(r.psi - f.curve * r.v * dt, -0.55, 0.55), 0, 0.8, dt); r.v = Math.max(0.5, r.v + (TUNE.gravity * f.grade * 0.6 - TUNE.dragTuck * r.v * r.v) * dt);
  r.d += r.v * Math.sin(r.psi) * dt; r.s += (r.v * Math.cos(r.psi) * dt) / Math.max(0.4, 1 - f.curve * r.d); round(r, track); if (track.half > track.free) kerb(r, track);
}

export const MPH = 2.23694;
export const FEET = 3.28084;
