import * as THREE from 'three';
import { GLSL_HAZE, time } from './shared';

export function makeOcean(sky: THREE.Texture, noise: THREE.Texture, fog: THREE.FogExp2) {
  const geo = new THREE.CircleGeometry(9500, 64); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { sky: { value: sky }, noise: { value: noise }, time, fogCol: { value: fog.color }, density: { value: fog.density } },
    vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `
      uniform sampler2D sky, noise; uniform float time, density; uniform vec3 fogCol; varying vec3 vP;
      ${GLSL_HAZE}
      vec2 slope(vec2 p, float e){ float a=texture2D(noise,p).g; return vec2(texture2D(noise,p+vec2(e,0)).g-a, texture2D(noise,p+vec2(0,e)).g-a); }
      void main(){
        vec3 ray=vP-cameraPosition; float L=length(ray); vec3 V=ray/L;
        vec2 p=vP.xz; float t=time;
        vec2 n=slope(p*.0021+t*vec2(.0012,.0009),.006)*2.0;
        n+=slope(p*.0093+t*vec2(-.003,.0042),.006)*1.7*exp(-L*.00035);
        n+=slope(p*.041+t*vec2(.012,-.009),.006)*1.3*exp(-L*.0016);
        vec3 N=normalize(vec3(-n.x*1.5,1.,-n.y*1.5));
        float fr=.02+.98*pow(1.-max(dot(-V,N),0.),5.); fr=min(fr,.72);
        vec3 R=reflect(V,N); R.y=abs(R.y)+.03; R=normalize(R);
        vec2 uv=vec2(atan(R.z,R.x)*.15915494+.5, asin(R.y)*.31830989+.5);
        vec3 refl=textureLod(sky,uv,3.5).rgb;
        vec3 deep=mix(vec3(.010,.050,.085),vec3(.018,.095,.125),texture2D(noise,p*.0007).b);
        vec3 c=mix(deep,refl*vec3(.80,.92,1.04),fr);
        float s=max(dot(R,SUN),0.);
        c+=vec3(1.,.72,.42)*(pow(s,420.)*9.+pow(s,60.)*.85+pow(s,14.)*.12);
        float foam=smoothstep(.70,.80,texture2D(noise,p*.013+t*.002).r*texture2D(noise,p*.0031).g*1.75)*exp(-L*.0011);
        c=mix(c,vec3(.62,.60,.56),foam*.35);
        gl_FragColor=vec4(applyHaze(c,ray,fogCol,density*.8),1.);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 5;
  return m;
}
