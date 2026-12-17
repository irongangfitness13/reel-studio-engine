// Stand-in for tools/anatomy-studio/core/scene.js in Node (no DOM, no WebGL): the scene, the floor group, and the
// materials and mesh helpers re-exported from core/stage.js (the one definition), so the rigs can be built and inspected headless. Registered only by the tests that
// need it (see scene-stub-resolver.mjs); keep MAT's names and the helpers in step with core/scene.js.
import * as THREE from 'three';

export const scene = new THREE.Scene();
export const ground = new THREE.Group(); scene.add(ground);
export { MAT, capsule, sphere } from '../../tools/anatomy-studio/core/stage.js';
