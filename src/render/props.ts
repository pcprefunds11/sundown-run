import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_HALF } from '../core/track';
import { GUARD_AT } from './barriers';
import type { Land } from './land';
import { patch, time } from './shared';

export function buildPoles(land: Land) {
  const group = new THREE.Group(), track = land.track, geo: THREE.BufferGeometry[] = [], wire: number[] = [], p = { x: 0, y: 0, z: 0 };
  const box = (w: number, h: number, d: number, x: number, y: number, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.11, 0.17, 10.5, 8).translate(0, 4.6, 0).toNonIndexed(), box(2.7, 0.13, 0.13, 0, 9.2).toNonIndexed(), box(2.1, 0.12, 0.12, 0, 8.3).toNonIndexed(),
    ...[-1.2, -0.65, 0.65, 1.2].map((x) => new THREE.CylinderGeometry(0.04, 0.05, 0.2, 6).translate(x, 9.36, 0).toNonIndexed()),
  ])!;
  const ends = [[-1.2, 9.45], [-0.65, 9.45], [0.65, 9.45], [1.2, 9.45], [-0.9, 8.4]];
  let last: THREE.Vector3[] | null = null;
  for (let s = -90; s < track.end + 20; s += 46) {
    const d = ROAD_HALF + 3.6, f = track.frame(s), yaw = -f.heading; track.point(s, d, p);
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(p.x, land.heightAt(s, d) - 0.3, p.z);
    geo.push(pole.clone().applyMatrix4(m));
    const now = ends.map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(m));
    if (last) for (let k = 0; k < now.length; k++) {
      const a = last[k], b = now[k], q = new THREE.Vector3(), o = a.clone();
      for (let i = 1; i <= 10; i++) { const t = i / 10; q.lerpVectors(a, b, t); q.y -= 1.05 * 4 * t * (1 - t); wire.push(o.x, o.y, o.z, q.x, q.y, q.z); o.copy(q); }
    }
    last = now;
  }
  const poles = new THREE.Mesh(mergeGeometries(geo)!, new THREE.MeshStandardMaterial({ color: '#4a382a', roughness: 0.95 })); poles.castShadow = true;
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  group.add(poles, new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#17140f' })));
  return group;
}

export function buildFlags(land: Land) {
  const group = new THREE.Group(), track = land.track, p = { x: 0, y: 0, z: 0 };
  const c = document.createElement('canvas'); c.width = 128; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#f4501c'; g.fillRect(0, 0, 128, 512);
  g.fillStyle = '#ffb12e'; for (let i = 0; i < 3; i++) { g.beginPath(); const y = 210 + i * 46; g.moveTo(0, y); g.lineTo(64, y + 38); g.lineTo(128, y); g.lineTo(128, y + 20); g.lineTo(64, y + 58); g.lineTo(0, y + 20); g.fill(); }
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#f3ead8' : '#161412'; g.fillRect(x * 32, 384 + y * 32, 32, 32); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(0, 3.7); shape.bezierCurveTo(0.05, 4.4, 0.75, 4.35, 0.86, 3.4); shape.lineTo(0.86, 0); shape.closePath();
  const sg = new THREE.ShapeGeometry(shape, 12), pos = sg.attributes.position, uv = sg.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.86, pos.getY(i) / 4.25);
  const cloth = patch(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.8, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.32 }), 'flag', (s) => {
    s.uniforms.time = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += sin(position.x*3.5 - time*7. + position.y)*.10*position.x;');
  });
  const mast = new THREE.MeshStandardMaterial({ color: '#1d1b19', roughness: 0.5 }), mg = new THREE.CylinderGeometry(0.018, 0.028, 4.9, 6).translate(0, 2.2, 0);
  for (const base of [0, track.length]) for (const ds of base ? [-46, -24, 0] : [0]) for (const side of [-1, 1]) {
    const d = side * (track.half + 1.15), s = base + ds; track.point(s, d, p);
    const f = new THREE.Group(); f.position.set(p.x, land.heightAt(s, d), p.z); f.rotation.y = -track.frame(s).heading;
    const flag = new THREE.Mesh(sg, cloth); flag.position.y = 0.75; flag.castShadow = true;
    const m = new THREE.Mesh(mg, mast); m.castShadow = true; f.add(flag, m); group.add(f);
  }
  return group;
}

