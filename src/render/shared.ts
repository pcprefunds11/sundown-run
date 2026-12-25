import * as THREE from 'three';
import type { Course } from '../core/courses';

type XYZ = { x: number; y: number; z: number };
/** Direction to the sun (or moon) on the current map. */
export const SUN = new THREE.Vector3(0.3, 0.255, -1).normalize();
// Plain objects on purpose: three.js copies its own vector types per material, but shares these.
const plain = (x: number, y: number, z: number): { value: XYZ } => ({ value: { x, y, z } });
/** Light values shared by every shader. */
export const LIGHT = { SUN: plain(0, 1, 0), GLOW: plain(1, 0.7, 0.4), MIST: plain(0, 0.1, 0), AMB: plain(0.4, 0.46, 0.58) };
export const GLSL_SUN = 'uniform vec3 SUN;';

export function setLight(c: Course) {
  const l = c.theme.light, az = c.heading + (l.az * Math.PI) / 180, el = (l.el * Math.PI) / 180, g = c.theme.sky.glow, k = c.theme.haze.glow, m = c.theme.haze.mist;
  SUN.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  Object.assign(LIGHT.SUN.value, { x: SUN.x, y: SUN.y, z: SUN.z });
  Object.assign(LIGHT.GLOW.value, { x: g[0] * 1.25 * k, y: g[1] * 1.14 * k, z: g[2] * 1.1 * k });
  const { mid, low } = c.theme.sky, q = l.ambient * 0.95; Object.assign(LIGHT.AMB.value, { x: (mid[0] + low[0]) * q, y: (mid[1] + low[1]) * q, z: (mid[2] + low[2]) * q });
  Object.assign(LIGHT.MIST.value, m ? { x: m.top, y: 1 / m.soft, z: m.amount } : { x: 0, y: 0.1, z: 0 });
}

export const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
`;

/** Haze that glows towards the sun. Shared by every material, including the custom ones. */
export const GLSL_HAZE = /* glsl */ `
uniform vec3 SUN, GLOW, MIST;
vec3 applyHaze(vec3 col, vec3 ray, vec3 fogCol, float density){
  float L = length(ray); vec3 dir = ray / max(L, 1e-4);
  float s = max(dot(dir, SUN), 0.0);
  float thick = L * density;
  // Low cloud: thickness falls off with height, summed along the line of sight.
  float b = MIST.y, h = (cameraPosition.y - MIST.x) * b, r = ray.y * b;
  float mist = MIST.z * L * exp(clamp(-h, -9., 3.)) * (abs(r) > .002 ? min((1. - exp(clamp(-r, -9., 6.))) / r, 40.) : 1.);
  float f = 1.0 - exp(-thick), m = 1. - exp(-mist);
  float near = 1.0 - exp(-thick * 2.6);
  vec3 glow = GLOW * (pow(s, 6.0) * .42 + pow(s, 40.0) * .6);
  col = mix(col, fogCol, f) + glow * near;
  return mix(col, fogCol * 1.25 + glow * .5, m);
}`;

export function installHaze() {
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vRay;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vRay;\nuniform vec3 fogColor;\nuniform float fogDensity;\n${GLSL_HAZE}\n#endif`;
  C.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = applyHaze(gl_FragColor.rgb, vRay, fogColor, fogDensity);\n#endif';
  for (const s of Object.values(THREE.ShaderLib)) if (s.uniforms.fogColor) for (const [k, u] of Object.entries(LIGHT)) s.uniforms[k] = u;
}

/** Adds shader snippets to a stock material. */
export function patch<T extends THREE.Material>(
  m: T, key: string, edit: (s: THREE.WebGLProgramParametersWithUniforms) => void,
): T {
  const prev = m.onBeforeCompile, had = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile');
  const prevKey = (m as { __k?: string }).__k ?? '';
  m.onBeforeCompile = (s, r) => { if (had) prev.call(m, s, r); edit(s); };
  (m as { __k?: string }).__k = prevKey + key;
  m.customProgramCacheKey = () => prevKey + key;
  return m;
}

/** Riders write alpha 0 so the motion blur pass can keep them sharp. */
export const sharp = <T extends THREE.Material>(m: T) => patch(m, 'sharp', (s) => {
  s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor.a = 0.0;');
});

/**
 * For the road: shadows start exactly where a wheel touches it. The usual safety margin, which moves a
 * shadow away from its owner, is only needed by things that throw shadows on themselves. The road does not.
 */
export const touching = <T extends THREE.Material>(m: T) => patch(m, 'touch', (s) => {
  s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace('directionalLightShadows[ i ].shadowNormalBias', '.002'));
  s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directionalLightShadow.shadowBias', '-.00003'));
});

/** The soft dark patch where something stands on the ground. `spots` are extra dark points, as in vec2(x,z). */
export function footprint(width: number, length: number, core: [number, number], spots: [number, number][], reach: number, depth = 0.62) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 p; void main(){ vec2 q=max(abs(p)-vec2(${core[0].toFixed(3)},${core[1].toFixed(3)}),0.); float d=exp(-dot(q,q)*${(2.2 / reach ** 2).toFixed(3)})*${depth.toFixed(2)}, k=0.;
      ${spots.map(([x, z]) => `k=max(k,exp(-dot(p-vec2(${x.toFixed(3)},${z.toFixed(3)}),p-vec2(${x.toFixed(3)},${z.toFixed(3)}))*${(14 / reach ** 2).toFixed(2)}));`).join(' ')}
      vec2 e=smoothstep(vec2(1.),vec2(.72),abs(p)/vec2(${(width / 2).toFixed(3)},${(length / 2).toFixed(3)})); d=max(d,k*.85)*e.x*e.y; gl_FragColor=vec4(vec3(1.-d),1.); }` });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2), m); o.position.y = 0.006; o.renderOrder = 1; return o;
}

export const time = { value: 0 };

/** Tileable noise: r = fine, g = medium, b = coarse, a = blotches */
export function noiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const layers = [64, 24, 8, 5];
  const grids = layers.map((g, k) => {
    const a = new Float32Array(g * g * 4 * 4);
    let h = 1234567 * (k + 3);
    for (let i = 0; i < a.length; i++) { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9; a[i] = ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
    return a;
  });
  const val = (a: Float32Array, g: number, x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, w = y - yi; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w);
    const at = (i: number, j: number) => a[((j % g) + g) % g * g + ((i % g) + g) % g];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - w) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * w;
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let k = 0; k < 4; k++) {
    let sum = 0, amp = 0.55, g = layers[k], n = 0;
    for (let o = 0; o < 3; o++) {
      sum += amp * val(grids[k].subarray(0, g * g), g, (x / size) * g, (y / size) * g); n += amp; amp *= 0.55;
      if (g * 2 * g * 2 > grids[k].length) break; g *= 2;
    }
    data[(y * size + x) * 4 + k] = (sum / n) * 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
