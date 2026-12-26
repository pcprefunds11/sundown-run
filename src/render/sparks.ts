import * as THREE from 'three';

const N = 520, GRAVITY = 9.8;
/** Hot grit torn from the slide pucks: thrown forward, slower than the rider, bouncing on the road and going out. A fixed pool, drawn in one go. */
export class Sparks {
  readonly mesh: THREE.Mesh;
  private pos = new Float32Array(N * 4); private vel = new Float32Array(N * 4); private up = new Float32Array(N * 3); private base = new Float32Array(N); private fade = new Float32Array(N); private i = 0; private alive = 0; private u;
  constructor() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = N;
    for (const [n, a] of [['spot', this.pos], ['way', this.vel]] as const) { const b = new THREE.InstancedBufferAttribute(a, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }
    // spot.w = how hot (0 = out), way.w = thickness. A spark is a streak from where it is to where it was a moment ago, as the moving camera sees it.
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, // alpha 0 = sharp: the motion blur of the road would smear a spark into a flake
      uniforms: { eye: { value: new THREE.Vector3() }, px: { value: 1000 } },
      vertexShader: `attribute vec4 spot, way; uniform vec3 eye; uniform float px; varying float vHot, vX, vY;
        void main(){ vHot=spot.w; vX=position.x; vY=position.y;
          vec4 a=modelViewMatrix*vec4(spot.xyz,1.), b=modelViewMatrix*vec4(spot.xyz-(way.xyz-eye*.72)*.021,1.);
          if(spot.w<=0.||a.z>-.12||b.z>-.12){ gl_Position=vec4(2.,2.,2.,1.); return; }
          vec4 p=mix(a,b,position.x); vec2 d=a.xy/-a.z-b.xy/-b.z; d=length(d)>1e-5?normalize(d):vec2(1.,0.);
          p.xy+=vec2(-d.y,d.x)*position.y*max(way.w,-p.z*1.5/px)*(1.-.75*position.x); gl_Position=projectionMatrix*p; }`,
      fragmentShader: 'varying float vHot, vX, vY; void main(){ float core=1.-vY*vY, a=core*(1.-vX)*min(1.,vHot*3.), hot=smoothstep(.3,1.,vHot)*core*(1.-vX); gl_FragColor=vec4(mix(vec3(2.6,.5,.05),vec3(5.2,2.5,.55),hot)*a,smoothstep(.02,.25,a)); }' });
    this.u = m.uniforms; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 21; this.mesh.visible = false;
  }
  set viewHeight(px: number) { this.u.px.value = px; }
  /** `at` on the road, `up` straight out of it, `way` along it in the direction of travel. */
  spray(at: THREE.Vector3, up: THREE.Vector3, way: THREE.Vector3, v: number, count: number) {
    const sx = way.y * up.z - way.z * up.y, sy = way.z * up.x - way.x * up.z, sz = way.x * up.y - way.y * up.x, R = Math.random, k = Math.min(1, v / 26);
    for (let c = 0; c < count; c++) {
      const i = this.i = (this.i + 1) % N, j = i * 4, a = v * (0.42 + 0.56 * Math.sqrt(R())), b = (0.3 + 3.4 * R() ** 2.4) * (0.4 + 0.6 * k), s = (R() + R() - 1) * 2.6 * (0.4 + 0.6 * k), back = R() * 0.016 * v;
      this.pos[j] = at.x - way.x * back + sx * (R() - 0.5) * 0.05; this.pos[j + 1] = at.y - way.y * back + up.y * 0.006; this.pos[j + 2] = at.z - way.z * back + sz * (R() - 0.5) * 0.05; this.pos[j + 3] = 0.7 + 0.3 * R();
      this.vel[j] = way.x * a + up.x * b + sx * s; this.vel[j + 1] = way.y * a + up.y * b + sy * s; this.vel[j + 2] = way.z * a + up.z * b + sz * s; this.vel[j + 3] = 0.001 + 0.0015 * R() ** 3;
      this.up[i * 3] = up.x; this.up[i * 3 + 1] = up.y; this.up[i * 3 + 2] = up.z; this.base[i] = at.x * up.x + at.y * up.y + at.z * up.z; this.fade[i] = 1 / (0.14 + 0.5 * R() ** 1.7);
    }
    this.mesh.visible = true;
  }
  /** `eye` is the speed of the camera. */
  update(dt: number, eye: THREE.Vector3) {
    if (!this.mesh.visible) return; this.u.eye.value.copy(eye); this.alive = 0; const p = this.pos, w = this.vel, drag = Math.exp(-1.5 * dt);
    for (let i = 0; i < N; i++) {
      const j = i * 4, k = i * 3; if (p[j + 3] <= 0) continue; p[j + 3] -= dt * this.fade[i]; if (p[j + 3] <= 0) { p[j + 3] = 0; continue; } this.alive++;
      w[j + 1] -= GRAVITY * dt; for (let q = 0; q < 3; q++) { w[j + q] *= drag; p[j + q] += w[j + q] * dt; }
      const x = this.up[k], y = this.up[k + 1], z = this.up[k + 2], low = p[j] * x + p[j + 1] * y + p[j + 2] * z - this.base[i] - 0.004;
      if (low < 0) { const fall = w[j] * x + w[j + 1] * y + w[j + 2] * z, kick = (fall < 0 ? -1.42 * fall : 0); p[j] -= low * x; p[j + 1] -= low * y; p[j + 2] -= low * z; w[j] = (w[j] + kick * x) * 0.86; w[j + 1] = (w[j + 1] + kick * y) * 0.86; w[j + 2] = (w[j + 2] + kick * z) * 0.86; }
    }
    this.mesh.visible = this.alive > 0; const a = this.mesh.geometry.attributes; a.spot.needsUpdate = a.way.needsUpdate = true;
  }
}
