// The Anatomy layout's pane: the Studio's Lower figure (bones, muscles coloured by activity, the rib cage as a frame)
// for one set of Studio settings, driven by the clip's phase and seen from the Studio's Side camera turned to the
// Ideal's yaw. One finger orbits, two zoom, a double tap puts the camera back. Nothing is built at module load: the
// class needs WebGL; paneParams, paneDepth and paneCamera are the pure recipe and run under Node.
import * as THREE from 'three';
import { createStage } from '../anatomy-studio/core/stage.js';
import { LowerRig } from '../anatomy-studio/lower/rig.js';
import { lower } from '../anatomy-studio/lower/region.js';
import { DEFAULTS as LOWER_DEFAULTS, idealDepth } from '../anatomy-studio/lower/model.js';
import { SHARED_DEFAULTS } from '../anatomy-studio/core/state.js';

const Y = new THREE.Vector3(0, 1, 0);

// The figure's settings: the Studio's own defaults, the Squat with bones and muscles, no load arrows, then the pattern.
export const paneParams = settings => ({ ...SHARED_DEFAULTS, ...LOWER_DEFAULTS, exercise: 'Squat', bones: true, muscles: true, colorBy: 'Activity', loads: false, ...settings });
// 0 standing .. 1 at the client's own depth (uDepthMax), or the Ideal's bottom when the settings carry none.
export const paneDepth = (P, phase) => (P.uDepthMax ?? idealDepth()) * phase;
// The Side camera (camera at +x, yaw 90 in camera.js terms) turned about the vertical to `yawDeg`: [position, target].
export function paneCamera(yawDeg) {
  const [pos, tgt] = lower.cams({}).Side;
  const off = pos.clone().sub(tgt).applyAxisAngle(Y, ((yawDeg ?? 90) - 90) * Math.PI / 180);
  return [tgt.clone().add(off), tgt.clone()];
}

export class AnatomyPane {
  constructor(host, settings, yawDeg) {
    this.host = host; this.yawDeg = yawDeg;
    this.stage = createStage(host, { width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight), clear: 0x111214, alpha: true });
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
    this.resetCam();
  }
  resetCam() {
    const { camera, controls } = this.stage, [pos, tgt] = paneCamera(this.yawDeg);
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
  resize() { this.stage.resize(Math.max(1, this.host.clientWidth), Math.max(1, this.host.clientHeight)); }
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
