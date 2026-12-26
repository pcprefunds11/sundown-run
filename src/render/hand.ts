import * as THREE from 'three';
import { clamp01 } from '../core/math';

/** The left glove in its own axes, seen from the wrist in the model's rest position: along the fingers, out of the palm, across. The right one is its mirror. */
const FINGERS = [0.125, -0.6813, -0.7213], PALM = [0.8051, -0.3551, 0.475];
/** Points that stand for the outline of the glove, in those axes, metres. */
export const GLOVE = [[0.165, -0.02, 0.031], [0.155, -0.043, -0.002], [0.116, -0.007, 0.07], [0.126, -0.002, -0.062], [0.123, -0.064, -0.014], [0.121, -0.055, 0.056], [0.046, -0.014, -0.049], [0.042, -0.017, 0.053], [0.009, 0.023, -0.022], [-0.005, 0.02, 0.028], [0.001, -0.026, -0.021]];
/** The slide puck: a hard disc on the palm that the hand rests on. */
export const PUCK = { along: 0.082, across: 0.012, back: -0.004, face: 0.018, radius: 0.037 };
/** The wrist is a little higher than the fingers, so that only the puck touches. */
const DIP = 0.14;

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), flat = new THREE.Quaternion(), v = new THREE.Vector3();

export class Hand {
  private bind = new THREE.Matrix4(); private back = new THREE.Matrix4(); readonly puck = new THREE.Vector3(); readonly out: THREE.Vector3; private outline: THREE.Vector3[];
  constructor(right: boolean) {
    const side = right ? -1 : 1, f = new THREE.Vector3(...FINGERS).normalize(), p = new THREE.Vector3(...PALM); f.x *= side; p.x *= side; p.addScaledVector(f, -p.dot(f)).normalize();
    this.bind.makeBasis(f, p, new THREE.Vector3().crossVectors(f, p)); this.back.copy(this.bind).transpose(); this.out = p;
    const at = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c * side).applyMatrix4(this.bind); // the mirror turns the third axis round
    this.puck.copy(at(PUCK.along, PUCK.face, PUCK.across)); this.outline = GLOVE.map((q) => at(q[0], q[1], q[2]));
  }
  /** Lowest point of the glove below the wrist, for a hand turned by `q`. The outline is a few points only, so it gets some thickness. */
  low(q: THREE.Quaternion, up: THREE.Vector3) { let l = v.copy(this.puck).applyQuaternion(q).dot(up); for (const p of this.outline) l = Math.min(l, v.copy(p).applyQuaternion(q).dot(up) - 0.007); return l; }
  /** Palm down on the road, fingers pointing along `to`. */
  rest(out: THREE.Quaternion, up: THREE.Vector3, to: THREE.Vector3) {
    X.copy(to).addScaledVector(up, -to.dot(up)); if (X.lengthSq() < 1e-6) X.set(1, 0, 0).addScaledVector(up, -up.x); X.normalize();
    Y.copy(up).multiplyScalar(-Math.cos(DIP)).addScaledVector(X, -Math.sin(DIP)); X.multiplyScalar(Math.cos(DIP)).addScaledVector(up, -Math.sin(DIP)); Z.crossVectors(X, Y);
    return out.setFromRotationMatrix(M.makeBasis(X, Y, Z).multiply(this.back));
  }
  /** How high the wrist is when the puck lies on the road. */
  get height() { return PUCK.face * Math.cos(DIP) + PUCK.along * Math.sin(DIP); }
  /**
   * Turns a hand that follows the forearm (`q`) flat when it comes near the road, as far as it takes to keep the whole glove above it.
   * `high` is the height of the wrist, `press` 1 lays it down fully.
   */
  settle(q: THREE.Quaternion, up: THREE.Vector3, to: THREE.Vector3, high: number, press: number) {
    if (high > 0.24 && press < 0.01) return q;
    this.rest(flat, up, to); const from = own.copy(q), at = (k: number) => q.slerpQuaternions(from, flat, k); let k = Math.max(clamp01(press), 1 - clamp01((high - this.height) / 0.13)); k = k * k * (3 - 2 * k);
    if (k < 1 && high + this.low(at(k), up) < 0.004) { let a = k, b = 1; for (let i = 0; i < 6; i++) { const c = (a + b) / 2; if (high + this.low(at(c), up) < 0.004) a = c; else b = c; } k = b; }
    return at(k);
  }
}
const own = new THREE.Quaternion();
