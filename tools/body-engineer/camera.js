// The Ideal's camera from the client's: yaw about the vertical (0 = the Studio's Front, +90 = camera at +x, the
// subject's left, -90 = at -x), scaled to the client's height. Returns [position, target]. Imports only math.js.
import * as THREE from 'three';
import { V, DEG } from '../anatomy-studio/core/math.js';

const H0 = 1.78;
export function cameraFromFit(camera, fitHeight, dist = 3.1) {
  const k = (fitHeight || H0) / H0, yaw = ((camera && camera.yaw_deg) || 0) * DEG;
  const target = V(0, 0.6 * k, 0);
  const pos = target.clone().add(V(Math.sin(yaw) * dist, 0, Math.cos(yaw) * dist));
  pos.y = 0.9 * k;
  return [pos, target];
}

// Keep the camera's view direction, aim at the box centre, and move in or out until the box fills the frame with
// `margin` to spare (the same framing as the Studio's export; copied here because core/export.js loads the Studio's stage).
export function frameBox(cam, box, margin) {
  const c = box.getCenter(new THREE.Vector3()), dir = cam.getWorldDirection(new THREE.Vector3());
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(V(x, y, z));
  let dist = cam.position.distanceTo(c);
  for (let it = 0; it < 6; it++) {
    cam.position.copy(c).addScaledVector(dir, -dist); cam.lookAt(c); cam.updateMatrixWorld();
    let m = 0;
    for (const p of corners) { const q = p.clone().project(cam); m = Math.max(m, Math.abs(q.x), Math.abs(q.y)); }
    dist *= m / (1 - 2 * margin);
  }
  cam.position.copy(c).addScaledVector(dir, -dist); cam.lookAt(c); cam.updateMatrixWorld();
}
