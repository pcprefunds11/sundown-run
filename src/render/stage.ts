import * as THREE from 'three';
import type { CourseId } from '../core/courses';
import { damp, lerp, smoothstep } from '../core/math';
import { Track, type Frame } from '../core/track';
import type { Traffic } from '../game/traffic';
import { Cars } from './cars';
import { Land, buildLand } from './land';
import { makeOcean } from './ocean';
import { buildGrass, buildRocks, buildTrees } from './plants';
import { Post } from './post';
import { buildFlags, buildPoles, buildSigns } from './props';
import { buildRoad } from './road';
import { LOOKS, RiderModel, type RiderMotion } from './riderModel';
import { SUN, SUN_COLOR, installHaze, noiseTexture, time } from './shared';
import { Sky } from './sky';
import { Smoke } from './smoke';

export type Quality = 'low' | 'medium' | 'high';
const Q = {
  low: { dpr: 1, samples: 2, blur: 5, rays: false, shadow: 1024, grass: 20000, reach: 110, plants: 0.55, sky: 1024 },
  medium: { dpr: 1.5, samples: 2, blur: 7, rays: true, shadow: 1536, grass: 50000, reach: 170, plants: 0.8, sky: 2048 },
  high: { dpr: 2, samples: 4, blur: 11, rays: true, shadow: 2048, grass: 95000, reach: 230, plants: 1.1, sky: 4096 },
};

