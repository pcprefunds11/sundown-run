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
  /** Fingers pointing along `f` and the palm facing `p`. */
  aim(out: THREE.Quaternion, f: THREE.Vector3, p: THREE.Vector3) { return out.setFromRotationMatrix(M.makeBasis(f, p, Z.crossVectors(f, p)).multiply(this.back)); }
  /** From the axes of the model to those of the hand, both seen from the wrist. */
  into(p: THREE.Vector3) { return p.applyMatrix4(this.back); }
  from(p: THREE.Vector3) { return p.applyMatrix4(this.bind); }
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

/** Where the edge of the board lies in a hand that holds it: along the fingers and out of the palm, seen from the wrist. */
export const GRIP = { along: 0.122, out: -0.004 };
/** A second shape for the right glove, with the fingers bent round the edge of the board. */
export function fist(g: THREE.BufferGeometry, hand: Hand, wrist: THREE.Vector3) {
  if (g.morphAttributes.position) return; const p = g.attributes.position, n = g.attributes.normal, P = p.clone() as THREE.BufferAttribute, N = n.clone() as THREE.BufferAttribute, FROM = 0.095, TO = 0.15, BEND = 1.5, MID = -0.036;
  // The middle line of the fingers bends evenly between FROM and TO; everything else keeps its distance to that line.
  const steps = 60, line = [[0, 0, 0]]; for (let i = 1; i <= steps; i++) { const s = (i / steps) * 0.1, a = BEND * Math.min(1, s / (TO - FROM)), o = line[i - 1]; line.push([o[0] + Math.cos(a) * 0.1 / steps, o[1] + Math.sin(a) * 0.1 / steps, a]); }
  for (let i = 0; i < p.count; i++) {
    if (p.getX(i) <= 0) continue; hand.into(v.fromBufferAttribute(p, i).sub(wrist)); if (v.x <= FROM) continue;
    const [x, y, a] = line[Math.min(steps, Math.round(((v.x - FROM) / 0.1) * steps))], off = v.y - MID, c = Math.cos(a), s = Math.sin(a);
    v.set(FROM + x - off * s, MID + y + off * c, v.z); hand.from(v).add(wrist); P.setXYZ(i, v.x, v.y, v.z);
    hand.into(v.fromBufferAttribute(n, i)); v.set(v.x * c - v.y * s, v.x * s + v.y * c, v.z); hand.from(v); N.setXYZ(i, v.x, v.y, v.z);
  }
  g.morphAttributes.position = [P]; g.morphAttributes.normal = [N]; g.morphTargetsRelative = false;
}
