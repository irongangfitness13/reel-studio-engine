// Anatomy Studio: the page. Owns the settings object P, the frame loop, layout, cameras, labels, the shared GUI
// folders (Compare, Export) and window.__studio. The figure, its GUI folders, readout and export name come from the
// active region (lower/region.js, upper/region.js, full/region.js; the Region contract is documented in core/state.js). setRegion
// switches between them.
import GUI from 'lil-gui';
import { renderer, scene, camera, controls, ground } from './core/scene.js';
import { labelPlace } from './core/labels.js';
import { exportFrames as runExport } from './core/export.js';
import { solve } from './lower/model.js';
import { loadState, saveState, regionById } from './core/state.js';
import { lower } from './lower/region.js';
import { upper } from './upper/region.js';
import { solveUpper } from './upper/model.js';
import { full } from './full/region.js';
import { solveFull } from './full/model.js';

const REGIONS = [lower, upper, full];
const P = loadState(location.hash, REGIONS);
let region = regionById(REGIONS, P.region);

// Each region's rig pair (compared figure A, your settings B) is built the first time the region is shown.
const rigCache = new Map();
const rigsFor = r => { if (!rigCache.has(r)) rigCache.set(r, [r.makeRig(scene), r.makeRig(scene)]); return rigCache.get(r); };
let [rigA, rigB] = rigsFor(region);

