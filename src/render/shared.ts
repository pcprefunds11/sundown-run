import * as THREE from 'three';

/** The sun never moves; courses are turned to face it or have it behind them. */
export const SUN = new THREE.Vector3(0.3, 0.255, -1).normalize();
export const SUN_COLOR = new THREE.Color(1.0, 0.76, 0.5);
const v = (n: number) => n.toFixed(5);
export const GLSL_SUN = `const vec3 SUN = vec3(${v(SUN.x)}, ${v(SUN.y)}, ${v(SUN.z)});`;

export const GLSL_NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }
`;

/** Haze that glows towards the sun. Shared by every material, including the custom ones. */
export const GLSL_HAZE = /* glsl */ `
${GLSL_SUN}
vec3 applyHaze(vec3 col, vec3 ray, vec3 fogCol, float density){
  float L = length(ray); vec3 dir = ray / max(L, 1e-4);
  float s = max(dot(dir, SUN), 0.0);
  float f = 1.0 - exp(-L * density);
  float near = 1.0 - exp(-L * density * 2.6);
  vec3 glow = vec3(1.25, .82, .46) * (pow(s, 6.0) * .42 + pow(s, 40.0) * .6);
  return mix(col, fogCol, f) + glow * near;
}`;

export function installHaze() {
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vRay;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vRay;\nuniform vec3 fogColor;\nuniform float fogDensity;\n${GLSL_HAZE}\n#endif`;
  C.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = applyHaze(gl_FragColor.rgb, vRay, fogColor, fogDensity);\n#endif';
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
