import * as THREE from 'three';
import { clamp01, noise2, noise3, smoothstep } from '../core/math';
import { texture } from './assets';
import { CHUNK, EDGE, onStrip, type Land } from './land';
import { patch } from './shared';

/** Metres beyond the edge of the road at which the rock is shaped. */
const ACROSS = [1.0, 1.7, 2.4, 3.1, 3.8, 4.6, 5.4, 6.3, 7.3, 8.4, 9.6, 11, 12.5, 14.2, 16.2, 18.6, 21.5, 25, 29, 34, 40], ALONG = 1.6;

function rock() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }), 'crag', (s) => {
    Object.assign(s.uniforms, { rockT: { value: texture('rock') }, rockN: { value: texture('rock-n') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position; vO=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vO; uniform sampler2D rockT, rockN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 an=abs(vO); vec2 gS=an.y>.75?vW.xz:an.x>an.z?vW.zy:vW.xy; float dist=length(vW-cameraPosition);
        float a=dot(texture2D(rockT,gS*.21).rgb,vec3(.33)), b=dot(texture2D(rockT,gS.yx*.047+.3).rgb,vec3(.33)), c=dot(texture2D(rockT,gS*.013+.7).rgb,vec3(.33));
        float t=mix(a*b*5.4,b*2.3,smoothstep(20.,120.,dist))*2.05; diffuseColor.rgb*=clamp(mix(1.,t,.85),.25,2.1)*(.74+c*.7);
        vec2 q=gS*vec2(.62,.40)+(vec2(b,c)-.4)*1.6; vec2 qi=floor(q), qf=fract(q); float d1=9., d2=9.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j), o=fract(sin(vec2(dot(qi+g,vec2(127.1,311.7)),dot(qi+g,vec2(269.5,183.3))))*43758.5453), v=g+o-qf; float dd=dot(v,v); if(dd<d1){ d2=d1; d1=dd; } else if(dd<d2) d2=dd; }
        float gap=sqrt(d2)-sqrt(d1), seen=smoothstep(90.,14.,dist); diffuseColor.rgb*=mix(1.,mix(.34,1.06,smoothstep(.0,.13,gap)),seen*.85);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 face=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition))); face*=sign(dot(face,normal)); normal=normalize(mix(normal,face,.62));
          vec2 k=(texture2D(rockN,gS*.21).xy*2.-1.)*1.3+(texture2D(rockN,gS.yx*.047+.3).yx*2.-1.)*.9; vec3 rb=an.y>.75?vec3(k.x,0.,k.y):an.x>an.z?vec3(0.,k.y,k.x):vec3(k.x,k.y,0.); normal=normalize(normal+(viewMatrix*vec4(rb*exp(-dist*.010),0.)).xyz*.8); }`);
  });
}

/** Bare, broken rock standing out of the steep slopes beside the road. */
export function buildCrags(land: Land) {
  const group = new THREE.Group(), T = land.theme.crags; if (!T) return group;
  const track = land.track, mat = rock(), C = T.colors.map((c) => new THREE.Color(c)), W = ACROSS.length, from = -128, rows = Math.floor((track.end - 10 - from) / ALONG), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  for (const side of [-1, 1]) {
    if (T.side && T.side !== side) continue;
    const pos = new Float32Array(rows * W * 3), col = new Float32Array(rows * W * 3), on = new Uint8Array(rows * W);
    for (let r = 0; r < rows; r++) {
      const s = from + r * ALONG, clear = land.theme.guard[side < 0 ? 'left' : 'right'] ? 2.1 : 0.95;
      for (let j = 0; j < W; j++) {
        const e = ACROSS[j] + (j && j < W - 1 ? (noise2(s * 0.4, j * 7) - 0.5) * 0.5 : 0), i = (r * W + j) * 3; onStrip(land, s, side, e, p); onStrip(land, s, side, e + 1.4, a).sub(onStrip(land, s, side, Math.max(0, e - 0.7), b)); const h = track.frame(s).heading; b.set(Math.sin(h), 0, -Math.cos(h)); n.crossVectors(a, b).normalize(); if (n.y < 0) n.negate();
        const steep = Math.sqrt(Math.max(0, 1 - n.y * n.y)), patchy = noise2(p.x * 0.028 + 3, p.z * 0.028), end = smoothstep(track.length + 60, track.length - 40, s);
        const w = smoothstep(0.30, 0.62, steep + (patchy - 0.5) * 0.5 + (T.bare - 0.5) * 0.7) * smoothstep(W - 1, W - 5, j) * (T.side ? 1 : 1) * Math.max(end, land.theme.plain ? 0 : land.theme.sea ? 0 : 1);
        // Blocks and ledges: big shoulders, then broken faces.
        const x = p.x * 0.13, y = p.y * 0.19, z = p.z * 0.13, big = noise3(x, y, z), mid = noise3(x * 2.7 + 5, y * 2.3, z * 2.7), fine = noise3(x * 7 + 1, y * 6, z * 7), q = Math.floor((mid * 0.7 + big * 0.5) * 5.5) / 5.5, crag = Math.abs(big - 0.5) * 2;
        const bump = (big * 1.5 + q * 1.35 + fine * 0.4 - 1.05) * T.size * Math.min(1, e / 4 + 0.15);
        const d = w > 0.02 ? -0.5 + w * (0.62 + Math.max(-0.35, bump)) : -0.6; on[r * W + j] = w > 0.03 ? 1 : 0;
        p.addScaledVector(n, d); if (e < 5) { track.point(s, side * (EDGE + Math.max(clear, e * 0.8)), a); const q2 = Math.hypot(p.x - track.frame(s).x, p.z - track.frame(s).z); if (q2 < EDGE + clear) { p.x = a.x; p.z = a.z; } }
        pos[i] = p.x; pos[i + 1] = p.y; pos[i + 2] = p.z;
        const strata = noise2(p.y * 0.42 + big * 1.4, 3) * 0.55 + noise2(p.y * 1.7 + mid, 9) * 0.25 + patchy * 0.35, hollow = clamp01(0.25 + (q * 1.2 + fine * 0.45 - 0.3) + crag * 0.2);
        c.copy(C[0]).lerp(C[1], smoothstep(0.25, 0.6, strata)).lerp(C[2], smoothstep(0.55, 0.95, strata + fine * 0.2 - 0.1)).multiplyScalar(0.48 + 0.62 * hollow); col.set([c.r, c.g, c.b], i);
      }
    }
    const per = Math.round(CHUNK / ALONG);
    for (let r0 = 0; r0 < rows - 1; r0 += per) {
      const r1 = Math.min(rows - 1, r0 + per), idx: number[] = [];
      for (let r = 0; r < r1 - r0; r++) for (let j = 0; j < W - 1; j++) { const k = r * W + j, g = (r + r0) * W + j; if (!(on[g] || on[g + 1] || on[g + W] || on[g + W + 1])) continue; const t = side > 0 ? [k, k + 1, k + W, k + 1, k + W + 1, k + W] : [k, k + W, k + 1, k + 1, k + W, k + W + 1]; idx.push(...t); }
      if (!idx.length) continue; const g = new THREE.BufferGeometry(), cut = (s: Float32Array) => new THREE.BufferAttribute(s.slice(r0 * W * 3, (r1 + 1) * W * 3), 3); g.setAttribute('position', cut(pos)); g.setAttribute('color', cut(col)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = true; group.add(m);
    }
  }
  return group;
}
