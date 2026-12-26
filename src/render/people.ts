import * as THREE from 'three';
import { rng } from '../core/math';
import { blocksOf } from '../core/street';
import { LEAD_IN, type Track } from '../core/track';
import { onFoot } from './riderModel';
import { patch, time } from './shared';
import type { Shade } from './shade';

const SHIRTS = ['#c9c2b2', '#7c2f28', '#2f4a63', '#23262a', '#8a7a4a', '#4f6a52', '#b9795a', '#d9d4c8', '#5a4a5e', '#a88f3e'], LEGS = ['#2b3542', '#1f2124', '#5b5345', '#3b4a5e', '#776a55'], SKINS = ['#c99a78', '#8d5f42', '#e0b795', '#5e3e2c'];
interface Walker { s0: number; from: number; len: number; dir: number; pace: number; d: number; size: number; turn: number; walks: boolean; color: number[]; at: number }

/** People on the pavements. Their legs and arms swing in the shader, so a whole street of them costs two draw calls. */
export class People {
  readonly group = new THREE.Group(); private kinds: { o: THREE.InstancedMesh; list: Walker[]; info: THREE.InstancedBufferAttribute[] }[] = []; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private size = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);
  constructor(private track: Track, private shade: Shade | null, private reach = 150) {
    const S = track.course.theme.street!, r = rng(track.course.seed * 41 + 3), lists: Walker[][] = [[], []];
    for (const b of blocksOf(track)) for (const side of [-1, 1]) for (let n = 3 + Math.floor(r() * 4); n--;) {
      const from = b.from + 5, len = b.to - b.from - 10, walks = r() < 0.68, c = (l: string[]) => new THREE.Color(l[Math.floor(r() * l.length)]).toArray(); if (len < 20) continue;
      lists[Math.floor(r() * 2)].push({ s0: r() * 2 * len, from, len, dir: r() < 0.5 ? 1 : -1, pace: 1.15 + r() * 0.45, d: side * (S.half + (walks ? 2.05 + r() * 1.2 : r() < 0.5 ? 3.25 : 1.2)), size: 0.93 + r() * 0.13, turn: r() * 6.3, walks, color: [...c(SHIRTS), ...c(LEGS), ...c(SKINS)], at: 0 });
    }
    (['m', 'f'] as const).forEach((body, i) => {
      const g = onFoot(body), list = lists[i], info = [3, 3, 3, 2].map((n) => new THREE.InstancedBufferAttribute(new Float32Array(list.length * n), n)); ['cShirt', 'cLegs', 'cSkin', 'gait'].forEach((n, k) => g.setAttribute(n, info[k]));
      const walk = (s: { vertexShader: string; uniforms: Record<string, unknown> }) => { s.uniforms.time = time; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 swing; attribute vec2 gait; uniform float time; vec2 rot(vec2 p, vec2 o, float a){ p-=o; float c=cos(a), s=sin(a); return o+vec2(p.x*c-p.y*s,p.x*s+p.y*c); }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        if(gait.y>0.){ float ph=time*gait.y*4.3+gait.x, w=sin(ph)*sign(swing.x), knee=max(0.,cos(ph)*sign(swing.x));
          transformed.yz=rot(transformed.yz,vec2(.50,0.),knee*.95*swing.y); transformed.yz=rot(transformed.yz,vec2(.93,0.),-w*.46*abs(swing.x));
          transformed.yz=rot(transformed.yz,vec2(1.42,0.),-sin(ph)*.42*swing.z); transformed.y+=abs(cos(ph))*.025-.02; }`); };
      const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'people', (s) => {
        walk(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float zone; attribute vec3 cShirt, cLegs, cSkin; varying vec3 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nint z=int(zone+.5); vC=z==0?cShirt:z==1?cLegs:z==2?cSkin:z==3?vec3(.05,.045,.04):cSkin*vec3(.16,.12,.10);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;').replace('#include <color_fragment>', 'diffuseColor.rgb=vC;');
      });
      const o = new THREE.InstancedMesh(g, mat, list.length), depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), 'people', walk); o.customDepthMaterial = depth; mat.userData.own = [depth]; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.count = 0; this.group.add(o); this.kinds.push({ o, list, info });
    });
  }
  /** Is there sun at this spot? Asked for people further off than the live shadows reach. */
  private lit(s: number, d: number) { const h = this.shade; if (!h) return 1; const im = h.map.image as { data: Uint8Array; width: number; height: number }, x = Math.min(im.width - 1, Math.max(0, Math.floor((d / (2 * h.wide) + 0.5) * im.width))); return im.data[Math.min(im.height - 1, Math.floor(((s + LEAD_IN) / h.long) * im.height)) * im.width + x] / 255; }
  update(focus: number) {
    const t = time.value; for (const { o, list, info } of this.kinds) {
      let n = 0; for (const w of list) {
        let s = w.from + (w.s0 % w.len), face = w.turn; const f0 = this.track; if (w.walks) { const u = (w.s0 + t * w.pace) % (2 * w.len), back = u > w.len; s = w.from + (w.dir > 0 === back ? (back ? 2 * w.len - u : w.len - u) : back ? u - w.len : u); face = w.dir > 0 === back ? Math.PI : 0; }
        if (s < focus - 14 || s > focus + this.reach) continue; const f = f0.frame(s); f0.point(s, w.d, this.p); this.p.y = f.y + 0.15; this.q.setFromAxisAngle(this.up, -f.heading + face); o.setMatrixAt(n, this.m.compose(this.p, this.q, this.size.setScalar(w.size)));
        const k = s > focus + 62 ? 0.42 + 0.58 * this.lit(s, w.d) : 1; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) info[i].array[n * 3 + j] = w.color[i * 3 + j] * k; info[3].array[n * 2] = w.s0; info[3].array[n * 2 + 1] = w.walks ? w.pace : 0; n++;
      }
      o.count = n; o.visible = n > 0; o.instanceMatrix.needsUpdate = true; for (const a of info) a.needsUpdate = true;
    }
  }
  dispose() { for (const { o } of this.kinds) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.customDepthMaterial?.dispose(); o.dispose(); } }
}
