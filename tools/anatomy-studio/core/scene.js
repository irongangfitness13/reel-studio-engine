// Shared stage: renderer, scene, camera, orbit controls, lights, floor, materials and mesh helpers (DOM).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { V } from './math.js';

const view = document.getElementById('view');
export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.setClearColor(0x111214, 1);
view.appendChild(renderer.domElement);
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.05, 50);
export const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xfff6ea, 0x30302c, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.5, 3, 2.5); scene.add(sun);
const rim = new THREE.DirectionalLight(0xd4b896, 0.7); rim.position.set(-2, 1.5, -2.5); scene.add(rim);

export const ground = new THREE.Group(); scene.add(ground);
{
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.4, 64), new THREE.MeshStandardMaterial({ color: 0x1d1e21, roughness: 1 }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = -0.001; ground.add(disc);
  const grid = new THREE.GridHelper(2.8, 28, 0x34353a, 0x26272b); grid.position.y = 0.0005; ground.add(grid);
}

export const MAT = {
  bone: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .65, metalness: 0 }),
  boneDim: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .65, transparent: true, opacity: .35 }),
  upper: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .8, transparent: true, opacity: .16, depthWrite: false }),
  ghost: new THREE.MeshStandardMaterial({ color: 0xd4b896, transparent: true, opacity: .10, depthWrite: false, roughness: 1 }),
  grf: new THREE.MeshStandardMaterial({ color: 0xd4b896, emissive: 0x6a5a40, roughness: .4 }),
  white: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x444444 }),
  toe: new THREE.MeshBasicMaterial({ color: 0xd4b896 }),
};

export function capsule(r, a, b, mat) {
  const len = Math.max(1e-4, a.distanceTo(b));
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 12), mat);
  m.position.copy(a).add(b).multiplyScalar(.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
export function sphere(r, p, mat, sc) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat); m.position.copy(p); if (sc) m.scale.copy(sc); return m; }
