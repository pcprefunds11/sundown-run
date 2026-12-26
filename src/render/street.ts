import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from '../core/math';
import { blocksOf, streetEnd } from '../core/street';
import { LEAD_IN } from '../core/track';
import { CHUNK, type Land } from './land';
import { patch } from './shared';
import { bakeShade, type Block, type Shade } from './shade';
import { furnish } from './furnish';

const V = THREE.Vector3; type V3 = THREE.Vector3;
/** What a surface is made of. The shader draws all of them from metres, so that nothing blurs up close. */
const K = { plaster: 0, brick: 1, boards: 2, window: 3, shop: 4, awning: 5, sign: 6, plain: 7, shutter: 8, roof: 9, door: 10, far: 11, slabs: 12, stone: 13, metal: 14, glow: 15 } as const;
const C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
/** House paint after years in the sun: greyer than it was. */
const faded = (hex: string, k = 1) => { const c = C(hex, k), l = c.r * 0.3 + c.g * 0.6 + c.b * 0.1; return c.lerp(new THREE.Color(l, l * 0.97, l * 0.92), 0.36); };

/** Collects everything that stands along one stretch of street into a single object. */
export class Quads {
  /** what follows is only drawn close by */ fine = false; private small: number[] = [];
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private info: number[] = []; private idx: number[] = []; private a = new V(); private b = new V();
  quad(p: readonly V3[], uv: readonly number[], c: THREE.Color, kind: number, x = 0, y = 0, z = 0) {
    this.a.subVectors(p[2], p[0]); this.b.subVectors(p[3], p[1]); this.a.cross(this.b).normalize(); const n = this.pos.length / 3;
    for (let i = 0; i < 4; i++) { this.pos.push(p[i].x, p[i].y, p[i].z); this.nor.push(this.a.x * 127, this.a.y * 127, this.a.z * 127, 0); this.uv.push(uv[i * 2], uv[i * 2 + 1]); this.col.push(c.r, c.g, c.b); this.info.push(kind, x, y, z); }
    (this.fine ? this.small : this.idx).push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, c: THREE.Color, kind: number = K.plain) {
    const P = g.attributes.position, N = g.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(m), n = this.pos.length / 3, own = g.attributes.color;
    for (let i = 0; i < P.count; i++) { this.a.fromBufferAttribute(P, i).applyMatrix4(m); this.b.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); this.pos.push(this.a.x, this.a.y, this.a.z); this.nor.push(this.b.x * 127, this.b.y * 127, this.b.z * 127, 0); this.uv.push(this.a.x + this.a.z, this.a.y); if (own) this.col.push(own.getX(i), own.getY(i), own.getZ(i)); else this.col.push(c.r, c.g, c.b); this.info.push(kind, 0, 0, 0); }
    const to = this.fine ? this.small : this.idx; if (g.index) for (let i = 0; i < g.index.count; i++) to.push(n + g.index.getX(i)); else for (let i = 0; i < P.count; i++) to.push(n + i);
  }
  get size() { return (this.idx.length + this.small.length) / 3; }
  build(mat: THREE.Material) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor), 4, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(this.col, (v) => Math.min(65535, Math.max(0, v * 32768))), 3, true)); g.setAttribute('info', new THREE.Float32BufferAttribute(this.info, 4)); g.setIndex([...this.idx, ...this.small]);
    const o = new THREE.Mesh(g, mat); o.castShadow = o.receiveShadow = true; o.userData.rough = this.idx.length; o.userData.all = this.idx.length + this.small.length; return o;
  }
}

