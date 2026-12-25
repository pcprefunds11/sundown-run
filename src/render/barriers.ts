import * as THREE from 'three';
import type { Guard } from '../core/courses';
import { noise2, rng } from '../core/math';
import { ROAD_HALF } from '../core/track';
import { TUNE } from '../game/physics';
import { CHUNK, type Land } from './land';
import { patch } from './shared';

/** Where barriers stand: right where a rider hits something. */
export const GUARD_AT = ROAD_HALF + TUNE.edge + 0.16;
const V = THREE.Vector3;

/** Collects surfaces with their own colour and a flat drawing position (metres along, metres up). */
class Sheet {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, na: THREE.Vector3, nd: THREE.Vector3, u0: number, u1: number, v0: number, v1: number, k: THREE.Color) {
    for (const [p, n, u, v] of [[a, na, u0, v0], [b, na, u1, v0], [c, nd, u1, v1], [a, na, u0, v0], [c, nd, u1, v1], [d, nd, u0, v1]] as [THREE.Vector3, THREE.Vector3, number, number][]) { this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v); this.col.push(k.r, k.g, k.b); }
  }
  build(m: THREE.Material) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o;
  }
}

const NOISE = /* glsl */ `
  float bh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float bn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(bh(i),bh(i+vec2(1,0)),f.x),mix(bh(i+vec2(0,1)),bh(i+vec2(1,1)),f.x),f.y); }`;

/** Galvanised steel that has stood outside for years. */
function steel() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide }), 'steel', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float streak=bn(vec2(vB.x*9.,vB.y*1.4)), grime=bn(vB*vec2(1.3,5.)+3.), rust=smoothstep(.70,.86,bn(vB*vec2(2.1,7.)+9.)*.7+streak*.35);
        diffuseColor.rgb*=.66+.42*streak*grime+.14*grime; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.10,.05),rust*.55);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(roughness+(grime-.5)*.3+rust*.35,.2,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*(1.-rust);');
  });
}

/** Stones set in mortar. `cell` is how big they are; everything above `cap` is a plain slab. */
function stonework(kind: 'rubble' | 'basalt' | 'masonry', cap: number, night: boolean) {
  const cell = kind === 'masonry' ? 'vec2(1.5,2.6)' : kind === 'basalt' ? 'vec2(3.4,4.6)' : 'vec2(3.3,4.3)', mortar = kind === 'rubble' ? 'vec3(.40,.34,.27)' : kind === 'basalt' ? 'vec3(.012,.012,.012)' : 'vec3(.17,.15,.13)';
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, envMapIntensity: night ? 1.2 : 1, side: THREE.DoubleSide }), 'wall' + kind + cap, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=uv; vT=normalize(mat3(viewMatrix)*vec3(-normal.z,0.,normal.x));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vB; varying vec3 vT; vec2 gB; ${NOISE}
      vec3 stones(vec2 p){ ${kind === 'masonry' ? 'float row=floor(p.y); p.x+=bh(vec2(row,7.))*.9; vec2 i=vec2(floor(p.x+(bh(vec2(floor(p.x),row))-.5)*.0),row), f=fract(p)-.5; vec2 q=abs(f)-vec2(.44,.40); float d=length(max(q,0.))+min(max(q.x,q.y),0.); return vec3(-d*1.6,bh(i),bh(i+3.7));' : `vec2 i=floor(p), f=fract(p); float a=9., b=9.; vec2 id=vec2(0.);
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=vec2(bh(i+g),bh(i+g+17.3))*.8+.1, r=g+o-f; float d=dot(r,r); if(d<a){ b=a; a=d; id=i+g; } else if(d<b) b=d; }
        return vec3(sqrt(b)-sqrt(a),bh(id+2.),bh(id+9.));`} }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gB=vec2(0.); float fadeW=smoothstep(.22,.05,max(fwidth(vB.x),fwidth(vB.y))); float speck=bn(vB*31.), damp_=bn(vec2(vB.x*1.1,vB.y*.7));
        if(vB.y<${cap.toFixed(2)}){ vec2 p=vB*${cell}+(vec2(bn(vB*4.),bn(vB*4.+7.))-.5)*${kind === 'masonry' ? '.10' : '.5'}; vec3 q=stones(p); float st=smoothstep(.03,.13,q.x), e=.06;
          gB=vec2(stones(p+vec2(e,0.)).x-q.x,stones(p+vec2(0.,e)).x-q.x)*smoothstep(.45,.0,q.x)*6.; gB*=fadeW;
          vec3 stone=diffuseColor.rgb*(.62+.62*q.y)*mix(vec3(1.),${kind === 'basalt' ? 'vec3(1.1,1.,.85)' : 'vec3(1.12,.94,.74)'},q.z*.8)*(.80+.4*speck);
          diffuseColor.rgb=mix(diffuseColor.rgb*.78,mix(${mortar}*(.7+.6*speck),stone,st),fadeW); } else diffuseColor.rgb*=.86+.2*speck;
        diffuseColor.rgb*=mix(.62,1.,smoothstep(-.05,.35,vB.y+damp_*.15))*(.86+.24*damp_);${kind === 'basalt' ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.16,.045),smoothstep(.55,.8,bn(vB*vec2(1.6,2.4)+4.)+max(0.,.12-vB.y)*2.)*.7);' : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal-vT*gB.x-normalize(cross(normal,vT))*gB.y*sign(dot(cross(normal,vT),(viewMatrix*vec4(0.,1.,0.,0.)).xyz)));');
  });
}

