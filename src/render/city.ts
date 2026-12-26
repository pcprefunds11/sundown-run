import * as THREE from 'three';
import { noise2, rng } from '../core/math';
import type { Land } from './land';
import { patch } from './shared';

/** Walls with rows of windows, drawn from metres so that thousands of buildings cost one draw. */
export function towers(night: boolean) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: night ? 0.5 : 1 }), 'city' + (night ? 'n' : 'd'), (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB, vN2; varying float vId;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 k=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vB=(position+vec3(.5,0.,.5))*k; vN2=normal; vId=float(gl_InstanceID); }');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vB, vN2; varying float vId; vec3 gLit;
      float ch(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { gLit=vec3(0.); float side=step(abs(vN2.y),.5), kind=fract(vId*.37); vec2 q=vec2(abs(vN2.x)>.5?vB.z:vB.x,vB.y), cell=vec2(mix(2.6,4.2,kind),3.3), g=q/cell, f=fract(g), id=floor(g)+floor(vId*7.)+vN2.xz*31.;
          vec2 w=fwidth(g); float keep=smoothstep(1.1,.35,max(w.x,w.y)); vec2 lo=vec2(mix(.18,.04,step(.6,kind)),.26), hi=vec2(mix(.82,.96,step(.6,kind)),.82);
          vec2 in_=smoothstep(lo-w,lo+w,f)*smoothstep(hi+w,hi-w,f); float win=mix(.42,in_.x*in_.y,keep)*side*step(3.3,q.y*step(.5,1.)+.01);
          diffuseColor.rgb=mix(diffuseColor.rgb*(.86+.14*ch(id*.13)),vec3(.05,.06,.075)+diffuseColor.rgb*.12,win*${night ? '.9' : '.78'});
          diffuseColor.rgb*=mix(.72,1.,smoothstep(0.,9.,vB.y));
          ${night ? `float far=exp2(floor(max(0.,log2(max(w.x,w.y)*2.2)))); vec2 g2=g/far, f2=fract(g2), i2=floor(g2)+floor(vId*3.); float on=step(.50,ch(id+.7)), dotty=step(.66,ch(i2+far*1.7))*step(.22,f2.x)*step(f2.x,.78)*step(.25,f2.y)*step(f2.y,.75), warm=ch(vec2(vId,4.)+floor(g.y*.2)); vec3 c=mix(vec3(1.,.72,.40),vec3(.70,.82,1.),step(.62,warm)); c=mix(c,vec3(1.,.42,.75),step(.93,ch(vec2(vId,9.)))); float glow=mix(dotty*(.5+.9*ch(i2+5.)),in_.x*in_.y*on*(.7+1.6*ch(id+3.)),step(far,1.5))*side; gLit=c*glow*1.25; gLit+=vec3(.20,.12,.42)*.05;` : ''} }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=gLit;');
  });
}

