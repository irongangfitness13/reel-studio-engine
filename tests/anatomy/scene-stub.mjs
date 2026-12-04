// Stand-in for tools/anatomy-studio/core/scene.js in Node (no DOM, no WebGL): the scene, the floor group, and the
// same materials and mesh helpers, so the rigs can be built and inspected headless. Registered only by the tests that
// need it (see scene-stub-resolver.mjs); keep MAT's names and the helpers in step with core/scene.js.
import * as THREE from 'three';
import { V } from '../../tools/anatomy-studio/core/math.js';

export const scene = new THREE.Scene();
export const ground = new THREE.Group(); scene.add(ground);
const std = o => new THREE.MeshStandardMaterial(o);
export const MAT = {
  bone: std({ color: 0xe9e1d2 }), boneDim: std({ color: 0xe9e1d2, transparent: true, opacity: .35 }),
  upper: std({ color: 0xe9e1d2, transparent: true, opacity: .16, depthWrite: false }),
  ghost: std({ color: 0xd4b896, transparent: true, opacity: .10, depthWrite: false }),
  grf: std({ color: 0xd4b896 }), white: std({ color: 0xffffff }), toe: new THREE.MeshBasicMaterial({ color: 0xd4b896 }),
};
export function capsule(r, a, b, mat) {
  const len = Math.max(1e-4, a.distanceTo(b));
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 12), mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
export function sphere(r, p, mat, sc) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat); m.position.copy(p); if (sc) m.scale.copy(sc); return m; }