// ---- Shop signs: made-up shops. ----
const SHOPS: [string, string, string, string][] = [
  ['DINER', '#b3261e', '#f6ead0', '700 78px "Arial Black", Impact, sans-serif'], ['LUCKY NOODLES', '#1d2320', '#e8b93c', '700 58px Georgia, serif'], ['BARBER', '#e49a1f', '#1b1712', '700 76px "Arial Black", Impact, sans-serif'], ['OLD PAGES', '#1f4034', '#e9d9a8', '600 66px Georgia, serif'],
  ['CORNER MARKET', '#7d1f1a', '#f2e2bd', '700 54px "Arial Narrow", Arial, sans-serif'], ['BAKERY', '#e8dcc0', '#5a2d1a', 'italic 700 74px Georgia, serif'], ['RECORDS', '#17191d', '#e4e0d6', '700 72px "Arial Black", Impact, sans-serif'], ['LAUNDRY', '#2a6a86', '#f4f1e6', '700 72px Arial, sans-serif'],
  ['TAQUERIA SOL', '#1f6b52', '#f7d36a', '700 58px "Arial Black", Impact, sans-serif'], ['CAFE MIRA', '#3a241a', '#e9cfa0', 'italic 600 68px Georgia, serif'], ['HARDWARE', '#c9a12a', '#201c14', '700 68px "Arial Narrow", Arial, sans-serif'], ['PHARMACY', '#eceae0', '#1e6a3f', '700 66px Arial, sans-serif'],
  ['BAY SURF', '#20506e', '#f2ead6', 'italic 700 70px "Arial Black", Impact, sans-serif'], ['FLORIST', '#dfe3d0', '#4a6a34', 'italic 600 74px Georgia, serif'], ['GUITARS', '#5c1f18', '#f0d9a6', '700 72px "Arial Narrow", Arial, sans-serif'], ['TAILOR', '#22262e', '#cfd3d6', '600 72px Georgia, serif'],
  ['PIZZA TONI', '#e7e0cf', '#b02a1e', '700 64px "Arial Black", Impact, sans-serif'], ['CAMERA', '#141414', '#e0412e', '700 74px Arial, sans-serif'], ['SWEETS', '#c65a6e', '#fff3e2', 'italic 700 74px Georgia, serif'], ['SKATE & CO', '#101113', '#f4501c', '700 64px "Arial Black", Impact, sans-serif'],
];
function signSheet() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = '#222'; g.fillRect(0, 0, 1024, 1024);
  SHOPS.forEach(([text, back, ink, font], i) => {
    const x = (i % 2) * 512, y = Math.floor(i / 2) * 102; g.save(); g.beginPath(); g.rect(x, y, 512, 102); g.clip(); g.fillStyle = back; g.fillRect(x, y, 512, 102); g.strokeStyle = ink; g.globalAlpha = 0.55; g.lineWidth = 3; g.strokeRect(x + 9, y + 9, 494, 84); g.globalAlpha = 1;
    g.fillStyle = ink; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + 256, y + 55, 450); g.fillStyle = 'rgba(40,30,20,.10)'; for (let k = 0; k < 40; k++) g.fillRect(x + ((k * 97 + i * 31) % 512), y, 2 + (k % 5), 20 + ((k * 53) % 82)); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** One material for the whole street: walls, windows, shops, awnings, signs, roofs and pavement. */
function frontMaterial(noise: THREE.Texture, shade: Shade) {
  const signs = signSheet(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, emissive: '#ffffff' }); m.userData.own = [signs, shade.map];
  return patch(m, 'front', (s) => {
    Object.assign(s.uniforms, { nz: { value: noise }, signs: { value: signs }, sunMap: { value: shade.map } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 info; varying vec4 vI; varying vec2 vF;').replace('#include <uv_vertex>', '').replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb*=2.;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvI=info; vF=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */ `#include <common>
      varying vec4 vI; varying vec2 vF; uniform sampler2D nz, signs, sunMap; float gRough=.9, gMetal=0., gSun=1.; vec3 gGlow=vec3(0.);
      float hh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float band(float x, float a, float b, float w){ return smoothstep(a-w,a+w,x)*smoothstep(b+w,b-w,x); }
      // A sash window behind glass: blind, curtains or a dark room. m = metres from the lower left corner.
      vec3 sash(vec2 m, vec2 size, float seed, vec3 frame, vec2 w, out float glass){
        vec2 e=min(m,size-m); float f=min(smoothstep(.065-w.x,.065+w.x,e.x),smoothstep(.065-w.y,.065+w.y,e.y));
        f*=1.-band(m.y,size.y*.5-.03,size.y*.5+.03,w.y); if(size.x>1.45) f*=1.-band(m.x,size.x*.5-.045,size.x*.5+.045,w.x); if(fract(seed*7.31)>.72) f*=1.-band(m.x,size.x*.5-.012,size.x*.5+.012,w.x);
        float a=fract(seed*3.17), b=fract(seed*11.7); vec3 room=vec3(.022,.028,.034)*(1.+m.y);
        float blind=step(.42,a)*smoothstep(size.y*b*.9-w.y,size.y*b*.9+w.y,m.y); room=mix(room,vec3(.42,.38,.30)*(.72+.28*step(.35,fract(m.y/.055))),blind*.75);
        float cur=step(a,.42)*step(.35,b)*(smoothstep(.27,.23,m.x/size.x)+smoothstep(.73,.77,m.x/size.x)); room=mix(room,vec3(.36,.33,.29)*(.6+.4*sin(m.x*60.)),clamp(cur,0.,1.)*.6);
        room*=1.-.75*smoothstep(size.y-.30,size.y-.05,m.y); glass=f; return mix(frame*(.75+.25*smoothstep(0.,.04,e.y)),room,f); }`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 c=vColor.rgb; vec2 u=vF; int k=int(vI.x+.5); vec2 fw=fwidth(u)*.7+.0005; float dist=length(vViewPosition);
        vec4 n1=texture2D(nz,u*.13+vI.y*.37), n2=texture2D(nz,u*.021+vI.y*.11); float run=texture2D(nz,vec2(u.x*.42+vI.y,u.y*.023)).r;
        if(k==0){ c*=.84+.14*n1.g+.16*n2.b; c*=1.-.20*smoothstep(.55,.85,run); }
        else if(k==1){ vec2 b=u/vec2(.23,.078); float row=floor(b.y); b.x+=.5*mod(row,2.); vec2 id=vec2(floor(b.x),row), f=fract(b), w=fwidth(u/vec2(.23,.078))*.8; float keep=smoothstep(1.,.35,max(w.x,w.y)), joint=max(smoothstep(.05+w.x,.05-w.x,min(f.x,1.-f.x)),smoothstep(.10+w.y,.10-w.y,min(f.y,1.-f.y)));
          c*=mix(1.,.72+.5*hh(id+vI.y),keep); c=mix(c,c*.45+vec3(.16,.145,.125),joint*keep*.8); c*=.80+.18*n1.g+.18*n2.b; c*=1.-.18*smoothstep(.55,.85,run); }
        else if(k==2){ float f=fract(u.y/.16), w=fw.y/.16, keep=smoothstep(1.1,.3,w*2.); c*=1.-.42*smoothstep(.20+w,.02,f)*keep-.08*(1.-keep); c*=.90+.10*n1.g+.08*n2.b; c*=1.-.14*smoothstep(.55,.85,run); }
        else if(k==3){ float g; vec2 size=vI.zw; c=sash(u*size,size,vI.y,c,fwidth(u)*size*.7+.0005,g); gRough=mix(.55,.05,g); }
        else if(k==4){ vec2 size=vI.zw, m=u*size, w=fwidth(u)*size*.7+.0005; float n=max(1.,floor(size.x/1.35)), q=abs(fract(m.x/size.x*n+.5)-.5)*size.x/n, f=smoothstep(.035-w.x,.035+w.x,q)*smoothstep(.05-w.y,.05+w.y,min(m.y,size.y-m.y)); f*=1.-band(m.y,size.y-.62,size.y-.56,w.y)*step(2.,size.y);
          vec2 cell=vec2(.31,.46), id=floor(m/cell), p=fract(m/cell); float r=hh(id+vI.y); vec3 goods=mix(vec3(.24,.15,.08),mix(vec3(.10,.17,.20),vec3(.30,.24,.13),step(.6,r)),step(.35,r)); float thing=step(.12,p.x)*step(p.x,.88)*step(p.y,.35+.5*fract(r*7.))*step(m.y,1.7);
          vec3 in_=mix(vec3(.016,.018,.02),goods*.42,thing*smoothstep(38.,8.,dist)*.8); in_+=vec3(.10,.075,.045)*smoothstep(size.y-1.2,size.y-.1,m.y)*step(.35,fract(vI.y*5.3)); c=mix(c,in_,f); gRough=mix(.5,.04,f); }
        else if(k==5){ float p=fract(u.x/.46), w=fw.x/.46; float st=smoothstep(.25-w,.25+w,abs(p-.5)); st=mix(st,.5,smoothstep(.3,.9,w)); c=mix(c,vec3(.80,.77,.70),st*vI.z); c*=.90+.12*n1.g; c*=1.-.25*smoothstep(.6,.9,run); }
        else if(k==6){ c=texture2D(signs,u).rgb*1.05; gRough=.45; }
        else if(k==7||k==13){ c*=.88+.16*n1.g+.06*n2.b; if(k==13) c*=1.-.16*smoothstep(.5,.8,run); }
        else if(k==8){ float f=fract(u.y/.085), w=fw.y/.085; c*=mix(.80,.66+.4*smoothstep(0.,.5,f)*smoothstep(1.,.75,f),smoothstep(1.,.3,w)); c*=.8+.25*n1.g; gRough=.55; gMetal=.3; }
        else if(k==9){ c*=.70+.3*n1.r+.24*n2.g; c*=1.-.25*smoothstep(.5,.75,texture2D(nz,u*.05+.3).b); }
        else if(k==10){ vec2 m=u*vI.zw; vec2 e=min(m,vI.zw-m); float pane=step(.16,e.x)*step(.16,e.y)*step(vI.w*.45,m.y); vec2 q=abs(fract(u*vec2(2.,1.))-.5); c*=.82+.18*step(.12,.5-q.x); c*=mix(1.,.55,step(e.x,.05)); c=mix(c,vec3(.03,.035,.04),pane); gRough=mix(.6,.08,pane); }
        else if(k==11){ vec2 cell=vec2(2.6,3.25), g=u/cell, f=fract(g), id=floor(g), w=fwidth(g)*.8; float keep=smoothstep(1.,.35,max(w.x,w.y)), in_=band(f.x,.29,.71,w.x)*band(f.y,.27,.80,w.y); float gl; vec3 wn=sash((f-vec2(.29,.27))*cell,vec2(1.09,1.72),hh(id+vI.y),vec3(.62,.59,.52),fw+.002,gl); c*=.84+.14*n1.g+.14*n2.b;
          c=mix(c,wn,in_*keep); c=mix(c,c*.72,(1.-keep)*.8); c*=1.-.3*band(f.y,.80,.86,w.y)*band(f.x,.27,.73,w.x)*keep; gRough=mix(.9,.07,in_*keep*gl); }
        else if(k==12){ vec2 j=abs(fract(u/1.52)-.5)*1.52, w=fw; float keep=smoothstep(.5,.06,max(w.x,w.y)), joint=max(smoothstep(.748-w.x,.755,j.x),smoothstep(.748-w.y,.755,j.y)); vec2 id=floor(u/1.52); c*=mix(1.,.90+.2*hh(id),keep); c*=1.-.45*joint*keep; float spot=texture2D(nz,u*.31).r*.6+texture2D(nz,u*.09).g*.55; c*=.80+.30*n1.g+.1*n2.b; c*=1.-.30*smoothstep(.62,.80,spot);
          float gum=smoothstep(.045,.03,length((fract(u*1.9)-.5)/1.9-(vec2(hh(floor(u*1.9)),hh(floor(u*1.9)+7.))-.5)*.4))*step(.62,hh(floor(u*1.9)+3.)); c*=1.-.45*gum*smoothstep(26.,8.,dist); if(vI.w<.5) gSun=mix(1.,texture2D(sunMap,vI.yz).r,smoothstep(62.,84.,dist)); }
        else if(k==14){ c*=.8+.25*n1.g; gRough=.42; gMetal=.55; }
        else if(k==15){ gGlow=c*3.2; }
        diffuseColor.rgb=c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=gGlow;')
      .replace('#include <lights_fragment_maps>', 'reflectedLight.directDiffuse*=gSun; reflectedLight.directSpecular*=gSun;\n#include <lights_fragment_maps>');
  });
}

// ---- Houses ----
type Kind = 'brick' | 'stucco' | 'bays' | 'loft' | 'low';
interface House { s0: number; s1: number; side: 1 | -1; kind: Kind; floors: number; wall: THREE.Color; trim: THREE.Color; y1: number; top: number; first: boolean; last: boolean; deep: number; seed: number }
const PAINT = { brick: ['#8c4534', '#7a3529', '#94523a', '#6b332a', '#a05a42', '#5a2b25'], stucco: ['#a9a85c', '#c4744f', '#cfae52', '#d8cba6', '#c98a72', '#b7b08a', '#8fae8a', '#d9bd86', '#b85c3e'], bays: ['#3f7f7a', '#7fb8a0', '#5b84a6', '#d9cfae', '#c96f55', '#93a7b8', '#e0d6bd', '#7c8f5a'], loft: ['#3a302b', '#4a4038', '#6b655c', '#2f3335', '#7a5a48'], low: ['#a32a22', '#2f6f78', '#c9a540', '#d9d0b8', '#43604e', '#8a3b2c'] } satisfies Record<Kind, string[]>;
const TRIM = ['#e6dfcc', '#d8d0bc', '#efe9da', '#c9c0aa'], DARK = ['#2a2724', '#3c2f28', '#26302e'], AWNING = ['#b3281f', '#1f6b48', '#191a1b', '#c9962a', '#24527c', '#b3281f', '#191a1b'];
const DEEP = 12, FLOOR = 3.25, HEAD = 3.2, KERB = 0.15;

/** Tools for whatever else stands in the street. */
export interface Site { land: Land; group: THREE.Group; noise: THREE.Texture; r: () => number; /** the collector for this part of the street */ at: (s: number) => Quads; /** height of the pavement */ ground: (s: number) => number; point: (s: number, d: number, y: number) => V3; box: (q: Quads, P: (a: number, o: number, y: number) => V3, a0: number, a1: number, o0: number, o1: number, y0: number, y1: number, c: THREE.Color, kind?: number) => void }
export { K as SURFACE };
export interface StreetSet { group: THREE.Group; shade: Shade; triangles: number; /** leaves out sills, stairs and other small things further away than `near` */ update: (from: THREE.Vector3, near: number) => void }

export function buildStreet(land: Land, noise: THREE.Texture): StreetSet {
  const track = land.track, S = land.theme.street!, D = S.half + S.walk, group = new THREE.Group(), r = rng(track.course.seed * 17 + 3), chunks = new Map<number, Quads>(), p = { x: 0, y: 0, z: 0 };
  const at = (s: number) => { const k = Math.floor((s + LEAD_IN) / CHUNK); let q = chunks.get(k); if (!q) chunks.set(k, (q = new Quads())); return q; }, pick = <X,>(l: readonly X[]) => l[Math.floor(r() * l.length)];
  const ground = (s: number) => track.frame(s).y + KERB, point = (s: number, d: number, y: number) => { track.point(s, d, p); return new V(p.x, y, p.z); };

  // On the right the houses go on round the bend and along the water. On the left the road runs off along it.
  const endOf = (b: { to: number }, side: number) => (side > 0 && b.to >= streetEnd(track) ? track.end - 3 : b.to);

  // Where every house stands, first: their shadows are needed by the pavement.
  const houses: House[] = [];
  for (const b of blocksOf(track)) for (const side of [-1, 1] as const) {
    const a0 = b.from + (b.open[0] ? 3.6 : 0), a1 = endOf(b, side) - (b.open[1] ? 3.6 : 0); let s = a0, before: Kind | '' = '', n0 = 0;
    while (s < a1 - 3) {
      let w = 6.6 + r() * 4.6; if (a1 - s - w < 6) w = a1 - s > 12.5 ? (a1 - s) / 2 : a1 - s; const last = s + w > a1 - 0.5, first = s === a0; let kind: Kind; do kind = pick(['brick', 'stucco', 'bays', 'loft', 'brick', 'stucco', 'bays', 'low'] as const); while (kind === before);
      let floors = kind === 'low' ? (r() < 0.5 ? 0 : 1) : kind === 'loft' ? 4 + Math.floor(r() * 3) : 3 + Math.floor(r() * 2.6); if (floors === n0 && kind !== 'low') floors++; if (first || last) floors = Math.max(3, floors); n0 = floors; before = kind;
      const y1 = ground(s) + HEAD, wall = faded(pick(PAINT[kind]), 0.86 + r() * 0.22), trim = kind === 'loft' ? C(pick(DARK), 1.3) : C(pick(TRIM), 0.95); houses.push({ s0: s, s1: s + w, side, kind, floors, wall, trim, y1, top: y1 + floors * FLOOR + (kind === 'low' ? 1.3 : 1.1), first: first && b.open[0], last: last && (b.open[1] || b.to >= streetEnd(track)), deep: DEEP, seed: r() * 40 }); s += w;
    }
  }
  const shade = bakeShade(track, houses.map((h): Block => ({ s0: h.s0, s1: h.s1, side: h.side, front: D, deep: h.deep, top: h.top })), D + 0.4), mat = frontMaterial(noise, shade);

  // ---- Pavement: slabs with a stone kerb, rounded at the corners, going round into the streets that cross. ----
  const slab = C('#b9b0a1'), stone = C('#cbc4b5'), sun = (d: number, s: number) => [d / (2 * shade.wide) + 0.5, (s + LEAD_IN) / shade.long] as const, R = 2.4;
  const flag = (q: Quads, c: [number, number][], col: THREE.Color) => { const m = c.reduce((a, x) => [a[0] + x[0] / 4, a[1] + x[1] / 4], [0, 0]), [x, y] = sun(m[0], m[1]); q.quad(c.map(([d, s]) => point(s, d, ground(s))), c.flat(), col, K.slabs, x, y); };
  const face = (q: Quads, d0: number, s0: number, d1: number, s1: number) => q.quad([point(s0, d0, ground(s0) - KERB - 0.04), point(s1, d1, ground(s1) - KERB - 0.04), point(s1, d1, ground(s1)), point(s0, d0, ground(s0))], [s0 + d0, 0, s1 + d1, 0, s1 + d1, KERB, s0 + d0, KERB], stone, K.stone);
  for (const b0 of blocksOf(track)) for (const side of [-1, 1]) {
    const b = { from: b0.from, to: endOf(b0, side), open: [b0.open[0], b0.open[1] || (side < 0 && b0.to >= streetEnd(track))] };
    const rows: number[] = [b.from]; const step = (to: number, by: number) => { while (rows[rows.length - 1] < to - by * 0.6) rows.push(rows[rows.length - 1] + by); rows[rows.length - 1] = to; };
    if (b.open[0]) step(b.from + R, 0.3); step(b.open[1] ? b.to - R : b.to, 3); if (b.open[1]) step(b.to, 0.3);
    const inset = (s: number) => { const u = b.open[0] && s < b.from + R ? b.from + R - s : b.open[1] && s > b.to - R ? s - b.to + R : 0; return R - Math.sqrt(Math.max(0, R * R - u * u)); };
    for (let i = 1; i < rows.length; i++) {
      const s0 = rows[i - 1], s1 = rows[i], a = S.half + inset(s0), c = S.half + inset(s1), q = at(s0), m0 = (a + D) / 2, m1 = (c + D) / 2;
      face(q, side * a, s0, side * c, s1); flag(q, [[side * a, s0], [side * (a + 0.17), s0], [side * (c + 0.17), s1], [side * c, s1]], stone); flag(q, [[side * (a + 0.17), s0], [side * m0, s0], [side * m1, s1], [side * (c + 0.17), s1]], slab); flag(q, [[side * m0, s0], [side * (D + 0.4), s0], [side * (D + 0.4), s1], [side * m1, s1]], slab);
    }
    for (const [open, s0, way] of [[b.open[0], b.from, 1], [b.open[1], b.to, -1]] as const) if (open) { const q = at(s0), L = [S.half + R, D + 8, D + 24, D + 60, D + 166]; for (let i = 1; i < L.length; i++) { face(q, side * L[i - 1], s0, side * L[i], s0); flag(q, [[side * Math.max(D, L[i - 1]), s0], [side * L[i], s0], [side * L[i], s0 + way * 3.6], [side * Math.max(D, L[i - 1]), s0 + way * 3.6]], slab); } }
  }

  // ---- One front, along any line: `P(a, o, y)` is a metres along, o metres out towards the street. ----
  interface Front { /** letters would come out mirrored */ flip?: boolean; q: Quads; P: (a: number, o: number, y: number) => V3; w: number; floor: (a: number) => number; h: House; main: boolean; /** simple ones further back */ plain?: boolean }
  const box = (f: Front, a0: number, a1: number, o0: number, o1: number, y0: number, y1: number, c: THREE.Color, kind: number = K.stone) => {
    const { P, q } = f, was = q.fine; if (Math.max(a1 - a0, o1 - o0, y1 - y0) < 2.2) q.fine = true; q.quad([P(a0, o1, y0), P(a1, o1, y0), P(a1, o1, y1), P(a0, o1, y1)], [a0, y0, a1, y0, a1, y1, a0, y1], c, kind); q.quad([P(a0, o0, y1), P(a1, o0, y1), P(a1, o1, y1), P(a0, o1, y1)], [a0, o0, a1, o0, a1, o1, a0, o1], c, kind); if (o1 - o0 < 0.6) q.fine = true; q.quad([P(a0, o0, y0), P(a1, o0, y0), P(a1, o1, y0), P(a0, o1, y0)], [a0, o0, a1, o0, a1, o1, a0, o1], c, kind);
    q.quad([P(a0, o0, y0), P(a0, o1, y0), P(a0, o1, y1), P(a0, o0, y1)], [o0, y0, o1, y0, o1, y1, o0, y1], c, kind); q.quad([P(a1, o0, y0), P(a1, o1, y0), P(a1, o1, y1), P(a1, o0, y1)], [o0, y0, o1, y0, o1, y1, o0, y1], c, kind); q.fine = was;
  };
  const pane = (f: Front, a: number, w: number, y: number, h: number, o: number, c: THREE.Color, kind: number = K.window) => f.q.quad([f.P(a, o, y), f.P(a + w, o, y), f.P(a + w, o, y + h), f.P(a, o, y + h)], [0, 0, 1, 0, 1, 1, 0, 1], c, kind, r(), w, h);
  const wallOf: Record<Kind, number> = { brick: K.brick, stucco: K.plaster, bays: K.boards, loft: K.plain, low: K.plaster };
  const tilt = new THREE.Matrix4();
  function front(f: Front) {
    const { h, w, P, q } = f, kind = wallOf[h.kind], y1 = h.y1, low = Math.min(f.floor(0), f.floor(w)), sash = h.kind === 'loft' ? C('#8e8a80', 0.8) : r() < 0.25 ? C(pick(DARK), 1.4) : C('#ddd6c6'); q.quad([P(0, 0, low - 0.6), P(w, 0, low - 0.6), P(w, 0, h.top), P(0, 0, h.top)], [0, low - 0.6 - y1, w, low - 0.6 - y1, w, h.top - y1, 0, h.top - y1], h.wall, kind, h.seed);
    const pitch = h.kind === 'loft' ? 2.9 : 2.35 + ((h.seed * 7) % 1) * 0.5, n = Math.max(1, Math.round((w - 0.5) / pitch)), pw = (w - 0.5) / n, bow = h.kind === 'bays' && f.main && w > 7 ? (w > 9.4 ? [0.24, 0.76] : [0.5 + (h.seed % 1 > 0.5 ? 0.18 : -0.18)]) : [], bw = 2.7;
    const inBow = (a: number) => bow.some((b) => Math.abs(b * w - a) < bw / 2 + 0.75), stair = h.kind === 'brick' && f.main && h.floors > 1 && n > 2 && r() < 0.6 ? Math.floor(r() * (n - 1)) : -1;
    for (let i = 0; i < h.floors; i++) {
      const y = y1 + i * FLOOR, wh = h.kind === 'loft' ? 2.25 : 1.72, ww = h.kind === 'loft' ? pw - 0.62 : Math.min(1.12, pw - 0.9), sill = h.kind === 'loft' ? 0.5 : 0.78;
      for (let k = 0; k < n; k++) {
        const c = 0.25 + (k + 0.5) * pw; if (inBow(c)) continue; pane(f, c - ww / 2, ww, y + sill, wh, 0.02, sash); if (f.plain) continue;
        box(f, c - ww / 2 - 0.12, c + ww / 2 + 0.12, 0, 0.15, y + sill - 0.12, y + sill, h.trim);
        if (h.kind === 'brick') box(f, c - ww / 2 - 0.1, c + ww / 2 + 0.1, 0, 0.05, y + sill + wh, y + sill + wh + 0.24, h.trim); else if (h.kind !== 'loft') { q.fine = true; box(f, c - ww / 2 - 0.16, c + ww / 2 + 0.16, 0, 0.2, y + sill + wh + 0.1, y + sill + wh + 0.2, h.trim); for (const e of [c - ww / 2 - 0.13, c + ww / 2 + 0.01]) q.quad([P(e, 0.035, y + sill), P(e + 0.12, 0.035, y + sill), P(e + 0.12, 0.035, y + sill + wh + 0.1), P(e, 0.035, y + sill + wh + 0.1)], [0, 0, 0.12, 0, 0.12, 1.8, 0, 1.8], h.trim, K.stone); q.fine = false; }
        if (r() < 0.07) box(f, c - 0.36, c + 0.36, 0, 0.42, y + sill, y + sill + 0.46, C('#c9c5ba'), K.metal);
      }
      if (h.kind === 'loft') for (let k = 0; k <= n; k++) box(f, 0.25 + k * pw - 0.2, 0.25 + k * pw + 0.2, 0, 0.16, y, y + FLOOR, h.wall, K.plain);
      if (h.kind === 'stucco' && (i === 0 || h.seed % 1 > 0.6)) box(f, 0, w, 0, 0.1, y + 0.1, y + 0.3, h.trim);
      for (const b of bow) { // bay window: three sides standing out of the wall
        const c = b * w, x = bw / 2, o = 0.85, i0 = 0.55, wy = y + 0.72, wh2 = 1.85; for (const [a0, o0, a1, o1] of [[c - x, 0, c - x + i0, o], [c - x + i0, o, c + x - i0, o], [c + x - i0, o, c + x, 0]] as const) {
          const L = Math.hypot(a1 - a0, o1 - o0), g = (t: number, yy: number, e = 0) => P(a0 + (a1 - a0) * t, o0 + (o1 - o0) * t + e, yy); q.quad([g(0, y - 0.1), g(1, y - 0.1), g(1, y + FLOOR - 0.1), g(0, y + FLOOR - 0.1)], [0, 0, L, 0, L, FLOOR, 0, FLOOR], h.wall, kind, h.seed);
          const m = o0 === o1 ? 0.09 : 0.16; q.quad([g(m, wy, 0.03), g(1 - m, wy, 0.03), g(1 - m, wy + wh2, 0.03), g(m, wy + wh2, 0.03)], [0, 0, 1, 0, 1, 1, 0, 1], sash, K.window, r(), L * (1 - 2 * m), wh2);
          for (const [yy, t, e] of [[y + FLOOR - 0.5, 0.32, 0.1], [y - 0.1, 0.24, 0.07]] as const) q.quad([g(-0.02, yy, e), g(1.02, yy, e), g(1.02, yy + t, e), g(-0.02, yy + t, e)], [0, 0, L, 0, L, t, 0, t], h.trim, K.stone);
        }
        if (i === 0 || i === h.floors - 1) { const yy = i === 0 ? y - 0.12 : y + FLOOR - 0.12; q.quad([P(c - x, 0, yy), P(c - x + i0, o + 0.12, yy), P(c + x - i0, o + 0.12, yy), P(c + x, 0, yy)], [0, 0, 1, 0, 1, 1, 0, 1], h.trim, K.stone); if (i === h.floors - 1 && i > 0) q.quad([P(c - x, 0, y - 0.12 - i * FLOOR), P(c - x + i0, o + 0.12, y - 0.12 - i * FLOOR), P(c + x - i0, o + 0.12, y - 0.12 - i * FLOOR), P(c + x, 0, y - 0.12 - i * FLOOR)], [0, 0, 1, 0, 1, 1, 0, 1], h.trim, K.stone); }
      }
      if (stair >= 0) { // fire escape
        q.fine = true;
        const a0 = 0.25 + (stair + 0.5) * pw - 0.85, a1 = a0 + pw + 1.7, iron = C('#1d1b1a'), y0 = y + 0.55, o = 1.05; box(f, a0, a1, 0, o, y0 - 0.05, y0, iron, K.metal); for (const yy of [0.45, 0.92]) { box(f, a0, a1, o - 0.03, o, y0 + yy, y0 + yy + 0.035, iron, K.metal); for (const e of [a0, a1]) box(f, e - 0.015, e + 0.015, 0, o, y0 + yy, y0 + yy + 0.035, iron, K.metal); }
        for (let k = 0; k <= 9; k++) { const e = a0 + ((a1 - a0) * k) / 9; q.quad([P(e - 0.014, o, y0), P(e + 0.014, o, y0), P(e + 0.014, o, y0 + 0.92), P(e - 0.014, o, y0 + 0.92)], [0, 0, 1, 0, 1, 1, 0, 1], iron, K.metal); }
        if (i) { const lo = y0 - FLOOR, e0 = i % 2 ? a0 + 0.4 : a1 - 0.4, e1 = i % 2 ? a1 - 0.7 : a0 + 0.7; for (const oo of [0.3, 0.78]) q.quad([P(e0, oo, lo), P(e1, oo, y0), P(e1, oo, y0 + 0.14), P(e0, oo, lo + 0.14)], [0, 0, 1, 0, 1, 1, 0, 1], iron, K.metal); for (let k = 1; k < 11; k++) { const t = k / 11, e = e0 + (e1 - e0) * t, yy = lo + FLOOR * t; q.quad([P(e - 0.11, 0.3, yy), P(e + 0.11, 0.3, yy), P(e + 0.11, 0.78, yy), P(e - 0.11, 0.78, yy)], [0, 0, 1, 0, 1, 1, 0, 1], iron, K.metal); } }
        q.fine = false;
      }
    }
    // Cornice
    if (h.kind === 'low' || h.kind === 'loft') { box(f, -0.04, w + 0.04, -0.3, 0.12, h.top - 0.2, h.top + 0.04, h.trim); if (h.kind === 'low') box(f, 0, w, 0, 0.07, h.top - 0.75, h.top - 0.62, h.trim); }
    else { const t = h.top, rich = h.kind === 'bays' || h.seed % 1 > 0.4; box(f, 0, w, 0, 0.12, t - 1.02, t - 0.86, h.trim); box(f, -0.03, w + 0.03, -0.3, 0.34, t - 0.4, t - 0.2, h.trim); box(f, -0.06, w + 0.06, -0.3, 0.52, t - 0.2, t + 0.02, h.trim); if (rich && !f.plain) for (let a = 0.25; a < w; a += h.kind === 'bays' ? 0.95 : 0.52) box(f, a - 0.07, a + 0.07, 0, 0.3, t - 0.74, t - 0.4, h.trim); }
  }
  /** Ground floor with shops. The street falls, so every shop window reaches further down than the one before. */
  function shops(f: Front) {
    const { h, w, P, q } = f, y1 = h.y1, n = Math.max(1, Math.round(w / 3.3)), pw = w / n, tone = r() < 0.45 ? C(pick(DARK), 1.1) : r() < 0.6 ? h.trim.clone().multiplyScalar(0.9) : faded(pick(PAINT.low), 0.8), home = h.kind === 'bays' && r() < 0.4, frame = r() < 0.5 ? C('#26241f') : C('#8c8577'), id = Math.floor(r() * SHOPS.length), sheet = (k: number, flip = !!f.flip) => { const u = (k % 2) / 2, v = 1 - (Math.floor(k / 2) * 102 + 102) / 1024, [a, b] = flip ? [u + 0.5, u] : [u, u + 0.5]; return [a, v, b, v, b, v + 102 / 1024, a, v + 102 / 1024]; };
    box(f, 0, w, 0, 0.16, y1 - 0.12, y1 + 0.12, h.trim); const door = Math.floor(r() * n), cloth = C(pick(AWNING)), striped = r() < 0.85 ? 1 : 0, shut = r() < 0.12;
    if (!home) box(f, 0.1, w - 0.1, 0, 0.1, y1 - 0.86, y1 - 0.12, tone, K.plain);
    for (let k = 0; k < n; k++) {
      const a0 = k * pw + 0.18, a1 = (k + 1) * pw - 0.18, g = Math.max(f.floor(a0), f.floor(a1)), lo = Math.min(f.floor(a0), f.floor(a1)), head = y1 - (home ? 0.55 : 0.92);
      if (home) { if (k === door) { box(f, a0 + 0.3, a1 - 0.3, 0, 0.22, head, head + 0.22, h.trim); pane(f, a0 + 0.55, 1.15, g + 0.1, head - g - 0.1, 0.03, C(pick(['#5a2a20', '#23403a', '#2c3a4c'])), K.door); box(f, a0 + 0.3, a0 + 1.95, 0, 0.7, lo - 0.3, g + 0.1, C('#a9a294')); } else { box(f, a0 + 0.02, a1 - 0.02, 0, 0.06, lo - 0.2, head + 0.12, h.trim); pane(f, a0 + 0.2, a1 - a0 - 0.4, g, head - g, 0.09, C(pick(['#c9c3b4', '#7a4a36', '#8d958f']), 0.9), K.shutter); } continue; }
      const base = g + (k === door ? 0.02 : 0.48); q.quad([P(a0, 0.05, lo - 0.3), P(a1, 0.05, lo - 0.3), P(a1, 0.05, base), P(a0, 0.05, base)], [a0, 0, a1, 0, a1, 1, a0, 1], tone, K.plain);
      if (k === door && n > 1) { pane(f, a0 + 0.1, 1.05, g + 0.02, head - g - 0.02, 0.03, frame, K.door); pane(f, a0 + 1.2, a1 - a0 - 1.25, g + 0.45, head - g - 0.45, 0.04, frame, K.shop); q.quad([P(a0 + 1.2, 0.05, lo - 0.3), P(a1, 0.05, lo - 0.3), P(a1, 0.05, g + 0.45), P(a0 + 1.2, 0.05, g + 0.45)], [0, 0, 1, 0, 1, 1, 0, 1], tone, K.plain); } else pane(f, a0, a1 - a0, base, head - base, 0.04, shut ? C('#8f8b82') : frame, shut ? K.shutter : K.shop);
    }
    if (home) return;
    for (let k = 0; k <= n; k++) { const a = Math.min(w - 0.2, Math.max(0.2, k * pw)); box(f, a - 0.18, a + 0.18, 0, 0.13, Math.min(f.floor(a - 0.18), f.floor(a + 0.18)) - 0.3, y1 - 0.86, tone, K.plain); }
    const sw = Math.min(w - 0.8, 4.2), sa = (w - sw) * (r() < 0.6 ? 0.5 : r()), sh = 0.66; if (r() < 0.86) q.quad([P(sa, 0.14, y1 - 0.83), P(sa + sw, 0.14, y1 - 0.83), P(sa + sw, 0.14, y1 - 0.83 + sh), P(sa, 0.14, y1 - 0.83 + sh)], sheet(id), tone, K.sign);
    if (r() < 0.3) { const a = r() < 0.5 ? 0.35 : w - 0.4, y = y1 + 0.5; box(f, a - 0.04, a + 0.04, 0, 1.25, y + 0.62, y + 0.68, C('#1c1b1a'), K.metal); for (const e of [-0.035, 0.035]) q.quad([P(a + e, 0.2, y), P(a + e, 1.2, y), P(a + e, 1.2, y + 0.6), P(a + e, 0.2, y + 0.6)], sheet((id + 5) % SHOPS.length, e < 0 === !!f.flip), tone, K.sign); }
    if (r() < 0.62) { // awning
      const each = r() < 0.4 && n > 1, out = 1.25 + r() * 0.35, y = y1 - 0.9, yo = y - 0.72; for (let k = 0; k < (each ? n : 1); k++) { const a0 = each ? k * pw + 0.12 : 0.15, a1 = each ? (k + 1) * pw - 0.12 : w - 0.15; if (yo - 0.28 < f.floor(a0) + 1.95) continue;
        q.quad([P(a0, out, yo), P(a1, out, yo), P(a1, 0.12, y), P(a0, 0.12, y)], [a0, 0, a1, 0, a1, 1.4, a0, 1.4], cloth, K.awning, h.seed, striped); q.quad([P(a0, out, yo - 0.26), P(a1, out, yo - 0.26), P(a1, out, yo), P(a0, out, yo)], [a0, 0, a1, 0, a1, 0.26, a0, 0.26], cloth, K.awning, h.seed, striped); for (const a of [a0, a1]) q.quad([P(a, 0.12, y), P(a, out, yo), P(a, out, yo - 0.02), P(a, 0.12, yo - 0.02)], [0, 0, 1, 0, 1, 1, 0, 1], cloth, K.plain); }
    }
  }
  const roofs = ['#8b857a', '#77716a', '#a19a8c', '#5f5b57'], drum = new THREE.CylinderGeometry(1.15, 1.15, 2.3, 14).translate(0, 2.75, 0), hat = new THREE.ConeGeometry(1.25, 0.7, 14).translate(0, 4.25, 0), leg = mergeGeometries([[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]].map(([x, z]) => new THREE.BoxGeometry(0.12, 1.6, 0.12).translate(x, 0.8, z)))!;
  /** Everything of a house that is not its front: other walls, roof, and what stands on it. */
  function body(q: Quads, P: Front['P'], w: number, deep: number, low: number, h: { top: number; wall: THREE.Color; trim: THREE.Color; seed: number }, kind: number, rich: boolean) {
    const wall = h.wall.clone().lerp(C('#6d6258'), 0.35), t = h.top; for (const a of [0, w]) q.quad([P(a, 0, low - 1), P(a, -deep, low - 1), P(a, -deep, t), P(a, 0, t)], [0, low - 1, deep, low - 1, deep, t, 0, t], wall, kind === K.brick ? K.brick : K.plaster, h.seed); q.quad([P(0, -deep, low - 1), P(w, -deep, low - 1), P(w, -deep, t), P(0, -deep, t)], [0, low - 1, w, low - 1, w, t, 0, t], wall, K.far, h.seed);
    const y = t - 0.75; q.quad([P(0, 0, y), P(w, 0, y), P(w, -deep, y), P(0, -deep, y)], [0, 0, w, 0, w, deep, 0, deep], C(roofs[Math.floor(h.seed) % 4]), K.roof, h.seed); const f = { q, P } as Front; for (const a of [0, w - 0.26]) box(f, a, a + 0.26, -deep, 0, y, t + 0.05, h.trim); box(f, 0, w, -deep, -deep + 0.26, y, t + 0.05, h.trim); q.quad([P(0, -0.3, y), P(w, -0.3, y), P(w, -0.3, t), P(0, -0.3, t)], [0, 0, w, 0, w, 1, 0, 1], wall, K.plaster);
    if (!rich) return; q.fine = true; const metal = C('#9a978f'), hx = 0.8 + r() * (w - 4); if (r() < 0.75) box(f, hx, hx + 2.4, -deep + 1.4, -deep + 4.6, y, y + 2.5, wall, K.plaster); for (let i = 0; i < 3; i++) if (r() < 0.6) { const a = 0.6 + r() * (w - 2), o = -1.4 - r() * (deep - 4); box(f, a, a + 0.7 + r() * 0.8, o - 0.8, o, y, y + 0.5 + r() * 0.6, metal, K.metal); }
    if (r() < 0.55) { const a = r() < 0.5 ? 0.3 : w - 0.95, o = -2 - r() * 6; box(f, a, a + 0.65, o - 0.65, o, y, t + 1.1, C('#8a5444'), K.brick); }
    if (r() < 0.16 && w > 7.5) { const c = P(w * 0.6, -deep * 0.45, y); tilt.makeTranslation(c.x, c.y, c.z); q.add(leg, tilt, C('#3a342e')); q.add(drum, tilt, C('#7c5a40')); q.add(hat, tilt, C('#4a4440')); }
    if (r() < 0.4) { const a = 1 + r() * (w - 2); box(f, a, a + 0.05, -3, -2.95, y, t + 2.6, C('#2a2a2a'), K.metal); for (const e of [1.6, 1.9, 2.2]) box(f, a - 0.45, a + 0.5, -3, -2.97, t + e, t + e + 0.03, C('#2a2a2a'), K.metal); }
    q.fine = false;
  }

  for (const h of houses) {
    const q = at((h.s0 + h.s1) / 2), a = point(h.s0, h.side * D, 0), b = point(h.s1, h.side * D, 0), w = a.distanceTo(b), along = b.clone().sub(a).divideScalar(w), m = track.frame((h.s0 + h.s1) / 2).heading, out = new V(-Math.cos(m) * h.side, 0, -Math.sin(m) * h.side);
    const P = (x: number, o: number, y: number) => new V(a.x + along.x * x + out.x * o, y, a.z + along.z * x + out.z * o), slope = (x: number) => ground(h.s0 + (x / w) * (h.s1 - h.s0)), f: Front = { q, P, w, floor: slope, h, main: true, flip: h.side > 0 };
    front(f); shops(f); body(q, P, w, h.deep, slope(w), h, wallOf[h.kind], true);
    for (const end of [h.first ? 0 : -1, h.last ? 1 : -1]) if (end >= 0) { // the side that looks into the crossing street
      const e = end ? w : 0, y = slope(e), g: Front = { q, w: h.deep, h, main: false, flip: h.side > 0 === !!end, floor: () => y, P: (x, o, yy) => P(end ? e + o : e - o, -x, yy) }; front(g); if (r() < 0.7) shops(g); else for (let k = 0; k < 3; k++) { box(g, 1.2 + k * 3.8, 3 + k * 3.8, 0, 0.12, y + 0.95, y + 1.05, h.trim); pane(g, 1.3 + k * 3.8, 1.6, y + 1.05, 1.5, 0.03, C('#ddd6c6')); }
    }
  }

  // ---- Houses up the streets that cross, seen for a moment in passing. ----
  for (const c of track.crossings) if (c < track.length) for (const side of [-1, 1] as const) for (const way of [-1, 1] as const) {
    const s = c + way * (S.cross + 3.6), y = ground(s); let d = D + DEEP + 0.02; for (let i = 0; i < 3; i++) {
      const w = 8.5 + r() * 4, kind = pick(['brick', 'stucco', 'bays'] as const), floors = 2 + Math.floor(r() * 3), y1 = y + 3.7, h: House = { s0: s, s1: s, side, kind, floors, wall: faded(pick(PAINT[kind]), 0.95), trim: C(pick(TRIM), 0.95), y1, top: y1 + floors * FLOOR + 1.1, first: false, last: false, deep: 11, seed: r() * 40 };
      const a = point(s, side * d, 0), b = point(s, side * (d + w), 0), al = b.clone().sub(a).divideScalar(w), n = point(s - way, side * d, 0).sub(a), q = at(s), P = (x: number, o: number, yy: number) => new V(a.x + al.x * x + n.x * o, yy, a.z + al.z * x + n.z * o), f: Front = { q, P, w, h, main: false, plain: i > 0, floor: () => y, flip: side > 0 !== way > 0 }; front(f); if (i < 2) shops(f); body(q, P, w, 11, y, h, wallOf[kind], false); d += w;
    }
  }
  furnish({ land, group, noise, r, at, ground, point, box: (q, P, a0, a1, o0, o1, y0, y1, c, kind) => box({ q, P } as Front, a0, a1, o0, o1, y0, y1, c, kind) });
  let triangles = 0; const parts = [...chunks.values()].map((q) => { triangles += q.size; const o = q.build(mat); o.geometry.computeBoundingSphere(); group.add(o); return o; });
  const update = (from: THREE.Vector3, near: number) => { for (const o of parts) { const b = o.geometry.boundingSphere!; o.geometry.setDrawRange(0, from.distanceTo(b.center) - b.radius < near ? o.userData.all : o.userData.rough); } };
  return { group, shade, triangles, update };
}
