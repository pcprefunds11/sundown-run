// Development page: renders fixed moments. Call look('s=300&pose=tuck') from the console.
import { Q, Stage, type Quality } from './render/stage';
import { Traffic } from './game/traffic';
import { loadAssets } from './render/assets';
import { time } from './render/shared';
import type { CourseId, VehicleKind } from './core/courses';
import type { RiderMotion } from './render/riderModel';
import { TUNE } from './game/physics';

const first = new URLSearchParams(location.search);
await loadAssets(); if (first.has('sky')) for (const q of Object.values(Q)) q.sky = Number(first.get('sky'));
const stage = new Stage(document.getElementById('c') as HTMLCanvasElement, (first.get('q') ?? 'high') as Quality);
let course = '';
function look(query: string) {
  const q = new URLSearchParams(query), num = (k: string, d: number) => Number(q.get(k) ?? d), id = q.get('course') ?? 'coast';
  if (course !== id) stage.setCourse((course = id) as CourseId);
  const traffic = new Traffic(stage.world.track, num('seed', 3)), park = q.get('park'); // park=estate,taxi puts those on the road just ahead
  if (q.has('flock')) stage.birds?.flocks.forEach((f, i) => (stage.birds as unknown as { place(f: unknown, s: number): void }).place(f, num('s', 300) + Number(q.get('flock')!.split(',')[0]) + i * 25)); // flock=30 puts birds that far ahead, flock=30,5 has them join 5 seconds ago
  if (park) { traffic.cars.length = 0; park.split(',').forEach((k, i) => traffic.cars.push({ s0: num('s', 300) + num('ahead', 7) + i * num('gap', 7), speed: q.has('back') ? -1e-6 : 1e-6, d: num('row', 1.8) * (q.has('zig') && i % 2 ? -1 : 1), kind: k as VehicleKind, color: i % stage.world.track.course.theme.paints.length })); }
  stage.setTraffic(traffic);
  const pose = q.get('pose') ?? 'tuck', s0 = num('s', 300), d = num('d', -1.5), v = num('v', pose === 'stand' ? 0 : 27), lat = num('lat', 0), who = q.get('look') ?? '0';
  const m: RiderMotion = { v, lat, steer: 0, tuck: pose === 'tuck' ? 1 : 0, slide: pose.startsWith('slide') ? 1 : 0, slideDir: pose === 'slideR' ? 1 : -1, push: pose === 'push' ? 1 : 0, crash: 0, side: num('dir', 1), // pose=fall&at=0.4 is that share of a fall
     boost: pose === 'boost' ? 1 : 0, air: pose === 'air' ? 1 : 0, climb: num('climb', 0), end: pose === 'cheer' ? 'won' : pose === 'lost' ? 'lost' : null, idle: pose === 'stand' };
  const dt = 1 / 60, fell = pose === 'fall' ? Math.round(num('at', 0.4) * TUNE.crashTime * 60) : 0, T = num('secs', 1.6), flown = pose === 'air' ? Math.round(num('at', 0.5) * T * 60) : 0, n = 40 + fell + flown; // pose=air&at=0.5 is that share of a jump of so many seconds
  stage.clearRiders(new Set([who])); if (q.has('now')) time.value = num('now', 0);
  for (let i = n; i >= 0; i--) {
    if (fell && i < fell) { m.crash = TUNE.crashTime - (fell - i) * dt; m.v = v * Math.max(0, 1 - (fell - i) * dt / 1.6); }
    if (pose === 'air') { const t = (flown - i) * dt; m.airtime = t > 0 ? T : 0; m.aloft = Math.max(0, t); m.air = t > 0.12 ? 1 : 0; m.climb = t <= 0 && t > -0.25 ? 0.3 : 0; }
    const s = s0 - i * v * dt; stage.placeRider(who, Number(who), { s: q.has('gone') ? s - 40 : s, d, psi: 0, h: num('high', 0) }, m, dt);
    if (q.has('orbit')) { stage.showcase(s, d, num('orbit', 0), num('dist', 2.4), num('h', 1.1), num('shift', 0)); if (q.has('aim')) { const at = stage.world.track.point(s, d, stage.camera.position.clone()); at.y += num('aim', 0.1); stage.camera.lookAt(at); } } else stage.chase({ s, d, v, psi: 0, lat, slide: m.slide, boost: m.boost, h: num('high', 0) }, dt);
    if (q.has('eye')) { const [a, b, c] = q.get('eye')!.split(',').map(Number), [e, f, g] = (q.get('to') ?? '0,0,0.7').split(',').map(Number), t = stage.world.track, to = t.point(s0 + e, f, stage.camera.position.clone()); t.point(s0 + a, b, stage.camera.position); stage.camera.position.y += c; to.y += g; stage.camera.up.set(0, 1, 0); stage.camera.lookAt(to); if (q.has('fov')) { stage.camera.fov = num('fov', 60); stage.camera.updateProjectionMatrix(); } }
    if (q.has('flock')) { const F = stage.birds!.flocks[0]; if (i === n && F.look.form === 'loose') F.run = Number(q.get('flock')!.split(',')[1] ?? 0); stage.birds!.update(dt, num('now', 5) + (n - i) / 60, s, v); }
    if (q.has('bird')) { // beside a flock: bird=index,metres away,seconds of flight
      const [k, far, secs] = q.get('bird')!.split(',').map(Number), B = stage.birds!, F = B.flocks[k]; if (i === n) for (let j = 0; j < (secs || 0) * 60; j++) B.update(1 / 60, num('now', 5) + j / 60, F.s - (F.sits ? 12 : 60), 20); else B.update(1 / 60, num('now', 5) + (secs || 0) + (n - i) / 60, F.s - (F.sits && !secs ? 60 : 60), 0);
      const M = stage.camera.matrix.clone(), at = stage.camera.position.clone().set(0, 0, 0), one = at.clone(); for (let j = 0; j < F.birds.length; j++) { F.mesh.getMatrixAt(j, M); at.add(one.setFromMatrixPosition(M)); } at.divideScalar(F.birds.length); F.mesh.getMatrixAt(0, M); if (q.has('one')) at.setFromMatrixPosition(M); stage.camera.position.set(at.x + far * 0.7, at.y + far * num('up', 0.25), at.z + far * 0.7); stage.camera.lookAt(at); stage.camera.updateMatrixWorld();
    }
    if (i < 2) stage.render(q.has('orbit') ? 0 : dt, num('t', 8), s, false);
  }
}
Object.assign(window, { look, stage });
look(location.search);
document.title = 'ready';
