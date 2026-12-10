// Export: transparent PNG frames in a zip, for `reel-engine alpha-clip` (DOM; JSZip is a global from the page).
// Moved unchanged from the inline script; the globals it read (P, rigs, camera, ground, update, repDepth) come in
// through `ctx = { P, region, update(phase|null), rigs: [rigA, rigB], ground, camera, scene, repPhase(t) }`
// (the scene comes in through ctx so this module can be loaded by pages that have their own stage).
import * as THREE from 'three';
import { V } from './math.js';

export function fitCamera(cam, box, margin) {
  // keep the view direction, aim at the box centre, then move in or out until the box fills the frame
  const c = box.getCenter(new THREE.Vector3()), dir = cam.getWorldDirection(new THREE.Vector3());
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(V(x, y, z));
  let dist = cam.position.distanceTo(c);
  for (let it = 0; it < 6; it++) {
    cam.position.copy(c).addScaledVector(dir, -dist); cam.lookAt(c); cam.updateMatrixWorld();
    let m = 0, cx = 0, cy = 0, n = 0;
    for (const p of corners) { const q = p.clone().project(cam); m = Math.max(m, Math.abs(q.x), Math.abs(q.y)); cx += q.x; cy += q.y; n++; }
    dist *= m / (1 - 2 * margin);
  }
  cam.position.copy(c).addScaledVector(dir, -dist); cam.lookAt(c); cam.updateMatrixWorld();
}
export async function exportFrames(ctx, opts = {}) {
  const { P, region, update, rigs, ground, camera, scene, repPhase } = ctx;
  const [W, H] = (opts.size || P.exportSize).split(' ')[0].split('x').map(Number);
  const fps = 30, rep = (opts.mode || P.exportMode).startsWith('One rep');
  const n = opts.frames || (rep ? Math.round(P.repSeconds * fps) : 2 * fps);
  document.getElementById('busy').style.display = 'flex';
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H); r.setClearColor(0x000000, 0);
  const cam = camera.clone(); cam.aspect = W / H; cam.updateProjectionMatrix();
  const groundWas = ground.visible; ground.visible = false;
  if (opts.fit ?? P.exportFit) {               // frame the whole movement: same camera angle, every frame fits
    const box = new THREE.Box3();
    for (const d of rep ? [0, P[region.phaseKey] * .5, P[region.phaseKey]] : [null]) {
      update(d);
      for (const rig of rigs) if (rig.root.visible) box.expandByObject(rig.root);
    }
    fitCamera(cam, box, opts.margin ?? .06);
  }
  const zip = opts.noZip ? null : new JSZip();
  const shots = [];
  for (let i = 0; i < n; i++) {
    update(rep ? repPhase(i / fps) : null); ground.visible = false;
    r.render(scene, cam);
    const blob = await new Promise(res => r.domElement.toBlob(res, 'image/png'));
    if (zip) zip.file(`frame_${String(i).padStart(4, '0')}.png`, blob); else shots.push(blob);
  }
  ground.visible = groundWas; r.dispose();
  document.getElementById('busy').style.display = 'none';
  if (!zip) return shots;
  const out = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(out);
  a.download = region.exportName(P, W, H);
  a.click();
  return { frames: n, bytes: out.size, name: a.download };
}
