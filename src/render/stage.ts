import * as THREE from 'three';
import type { CourseId } from '../core/courses';
import { damp, lerp, smoothstep } from '../core/math';
import { Track, type Frame } from '../core/track';
import { TUNE } from '../game/physics';
import type { Traffic } from '../game/traffic';
import { buildGuards } from './barriers';
import { Birds } from './birds';
import { Cars, ParkedCars } from './cars';
import { parkedCars } from '../core/street';
import { waiting } from './furnish';
import { People } from './people';
import { buildCrags } from './crags';
import { Land, buildLand } from './land';
import { makeOcean } from './ocean';
import { buildForest, buildGrass, buildRocks, buildScrub, buildTrees } from './plants';
import { Post } from './post';
import { buildFlags, buildPoles, buildSigns } from './props';
import { buildCity } from './city';
import { buildLandmarks } from './landmarks';
import { buildBanners, buildLamps, buildTown, type Lamp } from './town';
import { makeWeather } from './weather';
import { buildRoad } from './road';
import { buildStreet, type StreetSet } from './street';
import { LOOKS, RiderModel, type RiderMotion } from './riderModel';
import { SUN, installHaze, noiseTexture, setLight, time } from './shared';
import { Sky } from './sky';
import { Smoke } from './smoke';
import { Sparks } from './sparks';

export type Quality = 'low' | 'medium' | 'high';
// high is made for phones from about 2022 on and for ordinary computers; medium and low are for older ones.
export const Q = {
  low: { dpr: 1, samples: 2, blur: 5, rays: false, contact: 0, shadow: 1024, span: 34, grass: 26000, reach: 110, plants: 0.55, scrub: 0.4, sky: 3072, forest: 4000, town: 0.5 },
  medium: { dpr: 1.6, samples: 4, blur: 7, rays: true, contact: 6, shadow: 2048, span: 40, grass: 65000, reach: 170, plants: 0.8, scrub: 0.75, sky: 4096, forest: 10000, town: 0.8 },
  high: { dpr: 2.25, samples: 4, blur: 11, rays: true, contact: 10, shadow: 4096, span: 52, grass: 120000, reach: 240, plants: 1.1, scrub: 1.2, sky: 6144, forest: 18000, town: 1 },
};

