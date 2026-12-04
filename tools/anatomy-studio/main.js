// Anatomy Studio: the page. Owns the settings object P, the frame loop, layout, cameras, labels, the shared GUI
// folders (Compare, Export) and window.__studio. The figure, its GUI folders, readout and export name come from the
// active region (lower/region.js).
import GUI from 'lil-gui';
import { V } from './core/math.js';
import { renderer, scene, camera, controls, ground } from './core/scene.js';
import { exportFrames as runExport } from './core/export.js';
import { solve } from './lower/model.js';
import { lower } from './lower/region.js';

const region = lower;
const { PRESETS, DEFAULTS } = region;

const P = { ...DEFAULTS };
try { Object.assign(P, JSON.parse(decodeURIComponent(location.hash.slice(1)) || '{}')); } catch (e) {}
P.playing = false;

const rigB = region.makeRig(scene), rigA = region.makeRig(scene);

// ---------- update / camera / animation ---------------------------------------------------------------
let dirty = true;
function layout() {
  const cmp = P.compare;
  rigB.root.position.x = cmp ? .55 : 0;
  rigA.root.position.x = -.55; rigA.root.visible = cmp;
  document.getElementById('compareLabels').style.display = cmp ? 'block' : 'none';
}
function update(phaseOverride) {
  const pk = region.phaseKey;
  const pB = phaseOverride == null ? P : { ...P, [pk]: phaseOverride };
  rigB.update(pB);
  if (P.compare) rigA.update({ ...region.paramsFor(P, 'A'), [pk]: pB[pk] });
  ground.visible = P.ground;
  region.renderReadout(document.getElementById('readout'), P, rigA, rigB);
  try { history.replaceState(null, '', '#' + encodeURIComponent(JSON.stringify(P))); } catch (e) {}
}
function setCam(name) {
  const [pos, tgt] = region.cams(P)[name];
  const close = pos.distanceTo(tgt) < 2;
  const k = P.compare ? (close ? 2.1 : 1.35) : 1;
  camera.position.copy(tgt.clone().add(pos.clone().sub(tgt).multiplyScalar(k))); controls.target.copy(tgt); controls.update();
}
setCam(region.defaultCam);
function labelPositions() {
  if (!P.compare) return;
  for (const [id, rig] of [['labA', rigA], ['labB', rigB]]) {
    const p = V(rig.root.position.x, region.labelY(P), 0).project(camera);
    document.getElementById(id).style.left = ((p.x + 1) / 2 * innerWidth) + 'px';
  }
  document.getElementById('labA').textContent = P[region.compareKey].toUpperCase();
  document.getElementById('labB').textContent = 'YOUR SETTINGS';
}
let t0 = performance.now();
function repPhase(t) { return P[region.phaseKey] * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / P.repSeconds)); }
function frame() {
  requestAnimationFrame(frame);
  if (P.playing) update(repPhase((performance.now() - t0) / 1000));
  else if (dirty) { update(); dirty = false; }
  controls.update(); labelPositions();
  renderer.render(scene, camera);
}
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------- export ------------------------------------------------------------------------------------
async function exportFrames(opts) {
  const out = await runExport({ P, region, update, rigs: [rigA, rigB], ground, camera, repPhase }, opts);
  dirty = true;
  return out;
}

// ---------- controls ---------------------------------------------------------------------------------
const gui = new GUI({ title: 'Anatomy Studio' });
const touch = () => { dirty = true; };
const folders = region.buildGui(gui, P, touch, { onPlay: v => { t0 = performance.now(); if (!v) dirty = true; } });
const vw = folders.find(f => f.$title.textContent === 'View');
const camState = { camera: region.defaultCam };
vw.add(camState, 'camera', Object.keys(region.cams(P))).name('Camera').onChange(v => setCam(v));
const cp = gui.addFolder('Compare');
cp.add(P, 'compare').name('Side by side').onChange(() => { layout(); setCam(camState.camera); touch(); });
cp.add(P, region.compareKey, Object.keys(PRESETS)).name('Left figure').onChange(touch);
const ex = gui.addFolder('Export (transparent frames)');
ex.add(P, 'exportSize', ['1080x1920 (full reel)', '536x1920 (split pane)', '1080x1080 (square)', '1920x1080 (landscape)']).name('Size');
ex.add(P, 'exportMode', ['One rep', 'Hold this pose (2 s)']).name('Clip');
ex.add(P, 'exportFit').name('Fit figure to frame');
ex.add({ go: () => exportFrames() }, 'go').name('Render frames (.zip)');
ex.add({ copy: () => navigator.clipboard?.writeText(location.href) }, 'copy').name('Copy link to this setup');
layout();
frame();

window.__studio = { P, solve, exportFrames, update: () => { dirty = true; }, rig: rigB };
