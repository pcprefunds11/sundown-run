import * as THREE from 'three';
import { LEAD_IN, type Track } from '../core/track';
import { SUN, patch } from './shared';

/** A house as far as its shadow is concerned: metres along the street, the front wall, how deep, and height of the roof in the world. */
export interface Block { s0: number; s1: number; side: number; front: number; deep: number; top: number }
/** Sunlight on the street, worked out once: 1 = sun, 0 = in the shadow of a house. Used further away than the live shadows reach. */
export interface Shade { map: THREE.DataTexture; /** half the width covered, and metres along */ wide: number; long: number }

const ACROSS = 64, STEP = 0.75;
/** Follows the light back towards the sun from every spot of the street, kerb to kerb and pavements. */
export function bakeShade(track: Track, houses: Block[], wide: number): Shade {
  const rows = Math.ceil((track.end + LEAD_IN) / STEP), data = new Uint8Array(ACROSS * rows).fill(255), long = rows * STEP;
  const bySide = [-1, 1].map((side) => houses.filter((h) => h.side === side).sort((a, b) => a.s0 - b.s0)), first = bySide.map((l) => { const at = new Int32Array(rows + 1); let k = 0; for (let i = 0; i <= rows; i++) { const s = i * STEP - LEAD_IN; while (k < l.length && l[k].s1 < s) k++; at[i] = k; } return at; });
  for (let i = 0; i < rows; i++) {
    const s = (i + 0.5) * STEP - LEAD_IN, f = track.frame(s), fwd = SUN.x * Math.sin(f.heading) - SUN.z * Math.cos(f.heading), right = SUN.x * Math.cos(f.heading) + SUN.z * Math.sin(f.heading), y = f.y;
    const side = right > 0 ? 1 : 0, list = bySide[side], idx = first[side]; if (!list.length || Math.abs(right) < 0.05) continue;
    for (let j = 0; j < ACROSS; j++) {
      const d = ((j + 0.5) / ACROSS * 2 - 1) * wide; let lit = 1;
      // Only houses on the sun's side can be in the way: step through them from their front wall to their back wall.
      const sign = side ? 1 : -1, t0 = (12 - d * sign) / Math.abs(right), t1 = t0 + 12 / Math.abs(right); if (t1 <= 0) continue;
      for (let k = 0; k <= 12 && lit; k++) { const t = Math.max(0, t0 + ((t1 - t0) * (k + 0.2)) / 12.2), at = s + fwd * t, h = y + SUN.y * t, dd = Math.abs(d + right * t); let n = idx[Math.max(0, Math.min(rows, Math.floor((at + LEAD_IN) / STEP)))]; for (; n < list.length && list[n].s0 <= at; n++) if (at <= list[n].s1 && dd >= list[n].front && dd <= list[n].front + list[n].deep && h < list[n].top) { lit = 0; break; } }
      data[i * ACROSS + j] = lit * 255;
    }
  }
  const map = new THREE.DataTexture(data, ACROSS, rows, THREE.RedFormat); map.minFilter = map.magFilter = THREE.LinearFilter; map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping; map.needsUpdate = true;
  return { map, wide, long };
}

/** Dims the sun by the worked-out shade where the live shadows end. `d` and `s` name what holds the place on the street in the vertex shader. */
export function shaded<T extends THREE.Material>(m: T, shade: Shade | null, d: string, s: string, offset = 0): T {
  if (!shade) return m; (m.userData.own ??= []).push(shade.map);
  return patch(m, 'shade' + d + offset, (o) => {
    o.uniforms.sunMap = { value: shade.map };
    o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSun;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvSun = vec2(${d}/${(2 * shade.wide).toFixed(2)}+.5, (${s}+${offset.toFixed(1)})/${shade.long.toFixed(2)});`);
    o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSun; uniform sampler2D sunMap;')
      .replace('#include <lights_fragment_maps>', `{ float sun=mix(1.,texture2D(sunMap,vSun).r,smoothstep(62.,84.,length(vViewPosition))); reflectedLight.directDiffuse*=sun; reflectedLight.directSpecular*=sun; }\n#include <lights_fragment_maps>`);
  });
}