interface World { track: Track; land: Land; group: THREE.Group; lamps: Lamp[]; far: THREE.InstancedMesh[] }
export interface CameraTarget { s: number; d: number; v: number; psi: number; lat: number; slide: number; boost?: number; /** height above the road */ h?: number }

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.15, 11000);
  readonly smoke = new Smoke(); readonly sparks = new Sparks(); private eye = new THREE.Vector3(); private eyeWas = new THREE.Vector3(); private touched = new Set<string>();
  world!: World;
  private post: Post; private sky: Sky | null = null; private noise = noiseTexture(); private sun = new THREE.DirectionalLight();
  private weather: ReturnType<typeof makeWeather> | null = null; private bulbs: THREE.PointLight[] = []; private cars: Cars | null = null; private parked: ParkedCars | null = null; private people: People | null = null; private street: StreetSet | null = null; birds: Birds | null = null; private was = 0; /** A flock leaves the barrier beside you. */ onFlutter: Birds['onFlutter'] = () => {}; private riders = new Map<string, RiderModel>();
  private ocean: THREE.Mesh | null = null; private fog = new THREE.FogExp2('#8ea3b5', 0.00016);
  private scale = 1; private slow = 0; private fast = 0; private f: Frame = { x: 0, y: 0, z: 0, heading: 0, curve: 0, grade: 0 };
  private cam = { aside: 0, d: 0, h: 0, h2: 0, roll: 0, fov: 62, back: 3.6, ready: false }; private shake = 0;
  fade = 1;
  /** Called when this setting is too heavy for the device, even at a lower resolution. */
  onStruggle = () => {};

  private span: number; private cold = true; private stuck = 0; private built: Quality = 'high'; private retired: Cars[] = [];
  /** The scenery on the road was made for a heavier setting than the one in use now. */
  get stale() { return this.built !== this.quality; }

  constructor(private canvas: HTMLCanvasElement, public quality: Quality) {
    installHaze();
    const q = Q[quality]; this.span = q.span;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = this.fog; this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(q.shadow, q.shadow); const c = this.sun.shadow.camera; c.left = c.bottom = -q.span; c.right = c.top = q.span; c.near = 1; c.far = 300;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.055; this.sun.shadow.radius = 1.4; this.sun.shadow.intensity = 1;
    this.scene.add(this.sun, this.sun.target, this.smoke.mesh, this.sparks.mesh);
    this.post = new Post(this.renderer, { samples: q.samples, blurSteps: q.blur, rays: q.rays, contact: q.contact });
    this.resize(); addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, Q[this.quality].dpr) * this.scale;
    this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    const px = Math.floor(w * r), py = Math.floor(h * r); this.post.resize(px, py); this.smoke.viewHeight = this.sparks.viewHeight = py;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /** Seconds between frames when nothing is drawn. Phones saving battery hold every page to 30 a second. */
  beat = 1 / 60;
  /**
   * Keeps the ride smooth: when frames take too long it lowers the resolution, then drops
   * contact shading, then asks for a lighter setting. It all comes back when there is room.
   */
  private adapt(dt: number) {
    // A pause or a loading hitch says nothing about speed, but one long frame after another does: such a device needs help fast.
    if (dt < 0.1) this.stuck = 0; else if (++this.stuck < 8) return; else { dt *= 2; this.slow = Math.max(this.slow, -3); }
    if (dt > Math.max(1 / 45, this.beat * 1.3)) { this.slow += dt; this.fast = 0; } else { this.slow = Math.max(0, this.slow - dt * 0.5); this.fast += dt; }
    if (this.slow > 1.2) {
      this.slow = 0;
      if (this.scale > 0.78) this.scale *= 0.86; else if (this.post.contact) { this.post.contact = false; return; } else if (this.scale > 0.55) this.scale *= 0.86; else { this.slow = -60; this.onStruggle(); return; }
      this.resize();
    } else if (this.fast > 12 && (this.scale < 1 || !this.post.contact)) { this.fast = 0; if (!this.post.contact) this.post.contact = true; else { this.scale = Math.min(1, this.scale * 1.1); this.resize(); } }
  }
  /** A lighter setting: resolution now, scenery from the next map on. */
  lighten(q: Quality) { this.quality = q; this.scale = 1; this.resize(); }

  /** Only one map is kept in memory at a time, so phones do not run out. */
  setCourse(id: CourseId) {
    if (this.world?.track.course.id === id && !this.stale) { this.cam.ready = false; return this.world; }
    this.built = this.quality; this.cold = true;
    const q = Q[this.quality], track = new Track(id), T = track.course.theme, scene = this.scene;
    if (this.world) { scene.remove(this.world.group); discard(this.world.group); }
    if (this.cars) { scene.remove(this.cars.group); this.cars.dispose(); this.cars = null; }
    if (this.parked) { scene.remove(this.parked.group); this.parked.dispose(); this.parked = null; }
    if (this.people) { scene.remove(this.people.group); this.people.dispose(); this.people = null; }
    for (const o of [this.sky?.mesh, this.ocean, this.weather?.mesh, ...this.bulbs]) if (o) scene.remove(o);
    if (this.birds) { scene.remove(this.birds.group); this.birds.dispose(); this.birds = null; }
    this.sky?.dispose(); this.weather?.dispose(); if (this.ocean) discard(this.ocean); this.ocean = this.weather = null; this.bulbs = [];

    setLight(track.course); this.fog.color.setRGB(...T.haze.color); this.fog.density = T.haze.density;
    this.sky = new Sky(this.renderer, this.quality === 'high' && matchMedia('(pointer: fine)').matches ? q.sky * 4 / 3 : q.sky, T); scene.environment = this.sky.env; scene.environmentIntensity = T.light.ambient * 1.22; scene.add(this.sky.mesh);
    this.sun.color.setRGB(...T.light.color); this.sun.intensity = T.light.power;
    if (T.sea) { this.ocean = makeOcean(this.sky.texture, this.noise, this.fog, T.sky.night ? 0.15 : 1); scene.add(this.ocean); }
    if (T.weather) { this.weather = makeWeather(T.weather, this.quality === 'low' ? 0.4 : 1); scene.add(this.weather.mesh); }
    this.post.setLook(T.exposure, T.sky.glow, T.sky.night ? 0 : Math.min(1, T.haze.glow * 1.35));

    const land = new Land(track), group = new THREE.Group(), lit = buildLamps(land), street = (this.street = T.street ? buildStreet(land, this.noise) : null);
    if (street) { group.add(street.group); this.parked = new ParkedCars(track, [...parkedCars(track), ...waiting(track)], street.shade, this.quality !== 'low'); this.people = new People(track, street.shade, this.quality === 'low' ? 80 : 150); scene.add(this.parked.group, this.people.group); }
    group.add(buildLand(land, this.noise), buildRoad(track, this.noise, street?.shade, land), buildGrass(land, q.grass), buildTrees(land, q.plants), buildScrub(land, q.scrub), buildForest(land, q.forest), buildRocks(land, q.plants), buildCrags(land), buildFlags(land), buildSigns(land), buildTown(land, q.town), buildGuards(land), buildBanners(land), buildLandmarks(land, this.noise), buildCity(land, q.town), lit.group);
    if (T.poles) group.add(buildPoles(land));
    if (lit.lamps.length) for (let i = 0; i < 3; i++) { const b = new THREE.PointLight(T.lampColor ?? '#ffd9a0', 0, 26, 1.7); this.bulbs.push(b); scene.add(b); }
    group.traverse((o) => { if (!(o as THREE.InstancedMesh).isInstancedMesh) o.updateMatrix(); });
    const far: THREE.InstancedMesh[] = []; group.traverse((o) => { if (o.userData.reach) far.push(o as THREE.InstancedMesh); });
    this.birds = new Birds(land, this.quality === 'low' ? 0.5 : 1); this.birds.onFlutter = (k, side) => this.onFlutter(k, side); scene.add(this.birds.group);
    this.world = { track, land, group, lamps: lit.lamps, far }; scene.add(group); this.cam.ready = false; return this.world;
  }

  setTraffic(t: Traffic) {
    if (this.cars) { this.scene.remove(this.cars.group); this.retired.push(this.cars); } this.cold = true;
    this.cars = new Cars(this.world.track, t); this.scene.add(this.cars.group);
  }

  rider(id: string, look: number) {
    let m = this.riders.get(id);
    if (!m) { m = new RiderModel(LOOKS[look % LOOKS.length], id === 'me' || id === '0'); this.riders.set(id, m); this.scene.add(m.root); this.cold = true; }
    return m;
  }
  removeRider(id: string) { const m = this.riders.get(id); if (m) { this.scene.remove(m.root); m.dispose(); this.riders.delete(id); } }
  clearRiders(keep: Set<string>) { for (const id of [...this.riders.keys()]) if (!keep.has(id)) this.removeRider(id); }

  placeRider(id: string, look: number, r: { s: number; d: number; psi: number; h?: number }, m: RiderMotion, dt: number) {
    const model = this.rider(id, look), f = this.world.track.frame(r.s, this.f), root = model.root;
    this.world.track.point(r.s, r.d, root.position);
    if (Math.abs(r.d) > this.world.track.half + 0.3) root.position.y = Math.max(root.position.y - 0.05, this.world.land.heightAt(r.s, r.d) + 0.05);
    const h = r.h ?? 0; root.position.y += h; model.climb = damp(model.climb, m.climb ?? 0, m.climb ? 22 : 5, dt);
    root.quaternion.setFromEuler(slope.set(Math.atan(model.climb) - Math.atan(f.grade), -f.heading, 0, 'YXZ')).multiply(spin.setFromAxisAngle(UP, -r.psi)); // turned within the slope, so that the board lies flat on it
    model.update(m, dt); if (model.whirl) root.quaternion.multiply(spin.setFromAxisAngle(UP, -model.whirl)); this.scrape(id, model, m, dt);
    if ((m.slide > 0.35 || (m.crash > 0 && m.crash < TUNE.crashTime - 0.8)) && m.v > 5) {
      const h = f.heading + r.psi, n = m.v > 14 ? 2 : 1;
      for (let i = 0; i < n; i++) this.smoke.puff(root.position, Math.sin(h) * m.v * 0.55, -Math.cos(h) * m.v * 0.55, m.crash > 0 || Math.abs(r.d) > this.world.track.half ? 1 : 0, 0.75);
    } else if (Math.abs(r.d) > this.world.track.half && m.v > 4 && !h) this.smoke.puff(root.position, 0, 0, 1);
    return model;
  }

  /** A slide puck on the road: sparks fly, most when it first touches down. */
  private scrape(id: string, model: RiderModel, m: RiderMotion, dt: number) {
    const at = tmpAt, hard = m.crash > 0 || m.v < 5 ? 0 : model.scrape(at), n = time.value; if (!hard) { this.touched.delete(id); model.heat = 0; return; }
    const k = Math.min(1.2, m.v / 26), flicker = 0.75 + 0.25 * Math.sin(n * 31 + model.root.id) + 0.3 * Math.sin(n * 17.3 + model.root.id * 2), first = this.touched.has(id) ? 0 : 34; this.touched.add(id);
    const up = tmpUp.set(0, 1, 0).applyQuaternion(model.root.quaternion), way = tmpWay.set(0, 0, -1).applyQuaternion(model.root.quaternion), many = hard * (0.25 + 0.75 * k) * Math.max(0.2, flicker) * (this.quality === 'low' ? 240 : 520) * dt + first * k;
    this.sparks.spray(at, up, way, m.v, Math.floor(many + Math.random())); model.heat = hard * k * (0.7 + 0.5 * flicker);
  }

  /** The view jumps: do not glide or smear across. */
  cut() { this.cam.ready = false; }
  bump(k: number) { this.shake = Math.max(this.shake, k); }

  /** Low chase camera that swings with the rider. */
  chase(t: CameraTarget, dt: number, aside = 0) {
    const c = this.cam, h = t.h ?? 0, tr = this.world.track, f = tr.frame(t.s, this.f), portrait = this.camera.aspect < 0.8;
    const speed = smoothstep(6, 36, t.v), ahead = tr.frame(t.s + 9 + t.v * 0.3).heading;
    const want = lerp(f.heading, ahead, 0.62) + t.psi * 0.55;
    if (!c.ready) { c.h = want; c.d = t.d; c.roll = 0; c.h2 = h; c.ready = true; this.post.cut(); }
    c.h = damp(c.h, want, 5, dt); c.d = damp(c.d, t.d, 7, dt); c.roll = damp(c.roll, -t.lat * 0.0042, 3.5, dt);
    c.fov = damp(c.fov, (portrait ? 72 : 54) + speed * 11 + (t.boost ?? 0) * 9, t.boost ? 5 : 2.5, dt); this.post.rush = damp(this.post.rush, t.boost ?? 0, 6, dt); c.back = damp(c.back, (portrait ? 3.6 : 2.75) - speed * 0.3 + t.slide * 0.4 + (t.boost ?? 0) * 0.05, 3, dt);
    this.shake = damp(this.shake, 0, 5, dt);
    c.h2 = damp(c.h2, h, h > c.h2 ? 7 : 5, dt); tr.point(t.s, t.d, this.post.me); this.post.me.y += h; const at = tr.point(t.s, c.d, new THREE.Vector3()), dir = new THREE.Vector3(Math.sin(c.h), 0, -Math.cos(c.h)), right = new THREE.Vector3(Math.cos(c.h), 0, Math.sin(c.h));
    const cam = this.camera, buzz = (speed * speed * 0.006 + this.shake * 0.1 + (t.boost ?? 0) * 0.012), n = time.value;
    // The rider sits a little to the outside of the frame so the road ahead stays visible.
    c.aside = damp(c.aside, portrait ? 0 : aside, 1.6, dt); const off = -1.12 * (portrait ? 0.3 : 1), slip = c.aside;
    cam.position.copy(at).addScaledVector(dir, -c.back).addScaledVector(right, -off * 0.62 - slip);
    cam.position.y += 1.52 + c.h2 * 0.95 + f.grade * c.back + Math.sin(n * 53) * buzz * 0.5; cam.position.x += Math.sin(n * 47) * buzz * 0.4;
    const look = at.addScaledVector(dir, 12).addScaledVector(right, -off * 1.3 - slip); look.y += 0.98 + c.h2 * 0.55 - f.grade * 9.9 + Math.sin(n * 61) * buzz;
    cam.up.set(0, 1, 0); cam.lookAt(look); cam.rotateZ(c.roll); this.lens(c.fov);
  }

  /** Slow circling shot for the menu. */
  showcase(s: number, d: number, angle: number, dist: number, height: number, shift: number) {
    const f = this.world.track.frame(s, this.f), at = this.world.track.point(s, d, new THREE.Vector3()), a = f.heading + angle;
    this.camera.position.set(at.x - Math.sin(a) * dist, 0, at.z + Math.cos(a) * dist);
    this.camera.position.y = Math.max(at.y + height + f.grade * dist * Math.cos(angle), this.world.land.height(this.camera.position.x, this.camera.position.z) + 0.4);
    at.x += Math.cos(a) * shift; at.z += Math.sin(a) * shift; at.y += 0.95;
    this.camera.up.set(0, 1, 0); this.camera.lookAt(at); this.lens(this.camera.aspect < 0.8 ? 62 : 48); this.cam.ready = false;
  }
  private lens(fov: number) { if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); } }

  project(p: THREE.Vector3) { return p.project(this.camera); }

  render(dt: number, raceTime: number, focusS: number, adapt = true) {
    time.value += dt; if (adapt) this.adapt(dt);
    this.cars?.update(raceTime, focusS); this.parked?.update(focusS); this.people?.update(focusS); this.street?.update(this.camera.position, this.quality === 'low' ? 6 : 95); this.smoke.update(dt);
    if (dt > 0) this.eye.copy(this.camera.position).sub(this.eyeWas).divideScalar(dt).clampLength(0, 45); this.eyeWas.copy(this.camera.position); this.sparks.update(dt, this.eye);
    if (dt > 0) { const v = Math.max(0, Math.min(45, (focusS - this.was) / dt)); this.was = focusS; this.birds?.update(dt, time.value, focusS, v); }
    const cam = this.camera; cam.updateMatrixWorld();
    this.sky?.mesh.position.copy(cam.position); this.ocean?.position.set(cam.position.x, 0, cam.position.z); this.weather?.follow(cam.position);
    // The three street lamps nearest to the rider really light things up.
    if (this.bulbs.length) { const l = this.world.lamps, gap = l[1].s - l[0].s, first = Math.floor((focusS - l[0].s) / gap); this.bulbs.forEach((b, i) => { const q = l[Math.max(0, Math.min(l.length - 1, first + i))]; b.position.copy(q.at); b.intensity = 150 * smoothstep(gap * 1.9, gap * 0.75, Math.abs(q.s - focusS - gap * 0.45)); }); }
    for (const o of this.world.far) { const b = o.boundingSphere!, far = b.center.distanceTo(cam.position) - b.radius, g = o.userData.lod as THREE.BufferGeometry[] | undefined; o.visible = far < o.userData.reach * (this.quality === 'low' ? 0.65 : 1); if (g) o.geometry = far < 15 ? g[0] : g[1]; }
    const reach = Q[this.quality].reach, grass = this.world.group.getObjectByName('grass');
    if (grass) for (const o of grass.children) { const b = (o as THREE.InstancedMesh).boundingSphere!; const far = b.center.distanceTo(cam.position) - b.radius, m = o as THREE.InstancedMesh; o.visible = far < reach; const g = m.userData.lod as THREE.BufferGeometry[]; m.geometry = far < 22 ? g[0] : g[1]; }
    // Shadow window follows the view, snapped to whole texels so edges do not crawl.
    const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; f.normalize().multiplyScalar(this.span - 13).add(cam.position);
    const texel = this.span * 2 / this.sun.shadow.mapSize.x, L = new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), Li = L.clone().invert();
    f.applyMatrix4(Li); f.x = Math.round(f.x / texel) * texel; f.y = Math.round(f.y / texel) * texel; f.applyMatrix4(L);
    this.sun.target.position.copy(f); this.sun.position.copy(f).addScaledVector(SUN, 150); this.sun.target.updateMatrixWorld();
    if (this.cold) this.warm();
    this.post.render(this.scene, cam, dt, time.value, this.fade);
  }

  /**
   * Draws everything there is once, one triangle each, before the ride starts.
   * Phones prepare a thing when they first draw it. Left to the race, the first nitro or the first car would freeze it for a moment.
   */
  private warm() {
    this.cold = false; const back: (() => void)[] = [], cut = new Set<THREE.BufferGeometry>();
    const trim = (g: THREE.BufferGeometry) => { if (cut.has(g)) return; cut.add(g); const { start, count } = g.drawRange; g.setDrawRange(start, Math.min(count, 3)); back.push(() => g.setDrawRange(start, count)); };
    for (const detail of [0, 1]) {
      this.scene.traverse((o) => {
        if ((o as THREE.Light).isLight) return; const m = o as THREE.InstancedMesh, lod = m.userData.lod as THREE.BufferGeometry[] | undefined;
        if (!detail) { const { visible, frustumCulled } = o; back.push(() => { o.visible = visible; o.frustumCulled = frustumCulled; }); o.visible = true; o.frustumCulled = false; if (m.isInstancedMesh) { const n = m.count; m.count = Math.min(1, n); back.push(() => { m.count = n; }); } if (lod) { const g = m.geometry; back.push(() => { m.geometry = g; }); } }
        if (lod) m.geometry = lod[detail]; if (m.geometry) trim(m.geometry);
      });
      this.post.render(this.scene, this.camera, 0, time.value, this.fade);
    }
    for (const f of back) f(); for (const c of this.retired) c.dispose(); this.retired = []; // only now, so that what both use is not made twice
  }
}

const slope = new THREE.Euler(), spin = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), tmpAt = new THREE.Vector3(), tmpUp = new THREE.Vector3(), tmpWay = new THREE.Vector3();

/** Frees everything a map put on the graphics card. */
function discard(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.geometry) return; m.geometry.dispose(); (m.userData.lod as THREE.BufferGeometry[] | undefined)?.forEach((g) => g.dispose()); (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose();
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) { for (const t of (x.userData.own as THREE.Texture[] | undefined) ?? []) t.dispose(); x.dispose(); }
  });
}
