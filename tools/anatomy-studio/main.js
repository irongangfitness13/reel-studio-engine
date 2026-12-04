// Anatomy Studio: the page. Owns the settings object P, the frame loop, layout, cameras, labels, the shared GUI
// folders (Compare, Export) and window.__studio. The figure, its GUI folders, readout and export name come from the
// active region (lower/region.js; the Region contract is documented in core/state.js). setRegion switches between them.
import GUI from 'lil-gui';
import { V } from './core/math.js';
import { renderer, scene, camera, controls, ground } from './core/scene.js';
import { exportFrames as runExport } from './core/export.js';
import { solve } from './lower/model.js';
import { loadState, saveState, regionById } from './core/state.js';
import { lower } from './lower/region.js';

const REGIONS = [lower];                       // Task 10 registers the Upper region here
const P = loadState(location.hash, REGIONS);
let region = regionById(REGIONS, P.region);

// Each region's rig pair (compared figure A, your settings B) is built the first time the region is shown.
const rigCache = new Map();
const rigsFor = r => { if (!rigCache.has(r)) rigCache.set(r, [r.makeRig(scene), r.makeRig(scene)]); return rigCache.get(r); };
let [rigA, rigB] = rigsFor(region);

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
  try { history.replaceState(null, '', '#' + saveState(P)); } catch (e) {}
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
const camState = { camera: region.defaultCam };

gui.add(P, 'region', REGIONS.map(r => r.id)).name('Region').onChange(id => setRegion(id));

// Every region builds its folders once; setRegion shows the active region's and hides the rest. The shared Camera
// control lives in the region's `view` folder (a View folder is created for a region that has none).
const regionGui = new Map();
for (const r of REGIONS) {
  const { folders, view } = r.buildGui(gui, P, touch, { onPlay: v => { t0 = performance.now(); if (!v) dirty = true; } });
  const vw = view || gui.addFolder('View');
  const camCtl = vw.add(camState, 'camera', Object.keys(r.cams(P))).name('Camera').onChange(v => setCam(v));
  regionGui.set(r, { folders: view ? folders : [...folders, vw], camCtl });
}
const cp = gui.addFolder('Compare');
cp.add(P, 'compare').name('Side by side').onChange(() => { layout(); setCam(camState.camera); touch(); });
let leftCtl;
const addLeftFigure = () => { leftCtl = cp.add(P, region.compareKey, Object.keys(region.PRESETS)).name('Left figure').onChange(touch); };
addLeftFigure();
const ex = gui.addFolder('Export (transparent frames)');
ex.add(P, 'exportSize', ['1080x1920 (full reel)', '536x1920 (split pane)', '1080x1080 (square)', '1920x1080 (landscape)']).name('Size');
ex.add(P, 'exportMode', ['One rep', 'Hold this pose (2 s)']).name('Clip');
ex.add(P, 'exportFit').name('Fit figure to frame');
ex.add({ go: () => exportFrames() }, 'go').name('Render frames (.zip)');
ex.add({ copy: () => navigator.clipboard?.writeText(location.href) }, 'copy').name('Copy link to this setup');

function showRegionFolders() {
  for (const [r, g] of regionGui) for (const f of g.folders) f.show(r === region);
}
// Switch the active region: stop playback, swap the rigs, show its folders, rebuild the camera and left-figure lists,
// go to its default camera and redraw. Called by the Region dropdown; also callable as window.__studio.setRegion.
function setRegion(id) {
  const next = regionById(REGIONS, id);
  P.region = next.id;
  P.playing = false;
  for (const rig of rigCache.get(region) || []) rig.root.visible = false;
  region = next;
  [rigA, rigB] = rigsFor(region);
  rigB.root.visible = true;
  showRegionFolders();
  const g = regionGui.get(region);
  camState.camera = region.defaultCam;
  g.camCtl = g.camCtl.options(Object.keys(region.cams(P)));   // options() returns the replacement controller (onChange kept)
  leftCtl.destroy(); addLeftFigure();
  gui.controllersRecursive().forEach(c => c.updateDisplay());
  layout();
  setCam(region.defaultCam);
  dirty = true;
}
showRegionFolders();
layout();
frame();

// solve is the Lower solve (documented in the README); solveUpper arrives with the Upper region.
window.__studio = { P, solve, exportFrames, setRegion, update: () => { dirty = true; },
  get rig() { return rigB; }, get region() { return region.id; } };
