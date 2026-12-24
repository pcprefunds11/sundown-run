import * as THREE from 'three';
import { GLSL_HAZE, LIGHT, time } from './shared';

/** Evening sea: rolling swell and wind ripples that travel at the speed real waves do, darker looking down, sky-bright far out. */
export function makeOcean(sky: THREE.Texture, noise: THREE.Texture, fog: THREE.FogExp2, light: number) {
  const geo = new THREE.CircleGeometry(9500, 64); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...LIGHT, sky: { value: sky }, noise: { value: noise }, time, fogCol: { value: fog.color }, density: { value: fog.density }, light: { value: light } },
    vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: /* glsl */ `
      uniform sampler2D sky, noise; uniform float time, density, light; uniform vec3 fogCol; varying vec3 vP;
      ${GLSL_HAZE}
      vec2 slope(vec2 p, float e){ float a=texture2D(noise,p).g; return vec2(texture2D(noise,p+vec2(e,0)).g-a, texture2D(noise,p+vec2(0,e)).g-a); }
      // One train of waves: length in metres, direction, steepness. Trains too fine to see from here fade out.
      void train(vec2 p, float t, float foot, float len, vec2 d, float steep, float bend, inout vec2 n, inout float crest){
        float k=6.2832/len, a=dot(d,p)*k-sqrt(9.81*k)*t+bend, f=exp(-pow(foot/(len*.30),2.)), c=cos(a);
        n+=d*steep*f*(c+.35*cos(2.*a)); crest+=f*sin(a);
      }
      void main(){
        vec3 ray=vP-cameraPosition; float L=length(ray); vec3 V=ray/L;
        vec2 p=vP.xz; float t=time;
        vec2 n=slope(vec2(p.x*.0011,p.y*.0026)+t*vec2(.0024,.0046),.006)*.8;
        n+=slope(vec2(p.x*.0062,p.y*.0135)+t*vec2(-.011,.026),.006)*.95*exp(-L*.00042);
        n+=slope(vec2(p.x*.027,p.y*.048)+t*vec2(.040,-.052),.006)*.85*exp(-L*.0021);
        float foot=L*L/max(20.,cameraPosition.y)*.0011, crest=0.; vec4 b=texture2D(noise,p*.0016+t*.0011); float b1=b.r*9., b2=b.g*7.+b.b*4.;
        train(p,t,foot,190.,vec2(.34,.94),.048,b1*.6,n,crest); train(p,t,foot,104.,vec2(-.22,.975),.056,b2*.8,n,crest);
        train(p,t,foot,58.,vec2(.62,.785),.066,b1,n,crest); train(p,t,foot,31.,vec2(-.05,.999),.070,b2,n,crest);
        train(p,t,foot,15.,vec2(.45,.893),.055,b1+b2,n,crest); train(p,t,foot,7.,vec2(-.5,.866),.05,b2*2.,n,crest);
        vec3 N=normalize(vec3(-n.x*1.25,1.,-n.y*1.25));
        float fr=.02+.98*pow(1.-max(dot(-V,N),0.),5.); fr=min(fr,.50);
        vec3 R=reflect(V,N); R.y=abs(R.y)+.05; R=normalize(R);
        vec2 uv=vec2(atan(R.z,R.x)*.15915494+.5, asin(R.y)*.31830989+.5);
        vec3 refl=textureLod(sky,uv,4.).rgb;
        float drift=texture2D(noise,p*.00055).b, streak=texture2D(noise,vec2(p.x*.0007,p.y*.0042)).g;
        vec3 deep=mix(vec3(.004,.050,.125),vec3(.010,.105,.185),drift*.6+streak*.4)*light;
        vec3 c=mix(deep,refl*vec3(.52,.80,1.10),fr);
        float s=max(dot(R,SUN),0.);
        c+=GLOW*(pow(s,420.)*8.+pow(s,60.)*.8+pow(s,14.)*.12);
        float foam=smoothstep(.72,.82,texture2D(noise,p*.013+t*.002).r*texture2D(noise,p*.0031).g*1.75)*exp(-L*.0016);
        c*=1.+crest*.10;
        float cap=smoothstep(1.7,3.1,crest+texture2D(noise,p*.021-t*.006).g*2.2-.4)*exp(-L*.0011);
        c=mix(c,vec3(.60,.60,.58)*light,max(foam*.22,cap*.42));
        gl_FragColor=vec4(applyHaze(c,ray,fogCol,density*.8),1.);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 5;
  return m;
}
