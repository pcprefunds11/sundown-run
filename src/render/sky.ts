import * as THREE from 'three';
import type { Theme } from '../core/courses';
import { GLSL_NOISE, GLSL_SUN, LIGHT } from './shared';

/** The band of sky painted in full detail, in degrees above the horizon. */
const LOW = -3, HIGH = 53;
const V = (c: readonly number[]) => ({ value: new THREE.Vector3(...(c as [number, number, number])) });

/**
 * The sky is painted once per map into a panorama. That one image then
 * serves as background, as sea reflections and as soft light on everything.
 */
export class Sky {
  readonly texture: THREE.Texture;
  readonly env: THREE.Texture;
  readonly mesh: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget; private band: THREE.WebGLRenderTarget; private envRt: THREE.WebGLRenderTarget;

  /** `width` is for the part of the sky you look at; the full sphere, for reflections and light, needs less. */
  constructor(renderer: THREE.WebGLRenderer, width: number, theme: Theme) {
    width = Math.round(width / 64) * 64; const size = Math.min(2048, width);
    const rt = (this.rt = new THREE.WebGLRenderTarget(size, size / 2, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping, depthBuffer: false,
    })); renderer.initRenderTarget(rt); // reserves the smaller copies too
    const k = theme.sky, n = (x: number) => ({ value: x });
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { SUN: LIGHT.SUN, top: V(k.top), mid: V(k.mid), low: V(k.low), glow: V(k.glow), cloud: n(k.cloud), heavy: n(k.heavy), night: n(k.night ? 1 : 0), aurora: n(k.aurora ? 1 : 0), span: { value: new THREE.Vector2(-90, 90) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; ${GLSL_SUN} uniform vec3 top, mid, low, glow; uniform float cloud, heavy, night, aurora; uniform vec2 span; ${GLSL_NOISE}
        float billow(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*abs(vnoise(p)*2.-1.); p=mat2(1.7,1.1,-1.1,1.7)*p+5.3; a*=.5; } return s; }
        float soft(vec2 p){ return vnoise(p)*.62+vnoise(p*2.3+4.)*.26+vnoise(p*5.1+8.)*.12; }
        // Broad pattern of cloud and gaps, seen from above.
        float cover(vec2 p){ vec2 w=vec2(vnoise(p*.8+2.),vnoise(p*.8+11.))*.9; return soft(p*.62+w*.5+1.3)*.66+soft(p*1.7+w+7.1)*.34; }
        // Cloud water at height z (0 = flat base, 1 = top) of the layer.
        float dens(vec2 p, float z, float cv, bool fine){
          float d=cv-(.60-cloud*.20)-.20*z*z-.10*smoothstep(.18,.0,z); if(d<-.16) return 0.;
          d+=(.42-billow(p*2.3+z*vec2(1.1,.7)))*.30; if(fine) d-=(billow(p*8.7+z*vec2(2.9,-3.3)))*.115;
          return max(d,0.); }
        void main(){
          float ph=(vUv.x-.5)*6.2831853, th=radians(mix(span.x,span.y,vUv.y));
          vec3 dir=vec3(cos(ph)*cos(th), sin(th), sin(ph)*cos(th));
          float h=max(dir.y,0.), s=max(dot(dir,SUN),0.);
          vec3 c=mix(mid,top,smoothstep(.10,.70,h)); c=mix(low,c,smoothstep(-.03,.27,h));
          c+=glow*(pow(s,7.)*.20+pow(s,32.)*.6);
          if(night>.5){ vec2 q=dir.xz/(h+.4)*95.; vec2 i=floor(q); float r=hash21(i); vec2 o=fract(q)-.5-(vec2(hash21(i+3.),hash21(i+8.))-.5)*.7;
            c+=vec3(.85,.93,1.1)*smoothstep(.982,1.,r)*exp(-dot(o,o)*90.)*smoothstep(.04,.3,h)*(aurora>.5?1.9:.35); }
          if(aurora>.5){ float az=atan(dir.x,-dir.z);
            for(int k=0;k<3;k++){ float fk=float(k); float bend=.30+fk*.17+.13*sin(az*(1.6+fk*.5)+fk*2.1)+.07*sin(az*4.7+fk*5.);
              float up=h-bend; float ray=.45+.55*vnoise(vec2(az*(30.+fk*9.)+vnoise(vec2(az*5.,fk))*6., 2.+fk)); ray*=.35+.65*vnoise(vec2(az*3.1+fk*7.,1.));
              float band=smoothstep(-.018,.012,up)*exp(-max(up,0.)*(5.+fk*2.));
              c+=mix(vec3(.10,.95,.42),vec3(.42,.16,.75),smoothstep(.04,.42,up))*band*ray*(1.25-fk*.3); } }
          // High thin cloud, combed by the wind.
          { vec2 q=dir.xz/(h+.17)*.9+vec2(9.,2.); q=mat2(.8,.6,-.6,.8)*q; float band=fbm(q*vec2(.55,2.6)+fbm(q*1.3)*1.4), rip=vnoise(q*vec2(5.,17.)+fbm(q*3.)*3.);
            float thin=smoothstep(.50,.90,band+.10*rip)*smoothstep(.03,.22,h)*(.22+.30*cloud);
            vec3 tc=night>.5?mix(top,low,.4):mix(low*1.12,glow*2.4+low*.5,pow(s,5.)); c=mix(c,tc,thin); }
          float ground=smoothstep(.012,.085,h);
          if(ground>0.){
            vec2 sunward=SUN.xz/max(SUN.y+.22,.3); float jit=hash21(gl_FragCoord.xy), T=1.; vec3 sum=vec3(0.);
            float fwd=.30+.26*pow(s,3.)+1.5*pow(s,14.)+3.2*pow(s,70.);
            vec3 beam=night>.5?mix(low,vec3(.5),.12)*1.1:mix(glow*2.05+low*.30,glow*3.2,pow(s,4.)), fill=night>.5?mix(top,low,.35)*.9:mix(mix(mid,low,.34)*.72,mix(mid,vec3(dot(mid,vec3(.33))),.42)*.46,heavy*.85);
            const int N=22;
            for(int i=0;i<N;i++){ float z=(float(i)+jit)/float(N); vec2 p=dir.xz/(h+.13)*(1.05+z*.24)+vec2(3.7,1.9); float cv=cover(p), d=dens(p,z,cv,true); if(d<=0.) continue;
              float path=0.; for(int k=1;k<=4;k++){ float g=float(k)*float(k)*.034; vec2 q=p+sunward*g; path+=dens(q,min(z+g*1.5,1.1),cover(q),false)*(float(k)*2.-1.)*.034; }
              float a=1.-exp(-d*30./float(N)*2.2);
              float direct=exp(-path*17.)*.72+exp(-path*4.5)*.28; direct*=1.-exp(-d*26.-.12); direct*=1.-heavy*.18;
              vec3 l=beam*direct*(.55+fwd)+fill*(.42+.66*z);
              sum+=T*a*l; T*=1.-a; if(T<.02) break; }
            sum=sum+c*T; float far=smoothstep(.30,.03,h); sum=mix(sum,mix(sum,low*1.02+glow*.5*pow(s,4.),.55),far*(1.-T));
            c=mix(c,sum,ground*(1.-aurora*.45)); }
          float hz=exp(-h*13.); c=mix(c,low*1.06+glow*.72*pow(s,4.),hz*.75);
          if(dir.y<0.) c=mix(c, low*.27+glow*.22*pow(s,3.), smoothstep(0.,-.12,dir.y));
          gl_FragColor=vec4(c,1.);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    const cam = new THREE.Camera(), scene = new THREE.Scene();
    quad.frustumCulled = false; scene.add(quad);
    // In tiles, so that no single step keeps a phone's graphics chip busy for long.
    const paint = (rt: THREE.WebGLRenderTarget) => { rt.scissorTest = true; const across = 8, down = 4, mips = rt.texture.generateMipmaps;
    for (let i = 0; i < across * down; i++) {
      const w = rt.width / across, h = Math.ceil(rt.height / down); rt.scissor.set((i % across) * w, Math.floor(i / across) * h, w, h);
      rt.texture.generateMipmaps = mips && i === across * down - 1; const keep = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.autoClear = keep;
    }
    rt.scissorTest = false; };
    const band = (this.band = new THREE.WebGLRenderTarget(width, Math.round(width * 0.155), { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping, depthBuffer: false }));
    paint(rt); mat.uniforms.span.value.set(LOW, HIGH); paint(band); renderer.setRenderTarget(null);
    this.texture = rt.texture;
    rt.texture.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    this.envRt = pm.fromEquirectangular(rt.texture); this.env = this.envRt.texture;
    pm.dispose(); mat.dispose(); quad.geometry.dispose();

    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: true,
        uniforms: { map: { value: this.texture }, band: { value: band.texture }, span: { value: new THREE.Vector2(LOW, HIGH) }, SUN: LIGHT.SUN, disc: { value: theme.light.disc ?? 1 }, tint: V(k.night ? [0.8, 0.9, 1.05] : k.glow) },
        vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
        fragmentShader: /* glsl */ `
          uniform sampler2D map, band; uniform vec2 span; uniform float disc; uniform vec3 tint; varying vec3 vDir; ${GLSL_SUN}
          void main(){ vec3 d=normalize(vDir);
            vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5);
            float up=(degrees(asin(clamp(d.y,-1.,1.)))-span.x)/(span.y-span.x);
            vec3 c=up>0.&&up<1.?textureLod(band,vec2(uv.x,up),0.).rgb:textureLod(map,uv,0.).rgb; if(up>.9) c=mix(c,textureLod(map,uv,0.).rgb,smoothstep(.9,1.,up)); float s=max(dot(d,SUN),0.);
            c+=mix(tint,vec3(1.),.45)*disc*(smoothstep(.99955,.9999,s)*26.+(pow(s,900.)*8.+pow(s,170.)*1.3+pow(s,40.)*.12)*disc);
            gl_FragColor=vec4(c,1.); }`,
      }),
    );
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  dispose() { this.rt.dispose(); this.band.dispose(); this.envRt.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