/** Cast concrete with seams and rain marks. */
function concrete() {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), 'concrete', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 w=fwidth(vB)+.001; float seam=min(abs(fract(vB.x/3.)-.5)*3.,9.), lift=abs(fract(vB.y/1.2+.02)-.5)*1.2; float rain=bn(vec2(vB.x*2.6,vB.y*.22))*.6+bn(vec2(vB.x*8.,vB.y*.5+5.))*.4, blot=bn(vB*.8)*.6+bn(vB*3.1)*.4;
        diffuseColor.rgb*=(.60+.34*blot+.30*rain)*(.94+.12*bn(vB*26.)); diffuseColor.rgb*=1.-.55*smoothstep(.03+w.x,.012,abs(seam-1.5+1.5)-.0)*step(.6,vB.y); diffuseColor.rgb*=1.-.22*smoothstep(.02+w.y,.004,lift);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.065,.03),smoothstep(2.4,3.6,vB.y+rain*1.2)*.55); }`);
  });
}

/** Single blocks: cast concrete with worn red paint, cut stone, or sandstone. */
function blockShape(w: number, h: number, d: number, taper: number, rough: number, seed: number) {
  const g = new THREE.BoxGeometry(w, h, d, 4, 4, 3), p = g.attributes.position, r = 0.055;
  for (let i = 0; i < p.count; i++) {
    const near = (v: number, size: number, step: number) => { const t = v / size; return Math.abs(Math.abs(t) - step) < 0.01 ? Math.sign(t) * (size / 2 - r) : v; }; // corners stay round, faces stay flat
    let x = near(p.getX(i), w, 0.25), y = near(p.getY(i), h, 0.25), z = near(p.getZ(i), d, 1 / 6); const ix = Math.max(-w / 2 + r, Math.min(w / 2 - r, x)), iy = Math.max(-h / 2 + r, Math.min(h / 2 - r, y)), iz = Math.max(-d / 2 + r, Math.min(d / 2 - r, z)), l = Math.hypot(x - ix, y - iy, z - iz) || 1;
    x = ix + ((x - ix) / l) * r; y = iy + ((y - iy) / l) * r; z = iz + ((z - iz) / l) * r; const k = 1 - taper * (y / h + 0.5);
    x *= k; z *= k; const n = (q: number) => (noise2(x * 5 + q + seed * 3.1, y * 5 + z * 4.3 + q) - 0.5) * rough; p.setXYZ(i, x + n(1), y + n(5) * (y > 0 ? 1 : 0), z + n(9));
  }
  g.computeVertexNormals(); return g.translate(0, h / 2, 0);
}
function blockMaterial(kind: 'red' | 'plain' | 'sand') {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.93 }), 'block' + kind, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying float vId;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position; vId=float(gl_InstanceID);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying float vId;' + NOISE).replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 q=vec2(vB.x+vB.z*1.3+vId*3.7,vB.y); float a=bn(q*4.), b=bn(q*13.+4.), c=bn(q*41.);
        ${kind === 'red' ? `float id=bh(vec2(vId,3.)), lo=mix(.20,.42,bh(vec2(vId,5.))), up=lo+mix(.18,.40,bh(vec2(vId,8.))); float red=smoothstep(lo-.02,lo+.02,vB.y+(a-.5)*.10)*smoothstep(up+.02,up-.02,vB.y+(b-.5)*.10)*step(.16,id)*smoothstep(.22,.32,a*.55+b*.5);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.045,.03)*(.75+.5*b),red*.92); float worn=smoothstep(.70,.80,b*.55+a*.45); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.28,.25),worn*.75);` : kind === 'sand' ? 'diffuseColor.rgb*=.80+.3*bn(vec2(q.x*.6,q.y*9.));' : 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.12,.05),smoothstep(.62,.8,a)*.5);'}
        diffuseColor.rgb*=(.72+.3*a+.22*c)*mix(.5,1.,smoothstep(-.02,.24,vB.y+b*.08)); }`);
  });
}