interface World { track: Track; land: Land; group: THREE.Group }
export interface CameraTarget { s: number; d: number; v: number; psi: number; lat: number; slide: number }

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.15, 11000);
  readonly smoke = new Smoke();
  world!: World;
  private post: Post; private sky: Sky; private noise = noiseTexture(); private sun = new THREE.DirectionalLight();
  private worlds = new Map<CourseId, World>(); private cars: Cars | null = null; private riders = new Map<string, RiderModel>();
  private ocean: THREE.Mesh; private fog = new THREE.FogExp2('#8ea3b5', 0.00016);
  private scale = 1; private slow = 0; private fast = 0; private f: Frame = { x: 0, y: 0, z: 0, heading: 0, curve: 0, grade: 0 };
  private cam = { aside: 0, d: 0, h: 0, roll: 0, fov: 62, back: 3.6, ready: false }; private shake = 0;
  fade = 1;
  /** Called when even half resolution is too slow for this device. */
  onStruggle = () => {};

  constructor(private canvas: HTMLCanvasElement, readonly quality: Quality) {
    installHaze();
    const q = Q[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.sky = new Sky(this.renderer, q.sky);
    this.scene.fog = this.fog; this.scene.environment = this.sky.env; this.scene.environmentIntensity = 0.62;
    this.ocean = makeOcean(this.sky.texture, this.noise, this.fog);
    this.sun.color.copy(SUN_COLOR); this.sun.intensity = 6.2; this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(q.shadow, q.shadow); const c = this.sun.shadow.camera; c.left = -34; c.right = 34; c.top = 34; c.bottom = -34; c.near = 1; c.far = 260;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.035; this.sun.shadow.radius = 2.5;
    this.scene.add(this.sky.mesh, this.ocean, this.sun, this.sun.target, this.smoke.mesh);
    this.post = new Post(this.renderer, { samples: q.samples, blurSteps: q.blur, rays: q.rays });
    this.resize(); addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, Q[this.quality].dpr) * this.scale;
    this.renderer.setPixelRatio(r); this.renderer.setSize(w, h, false); this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    const px = Math.floor(w * r), py = Math.floor(h * r); this.post.resize(px, py); this.smoke.viewHeight = py;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /** Drops resolution when frames take too long, raises it again when there is room. */
  private adapt(dt: number) {
    if (dt > 1 / 42) { this.slow += dt; this.fast = 0; } else { this.slow = Math.max(0, this.slow - dt * 0.5); this.fast += dt; }
    if (this.slow > 1.2 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale * 0.85); this.slow = 0; this.resize(); }
    else if (this.slow > 4) { this.slow = -60; this.onStruggle(); }
    else if (this.fast > 14 && this.scale < 1) { this.scale = Math.min(1, this.scale * 1.1); this.fast = 0; this.resize(); }
  }

  setCourse(id: CourseId) {
    let w = this.worlds.get(id);
    if (!w) {
      const q = Q[this.quality], track = new Track(id), land = new Land(track), group = new THREE.Group();
      group.add(buildLand(land, this.noise), buildRoad(track, this.noise), buildGrass(land, q.grass), buildTrees(land, q.plants), buildRocks(land, this.noise, q.plants), buildPoles(land), buildFlags(land), buildSigns(land));
      group.traverse((o) => { if (!(o as THREE.InstancedMesh).isInstancedMesh) { o.updateMatrix(); } });
      w = { track, land, group }; this.worlds.set(id, w);
    }
    if (this.world) this.scene.remove(this.world.group);
    this.world = w; this.scene.add(w.group); this.ocean.visible = id === 'coast';
    this.cam.ready = false; return w;
  }

  setTraffic(t: Traffic) {
    if (this.cars) this.scene.remove(this.cars.group);
    this.cars = new Cars(this.world.track, t); this.scene.add(this.cars.group);
  }

  rider(id: string, look: number) {
    let m = this.riders.get(id);
    if (!m) { m = new RiderModel(LOOKS[look % LOOKS.length], id === 'me' || id === '0'); this.riders.set(id, m); this.scene.add(m.root); }
    return m;
  }
  removeRider(id: string) { const m = this.riders.get(id); if (m) { this.scene.remove(m.root); m.dispose(); this.riders.delete(id); } }
  clearRiders(keep: Set<string>) { for (const id of [...this.riders.keys()]) if (!keep.has(id)) this.removeRider(id); }

  placeRider(id: string, look: number, r: { s: number; d: number; psi: number }, m: RiderMotion, dt: number) {
    const model = this.rider(id, look), f = this.world.track.frame(r.s, this.f), root = model.root;
    this.world.track.point(r.s, r.d, root.position);
    if (Math.abs(r.d) > 5) root.position.y = Math.max(root.position.y - 0.05, this.world.land.heightAt(r.s, r.d) + 0.05);
    root.rotation.set(-Math.atan(f.grade), -(f.heading + r.psi), 0, 'YXZ');
    model.update(m, dt);
    if ((m.slide > 0.35 || m.crash > 1) && m.v > 5) {
      const h = f.heading + r.psi, n = m.v > 14 ? 2 : 1;
      for (let i = 0; i < n; i++) this.smoke.puff(root.position, Math.sin(h) * m.v * 0.55, -Math.cos(h) * m.v * 0.55, m.crash > 0 || Math.abs(r.d) > 4.7 ? 1 : 0, 0.75);
    } else if (Math.abs(r.d) > 4.7 && m.v > 4) this.smoke.puff(root.position, 0, 0, 1);
    return model;
  }

  bump(k: number) { this.shake = Math.max(this.shake, k); }

  /** Low chase camera that swings with the rider. */
  chase(t: CameraTarget, dt: number, aside = 0) {
    const c = this.cam, tr = this.world.track, f = tr.frame(t.s, this.f), portrait = this.camera.aspect < 0.8;
    const speed = smoothstep(6, 36, t.v), ahead = tr.frame(t.s + 9 + t.v * 0.3).heading;
    const want = lerp(f.heading, ahead, 0.62) + t.psi * 0.55;
    if (!c.ready) { c.h = want; c.d = t.d; c.roll = 0; c.ready = true; this.post.cut(); }
    c.h = damp(c.h, want, 5, dt); c.d = damp(c.d, t.d, 7, dt); c.roll = damp(c.roll, -t.lat * 0.0042, 3.5, dt);
    c.fov = damp(c.fov, (portrait ? 74 : 56) + speed * 17, 2.5, dt); c.back = damp(c.back, (portrait ? 3.9 : 3.35) - speed * 0.35 + t.slide * 0.4, 3, dt);
    this.shake = damp(this.shake, 0, 5, dt);
    const at = tr.point(t.s, c.d, new THREE.Vector3()), dir = new THREE.Vector3(Math.sin(c.h), 0, -Math.cos(c.h)), right = new THREE.Vector3(Math.cos(c.h), 0, Math.sin(c.h));
    const cam = this.camera, buzz = (speed * speed * 0.006 + this.shake * 0.1), n = time.value;
    // The rider sits a little to the outside of the frame so the road ahead stays visible.
    c.aside = damp(c.aside, portrait ? 0 : aside, 1.6, dt); const off = -0.62 * (portrait ? 0.35 : 1), slip = c.aside;
    cam.position.copy(at).addScaledVector(dir, -c.back).addScaledVector(right, -off * 0.62 - slip);
    cam.position.y += 1.42 + f.grade * c.back + Math.sin(n * 53) * buzz * 0.5; cam.position.x += Math.sin(n * 47) * buzz * 0.4;
    const look = at.addScaledVector(dir, 12).addScaledVector(right, -off * 1.3 - slip); look.y += 1.02 - f.grade * 9.5 + Math.sin(n * 61) * buzz;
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
    this.cars?.update(raceTime, focusS); this.smoke.update(dt);
    const cam = this.camera; cam.updateMatrixWorld();
    this.sky.mesh.position.copy(cam.position); this.ocean.position.set(cam.position.x, 0, cam.position.z);
    const reach = Q[this.quality].reach, grass = this.world.group.getObjectByName('grass');
    if (grass) for (const o of grass.children) { const b = (o as THREE.InstancedMesh).boundingSphere!; o.visible = b.center.distanceTo(cam.position) - b.radius < reach; }
    // Shadow window follows the view, snapped to whole texels so edges do not crawl.
    const f = new THREE.Vector3(); cam.getWorldDirection(f); f.y = 0; f.normalize().multiplyScalar(22).add(cam.position);
    const texel = 68 / this.sun.shadow.mapSize.x, L = new THREE.Matrix4().lookAt(SUN, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), Li = L.clone().invert();
    f.applyMatrix4(Li); f.x = Math.round(f.x / texel) * texel; f.y = Math.round(f.y / texel) * texel; f.applyMatrix4(L);
    this.sun.target.position.copy(f); this.sun.position.copy(f).addScaledVector(SUN, 130); this.sun.target.updateMatrixWorld();
    this.post.render(this.scene, cam, dt, time.value, this.fade);
  }
}