/** Yellow bend warnings before the tight corners. */
export function buildSigns(land: Land) {
  const group = new THREE.Group(), track = land.track, p = { x: 0, y: 0, z: 0 };
  const face = (right: boolean) => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    g.fillStyle = '#e0a21c'; g.fillRect(0, 0, 128, 128); g.translate(64, 64); g.rotate(-Math.PI / 4); if (!right) g.scale(-1, 1);
    g.strokeStyle = g.fillStyle = '#15120d'; g.lineWidth = 9; g.beginPath(); g.moveTo(-12, 34); g.lineTo(-12, 4); g.quadraticCurveTo(-12, -14, 8, -14); g.stroke();
    g.beginPath(); g.moveTo(8, -30); g.lineTo(32, -14); g.lineTo(8, 2); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55 });
  };
  const mats = [face(false), face(true)], back = new THREE.MeshStandardMaterial({ color: '#77736c', roughness: 0.6, metalness: 0.4 });
  const plate = new THREE.PlaneGeometry(0.8, 0.8).rotateZ(Math.PI / 4), post = new THREE.BoxGeometry(0.06, 2.6, 0.04);
  if (land.theme.chevrons) { // rows of arrow boards on the outside of the bends
    const arrow = (right: boolean) => { const c = document.createElement('canvas'); c.width = 96; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#e8a712'; g.fillRect(0, 0, 96, 128); g.strokeStyle = '#15120d'; g.lineWidth = 3; g.strokeRect(4, 4, 88, 120); if (!right) { g.translate(96, 0); g.scale(-1, 1); } g.fillStyle = '#15120d'; g.beginPath(); for (const [x, y] of [[20, 14], [46, 14], [78, 64], [46, 114], [20, 114], [52, 64]]) g.lineTo(x, y); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }); m.userData.own = [t]; return m; };
    const spots: { m: THREE.Matrix4; right: boolean }[] = [], one = new THREE.Vector3(1, 1, 1), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let s = 20; s < track.length; s += 13) { const f = track.frame(s + 6); if (Math.abs(f.curve) < 0.009) continue; const right = f.curve > 0, d = (right ? -1 : 1) * (GUARD_AT + 0.75); track.point(s, d, p); spots.push({ right, m: new THREE.Matrix4().compose(new THREE.Vector3(p.x, land.heightAt(s, d), p.z), q.setFromAxisAngle(up, -track.frame(s).heading + (right ? -0.12 : 0.12)), one) }); }
    const put = (g: THREE.BufferGeometry, m: THREE.Material, l: typeof spots) => { if (!l.length) return; const o = new THREE.InstancedMesh(g, m, l.length); l.forEach((x, i) => o.setMatrixAt(i, x.m)); o.castShadow = true; o.computeBoundingSphere(); group.add(o); };
    const board = new THREE.PlaneGeometry(0.72, 0.96).translate(0, 1.72, 0.04); put(board, arrow(true), spots.filter((x) => x.right)); put(board, arrow(false), spots.filter((x) => !x.right)); put(board.clone().rotateY(Math.PI), back, spots); put(new THREE.BoxGeometry(0.07, 2.6, 0.05).translate(0, 0.9, 0), back, spots);
  }
  let quiet = 0;
  for (let s = 40; s < track.length; s += 4) {
    const k = track.frame(s + 55).curve; quiet -= 4;
    if (Math.abs(k) < 0.0085 || quiet > 0) continue;
    quiet = 130; const d = ROAD_HALF + 1.5; track.point(s, d, p);
    const g = new THREE.Group(); g.position.set(p.x, land.heightAt(s, d), p.z); g.rotation.y = -track.frame(s).heading;
    const a = new THREE.Mesh(plate, mats[k > 0 ? 1 : 0]), b = new THREE.Mesh(plate, back), q = new THREE.Mesh(post, back);
    a.position.set(0, 2.25, 0.03); b.position.set(0, 2.25, -0.03); b.rotation.y = Math.PI; q.position.y = 1.2; a.castShadow = q.castShadow = true;
    g.add(a, b, q); group.add(g);
  }
  return group;
}