/** The city spread out on the low ground at the foot of the road. */
export function buildCity(land: Land, amount = 1) {
  const group = new THREE.Group(), T = land.theme, P = T.plain; if (!P || !T.extras?.includes('city')) return group;
  const track = land.track, id = track.course.id, night = !!T.sky.night, r = rng(track.course.seed + 5), box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), q = { s: 0, d: 0, over: 0 };
  const LOOK = ({
    chattogram: { count: 1500, tall: [7, 40], high: 0.16, colors: ['#e9e4da', '#d8cdbb', '#c9bfae', '#e3d2bd', '#b9b4aa', '#d9a48a', '#a8b6b8', '#f2efe8'], spread: 900, ahead: 0.95, cell: 26 },
    rio: { count: 1300, tall: [6, 34], high: 0.14, colors: ['#f4f0e8', '#ece4d6', '#e0d3c0', '#d9c0a4', '#f0e9dd', '#c98f6c', '#e8dfd2'], spread: 820, ahead: 0.9, cell: 25 },
    tokyo: { count: 1900, tall: [18, 90], high: 0.34, colors: ['#4a4c58', '#5c5a68', '#3c3f4c', '#6a6672', '#494552'], spread: 1500, ahead: 1.9, cell: 34, cluster: [900, -620, 420, 90, 230] },
    sanfran: { count: 1000, tall: [9, 60], high: 0.2, colors: ['#d9d4ca', '#c4beb4', '#e6e0d4', '#a9a8a6', '#b8aa98', '#cfc7ba'], spread: 900, ahead: 1.05, cell: 30, cluster: [720, -420, 230, 46, 190] },
  } as Record<string, { count: number; tall: number[]; high: number; colors: string[]; spread: number; ahead: number; cell: number; /** past the end, to the right, radius, how many, height */ cluster?: [number, number, number, number, number] }>)[id];
  if (!LOOK) return group;
  const n = Math.round(LOOK.count * Math.min(1, 0.55 + amount * 0.45)), m = new THREE.InstancedMesh(box, towers(night), n), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), used = new Set<string>(); let k = 0;
  const minX = Math.min(...track.x), maxX = Math.max(...track.x), z1 = track.z[track.n - 1], z0 = track.z[0];
  for (let tries = 0; tries < n * 14 && k < n - (LOOK.cluster?.[3] ?? 0); tries++) {
    const x = minX - P.left * 1.0 + r() * (P.left + (maxX - minX) + LOOK.spread * 0.8), z = z1 - P.ahead * 1.05 + (r() ** 0.85) * (P.ahead * 1.05 + (z0 - z1) * 0.75);
    const gx = Math.round(x / LOOK.cell), gz = Math.round(z / LOOK.cell), key = gx + ',' + gz; if (used.has(key) || gx % 5 === 0 || gz % 7 === 0) continue;
    const X = gx * LOOK.cell + (noise2(gx * 0.2, gz * 0.2) - 0.5) * 30, Z = gz * LOOK.cell + (noise2(gx * 0.2 + 9, gz * 0.2) - 0.5) * 30; track.nearest(X, Z, q); if (Math.hypot(q.d, q.over) < (night ? 120 : 95)) continue;
    const y = land.height(X, Z); if (y < 1.2 || y > P.level * 1.6 + 26) continue;
    if (noise2(X * 0.006 + 40, Z * 0.006) < 0.22) continue; // parks
    used.add(key); const centre = noise2(X * 0.0028 + 3, Z * 0.0028 + 8), big = r() < LOOK.high * (0.3 + centre * 1.6), h = LOOK.tall[0] * (0.7 + r() * 0.8) + (big ? LOOK.tall[1] * (0.45 + r() * 1.1) * (night ? 0.6 + centre * 1.5 : 1) : r() * LOOK.tall[0] * 0.8), w = LOOK.cell * (big ? 0.5 + r() * 0.25 : 0.55 + r() * 0.35), d = LOOK.cell * (0.5 + r() * 0.35);
    Q.setFromAxisAngle(up, Math.floor(noise2(X * 0.003, Z * 0.003) * 5) * 0.3); M.compose(new THREE.Vector3(X, y - 2.5, Z), Q, new THREE.Vector3(w, h + 2.5, d)); m.setMatrixAt(k, M); m.setColorAt(k, c.set(LOOK.colors[Math.floor(r() * LOOK.colors.length)]).multiplyScalar(0.85 + r() * 0.25)); k++;
  }
  if (LOOK.cluster) { const [a, b, R, count, hi] = LOOK.cluster; for (let i = 0; i < count && k < n; i++) { // towers standing close together
    const q1 = r() * 6.283, q2 = Math.sqrt(r()) * R, X = track.x[track.n - 1] + b + Math.cos(q1) * q2 * 1.6, Z = z1 - a + Math.sin(q1) * q2, h = hi * (0.35 + r() * 0.65) * (1.15 - 0.7 * (q2 / R)), w = 20 + r() * 16; Q.setFromAxisAngle(up, 0.3); M.compose(new THREE.Vector3(X, 0, Z), Q, new THREE.Vector3(w, h, w * (0.8 + r() * 0.5))); m.setMatrixAt(k, M); m.setColorAt(k, c.set(LOOK.colors[Math.floor(r() * LOOK.colors.length)]).multiplyScalar(0.75 + r() * 0.25)); k++; } }
  m.count = k; m.computeBoundingSphere(); m.frustumCulled = false; group.add(m);
  if (night && k) { // red warning lights on the tall ones
    const at: number[] = []; for (let i = 0; i < k; i += 3) { m.getMatrixAt(i, M); const e = M.elements, h = Math.hypot(e[4], e[5], e[6]); if (h > 62) at.push(e[12], e[13] + h + 1.5, e[14]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); const o = new THREE.Points(g, new THREE.PointsMaterial({ color: new THREE.Color(6, 0.5, 0.35), size: 3.4, transparent: true, fog: true })); o.frustumCulled = false; group.add(o);
  }
  return group;
}
