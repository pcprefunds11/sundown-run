// Development page: renders fixed moments. Call look('s=300&pose=tuck') from the console.
import { Q, Stage, type Quality } from './render/stage';
import { Traffic } from './game/traffic';
import { loadAssets } from './render/assets';
import { time } from './render/shared';
import type { CourseId } from './core/courses';
import type { RiderMotion } from './render/riderModel';

const first = new URLSearchParams(location.search);
await loadAssets(); if (first.has('sky')) for (const q of Object.values(Q)) q.sky = Number(first.get('sky'));
const stage = new Stage(document.getElementById('c') as HTMLCanvasElement, (first.get('q') ?? 'high') as Quality);
let course = '';
function look(query: string) {
  const q = new URLSearchParams(query), num = (k: string, d: number) => Number(q.get(k) ?? d), id = q.get('course') ?? 'coast';
  if (course !== id) stage.setCourse((course = id) as CourseId);
  stage.setTraffic(new Traffic(stage.world.track, num('seed', 3)));
  const pose = q.get('pose') ?? 'tuck', s0 = num('s', 300), d = num('d', -1.5), v = num('v', pose === 'stand' ? 0 : 27), lat = num('lat', 0), who = q.get('look') ?? '0';
  const m: RiderMotion = { v, lat, steer: 0, tuck: pose === 'tuck' ? 1 : 0, slide: pose.startsWith('slide') ? 1 : 0, slideDir: pose === 'slideR' ? 1 : -1, push: pose === 'push' ? 1 : 0, crash: pose === 'fall' ? 1 : 0, boost: pose === 'boost' ? 1 : 0, end: pose === 'cheer' ? 'won' : pose === 'lost' ? 'lost' : null, idle: pose === 'stand' };
  const dt = 1 / 60, n = 40;
  stage.clearRiders(new Set([who])); if (q.has('now')) time.value = num('now', 0);
  for (let i = n; i >= 0; i--) {
    const s = s0 - i * v * dt; stage.placeRider(who, Number(who), { s, d, psi: 0 }, m, dt);
    if (q.has('orbit')) stage.showcase(s, d, num('orbit', 0), num('dist', 2.4), num('h', 1.1), num('shift', 0)); else stage.chase({ s, d, v, psi: 0, lat, slide: m.slide, boost: m.boost }, dt);
    if (i < 2) stage.render(q.has('orbit') ? 0 : dt, num('t', 8), s, false);
  }
}
Object.assign(window, { look, stage });
look(location.search);
document.title = 'ready';
