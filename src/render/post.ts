import * as THREE from 'three';
import { SUN } from './shared';

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export interface PostOptions { samples: number; blurSteps: number; rays: boolean; /** soft shading where things meet: samples per pixel, 0 = off */ contact: number }

/** Final image: motion blur, bloom, sun rays, colour. Riders stay sharp (alpha 0). */
export class Post {
  private scene: THREE.WebGLRenderTarget;
  private levels: THREE.WebGLRenderTarget[] = [];
  private rays: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget; private shade: THREE.ShaderMaterial;
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private world = new THREE.Scene();
  private cam = new THREE.Camera();
  private bright: THREE.ShaderMaterial; private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private ray: THREE.ShaderMaterial; private final: THREE.ShaderMaterial;
  private prevVP = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private fresh = true;

  constructor(private r: THREE.WebGLRenderer, private opt: PostOptions) {
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: opt.samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    const half = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    for (let i = 0; i < 5; i++) this.levels.push(half());
    this.rays = half(); this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
    this.bright = mat(`varying vec2 vUv; uniform sampler2D map, depth; uniform vec2 px;
      void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2,i/2)*2.-1.; vec3 s=min(texture2D(map,vUv+o*px).rgb,vec3(14.)); c+=s; } c*=.25;
        float l=max(c.r,max(c.g,c.b)); float sky=step(.99999,texture2D(depth,vUv).r);
        gl_FragColor=vec4(c*smoothstep(.95,2.4,l), sky*smoothstep(1.3,4.5,l)); }`, { map: { value: null }, depth: { value: null }, px: { value: new THREE.Vector2() } });
    this.down = mat(`varying vec2 vUv; uniform sampler2D map; uniform vec2 px;
      void main(){ vec3 c=texture2D(map,vUv).rgb*4.; c+=texture2D(map,vUv+px).rgb+texture2D(map,vUv-px).rgb+texture2D(map,vUv+vec2(px.x,-px.y)).rgb+texture2D(map,vUv+vec2(-px.x,px.y)).rgb; gl_FragColor=vec4(c/8.,1.); }`,
      { map: { value: null }, px: { value: new THREE.Vector2() } });
    this.up = mat(`varying vec2 vUv; uniform sampler2D map; uniform vec2 px;
      void main(){ vec3 c=vec3(0.); c+=texture2D(map,vUv+vec2(px.x*2.,0)).rgb+texture2D(map,vUv-vec2(px.x*2.,0)).rgb+texture2D(map,vUv+vec2(0,px.y*2.)).rgb+texture2D(map,vUv-vec2(0,px.y*2.)).rgb;
        c+=2.*(texture2D(map,vUv+px).rgb+texture2D(map,vUv-px).rgb+texture2D(map,vUv+vec2(px.x,-px.y)).rgb+texture2D(map,vUv+vec2(-px.x,px.y)).rgb); gl_FragColor=vec4(c/12.*.85,1.); }`,
      { map: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.ray = mat(`varying vec2 vUv; uniform sampler2D map; uniform vec2 sun; uniform float amount;
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      void main(){ vec2 d=(sun-vUv)*.72/20.; vec2 p=vUv+d*ign(gl_FragCoord.xy); float s=0.,w=1.; for(int i=0;i<20;i++){ s+=texture2D(map,p).a*w; w*=.95; p+=d; }
        gl_FragColor=vec4(vec3(s/20.*amount),1.); }`, { map: { value: null }, sun: { value: new THREE.Vector2() }, amount: { value: 0 } });
    this.shade = mat(`varying vec2 vUv; uniform sampler2D depth; uniform mat4 unproj; uniform vec2 px, focal;
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      // Always read the middle of a pixel, or rounding draws faint lines.
      vec3 at(vec2 u){ u=(floor(u/px)+.5)*px; vec4 p=unproj*vec4(vec3(u,textureLod(depth,u,0.).r)*2.-1.,1.); return p.xyz/p.w; }
      void main(){ vec2 vUv=vUv+px*.25; vec3 p=at(vUv); float z=-p.z; if(z>90.){ gl_FragColor=vec4(1.); return; }
        vec3 r=at(vUv+vec2(px.x,0.))-p, l=p-at(vUv-vec2(px.x,0.)), u=at(vUv+vec2(0.,px.y))-p, d=p-at(vUv-vec2(0.,px.y));
        vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
        // Reach grows with distance: feet and wheels up close, bushes and houses further off.
        float reach=.34+z*.05, o=0., spin=ign(gl_FragCoord.xy)*6.2831853; vec2 size=min(reach/z*focal,vec2(.16));
        for(int i=0;i<TAPS;i++){ float f=(float(i)+.5)/float(TAPS), a=spin+float(i)*2.3999632; vec3 v=at(vUv+vec2(cos(a),sin(a))*sqrt(f)*size)-p; float q=dot(v,v);
          o+=max(dot(v,n)-.012*z*.35-.012,0.)/(q+.02*reach)*smoothstep(reach*reach*2.2,reach*reach*.3,q); }
        gl_FragColor=vec4(vec3(clamp(1.-o*reach*1.55/float(TAPS),0.,1.)),1.); }`.replace(/TAPS/g, String(Math.max(1, opt.contact))), { depth: { value: null }, unproj: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, focal: { value: new THREE.Vector2() } });
    this.final = mat(`varying vec2 vUv; uniform sampler2D map, depth, bloom, rays, ao; uniform vec2 aoPx; uniform float contact; uniform mat4 inv, prev; uniform float shutter, time, fade, aspect, exposure, rush; uniform vec3 rayC, me;
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      void main(){
        vec4 here=texture2D(map,vUv); float z=texture2D(depth,vUv).r;
        vec4 w=inv*vec4(vec3(vUv,z)*2.-1.,1.); w/=w.w; vec4 q=prev*vec4(w.xyz,1.);
        vec2 vel=(vUv-(q.xy/q.w*.5+.5))*shutter*mix(.3,1.,smoothstep(1.2,5.,distance(w.xyz,me))); vel+=(vUv-vec2(.5,.52))*rush*smoothstep(.12,.75,length((vUv-vec2(.5,.52))*vec2(min(aspect,1.5),1.))); float l=length(vel*vec2(aspect,1.)); vel*=min(1.,.066/max(l,1e-5));
        vec3 sum=vec3(0.); float n=0.; float j=ign(gl_FragCoord.xy)-.5;
        for(int i=0;i<STEPS;i++){ float t=(float(i)+.5+j)/float(STEPS)-.5; vec4 s=texture2D(map,vUv+vel*t); float k=s.a+.001; sum+=min(s.rgb,vec3(24.))*k; n+=k; }
        vec3 c=mix(here.rgb, sum/n, here.a);
        if(contact>0.){ float a=0., n2=0.; for(int i=0;i<4;i++){ vec2 o=(vec2(i%2,i/2)*2.-1.)*aoPx; float dz=abs(texture2D(depth,vUv+o).r-z), k=exp(-dz*9000.*(1.-z+.0004)/(1.-z+.02))+.02; a+=texture2D(ao,vUv+o).r*k; n2+=k; }
          // Sunlit faces keep most of their light: the shade belongs to the sky light.
          a/=n2; float lum=dot(c,vec3(.3,.6,.1)); a=mix(a,1.,smoothstep(.35,2.2,lum)*.6); c*=mix(1.,a,contact); }
        c+=texture2D(bloom,vUv).rgb*.13+texture2D(rays,vUv).rgb*rayC;
        vec2 v=(vUv-.5)*vec2(min(aspect,1.4),1.); c*=1.-dot(v,v)*.62;
        c=aces(c*1.02*exposure); c=mix(c,c*c*(3.-2.*c),.22);
        float g=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(g),c,1.13);
        c=mix(c*vec3(.95,.99,1.07), c*vec3(1.035,1.,.95), smoothstep(.05,.6,g));
        c=mix(c*12.92, 1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055, step(.0031308,c));
        c+=(ign(gl_FragCoord.xy+fract(time)*61.)-.5)*.022;
        gl_FragColor=vec4(c*fade,1.);
      }`.replace(/STEPS/g, String(opt.blurSteps)), {
      map: { value: null }, depth: { value: null }, bloom: { value: null }, rays: { value: null }, ao: { value: null }, aoPx: { value: new THREE.Vector2() }, contact: { value: 0 }, inv: { value: new THREE.Matrix4() }, prev: { value: this.prevVP },
      shutter: { value: 0 }, time: { value: 0 }, fade: { value: 1 }, aspect: { value: 1 }, exposure: { value: 1 }, rush: { value: 0 }, me: { value: this.me }, rayC: { value: new THREE.Vector3(1, 0.74, 0.46) },
    });
    this.quad.frustumCulled = false; this.world.add(this.quad);
  }

  /** Brightness and sun colour of the current map. */
  setLook(exposure: number, glow: readonly number[], rays: number) { const u = this.final.uniforms; u.exposure.value = exposure; u.rayC.value.set(glow[0], glow[1], glow[2]); this.rayK = rays; }
  /** Speed rush at the edges while nitro burns, 0 to 1. */
  rush = 0; private rayK = 1;
  /** Where the rider is: road and shadow stay crisp around them. */
  readonly me = new THREE.Vector3();

  resize(w: number, h: number) {
    this.scene.setSize(w, h);
    let a = Math.ceil(w / 4), b = Math.ceil(h / 4); this.rays.setSize(a, b); this.ao.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    for (const l of this.levels) { l.setSize(a, b); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
    this.fresh = true;
  }
  /** Contact shading can be dropped while running when a device falls behind. */
  contact = true;
  /** Skip blur for one frame after a camera cut. */
  cut() { this.fresh = true; }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.world, this.cam); }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number, time: number, fade: number) {
    const r = this.r;
    r.setRenderTarget(this.scene); r.render(scene, camera);
    r.autoClear = false;
    const src = this.scene.texture, depth = this.scene.depthTexture;
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.fresh) { this.prevVP.copy(this.vp); this.fresh = false; }

