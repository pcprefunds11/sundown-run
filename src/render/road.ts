import * as THREE from 'three';
import { LEAD_IN, ROAD_HALF, type Track } from '../core/track';
import { rng } from '../core/math';
import { streetEnd } from '../core/street';
import type { Theme } from '../core/courses';
import { texture } from './assets';
import { patch, touching } from './shared';
import { shaded, type Shade } from './shade';
import { CHUNK, type Land } from './land';

/** Asphalt built in the shader from metres across and along the road, so paint stays crisp at any distance. */
function asphalt(T: Theme, noise: THREE.Texture, seed: number) {
  const S = T.street, at = S?.lanes[0] ?? 2.1, side = (S?.half ?? ROAD_HALF) - 0.5; // middle of the rails, and of the outer line
  // City street: a line to the parked cars, dashes between the lanes, broad stripes where people cross, a line where cars wait.
  const city = S ? /* glsl */ `{ float a=abs(m.x), j=vCross.x, on=step(${(S.cross + 4.6).toFixed(1)},j);
          gPaint*=on; eg=max(line(a-${(S.park - 1.12).toFixed(2)},.055)*on, line(a-${((S.lanes[0] + S.lanes[1]) / 2).toFixed(2)},.055)*step(fract(m.y/9.),.38)*on);
          float w=fwidth(m.y)*.7+.004, wx=fwidth(m.x)*.7+.004, in_=smoothstep(w,-w,abs(j-${(S.cross + 2.2).toFixed(1)})-1.65)*step(a,${(S.half - 0.35).toFixed(2)});
          float bar=abs(fract(m.x/1.24)-.5)*1.24; zebra=in_*smoothstep(.31+wx,.31-wx,bar);
          float jy=vCross.x*vCross.y, side_=smoothstep(wx,-wx,abs(a-${(S.half + 1.95).toFixed(2)})-1.4)*step(j,${(S.cross - 0.3).toFixed(1)}), bar2=abs(fract(jy/1.24)-.5)*1.24; zebra=max(zebra,side_*smoothstep(.31+w,.31-w,bar2));
          float stop=smoothstep(w,-w,abs(j-${(S.cross + 5).toFixed(1)})-.21)*step(vCross.y*m.x,-.35)*step(a,${(S.park - 1.12).toFixed(2)}); zebra=max(zebra,stop); }` : '';
  const R = T.road, wet = R.wet ?? 0, mat = new THREE.MeshStandardMaterial({ color: R.tint, roughness: 0.9, metalness: 0, envMapIntensity: wet ? 1.5 : 0.8 });
  const layout = { double: 'line(m.x-.13,.06)+line(m.x+.13,.06)', dash: 'line(m.x,.06)*step(fract(m.y/9.),.45)', single: 'line(m.x,.07)', none: '0.' }[R.centre];
  return patch(mat, `road${R.centre}${R.edge ? 1 : 0}${wet}${R.rails ? 'r' : ''}${R.cracks}${S ? 'city' : ''}`, (s) => {
    Object.assign(s.uniforms, { nz: { value: noise }, from: { value: seed * 0.37 + 3.1 }, asp: { value: texture('asphalt') }, aspN: { value: texture('asphalt-n') }, paintC: { value: new THREE.Color(R.paint) }, edgeC: { value: new THREE.Color(R.edge ?? '#000') } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 road; varying vec3 vW; varying vec2 vR; ${S ? 'attribute vec2 crossing; varying vec2 vCross;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvW = position; vR = road; ${S ? 'vCross = crossing;' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; varying vec2 vR; uniform sampler2D nz, asp, aspN; uniform vec3 paintC, edgeC; uniform float from; ${S ? 'varying vec2 vCross;' : ''} float gPaint, gPool, gNear, gRail=0.;
      float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float line(float x, float half_){ float w=fwidth(x)*.7+.004; return smoothstep(half_+w,half_-w,abs(x)); }`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec2 m=vR; float dist=length(vW-cameraPosition); gNear=exp(-dist*.03);
        vec3 t1=texture2D(asp,m/2.1).rgb, t2=texture2D(asp,m.yx/6.7+.31).rgb;
        t1=mix(vec3(dot(t1,vec3(.34))),t1,.35); t2=mix(vec3(dot(t2,vec3(.34))),t2,.35);
        vec3 even=texture2D(asp,m,9.).rgb; even=mix(vec3(dot(even,vec3(.34))),even,.35); t2=mix(t2,even,.8); vec3 grain=mix(t2*1.05,mix(even,t1,.62)*.7+t2*.35,smoothstep(70.,8.,dist));
        float w1=texture2D(nz,vec2(m.x*.05,m.y*.016)).g, w2=texture2D(nz,vec2(m.x*.02,m.y*.0045)).b, w3=texture2D(nz,m*.11).r;
        float wheel=${S ? `max(exp(-pow((abs(abs(m.x)-${S.lanes[0]})-.78)*2.6,2.)),exp(-pow((abs(abs(m.x)-${S.lanes[1]})-.78)*2.6,2.)))` : "exp(-pow((abs(abs(m.x)-2.1)-.78)*2.6,2.))"};
        vec3 col=diffuseColor.rgb*grain*5.4*(.86+w1*.07+w2*.15)*(1.-wheel*.20);
        col*=mix(1.,.90+.18*w3,.4);
        // Repair patches: darker rectangles with a sealed rim.
        vec2 cell=vec2(floor((m.x+${S ? '9.6' : '4.8'})/2.4),floor(m.y/11.)); float hp=h1(cell+from);
        if(hp>${(1 - R.cracks * 0.05).toFixed(3)}){ vec2 q=vec2(fract((m.x+${S ? '9.6' : '4.8'})/2.4)*2.4,fract(m.y/11.)*11.); vec2 lo=vec2(.2,1.+h1(cell)*3.), hi=vec2(2.1+.2*h1(cell+5.),5.+h1(cell+9.)*5.);
          vec2 in_=min(q-lo,hi-q); float d=min(in_.x,in_.y); col*=mix(1.,.76,smoothstep(0.,.03,d)); col*=1.-.5*smoothstep(.07,.03,abs(d)); }
        // Dusty, broken edges.
        float edge=smoothstep(${(side - 0.1).toFixed(2)},${(side + 0.55).toFixed(2)},abs(m.x)+w3*.5); col=mix(col,col*1.12+diffuse*.05,edge*.7);
        gPaint=${layout}; float eg=${R.edge && !S ? 'line(abs(m.x)-4.2,.055)' : '0.'}, zebra=0.; ${city}
        float wear=smoothstep(.20,.52,w3*.6+t1.g*1.5+w1*.35); gPaint*=wear; eg*=mix(wear,1.,.45); gPaint=mix(gPaint,gPaint/max(wear,.05),.35);
        col=mix(col,paintC*(.55+t1.g*1.6),gPaint*.94); col=mix(col,edgeC*(.5+t1.g*1.5),eg*.9); gPaint=max(gPaint,eg);
        ${S ? /* glsl */ `{ // Old paint: whole flakes are gone, and tyres have greyed the rest.
          vec4 fl=texture2D(nz,m*vec2(.19,.13)), fine=texture2D(nz,m*.83); float gone=smoothstep(.54,.62,fl.r*.55+fine.r*.45+fl.g*.12-.03); zebra*=1.-gone*.9; col=mix(col,edgeC*(.42+t1.g*1.5)*(.80+.3*fl.b)*(1.-wheel*.22),zebra*.93); gPaint=max(gPaint,zebra);
          // Oil that dripped in the middle of every lane, and dark smears in front of the crossings.
          float lane=min(abs(abs(m.x)-${S.lanes[0]}),abs(abs(m.x)-${S.lanes[1]})), oil=exp(-lane*lane*5.)*smoothstep(.45,.75,texture2D(nz,vec2(m.x*.3,m.y*.045)).g+.22*exp(-pow((vCross.x-15.)*.12,2.))); col*=1.-.30*oil*(1.-zebra*.5); }` : ''}
        ${R.rails ? `{ float q=abs(m.x)-${at.toFixed(2)}, a=min(abs(q-.53),abs(q+.53)), w=fwidth(m.x)*.7+.003; float steel=smoothstep(${S ? '.026+w,.026-w' : '.036+w,.036-w'},a), lip=smoothstep(${S ? '.062+w,.062-w' : '.10+w,.10-w'},a)*(1.-steel), slot=smoothstep(${S ? '.022+w,.022-w' : '.05+w,.05-w'},abs(q)), edge2=${S ? '0.' : 'smoothstep(.012+w,.012-w,abs(abs(q)-.05))'};
          float bed=smoothstep(.80,.76,abs(q)); col*=mix(1.,.86+.1*w3,bed); col*=1.-.75*lip; col*=1.-.85*slot; gRail=max(steel,edge2); col=mix(col,vec3(${S ? '.24,.235,.23' : '.42,.41,.40'})*(.7+.5*w3),gRail); }` : ''}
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

export function buildRoad(track: Track, noise: THREE.Texture, shade: Shade | null = null, land: Land | null = null) {
  const group = new THREE.Group(), T = track.course.theme, S = T.street, H = track.half, mat = shaded(touching(asphalt(T, noise, track.course.seed)), shade, 'road.x', 'road.y');

  const XS = S ? [-H, -6.6, -3.3, 0, 3.3, 6.6, H] : [-ROAD_HALF - 0.25, -ROAD_HALF, -2.4, 0, 2.4, ROAD_HALF, ROAD_HALF + 0.25], W = XS.length, STEP = 2;
  const p = { x: 0, y: 0, z: 0 }, first = -LEAD_IN, rows = Math.floor((track.end + LEAD_IN) / STEP);
  const piece = (pos: number[], uv: number[], idx: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('road', new THREE.Float32BufferAttribute(uv, 2));
    if (S) { const c: number[] = []; for (let i = 1; i < uv.length; i += 2) c.push(...crossingAt(track, uv[i] - LEAD_IN)); g.setAttribute('crossing', new THREE.Float32BufferAttribute(c, 2)); }
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
  };
  // The streets that cross run level to both sides. Only drawn, never ridden.
  if (S) for (const c of track.crossings) for (const side of [-1, 1]) {
    if (c > streetEnd(track)) continue; const pos: number[] = [], uv: number[] = [], idx: number[] = [], D = [H, H + 4, H + 8, H + 22, H + 60, H + 170], half = S.cross + 3.6, n = Math.round(half);
    for (let i = 0; i <= n; i++) for (let j = 0; j < D.length; j++) { const at = c - half + (i / n) * 2 * half; track.point(at, side * D[j], p); pos.push(p.x, p.y, p.z); uv.push(side * D[j], at + LEAD_IN); if (i < n && j < D.length - 1) { const a = i * D.length + j, b = a + D.length; idx.push(...(side > 0 ? [a, a + 1, b, a + 1, b + 1, b] : [a, b, a + 1, a + 1, b, b + 1])); } }
    piece(pos, uv, idx);
  }
  // At the bottom the street opens onto the road along the water.
  if (land?.quay) {
    const Q = land.quay, tx = -Q.nz, tz = Q.nx, q = { s: 0, d: 0, over: 0 }, U = [-620, -420, -260, -180, ...Array.from({ length: 23 }, (_, i) => -150 + i * 10)], Vs = [13, 17, 21.8, 26, 30.6, 38, 46, 54, 62, 70, 78, 86, 94, 102], pos: number[] = [], uv: number[] = [], idx: number[] = []; void q;
    const f = track.frame(track.length + 78), u0 = (f.x - Q.x) * tx + (f.z - Q.z) * tz, sign = Math.sign((track.x[track.n - 1] - f.x) * tx + (track.z[track.n - 1] - f.z) * tz) || 1;
    for (const u of U) for (const v of Vs) { const uu = u0 + sign * u, x = Q.x + tx * uu - Q.nx * v, z = Q.z + tz * uu - Q.nz * v; pos.push(x, land.street(x, z) - 0.05, z); uv.push(40 + v, uu + 2000); }
    for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < Vs.length - 1; j++) { if (Vs[j] >= 30 && (U[i] < -12 || U[i + 1] > 75)) continue; const a = i * Vs.length + j, b = a + Vs.length; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    if (sign < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; piece(pos, uv, idx);
  }
  for (let r0 = 0; r0 < rows; r0 += CHUNK / STEP) {
    const r1 = Math.min(rows, r0 + CHUNK / STEP), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let r = r0; r <= r1; r++) for (let j = 0; j < W; j++) {
      const s = first + r * STEP, lip = !S && (j === 0 || j === W - 1);
      track.point(s, XS[j], p); pos.push(p.x, p.y - (lip ? 0.16 : 0), p.z); uv.push(XS[j], s + LEAD_IN);
      if (r < r1 && j < W - 1) { const a = (r - r0) * W + j; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    }
    piece(pos, uv, idx);
  }

  // Sealed cracks: dark tar wandering down and across the lanes.
  const r = rng(77), pos: number[] = [], idx: number[] = [];
  for (let s = -60; s < track.end - 60;) {
    const across = r() < 0.34, len = across ? 2 * H - 0.4 : 16 + r() * 46, a0 = r() * 9, base = pos.length / 3, count = Math.floor(len / 0.4), fat = (0.014 + r() * 0.014) * (S ? 0.6 : 1);
    let d = (r() - 0.5) * (S ? 15 : 7), drift = (r() - 0.5) * 0.05;
    for (let i = 0; i <= count; i++) {
      const w = fat * (0.55 + r() * 0.9) * (i < 3 || i > count - 3 ? 0.4 : 1);
      if (across) d = -H + 0.3 + (i / count) * (2 * H - 0.6); else { drift += (r() - 0.5) * 0.05; drift *= 0.93; d += drift + Math.sin(i * 0.31 + a0) * 0.05 + (r() - 0.5) * 0.13; }
      d = Math.max(-H + 0.2, Math.min(H - 0.2, d));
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

/** Metres to the middle of the nearest crossing, and the side of it: 1 = beyond. */
export function crossingAt(track: Track, s: number): [number, number] { let best = 40, way = 1; for (const c of track.crossings) if (Math.abs(s - c) < best) { best = Math.abs(s - c); way = s < c ? -1 : 1; } return [best, way]; }

function chequer(track: Track, s: number, depth: number) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], E = track.half - 0.6, n = Math.round(E * 4.9), w = (2 * E) / n, p = { x: 0, y: 0, z: 0 };
  const rows = Math.max(2, Math.round(depth / w));
  for (let r = 0; r < rows; r++) for (let j = 0; j < n; j++) {
    const b = pos.length / 3, k = (r + j) % 2 ? 0.62 : 0.03;
    for (const [a, c] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { track.point(s + (r + a) * w, -E + (j + c) * w, p); pos.push(p.x, p.y + 0.006, p.z); col.push(k, k, k * 0.95); }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, touching(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })));
  m.receiveShadow = true; return m;
}
