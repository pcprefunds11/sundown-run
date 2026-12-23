import * as THREE from 'three';
import type { Theme } from '../core/courses';
import { LIGHT, time } from './shared';

const KIND = {
  rain: { n: 2600, size: [0.0075, 0.62], fall: 15, drift: [1.2, 0.6], colour: '#dfe8ff', alpha: 0.5, swing: 0 },
  snow: { n: 2200, size: [0.028, 0.028], fall: 1.7, drift: [1.6, 0.5], colour: '#e8f0fa', alpha: 0.85, swing: 0.5 },
  leaves: { n: 260, size: [0.075, 0.095], fall: 1.1, drift: [1.4, 0.8], colour: '#d8701e', alpha: 1, swing: 1.1 },
  petals: { n: 380, size: [0.04, 0.05], fall: 0.8, drift: [1, 0.6], colour: '#f4c4d0', alpha: 1, swing: 0.9 },
} as const;

/** Rain, snow or falling leaves in a box that travels with the camera. All motion happens on the graphics card. */
export function makeWeather(kind: NonNullable<Theme['weather']>, amount: number) {
  const k = KIND[kind], n = Math.round(k.n * amount), g = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(1, 1), at = new Float32Array(n * 4);
  for (let i = 0; i < n * 4; i++) at[i] = Math.random();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.instanceCount = n;
  const leafy = kind === 'leaves' || kind === 'petals';
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: kind === 'rain' ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { time, eye: { value: new THREE.Vector3() }, tint: { value: new THREE.Color(k.colour) }, AMB: LIGHT.AMB },
    vertexShader: /* glsl */ `attribute vec4 at; uniform float time; uniform vec3 eye; varying vec2 vU; varying float vA, vT;
      void main(){ vec3 box=vec3(34.,15.,34.); vec3 p=at.xyz*box+vec3(${k.drift[0].toFixed(2)},-${k.fall.toFixed(2)},${k.drift[1].toFixed(2)})*time*(.8+.4*at.w);
        p.x+=sin(time*1.3+at.w*40.)*${k.swing.toFixed(2)}; p=mod(p-eye,box)-box*.5; vec3 c=p; float d=length(c);
        vec3 w=eye+p; vec4 v=viewMatrix*vec4(w,1.); vec2 q=position.xy*vec2(${k.size[0]},${k.size[1]})*(.7+.6*at.w);
        ${leafy ? 'float a=time*(2.+at.w*3.)+at.x*30.; q=mat2(cos(a),-sin(a),sin(a),cos(a))*(q*vec2(cos(a*1.3),1.));' : ''}
        v.xy+=q; vU=uv; vT=at.y; vA=smoothstep(.6,1.8,-v.z)*smoothstep(17.,11.,d); gl_Position=projectionMatrix*v; }`,
    fragmentShader: /* glsl */ `uniform vec3 tint, AMB; varying vec2 vU; varying float vA, vT;
      void main(){ vec2 p=clamp(vU*2.-1.,-1.,1.); float s=${kind === 'rain' ? '(1.-p.x*p.x)*smoothstep(1.,.2,abs(p.y))' : kind === 'snow' ? 'smoothstep(1.,.2,length(p))' : 'step(p.x*p.x+abs(p.y)*p.y*p.y,.62)'};
        vec3 c=${leafy ? 'mix(tint,tint*vec3(.75,1.25,.6),vT)*(AMB*1.6+.25)' : 'tint*(AMB*1.5+.16)'}; gl_FragColor=vec4(c,s*vA*${k.alpha.toFixed(2)}); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 21;
  return { mesh, follow: (p: THREE.Vector3) => m.uniforms.eye.value.copy(p), dispose: () => { g.dispose(); m.dispose(); } };
}