// ---------- update / camera / animation ---------------------------------------------------------------
let dirty = true;
// Side by side, each figure stands compareGap from the middle (an optional Region member; Phase 1's 0.55 otherwise).
const compareGap = () => region.compareGap ? region.compareGap(P) : .55;
function layout() {
  const cmp = P.compare, gap = compareGap();
  rigB.root.position.x = cmp ? gap : 0;
  rigA.root.position.x = -gap; rigA.root.visible = cmp;
  document.getElementById('compareLabels').style.display = cmp ? 'block' : 'none';
}
function update(phaseOverride) {
  const pk = region.phaseKey;
  const pB = phaseOverride == null ? P : { ...P, [pk]: phaseOverride };
  rigB.update(pB);
  if (P.compare) rigA.update({ ...region.paramsFor(P, 'A'), [pk]: pB[pk] });
  ground.visible = P.ground;
  region.renderReadout(document.getElementById('readout'), P, rigA, rigB, regionGui.get(region)?.cam.camera);
  try { history.replaceState(null, '', '#' + saveState(P)); } catch (e) {}
}
function setCam(name) {
  const [pos, tgt] = region.cams(P)[name];
  const close = pos.distanceTo(tgt) < 2;
  const k = P.compare ? (close ? 2.1 : 1.35) * (compareGap() / .55) : 1;   // a wider pair: back off in proportion
  camera.position.copy(tgt.clone().add(pos.clone().sub(tgt).multiplyScalar(k))); controls.target.copy(tgt); controls.update();
}
setCam(region.defaultCam);
function labelPositions() {
  if (!P.compare) return;
  const top = document.getElementById('compareLabels').offsetTop;
  for (const [id, rig] of [['labA', rigA], ['labB', rigB]]) {
    const at = labelPlace(region, P, rig.root.position.x, camera, innerWidth, innerHeight), el = document.getElementById(id);
    el.style.left = at.left + 'px';
    el.style.top = at.top == null ? '' : (at.top - top) + 'px';      // '' keeps index.html's place (Lower, Upper)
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

gui.add(P, 'region', REGIONS.map(r => r.id)).name('Region').onChange(id => setRegion(id));

// Every region builds its folders once; setRegion shows the active region's and hides the rest. The shared Camera
// control lives in the region's `view` folder (a View folder is created for a region that has none). Each region keeps
// its own camera choice, so a hidden region's Camera control never shows a name that is not in its list. The optional
// members (compareOptions, compareGap, afterShow, hooks.onPosition) are documented with the contract in core/state.js.
const regionGui = new Map();
const camState = () => regionGui.get(region).cam;
const compareList = () => region.compareOptions ? region.compareOptions(P) : Object.keys(region.PRESETS);
for (const r of REGIONS) {
  const cam = { camera: r.defaultCam };
  const { folders, view, afterShow } = r.buildGui(gui, P, touch, {
    onPlay: v => { t0 = performance.now(); if (!v) dirty = true; },
    onPosition: () => { leftCtl.options(compareList()); layout(); setCam(camState().camera); } });
  const vw = view || gui.addFolder('View');
  const camCtl = vw.add(cam, 'camera', Object.keys(r.cams(P))).name('Camera').onChange(v => { setCam(v); dirty = true; });
  regionGui.set(r, { folders: view ? folders : [...folders, vw], camCtl, cam, afterShow });
}
const cp = gui.addFolder('Compare');
cp.add(P, 'compare').name('Side by side').onChange(() => { layout(); setCam(camState().camera); touch(); });
let leftCtl;
const addLeftFigure = () => { leftCtl = cp.add(P, region.compareKey, compareList()).name('Left figure').onChange(touch); };
addLeftFigure();
const ex = gui.addFolder('Export (transparent frames)');
ex.add(P, 'exportSize', ['1080x1920 (full reel)', '536x1920 (split pane)', '1080x1080 (square)', '1920x1080 (landscape)']).name('Size');
ex.add(P, 'exportMode', ['One rep', 'Hold this pose (2 s)']).name('Clip');
ex.add(P, 'exportFit').name('Fit figure to frame');
ex.add({ go: () => exportFrames() }, 'go').name('Render frames (.zip)');
ex.add({ copy: () => navigator.clipboard?.writeText(location.href) }, 'copy').name('Copy link to this setup');

function showRegionFolders() {
  for (const [r, g] of regionGui) for (const f of g.folders) f.show(r === region);
  regionGui.get(region).afterShow?.();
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
  g.cam.camera = region.defaultCam;
  g.camCtl.options(Object.keys(region.cams(P)));              // an option controller's options() updates it in place
  leftCtl.destroy(); addLeftFigure();
  gui.controllersRecursive().forEach(c => c.updateDisplay());
  layout();
  setCam(region.defaultCam);
  dirty = true;
}
showRegionFolders();
layout();
frame();

// Set controls by their on-screen names, in order, as a person would click them (a pattern sets its sliders; Region
// switches the region first). Only controls the active region shows are matched. Used by the headless exporter
// (headless/export.cjs). configure({Region: 'Lower', Movement: 'Squat', Pattern: 'Knees caving', 'Side by side': true,
// 'Left figure': 'Ideal', Camera: 'Front'}) -> P. An unknown name or value throws and lists what this setup offers.
function shownControls() {
  const shown = c => { for (let g = c.parent; g; g = g.parent) if (g._hidden) return false; return !c._hidden; };
  return gui.controllersRecursive().filter(shown);
}
function configure(settings) {
  for (const [name, value] of Object.entries(settings || {})) {
    const cs = shownControls(), c = cs.find(x => x._name === name);
    if (!c) throw new Error(`no control named "${name}" here; controls: ${[...new Set(cs.map(x => x._name))].join(', ')}`);
    if (c._values && !c._values.includes(value))
      throw new Error(`"${name}" has no option "${value}"; options: ${c._values.join(', ')}`);
    c.setValue(value);
  }
  gui.controllersRecursive().forEach(c => c.updateDisplay());
  dirty = true; update();
  return JSON.parse(JSON.stringify(P));
}
// The controls the active region shows, with their options, for the headless exporter's --list.
function controlList() {
  return shownControls().filter(c => !(c.object && typeof c.object[c.property] === 'function'))
    .map(c => ({ name: c._name, value: c.getValue(), options: c._values ? [...c._values] : undefined }));
}

// solve is the Lower solve (documented in the README), solveUpper the Upper one (the numbers behind its readout).
window.__studio = { P, solve, solveUpper, solveFull, exportFrames, setRegion, configure, controls: controlList, update: () => { dirty = true; },
  get rig() { return rigB; }, get region() { return region.id; } };