    this.bright.uniforms.map.value = src; this.bright.uniforms.depth.value = depth; this.bright.uniforms.px.value.set(1 / this.scene.width, 1 / this.scene.height);
    this.pass(this.bright, this.levels[0]);
    const sun = new THREE.Vector3().copy(SUN).multiplyScalar(1000).add(camera.position).project(camera);
    const facing = SUN.dot(camera.getWorldDirection(new THREE.Vector3()));
    this.ray.uniforms.map.value = this.levels[0].texture; this.ray.uniforms.sun.value.set(sun.x * 0.5 + 0.5, sun.y * 0.5 + 0.5);
    this.ray.uniforms.amount.value = this.opt.rays && facing > 0.2 ? Math.min(1, (facing - 0.2) * 1.6) * 0.42 * this.rayK : 0;
    this.pass(this.ray, this.rays);
    for (let i = 1; i < this.levels.length; i++) { const f = this.levels[i - 1]; this.down.uniforms.map.value = f.texture; this.down.uniforms.px.value.set(1 / f.width, 1 / f.height); this.pass(this.down, this.levels[i]); }
    for (let i = this.levels.length - 1; i > 0; i--) { const f = this.levels[i]; this.up.uniforms.map.value = f.texture; this.up.uniforms.px.value.set(0.7 / f.width, 0.7 / f.height); this.pass(this.up, this.levels[i - 1]); }

    const u = this.final.uniforms, soft = this.contact && this.opt.contact > 0; u.contact.value = soft ? 0.85 : 0;
    if (soft) {
      const a = this.shade.uniforms, P = camera.projectionMatrix.elements; a.depth.value = depth; a.unproj.value.copy(camera.projectionMatrixInverse); a.px.value.set(1 / this.scene.width, 1 / this.scene.height); a.focal.value.set(P[0] / 2, P[5] / 2);
      this.pass(this.shade, this.ao); u.ao.value = this.ao.texture; u.aoPx.value.set(0.75 / this.ao.width, 0.75 / this.ao.height);
    }
    u.map.value = src; u.depth.value = depth; u.bloom.value = this.levels[0].texture; u.rays.value = this.rays.texture;
    u.inv.value.copy(this.vp).invert(); u.shutter.value = dt > 0 ? Math.min(1.2, 0.0115 / dt) : 0; u.time.value = time; u.fade.value = fade; u.rush.value = this.rush * 0.07; u.aspect.value = this.scene.width / this.scene.height;
    this.pass(this.final, null);
    r.autoClear = true;
    this.prevVP.copy(this.vp);
  }
}
