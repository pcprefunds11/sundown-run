import * as THREE from 'three';

/** Tyre smoke and dust. A fixed pool, so nothing is created while riding. */
export class Smoke {
  readonly mesh: THREE.Points;
  private n = 220; private i = 0;
  private pos = new Float32Array(this.n * 3); private data = new Float32Array(this.n * 3); private vel = new Float32Array(this.n * 3); private life = new Float32Array(this.n);
  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('data', new THREE.BufferAttribute(this.data, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { scale: { value: 500 } },
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'attribute vec3 data; uniform float scale; varying float a, k; void main(){ a=data.x; k=data.z; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=data.y*scale/max(-p.z,.2); }',
      fragmentShader: 'varying float a, k; void main(){ vec2 p=gl_PointCoord*2.-1.; float d=1.-dot(p,p); if(d<0.) discard; vec3 c=mix(vec3(.86,.74,.62),vec3(.62,.44,.27),k)*(.75+.35*-p.y); gl_FragColor=vec4(c,a*d*d); }',
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  set viewHeight(px: number) { (this.mesh.material as THREE.ShaderMaterial).uniforms.scale.value = px; }
  puff(p: THREE.Vector3, vx: number, vz: number, dust: number, strength = 1) {
    const i = this.i = (this.i + 1) % this.n, j = i * 3, r = () => Math.random() - 0.5;
    this.pos[j] = p.x + r() * 0.2; this.pos[j + 1] = p.y + 0.04; this.pos[j + 2] = p.z + r() * 0.2;
    this.vel[j] = vx + r() * 1.4; this.vel[j + 1] = 0.35 + Math.random() * 0.6; this.vel[j + 2] = vz + r() * 1.4;
    this.life[i] = 1; this.data[j + 1] = 0.12; this.data[j] = 0.3 * strength; this.data[j + 2] = dust;
  }
  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      const j = i * 3; if (this.life[i] <= 0) { this.data[j] = 0; continue; }
      this.life[i] -= dt * 1.15; for (let k = 0; k < 3; k++) { this.pos[j + k] += this.vel[j + k] * dt; this.vel[j + k] *= 1 - 1.6 * dt; }
      this.data[j + 1] += dt * 1.25; this.data[j] = Math.max(0, this.data[j] - dt * 0.27);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true; this.mesh.geometry.attributes.data.needsUpdate = true;
  }
}
