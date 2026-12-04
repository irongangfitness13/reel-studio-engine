// Shared pure maths for Anatomy Studio (imports only 'three'; no DOM, so Node can load it).
// World axes: +x = the subject's LEFT, +y = up, +z = forward (anterior). Metres.
import * as THREE from 'three';

export const HEIGHT = 1.78;
export const DEG = Math.PI / 180;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function rotY(a) { return new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a); }
export function orth(v, axis) { return v.clone().sub(axis.clone().multiplyScalar(v.dot(axis))).normalize(); }

// Generic two-bone IK. Root `a`, target `c`, bone lengths `la` (a -> mid) and `lb` (mid -> end); `pole` says which
// way the middle joint bends. Returns the middle joint and the end point, which is `c` pulled to within reach
// (on the line from `a` toward `c`).
export function ik2(a, c, pole, la, lb) {
  const span = c.clone().sub(a);
  const d = clamp(span.length(), Math.abs(la - lb) + 1e-3, la + lb - 1e-4);
  const axis = span.normalize();
  const x = (la * la - lb * lb + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, la * la - x * x));
  const p = orth(pole, axis);
  return { mid: a.clone().add(axis.clone().multiplyScalar(x)).add(p.multiplyScalar(h)),
           end: a.clone().add(axis.clone().multiplyScalar(d)) };
}
