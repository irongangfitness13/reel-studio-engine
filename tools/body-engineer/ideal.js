// The Ideal: the Studio's Goblet figure, fitted to the client, seen from the client's camera, driven by a rep phase.
// Hosts its own stage in `viewEl` (needs a real size from CSS). Browser only (WebGL); camera.js and align.js are the
// pure parts.
import * as THREE from 'three';
import { createStage, MAT } from '../anatomy-studio/core/stage.js';
import { applyFit, fitFromJson, STANDARD } from '../anatomy-studio/core/fit.js';
import { TRUNK0 } from '../anatomy-studio/upper/model.js';
import { trunkAnchor, overlayTransform, similarity } from './align.js';
import { SHARED_DEFAULTS } from '../anatomy-studio/core/state.js';
import { DEFAULTS as LOWER_DEFAULTS, PRESETS, idealDepth } from '../anatomy-studio/lower/model.js';
import { U_DEFAULTS, solveUpper } from '../anatomy-studio/upper/model.js';
import { FOOT_PTS } from '../anatomy-studio/lower/model.js';
import { UpperRig } from '../anatomy-studio/upper/rig.js';
import { fitCamera } from '../anatomy-studio/core/export.js';
import { cameraFromFit, renderYaw } from './camera.js';
import { highlightKey } from './diff.js';
import { presetSliders } from './review.js';

const GHOST_TOL = 0.05;
const PATTERN_SLIDERS = ['pronation', 'gluteMed', 'knee', 'heel', 'big', 'little', 'lean', 'hipShift', 'hipDrop', 'pelvisTilt', 'femurBias', 'cave'];

