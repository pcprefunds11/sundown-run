import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Hand } from '../src/render/hand';
import { Sparks } from '../src/render/sparks';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
/** A forearm that reaches from the shoulder side down to the road, with any twist. */
const arm = (dir: THREE.Vector3, twist: number, right: boolean) => new THREE.Quaternion().setFromUnitVectors(V(right ? 0.503 : -0.503, -0.481, -0.718).normalize(), dir).premultiply(new THREE.Quaternion().setFromAxisAngle(dir, twist));

describe('a hand near the road', () => {
  it('rests on its puck when it is pressed down, and nothing of the glove is in the road', () => {
    for (const right of [false, true]) for (const lean of [-0.5, 0, 0.5]) for (let a = 0; a < 6; a++) {
      const h = new Hand(right), up = UP.clone().applyAxisAngle(V(0, 0, 1), lean), dir = V(Math.cos(a), -1.4, Math.sin(a)).normalize(), q = h.settle(arm(dir, a, right), up, dir, h.height, 1);
      expect(h.height + h.puck.clone().applyQuaternion(q).dot(up)).toBeCloseTo(0, 5); expect(h.height + h.low(q, up)).toBeGreaterThan(-0.005); /* low() counts 7 mm of thickness */ expect(h.out.clone().applyQuaternion(q).dot(up)).toBeLessThan(-0.95); // palm down
    }
  });
  it('never puts the fingers through the road on the way down', () => {
    for (const right of [false, true]) { const h = new Hand(right); for (let high = 0.3; high > h.height; high -= 0.01) for (let a = 0; a < 12; a++) { const dir = V(Math.cos(a) * 0.7, -1, Math.sin(a) * 0.7).normalize(), q = h.settle(arm(dir, a * 0.5, right), UP, dir, high, 0); expect(high + h.low(q, UP), `${right} ${high.toFixed(2)} ${a}`).toBeGreaterThan(-0.004); } }
  });
  it('is left alone high above it', () => { const h = new Hand(false), q = arm(V(0, -1, 0), 0.3, false), was = q.clone(); h.settle(q, UP, V(0, -1, 0), 0.9, 0); expect(q.equals(was)).toBe(true); });
});

describe('sparks', () => {
  it('stay above a steep road and go out', () => {
    const s = new Sparks(), up = V(0, 1, 0.28).normalize(), way = V(0, -0.28, -1).normalize(), p = s.mesh.geometry.attributes.spot; s.spray(V(3, 50, -20), up, way, 27, 200); expect(s.mesh.visible).toBe(true);
    for (let i = 0; i < 90; i++) { s.update(1 / 60, V(0, 0, -27)); for (let k = 0; k < p.count; k++) if (p.getW(k) > 0) expect(V(p.getX(k) - 3, p.getY(k) - 50, p.getZ(k) + 20).dot(up)).toBeGreaterThan(-0.003); }
    expect(s.mesh.visible).toBe(false);
  });
});