export function buildGuards(land: Land) {
  const group = new THREE.Group(), track = land.track, T = land.theme, night = !!T.sky.night, p = { x: 0, y: 0, z: 0 }, C = (x: string) => new THREE.Color(x), from = -128, to = track.end - 6;
  const line = (side: number) => { // points and directions beside the road
    const at = (s: number, d: number, y: number) => { track.point(s, side * d, p); return new V(p.x, ground(s) + y, p.z); }, seen = new Map<number, number>();
    const ground = (s: number) => { const k = Math.round(s * 4); let v = seen.get(k); if (v === undefined) seen.set(k, (v = land.heightAt(s, side * GUARD_AT))); return v; };
    const out = (s: number, o: number, up: number) => { const h = track.frame(s).heading; return new V(Math.cos(h) * side * o, up, Math.sin(h) * side * o).normalize(); }; // o: away from the road
    return { at, out, ground };
  };
  /** Pulls an outline (distance from the road, height) along the road. */
  const pull = (g: Sheet, L: ReturnType<typeof line>, s0: number, s1: number, prof: [number, number][], c: THREE.Color[], round = false, flat?: number) => {
    let v = 0; const N = prof.slice(1).map((b, i) => { const a = prof[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    for (let i = 0; i < prof.length - 1; i++) {
      const a = prof[i], b = prof[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n0 = round && i ? [N[i][0] + N[i - 1][0], N[i][1] + N[i - 1][1]] : N[i], n1 = round && i < N.length - 1 ? [N[i][0] + N[i + 1][0], N[i][1] + N[i + 1][1]] : N[i];
      g.quad(L.at(s0, a[0], a[1]), L.at(s1, a[0], a[1]), L.at(s1, b[0], b[1]), L.at(s0, b[0], b[1]), L.out(s0, n0[0], n0[1]), L.out(s0, n1[0], n1[1]), s0, s1, flat ?? a[1], flat ?? b[1], c[i % c.length]); v += l;
    }
  };
  const bar = (g: Sheet, L: ReturnType<typeof line>, s: number, len: number, d: number, wide: number, y0: number, y1: number, c: THREE.Color) => { // upright box
    const P = (a: number, b: number, y: number) => L.at(s + a * len / 2, d + b * wide / 2, y), h = track.frame(s).heading, along = new V(Math.sin(h), 0, -Math.cos(h));
    for (const k of [-1, 1]) { const n = L.out(s, k, 0), e = along.clone().multiplyScalar(k); g.quad(P(-1, k, y0), P(1, k, y0), P(1, k, y1), P(-1, k, y1), n, n, s, s + len, y0, y1, c); g.quad(P(k, -1, y0), P(k, 1, y0), P(k, 1, y1), P(k, -1, y1), e, e, s, s + wide, y0, y1, c); }
    const u = new V(0, 1, 0); g.quad(P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1), u, u, s, s + len, y1, y1, c);
  };
  const chunks = (mat: THREE.Material, step: number, draw: (g: Sheet, s: number) => void) => { for (let a = from; a < to; a += CHUNK) { const g = new Sheet(); for (let s = a; s < Math.min(a + CHUNK, to); s += step) draw(g, s); if (g.pos.length) group.add(g.build(mat)); } };
  const D = GUARD_AT;

  const make = (kind: Guard, side: number) => {
    const L = line(side);
    if (kind === 'rail') { // corrugated steel beam on posts
      const beam: [number, number][] = [[0, .40], [-.012, .415], [-.075, .445], [-.083, .47], [-.075, .495], [-.012, .53], [0, .555], [-.012, .58], [-.075, .615], [-.083, .64], [-.075, .665], [-.012, .695], [0, .71]].map(([a, b]) => [D + a, b]), a = C('#c3c6c8'), post = C('#6f6a62');
      chunks(steel(), 2, (g, s) => { pull(g, L, s, s + 2, beam, [a], true); bar(g, L, s, .11, D + .09, .13, -.5, .64, post); if (s % 4 === 0) bar(g, L, s, .30, D - .035, .022, .42, .69, C('#a9acad')); });
    } else if (kind === 'rubble' || kind === 'basalt' || kind === 'masonry' || kind === 'lowwall') {
      const h = kind === 'rubble' ? .74 : kind === 'basalt' ? .62 : kind === 'lowwall' ? .42 : 1.02, stone = C(kind === 'rubble' ? '#d9c3a2' : kind === 'basalt' ? '#57534d' : kind === 'lowwall' ? '#c9b8a0' : '#8d8478'), cap = C(kind === 'rubble' ? '#e6dac6' : kind === 'basalt' ? '#4a4742' : kind === 'lowwall' ? '#d6c9b4' : '#a39a8c');
      const top = kind === 'basalt' ? 0 : .11, w = kind === 'lowwall' ? .17 : .21, o = kind === 'basalt' ? 0 : .045;
      const prof: [number, number][] = [[D - w, -.7], [D - w, h], [D - w - o, h], [D - w - o, h + top], [D - w - o + .05, h + top + .03], [D + w + o - .05, h + top + .03], [D + w + o, h + top], [D + w + o, h], [D + w, h], [D + w, -2]];
      chunks(stonework(kind === 'lowwall' ? 'masonry' : kind, h, night), 3, (g, s) => { if (kind === 'masonry' && noise2(s * .017, side * 5 + 9) < .34) return; pull(g, L, s, s + 3, prof, [stone, cap, cap, cap, cap, cap, cap, cap, stone]); });
      if (kind === 'basalt') chunks(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55 }), Math.abs(side) * 9, (g, s) => { const y = C('#e0a010'), d = D - .42; for (let k = 0; k < 8; k++) { const a0 = (k * Math.PI) / 4, a1 = a0 + Math.PI / 4, q = (a: number, h2: number, r = .055) => { const v = L.at(s, d, h2), fr = track.frame(s).heading; return v.add(new V(Math.cos(a) * Math.cos(fr) * r + Math.sin(a) * Math.sin(fr) * r, 0, Math.cos(a) * Math.sin(fr) * r - Math.sin(a) * Math.cos(fr) * r)); }; const n = q((a0 + a1) / 2, 0).sub(L.at(s, d, 0)).normalize(), up = new V(0, 1, 0); for (const [y0, y1, c] of [[-.3, .66, y], [.66, .76, C('#f4f0e2')], [.76, .88, y]] as [number, number, THREE.Color][]) g.quad(q(a0, y0), q(a1, y0), q(a1, y1), q(a0, y1), n, n, 0, 0, 0, 0, c); g.quad(q(a0, .88), q(a1, .88), q(a1, .93, .03), q(a0, .93, .03), n, up, 0, 0, 0, 0, y); } });
    } else if (kind === 'retain') { // tall sloping wall with a kerb at its foot
      const c = C('#9a968e'), k = C('#a8a49c'), prof: [number, number][] = [[D - .34, -.4], [D - .34, .22], [D + .02, .24], [D + .02, .5], [D + .62, 3.55], [D + .60, 3.68], [D + .92, 3.70], [D + .95, 2.6]];
      chunks(concrete(), 3, (g, s) => pull(g, L, s, s + 3, prof, [k, k, k, c, k, k, k]));
    } else { // rows of single blocks
      const [w, h, d, taper, rough, every] = { blocks: [.92, .78, .52, .16, .018, 2.75], painted: [1.04, .80, .54, .15, .02, 1.3], stones: [.66, .74, .56, .10, .07, 3.1], sandstone: [1.05, .60, .56, .12, .08, 1.62] }[kind as 'blocks'], mat = blockMaterial(kind === 'stones' ? 'plain' : kind === 'sandstone' ? 'sand' : 'red'), r = rng(side + 40), base = C(kind === 'stones' ? '#c9c2b2' : kind === 'sandstone' ? '#d09a68' : '#e4dfd4');
      const shapes = [1, 2, 3].map((k) => blockShape(w, h, d, taper, rough, k)), sets = new Map<string, THREE.Matrix4[]>(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (let s = from; s < to; s += every) {
        const gap = kind === 'blocks' && noise2(s * .021, side + 3) < .16; if (gap || r() < (kind === 'painted' ? .05 : .025)) continue;
        const f = track.frame(s), at = L.at(s, D + (r() - .5) * .10, -.14 - r() * .05), k = 1 + (r() - .5) * .16; q.setFromEuler(e.set((r() - .5) * .07, -f.heading + Math.PI / 2 + (r() - .5) * .14, Math.atan(f.grade) * .3 + (r() - .5) * .06, 'YZX'));
        const key = Math.floor((s - from) / CHUNK) + ',' + Math.floor(r() * 3); let l = sets.get(key); if (!l) sets.set(key, (l = [])); l.push(new THREE.Matrix4().compose(at, q, new V(k, 1 + (r() - .5) * .14, k)));
      }
      for (const [key, l] of sets) { const m = new THREE.InstancedMesh(shapes[+key.split(',')[1]], mat, l.length), c = new THREE.Color(); l.forEach((x, i) => { m.setMatrixAt(i, x); m.setColorAt(i, c.copy(base).multiplyScalar(.84 + r() * .3)); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); m.userData.reach = 420; group.add(m); }
    }
  };
  if (T.guard.left) make(T.guard.left, -1); if (T.guard.right) make(T.guard.right, 1);
  return group;
}
