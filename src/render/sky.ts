import * as THREE from 'three';
import type { Theme } from '../core/courses';
import { GLSL_NOISE, GLSL_SUN, LIGHT } from './shared';

const V = (c: readonly number[]) => ({ value: new THREE.Vector3(...(c as [number, number, number])) });

/**
 * The sky is painted once per map into a panorama. That one image then
 * serves as background, as sea reflections and as soft light on everything.
 */
export class Sky {
  readonly texture: THREE.Texture;
  readonly env: THREE.Texture;
  readonly mesh: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget; private envRt: THREE.WebGLRenderTarget;

  constructor(renderer: THREE.WebGLRenderer, size: number, theme: Theme) {
    const rt = (this.rt = new THREE.WebGLRenderTarget(size, size / 2, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping, depthBuffer: false,
    }));
    const k = theme.sky, n = (x: number) => ({ value: x });
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { SUN: LIGHT.SUN, top: V(k.top), mid: V(k.mid), low: V(k.low), glow: V(k.glow), cloud: n(k.cloud), heavy: n(k.heavy), night: n(k.night ? 1 : 0), aurora: n(k.aurora ? 1 : 0) },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; ${GLSL_SUN} uniform vec3 top, mid, low, glow; uniform float cloud, heavy, night, aurora; ${GLSL_NOISE}
        float billow(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*abs(vnoise(p)*2.-1.); p=mat2(1.7,1.1,-1.1,1.7)*p+5.3; a*=.5; } return s; }
        // Cloud thickness above a point on the cloud layer.
        float dens(vec2 p){ float big=vnoise(p*.42+1.3)*.6+vnoise(p*.95+7.1)*.4; vec2 w=vec2(vnoise(p*1.7),vnoise(p*1.7+9.))*.55;
          float puff=1.-billow(p*1.05+w), wisp=fbm(p*vec2(.7,1.9)+w*2.);
          return big*.86+puff*.46+wisp*.24-1.17+cloud*.62; }
        void main(){
          float ph=(vUv.x-.5)*6.2831853, th=(vUv.y-.5)*3.14159265;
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
          vec2 p=dir.xz/(h+.13)*1.05+vec2(3.7,1.9), toward=normalize(SUN.xz+1e-4)*.085;
          float d=dens(p), cover=smoothstep(.0,.15,d)*smoothstep(.0,.085,h);
          float path=0.; for(int i=1;i<=4;i++) path+=max(dens(p+toward*float(i)),0.);
          float lit=exp(-path*2.7), thick=clamp(d*1.75,0.,1.);
          vec3 shade=mix(mix(mid,low,.45)*.78, mix(mid,vec3(dot(mid,vec3(.33))),.45)*.42, clamp(thick*.7+heavy*.45,0.,1.));
          vec3 sunlit=mix(low*1.28+glow*.10, glow*2.5+low*.4, pow(s,3.));
          if(night>.5){ shade=mix(top,low,.35)*.9; sunlit=mix(low,vec3(.5),.12)*.9; }
          vec3 cc=mix(shade,sunlit,lit*(1.-thick*(.25+heavy*.4)));
          cc+=glow*(night>.5?.15:1.6)*pow(s,12.)*(1.-thick*.6);
          c=mix(c,cc,cover*(.95-aurora*.45));
          float hz=exp(-h*13.); c=mix(c,low*1.06+glow*.72*pow(s,4.),hz*.75);
          if(dir.y<0.) c=mix(c, low*.27+glow*.22*pow(s,3.), smoothstep(0.,-.12,dir.y));
          gl_FragColor=vec4(c,1.);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    const cam = new THREE.Camera(), scene = new THREE.Scene();
    quad.frustumCulled = false; scene.add(quad);
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
    this.texture = rt.texture;
    rt.texture.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer);
    this.envRt = pm.fromEquirectangular(rt.texture); this.env = this.envRt.texture;
    pm.dispose(); mat.dispose(); quad.geometry.dispose();

    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: true,
        uniforms: { map: { value: this.texture }, SUN: LIGHT.SUN, disc: { value: theme.light.disc ?? 1 }, tint: V(k.night ? [0.8, 0.9, 1.05] : k.glow) },
        vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
        fragmentShader: /* glsl */ `
          uniform sampler2D map; uniform float disc; uniform vec3 tint; varying vec3 vDir; ${GLSL_SUN}
          void main(){ vec3 d=normalize(vDir);
            vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5);
            vec3 c=textureLod(map,uv,0.).rgb; float s=max(dot(d,SUN),0.);
            c+=mix(tint,vec3(1.),.45)*disc*(smoothstep(.99955,.9999,s)*26.+(pow(s,900.)*5.+pow(s,160.)*.9)*disc);
            gl_FragColor=vec4(c,1.); }`,
      }),
    );
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
  dispose() { this.rt.dispose(); this.envRt.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
