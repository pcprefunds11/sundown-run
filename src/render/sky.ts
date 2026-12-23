import * as THREE from 'three';
import { GLSL_NOISE, GLSL_SUN } from './shared';

/**
 * The cloudy evening sky is painted once into a panorama. That one image then
 * serves as background, as sea reflections and as soft light on everything.
 */
export class Sky {
  readonly texture: THREE.Texture;
  readonly env: THREE.Texture;
  readonly mesh: THREE.Mesh;

  constructor(renderer: THREE.WebGLRenderer, size: number) {
    const rt = new THREE.WebGLRenderTarget(size, size / 2, {
      type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping, depthBuffer: false,
    });
    const mat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; ${GLSL_SUN} ${GLSL_NOISE}
        float cloud(vec2 p){ float b=fbm(p*.55); float d=fbm(p*1.25+b*1.7); return b*.42+d*.72; }
        void main(){
          float ph=(vUv.x-.5)*6.2831853, th=(vUv.y-.5)*3.14159265;
          vec3 dir=vec3(cos(ph)*cos(th), sin(th), sin(ph)*cos(th));
          float h=max(dir.y,0.), s=max(dot(dir,SUN),0.);
          vec3 zen=vec3(.045,.15,.42), mid=vec3(.20,.42,.74), hor=vec3(.78,.76,.72);
          vec3 c=mix(mid,zen,smoothstep(.12,.75,h)); c=mix(hor,c,smoothstep(-.02,.30,h));
          c+=vec3(1.,.72,.42)*(pow(s,7.)*.26+pow(s,30.)*.6);
          vec2 p=dir.xz/(h+.16)*1.15+vec2(3.7,1.9);
          float d=cloud(p), toSun=cloud(p+normalize(SUN.xz)*.16);
          float cover=smoothstep(.44,.62,d)*smoothstep(.01,.10,h);
          float lit=clamp((d-toSun)*4.2+.42,0.,1.);
          float thick=smoothstep(.52,.80,d);
          vec3 shade=mix(vec3(.36,.43,.54),vec3(.13,.18,.29),thick);
          vec3 light=mix(vec3(1.05,.93,.80),vec3(2.3,1.55,.92),pow(s,3.));
          vec3 cc=mix(shade,light,lit*(1.-thick*.45));
          cc+=vec3(1.5,.98,.52)*pow(s,14.)*(1.-thick*.55);
          c=mix(c,cc,cover*.93);
          float hz=exp(-h*13.); c=mix(c,vec3(.86,.77,.66)+vec3(.9,.55,.25)*pow(s,4.),hz*.75);
          if(dir.y<0.) c=mix(c, vec3(.20,.19,.17)+vec3(.35,.22,.1)*pow(s,3.), smoothstep(0.,-.12,dir.y));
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
    this.env = pm.fromEquirectangular(rt.texture).texture;
    pm.dispose(); mat.dispose(); quad.geometry.dispose();

    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: true,
        uniforms: { map: { value: this.texture } },
        vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
        fragmentShader: /* glsl */ `
          uniform sampler2D map; varying vec3 vDir; ${GLSL_SUN}
          void main(){ vec3 d=normalize(vDir);
            vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5, asin(clamp(d.y,-1.,1.))*.31830989+.5);
            vec3 c=textureLod(map,uv,0.).rgb; float s=max(dot(d,SUN),0.);
            c+=vec3(1.,.86,.62)*(smoothstep(.99955,.9999,s)*26.+pow(s,900.)*5.+pow(s,160.)*.9);
            gl_FragColor=vec4(c,1.); }`,
      }),
    );
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
  }
}
