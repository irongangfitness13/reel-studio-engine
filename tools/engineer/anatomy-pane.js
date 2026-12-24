// The Anatomy layout's pane: the Studio's Lower figure (bones, muscles coloured by activity, the rib cage as a frame)
// for one set of Studio settings, driven by the clip's phase and seen from the Studio's Side camera turned to the
// Ideal's yaw. One finger orbits, two zoom, a double tap puts the camera back. Nothing is built at module load: the
// class needs WebGL; paneParams, paneDepth and paneCamera are the pure recipe and run under Node.
import * as THREE from 'three';
import { createStage } from '../anatomy-studio/core/stage.js';
import { LowerRig } from '../anatomy-studio/lower/rig.js';
import { lower } from '../anatomy-studio/lower/region.js';
import { DEFAULTS as LOWER_DEFAULTS, referenceFor } from '../anatomy-studio/lower/model.js';
import { D_MAX } from '../anatomy-studio/lower/curves.js';
import { U_DEFAULTS } from '../anatomy-studio/upper/model.js';
import { clamp } from '../anatomy-studio/core/math.js';
import { SHARED_DEFAULTS } from '../anatomy-studio/core/state.js';

const Y = new THREE.Vector3(0, 1, 0);

// The figure's settings: the Studio's own defaults, the Squat with bones and muscles, no load arrows, then the pattern.
export const paneParams = settings => ({ ...SHARED_DEFAULTS, ...LOWER_DEFAULTS, exercise: 'Squat', bones: true, muscles: true, colorBy: 'Activity', loads: false, ...settings });
// 0 standing .. 1 at the client's own depth (uDepthMax), as the Ideal's solve takes it (upper/model.js solveGoblet):
// clamped to D_MAX with the coach's reference, else to 1, and the Ideal's own default without one, so the two figures
// bottom out together.
export const paneDepth = (P, phase) => clamp(P.uDepthMax ?? U_DEFAULTS.uDepthMax, 0, referenceFor({ ...P, exercise: 'Squat' }) ? D_MAX : 1) * clamp(phase, 0, 1);
// The Side camera (camera at +x, yaw 90 in camera.js terms) turned about the vertical to `yawDeg`: [position, target].
export function paneCamera(yawDeg) {
  const [pos, tgt] = lower.cams({}).Side;
  const off = pos.clone().sub(tgt).applyAxisAngle(Y, ((yawDeg ?? 90) - 90) * Math.PI / 180);
  return [tgt.clone().add(off), tgt.clone()];
}

// The camera fitted to a figure's box: the same direction (from `pos` to `tgt`, so the Side view and the yaw stay),
// aimed at the box centre, back far enough that the box's height and width fit the vertical and horizontal fields of
// view with `margin` to spare. [position, target].
export function fitView(box, pos, tgt, fovDeg, aspect, margin = 0.08) {
  const c = box.getCenter(new THREE.Vector3()), dir = tgt.clone().sub(pos).normalize();
  const right = new THREE.Vector3().crossVectors(dir, Y).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
  let w = 0, h = 0, d = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const q = new THREE.Vector3(x, y, z).sub(c);
    w = Math.max(w, Math.abs(q.dot(right))); h = Math.max(h, Math.abs(q.dot(up))); d = Math.max(d, Math.abs(q.dot(dir)));
  }
  const tv = Math.tan(fovDeg * Math.PI / 360), th = tv * aspect;
  const dist = Math.max(h / tv, w / th) * (1 + margin) + d;
  return [c.clone().addScaledVector(dir, -dist), c];
}

export class AnatomyPane {
  constructor(host, settings, yawDeg) {
    this.host = host; this.yawDeg = yawDeg;
    this.stage = createStage(host, { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight), clear: 0x000000, alpha: true });
    this.rig = new LowerRig(this.stage.scene);
    this.P = paneParams(settings);
    this.parts = []; this.phase = null; this.dirty = true;
    const { controls, renderer } = this.stage;
    controls.enablePan = false;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    // A double tap (or a double click) goes back to the starting view, as the Studio screen does.
    let lastTap = null;
    this._touchend = e => {
      if (e.touches.length) return;
      const t = e.changedTouches[0], now = performance.now();
      if (lastTap && now - lastTap.at < 300 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) { this.resetCam(); lastTap = null; }
      else lastTap = { at: now, x: t.clientX, y: t.clientY };
    };
    this._dblclick = () => this.resetCam();
    // An orbit (and its damping afterwards) moves the camera between clock ticks: onChange asks the page to draw again.
    this.onChange = null;
    this._change = () => this.onChange?.();
    controls.addEventListener('change', this._change);
    renderer.domElement.addEventListener('touchend', this._touchend);
    renderer.domElement.addEventListener('dblclick', this._dblclick);
    this.fit();
  }
  // The figure's box from standing to the bottom (feet to the top of the rib frame).
  box() {
    const box = new THREE.Box3();
    for (const ph of [0, 1]) { this.rig.update({ ...this.P, depth: paneDepth(this.P, ph), highlight: [] }); box.expandByObject(this.rig.root); }
    this.phase = null; this.dirty = true;           // the next update solves the real phase again
    return box;
  }
  // Fit the Side camera to `box` (this figure's own by default; the breakdown passes the box that holds both of its
  // figures, so the two panes show one scale), then go there. The fitted view is the double tap's reset target.
  fit(box = this.box()) {
    const { camera } = this.stage, [pos, tgt] = paneCamera(this.yawDeg);
    this.home = box.isEmpty() ? [pos, tgt] : fitView(box, pos, tgt, camera.fov, camera.aspect);
    this.resetCam();
  }
  resetCam() {
    const { camera, controls } = this.stage, [pos, tgt] = this.home;
    camera.position.copy(pos); controls.target.copy(tgt); controls.update();
  }
  setSettings(partial) { Object.assign(this.P, partial); this.dirty = true; }
  // Story parts to light ('tibia', 'foot', 'spine', ...); an empty list draws the whole figure.
  highlight(parts) {
    const next = parts || [];
    if (next.join() === this.parts.join()) return;
    this.parts = [...next]; this.dirty = true;
  }
  update(phase) {
    if (phase === this.phase && !this.dirty) return;     // same phase, same settings: the solve stands
    this.phase = phase; this.dirty = false;
    this.P.depth = paneDepth(this.P, phase);
    this.rig.update({ ...this.P, highlight: this.parts });
  }
  resize(box) { this.stage.resize(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight)); this.fit(box); }
  render() { this.stage.controls.update(); this.stage.renderer.render(this.stage.scene, this.stage.camera); }
  // Mirrors Ideal.dispose: a second open must not leave a WebGL context behind (phones have few).
  dispose() {
    const { renderer, scene, controls } = this.stage;
    renderer.domElement.removeEventListener('touchend', this._touchend);
    renderer.domElement.removeEventListener('dblclick', this._dblclick);
    controls.removeEventListener('change', this._change);
    controls.dispose();
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && !Array.isArray(o.material)) o.material.dispose?.(); });
    for (const t of Object.values(this.rig.footTex)) t.dispose();   // the pressure plates' canvases
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
}