export class Ideal {
  // studio = review.suggestion.studio (Lower sliders + uLoad + uDepthMax); camera = review.camera ({ yaw_deg }).
  // clear = the backdrop behind the figure in beside mode (the phone page is pure black).
  constructor(viewEl, fitJson, studio, camera, { clear = 0x111214 } = {}) {
    this.clear = clear;
    this.viewEl = viewEl;
    this.fitJson = fitJson;
    this.camera = camera || { yaw_deg: 0 };
    this.mode = 'overlay';
    this.pxPerM = null; this.videoH = null;          // beside mode: the client's scale
    this.stage = createStage(viewEl, { width: Math.max(1, viewEl.clientWidth), height: Math.max(1, viewEl.clientHeight), clear, alpha: true });
    this.fit = fitFromJson(fitJson);
    applyFit(this.fit);
    this.rig = new UpperRig(this.stage.scene);
    this.P = { ...SHARED_DEFAULTS, ...LOWER_DEFAULTS, ...U_DEFAULTS, region: 'Upper', uPosition: 'Goblet', ...(studio || {}) };
    this.studio = { ...(studio || {}) };
    this.phase = 0;
    this.ghost = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.45, 0, 0), new THREE.Vector3(0.45, 0, 0)]),
      new THREE.LineBasicMaterial({ color: 0xd4b896, transparent: true, opacity: 0.9 }));
    this.ghost.visible = false; this.stage.scene.add(this.ghost);
    this.ghostKey = null; this.ghostY = 0; this.ghostZ = 0;
    this._resolveMode();
    this.frame();
  }

  // ---- settings
  setPattern(name, presets) {
    // The suggested pattern keeps its review sliders (a fault pattern's are the client's measured degree; Ideal's are
    // its preset's); any other pattern takes its Studio preset's sliders, through `presets` (the review's
    // suggestion.presets: pattern -> Studio preset) with the Studio's own PRESETS[name] as the fallback.
    // Stance, toe-out, depth and load are the client's either way. A key the review's studio block lacks (an older
    // review has no pelvisTilt, femurBias or cave) takes the pattern's own slider, else the Studio's lower default, so
    // a value set by another pattern never stays behind.
    const sliders = presetSliders(name, presets, PRESETS);
    if (name === this.studio.preset) {
      for (const k of PATTERN_SLIDERS) {
        this.P[k] = this.studio[k] !== undefined ? this.studio[k] : sliders && sliders[k] !== undefined ? sliders[k] : LOWER_DEFAULTS[k];
      }
    }
    else if (sliders) Object.assign(this.P, sliders);
    this.P.preset = name;
    this.ghostKey = null; this._dirty = true;
  }
  setStudio(partial) { Object.assign(this.P, partial); this.ghostKey = null; this._dirty = true; }
  setFit(fitJson) { this.fitJson = fitJson; this.fit = fitFromJson(fitJson); applyFit(this.fit); this.ghostKey = null; this.frame(); }
  setCamera(camera) { this.camera = camera || { yaw_deg: 0 }; this.frame(); }
  // the ghost line lies along the camera's right vector, so it is never edge-on
  _orientGhost() { this.ghost.rotation.y = renderYaw(this.camera) * Math.PI / 180; }
  // The client's scale for beside mode: px per metre in the video's pixels and the video's pixel height.
  setScale(pxPerM, videoH) { this.pxPerM = pxPerM; this.videoH = videoH; if (this.mode === 'beside') this.frame(); }
  setMode(mode) { this.mode = mode; this._resolveMode(); this.frame(); }
  _resolveMode() {
    const { renderer, ground, controls } = this.stage;
    renderer.setClearColor(this.clear, this.mode === 'beside' ? 1 : 0);   // overlay: transparent, composited over the video
    ground.visible = this.mode === 'beside';
    controls.enabled = this.mode === 'beside';
  }

  resize() {
    const w = Math.max(1, this.viewEl.clientWidth), h = Math.max(1, this.viewEl.clientHeight);
    this.stage.resize(w, h);
    this.frame();
  }

  // ---- camera: the client's angle, framed on the whole movement; beside mode then sets the client's pixels per metre
  frame() {
    this._dirty = true;                       // the rig is re-solved below (and at the end for the current phase)
    const { camera } = this.stage;
    const [pos, target] = cameraFromFit(this.camera, this.fit.height);
    camera.position.copy(pos); camera.lookAt(target); camera.updateMatrixWorld();
    const box = new THREE.Box3(), phase = this.phase;
    for (const ph of [0, 0.5, 1]) { this._solve(ph); box.expandByObject(this.rig.root); }
    this._solve(phase);
    fitCamera(camera, box, 0.06);
    if (this.mode === 'beside' && this.pxPerM && this.videoH) {
      // figure height in pane px = fitHeight * (paneH / (2 d tan(fov/2))); the client's is fitHeight * pxPerM * paneH / videoH
      const c = box.getCenter(new THREE.Vector3()), dir = camera.getWorldDirection(new THREE.Vector3());
      const d = this.videoH / (2 * this.pxPerM * Math.tan(camera.fov * Math.PI / 360));
      camera.position.copy(c).addScaledVector(dir, -d); camera.lookAt(c); camera.updateMatrixWorld();
    }
    this.stage.controls.target.copy(box.getCenter(new THREE.Vector3()));
    this.stage.controls.update();
  }

  _solve(phase) { this.P.uPhase = phase; this.rig.update(this.P); return this.rig.US; }

  // ---- phase: 0 standing .. 1 at the client's own depth (uDepthMax)
  update(phase) {
    if (phase === this.phase && !this._dirty && this.US) return;     // same phase, same settings: the solve stands
    this.phase = phase; this._dirty = false; this._solveN = (this._solveN || 0) + 1;
    this._solve(phase);
    this.US = this.rig.US;
    this._ghost();
  }

  // The hip height the Studio's own Ideal reaches (idealDepth(): the coach's bottom with a reference, else 0.85), as a
  // thin line; shown when the client's depth is shallower.
  _ghost() {
    const { uPhase, uDepthMax, ...rest } = this.P;
    const key = JSON.stringify([rest, this.fit]);
    if (key !== this.ghostKey) {
      const US = solveUpper({ ...this.P, uPhase: 1, uDepthMax: idealDepth() });
      this.ghostY = US.lower.pelvis.y; this.ghostZ = US.lower.pelvis.z; this.ghostKey = key;
    }
    this._orientGhost();
    this.ghost.position.set(0, this.ghostY, this.ghostZ);
    this.ghost.visible = this.P.uDepthMax < idealDepth() - GHOST_TOL;
  }

  // Light the named segments ('shin-left', 'foot-right', 'trunk', ...) on the bones, emissive in the punch colour.
  // Bones are matched by distance to the segment's line in the current solve; the shared bone materials are never
  // changed: each lit mesh gets a cached emissive clone, restored on the next call.
  highlight(segments) {
    const root = this.rig.root, lit = new Set(segments || []);
    // Skipped when nothing is lit and nothing is tinted, or when the segment list and the solve are the same as
    // last time. update() re-solves (which rebuilds the pooled bones and drops the tint) only when the phase or
    // the settings changed, so a steady frame keeps its tint and costs nothing here.
    const key = highlightKey(lit, this._solveN || 0);
    if (!lit.size && !this._hlOn) return;
    if (key === this._hlKey) return;
    this._hlKey = key; this._hlOn = false;
    root.traverse((m) => {
      if (m.userData.hlOrig && m.material === m.userData.hlMat) m.material = m.userData.hlOrig;
      delete m.userData.hlOrig; delete m.userData.hlMat;
    });
    if (!lit.size || !this.US) return;
    const L = this.US.lower, V3 = THREE.Vector3;
    const lines = [];
    ['left', 'right'].forEach((side, i) => {
      const leg = L.legs[i], f = L.sides[i];
      if (lit.has(`shin-${side}`)) lines.push([leg.knee, leg.ankle, 0.07]);
      if (lit.has(`foot-${side}`)) lines.push([leg.ankle, f.toWorld(FOOT_PTS.bigToeTip), 0.06]);
    });
    if (lit.has('trunk')) {
      const [a, b] = this.US.sides.map(s => s.arm.shoulder);
      lines.push([L.pelvis, a.clone().add(b).multiplyScalar(0.5), 0.13]);
    }
    const seg = new THREE.Line3(), q = new V3(), p = new V3(), bones = new Set([MAT.bone, MAT.boneDim, MAT.upper]);
    this._hl = this._hl || new Map();
    root.traverse((m) => {
      if (!m.isMesh || !m.visible || !bones.has(m.material)) return;
      m.getWorldPosition(p);
      for (const [a, b, r] of lines) {
        seg.set(a, b); seg.closestPointToPoint(p, true, q);
        if (q.distanceTo(p) > r) continue;
        let h = this._hl.get(m.material);
        if (!h) { h = m.material.clone(); h.emissive.set(0xA82323); h.emissiveIntensity = 0.9; this._hl.set(m.material, h); }
        m.userData.hlOrig = m.material; m.userData.hlMat = h; m.material = h; this._hlOn = true;
        return;
      }
    });
  }

  // Pixels in the 3D canvas (CSS pixels, y down).
  project(p) {
    const { camera, renderer } = this.stage;
    const q = new THREE.Vector3(p.x, p.y, p.z).project(camera), size = renderer.getSize(new THREE.Vector2());
    return { x: (q.x + 1) / 2 * size.x, y: (1 - q.y) / 2 * size.y };
  }
  pelvisPx() { return this.project(this.US.lower.pelvis); }
  // Midpoint of the two gleno-humeral joint centres.
  shoulderPx() { return this.project(this._shoulderMid()); }
  _shoulderMid() {
    const [a, b] = this.US.sides.map(s => s.arm.shoulder);
    return a.clone().add(b).multiplyScalar(0.5);
  }
  // Canvas pixels per metre at the pelvis (a perspective camera: measured there), the overlay's scale reference.
  canvasPxPerM() {
    const p = this.US.lower.pelvis, a = this.project(p), b = this.project(new THREE.Vector3(p.x, p.y + 0.5, p.z));
    return Math.hypot(b.x - a.x, b.y - a.y) * 2;
  }
  // Where the pose's shoulder midpoint falls on this figure (see align.js trunkAnchor): the overlay aligns on this.
  alignShoulderPx() { return this.project(trunkAnchor(this.US.lower.pelvis, this._shoulderMid(), STANDARD.torso / TRUNK0)); }
  // The overlay's canvas -> video transform (align.js overlayTransform): the client's scale (videoPxPerM over the
  // canvas's), the pelvis on the client's pelvis, not turned. Without a scale (no px_per_m for this video) it
  // falls back to the trunk similarity.
  overlayTransform(pelvis, shoulder, videoPxPerM) {
    const ip = this.pelvisPx(), cpm = this.canvasPxPerM();
    if (!(videoPxPerM > 0) || !(cpm > 0)) return similarity(ip, this.alignShoulderPx(), pelvis, shoulder);
    return overlayTransform(ip, pelvis, videoPxPerM / cpm);
  }
  size() { const s = this.stage.renderer.getSize(new THREE.Vector2()); return { w: s.x, h: s.y }; }
  get canvas() { return this.stage.renderer.domElement; }

  render() {
    if (this.mode === 'beside') this.stage.controls.update();
    this.stage.renderer.render(this.stage.scene, this.stage.camera);
  }

  dispose() {
    const { renderer, scene, controls } = this.stage;
    controls.dispose();
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !Array.isArray(o.material)) o.material.dispose?.(); });
    this.rig.legs && this.rig.legs.clear();
    if (this._hl) for (const h of this._hl.values()) h.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }

  // Same camera, transparent frames for a given list of phases (for export); returns canvases' data URLs.
  exportFrames({ phases = [0, 0.5, 1], type = 'image/png' } = {}) {
    return phases.map(ph => { this.update(ph); this.render(); return this.canvas.toDataURL(type); });
  }
}
