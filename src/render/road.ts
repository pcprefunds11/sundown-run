import * as THREE from 'three';
import { LEAD_IN, ROAD_HALF, type Track } from '../core/track';
import { rng } from '../core/math';
import type { Theme } from '../core/courses';
import { texture } from './assets';
import { patch, touching } from './shared';
import { CHUNK } from './land';

/** Asphalt built in the shader from metres across and along the road, so paint stays crisp at any distance. */
function asphalt(T: Theme, noise: THREE.Texture, seed: number) {
  const R = T.road, wet = R.wet ?? 0, mat = new THREE.MeshStandardMaterial({ color: R.tint, roughness: 0.9, metalness: 0, envMapIntensity: wet ? 1.5 : 0.8 });
  const layout = { double: 'line(m.x-.13,.06)+line(m.x+.13,.06)', dash: 'line(m.x,.06)*step(fract(m.y/9.),.45)', single: 'line(m.x,.07)', none: '0.' }[R.centre];
  return patch(mat, `road${R.centre}${R.edge ? 1 : 0}${wet}${R.rails ? 'r' : ''}${R.cracks}`, (s) => {
    Object.assign(s.uniforms, { nz: { value: noise }, from: { value: seed * 0.37 + 3.1 }, asp: { value: texture('asphalt') }, aspN: { value: texture('asphalt-n') }, paintC: { value: new THREE.Color(R.paint) }, edgeC: { value: new THREE.Color(R.edge ?? '#000') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 road; varying vec3 vW; varying vec2 vR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vR = road;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec2 vR; uniform sampler2D nz, asp, aspN; uniform vec3 paintC, edgeC; uniform float from; float gPaint, gPool, gNear, gRail=0.;
      float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float line(float x, float half_){ float w=fwidth(x)*.7+.004; return smoothstep(half_+w,half_-w,abs(x)); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 m=vR; float dist=length(vW-cameraPosition); gNear=exp(-dist*.03);
        vec3 t1=texture2D(asp,m/2.1).rgb, t2=texture2D(asp,m.yx/6.7+.31).rgb;
        t1=mix(vec3(dot(t1,vec3(.34))),t1,.35); t2=mix(vec3(dot(t2,vec3(.34))),t2,.35);
        vec3 even=texture2D(asp,m,9.).rgb; even=mix(vec3(dot(even,vec3(.34))),even,.35); t2=mix(t2,even,.8); vec3 grain=mix(t2*1.05,mix(even,t1,.62)*.7+t2*.35,smoothstep(70.,8.,dist));
        float w1=texture2D(nz,vec2(m.x*.05,m.y*.016)).g, w2=texture2D(nz,vec2(m.x*.02,m.y*.0045)).b, w3=texture2D(nz,m*.11).r;
        float wheel=exp(-pow((abs(abs(m.x)-2.1)-.78)*2.6,2.));
        vec3 col=diffuseColor.rgb*grain*5.4*(.86+w1*.07+w2*.15)*(1.-wheel*.20);
        col*=mix(1.,.90+.18*w3,.4);
        // Repair patches: darker rectangles with a sealed rim.
        vec2 cell=vec2(floor((m.x+4.8)/2.4),floor(m.y/11.)); float hp=h1(cell+from);
        if(hp>${(1 - R.cracks * 0.05).toFixed(3)}){ vec2 q=vec2(fract((m.x+4.8)/2.4)*2.4,fract(m.y/11.)*11.); vec2 lo=vec2(.2,1.+h1(cell)*3.), hi=vec2(2.1+.2*h1(cell+5.),5.+h1(cell+9.)*5.);
          vec2 in_=min(q-lo,hi-q); float d=min(in_.x,in_.y); col*=mix(1.,.76,smoothstep(0.,.03,d)); col*=1.-.5*smoothstep(.07,.03,abs(d)); }
        // Dusty, broken edges.
        float edge=smoothstep(4.1,4.75,abs(m.x)+w3*.5); col=mix(col,col*1.12+diffuse*.05,edge*.7);
        gPaint=${layout}; float eg=${R.edge ? 'line(abs(m.x)-4.2,.055)' : '0.'};
        float wear=smoothstep(.20,.52,w3*.6+t1.g*1.5+w1*.35); gPaint*=wear; eg*=mix(wear,1.,.45); gPaint=mix(gPaint,gPaint/max(wear,.05),.35);
        col=mix(col,paintC*(.55+t1.g*1.6),gPaint*.94); col=mix(col,edgeC*(.5+t1.g*1.5),eg*.9); gPaint=max(gPaint,eg);
        ${R.rails ? `{ float q=abs(m.x)-2.1, a=min(abs(q-.53),abs(q+.53)), w=fwidth(m.x)*.7+.003; float steel=smoothstep(.036+w,.036-w,a), lip=smoothstep(.10+w,.10-w,a)*(1.-steel), slot=smoothstep(.05+w,.05-w,abs(q)), edge2=smoothstep(.012+w,.012-w,abs(abs(q)-.05));
          float bed=smoothstep(.80,.76,abs(q)); col*=mix(1.,.86+.1*w3,bed); col*=1.-.75*lip; col*=1.-.85*slot; gRail=max(steel,edge2); col=mix(col,vec3(.42,.41,.40)*(.7+.5*w3),gRail); }` : ''}
        gPool=${wet ? 'smoothstep(.42,.62,w1*.55+w3*.45+wheel*.13)' : '0.'}; col*=1.-${(wet * 0.45).toFixed(2)};
        diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        roughnessFactor=${wet ? 'mix(.34,.045,gPool)' : 'clamp(.80-wheel*.10+w2*.12-w1*.10-gPaint*.12,.5,1.)'}; roughnessFactor=mix(roughnessFactor,.24,gRail);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness; metalnessFactor=mix(metalnessFactor,.9,gRail);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        { vec2 g=(texture2D(aspN,vR/2.1).xy*2.-1.)*gNear*${wet ? '.35*(1.-gPool)' : '.62'};
          vec3 T_=normalize(dFdx(vViewPosition)*dFdy(vR.y)-dFdy(vViewPosition)*dFdx(vR.y)); vec3 B_=cross(normal,T_);
          normal=normalize(normal-T_*g.x-B_*g.y); }`);
  });
}

export function buildRoad(track: Track, noise: THREE.Texture) {
  const group = new THREE.Group(), T = track.course.theme, mat = touching(asphalt(T, noise, track.course.seed));

  const XS = [-ROAD_HALF - 0.25, -ROAD_HALF, -2.4, 0, 2.4, ROAD_HALF, ROAD_HALF + 0.25], W = XS.length, STEP = 2;
  const p = { x: 0, y: 0, z: 0 }, first = -LEAD_IN, rows = Math.floor((track.end + LEAD_IN) / STEP);
  for (let r0 = 0; r0 < rows; r0 += CHUNK / STEP) {
    const r1 = Math.min(rows, r0 + CHUNK / STEP), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = r0; r <= r1; r++) for (let j = 0; j < W; j++) {
      const s = first + r * STEP, lip = j === 0 || j === W - 1;
      track.point(s, XS[j], p); pos.push(p.x, p.y - (lip ? 0.16 : 0), p.z); uv.push(XS[j], s + LEAD_IN);
      if (r < r1 && j < W - 1) { const a = (r - r0) * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('road', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
  }

  // Sealed cracks: dark tar wandering down and across the lanes.
  const r = rng(77), pos: number[] = [], idx: number[] = [];
  for (let s = -60; s < track.end - 60;) {
    const across = r() < 0.34, len = across ? 9 : 16 + r() * 46, a0 = r() * 9, base = pos.length / 3, count = Math.floor(len / 0.4), fat = 0.014 + r() * 0.014;
    let d = (r() - 0.5) * 7, drift = (r() - 0.5) * 0.05;
    for (let i = 0; i <= count; i++) {
      const w = fat * (0.55 + r() * 0.9) * (i < 3 || i > count - 3 ? 0.4 : 1);
      if (across) d = -ROAD_HALF + 0.3 + (i / count) * (2 * ROAD_HALF - 0.6); else { drift += (r() - 0.5) * 0.05; drift *= 0.93; d += drift + Math.sin(i * 0.31 + a0) * 0.05 + (r() - 0.5) * 0.13; }
      d = Math.max(-4.5, Math.min(4.5, d));
      const at = across ? s + Math.sin(i * 0.5 + a0) * 0.35 + r() * 0.18 : s + i * 0.4;
      for (const k of [-1, 1]) { track.point(at + (across ? k * w : 0), d + (across ? 0 : k * w), p); pos.push(p.x, p.y + 0.004, p.z); }
      if (i < count) { const b = base + i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    s += (6 + r() * 26) / T.road.cracks;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const tar = new THREE.Mesh(g, touching(new THREE.MeshStandardMaterial({ color: '#0b0a0a', roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  tar.receiveShadow = true; group.add(tar);

  group.add(chequer(track, 0, 0.6), chequer(track, track.length, 1.2));
  return group;
}

function chequer(track: Track, s: number, depth: number) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], n = 20, w = (2 * 4.1) / n, p = { x: 0, y: 0, z: 0 };
  const rows = Math.max(2, Math.round(depth / w));
  for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) {
    const b = pos.length / 3, k = (r + j) % 2 ? 0.62 : 0.03;
    for (const [a, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { track.point(s + (r + a) * w, -4.1 + (j + c) * w, p); pos.push(p.x, p.y + 0.006, p.z); col.push(k, k, k * 0.95); }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, touching(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
  m.receiveShadow = true; return m;
}
