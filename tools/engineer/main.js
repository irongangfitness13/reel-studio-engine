// The Engineer on the phone: the Anatomy Studio's figure, patterns and chain story for one thumb. The figure, its
// maths and GUI folders all come from the Studio's own modules; this file owns the page around them, as the
// Studio's main.js owns its own (layout, update, setCam, repPhase and the frame loop follow it). Pure logic for chips,
// story steps and read lines is in shell.js. `highlight` is a render key only: it lives here, never on P or in a link.
import * as THREE from 'three';
import GUI from 'lil-gui';
import { createStage } from '../anatomy-studio/core/stage.js';
import { loadState, saveState, regionById } from '../anatomy-studio/core/state.js';
import { labelPlace } from '../anatomy-studio/core/labels.js';
import { applyFit, fitFromJson, resetFit } from '../anatomy-studio/core/fit.js';
import { mount as mountBreakdown } from './breakdown.js';
import { mount as mountCapture, saveSessionVideo, saveToAccount } from './capture.js';
import { mount as mountTableResult } from './table-result.js';
import { mount as mountHome } from './home.js';
import { mount as mountSets } from './sets.js';
import { startScreen, openTarget, closeTarget } from './home-logic.js';
import { putSession, getVideo } from './store.js';
import { sessionPattern } from './breakdown-logic.js';
import { videoKey, needsAccountSave, breakdownClip, clipViews, syncFailed, isTableSession, tableResult } from './session.js';
import { parseLaunch, backFor } from './launch.js';
import { lower } from '../anatomy-studio/lower/region.js';
import { upper } from '../anatomy-studio/upper/region.js';
import { full } from '../anatomy-studio/full/region.js';
import { chipsFor, storyFor, selectPattern, stepFigure, highlightFor, readLines, figureLabels } from './shell.js';
import { closeSheet, toggleSheet } from './sheet.js';
import { renderStep, attachSwipe } from './story-view.js';

const REGIONS = [lower, upper, full];
const SCREENS = ['home', 'sets', 'studio'];
const TITLES = { home: 'Engineer', sets: 'Sets', studio: 'Studio' };
const $ = id => document.getElementById(id);

export function start(who) {
  try { run(who); } catch (e) {
    const p = document.createElement('p');
    p.className = 'error';
    p.textContent = `The Engineer could not open. ${e.message}`;
    $('home').hidden = false;
    $('home').replaceChildren(p);
  }
}

function run(who) {
  const P = loadState(location.hash, REGIONS);
  const launch = parseLaunch(location.search);      // a table test asked for by the link, or null
  // A handover from the breakdown carries the client's fit and the camera's yaw. Both stay in P, so Share carries
  // them; the Adjust sheet shows neither.
  if (P.fit && typeof P.fit === 'object') applyFit(fitFromJson(P.fit)); else resetFit();
  let toastTimer;
  function toast(text) {
    const el = $('toast'); el.textContent = text; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
  }

  // ---------- screens: one of home, Sets and Studio shows; Film and the breakdown are overlays over it ----------
  let screenId = 'home';
  let studio = null, studioTried = false;          // the figure, built the first time the Studio opens
  function show(id) {
    screenId = id;
    for (const s of SCREENS) $(s).hidden = s !== id;
    $('title').textContent = TITLES[id];
    $('region').hidden = id !== 'studio';
    if (id === 'sets') sets.refresh();
    // Off the Studio the link no longer carries its state, so a reload opens the home; the Studio writes it again.
    else if (id !== 'studio' && studio) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  }
  function openStudio() {
    show('studio');                                  // shown first: the stage needs a real size
    if (studio) { studio.touch(); return; }
    if (studioTried) return;
    studioTried = true;
    try { studio = initStudio(P, { toast }); } catch (e) {
      const p = document.createElement('p');
      p.className = 'error';
      p.textContent = `The figure could not open. ${e.message}`;
      $('view').replaceChildren(p);
    }
  }

  // ---------- the breakdown (called with { video, review, fit, pose, onConfirm, onSaveVideo, beforeStudio, onClose }) ----
  let breakdown = null;
  function closeBreakdown() {
    breakdown?.dispose(); breakdown = null;
    $('breakdown').hidden = true;
    // The Ideal applied the client's fit module wide; put the shell's own back so the figure matches P and Share.
    if (P.fit && typeof P.fit === 'object') applyFit(fitFromJson(P.fit)); else resetFit();
    studio?.touch();
  }
  function openBreakdown(session) {
    closeBreakdown();
    $('breakdown').hidden = false;                  // shown first: the Ideal's stage needs a real size
    breakdown = mountBreakdown($('breakdown'), {
      video: session.video ?? null, review: session.review, fit: session.fit, pose: session.pose,
      confirmed: session.confirmed ?? null, views: session.views ?? null,
      onConfirm: session.onConfirm ?? (async () => {}),
      // The Studio shell reads its state from the link when the page opens, so the handover is a reload with the link.
      // The session is kept on the phone first, so nothing it holds is lost to the reload.
      onOpenStudio: async hash => {
        try { await session.beforeStudio?.(); } catch (e) { /* the handover still goes ahead */ }
        history.replaceState(null, '', hash); location.reload();
      },
      onSaveVideo: session.onSaveVideo ?? null,
      onClose: () => { closeBreakdown(); session.onClose?.(); },
    });
  }

  // ---------- Film: the capture screen, and the breakdown it opens for an analysed session ----------
  let capture = null, current = null;
  // Closing the Film screen shows the screen under it again; a Sets list under it picks up what was filmed.
  function closeCapture() {
    capture?.dispose(); capture = null; $('capture').hidden = true;
    if (screenId === 'sets') sets.refresh();
  }
  function openCapture(preset = null) {
    closeCapture();
    $('capture').hidden = false;
    capture = mountCapture($('capture'), { who, toast, launch: preset, onClose: closeCapture, onBreakdown: (s, clipId) => showBreakdown(s, clipId, 'capture') });
  }

  // ---------- a read table test's result: `back` is the way back to the client's assessment, or null ----------
  let result = null;
  function closeTableResult() { result?.dispose(); result = null; $('table-result').hidden = true; }
  function openTableResult(session, { back, onSaveVideo, onClose }) {
    closeTableResult();
    $('table-result').hidden = false;
    result = mountTableResult($('table-result'), {
      review: tableResult(session).review, pickedSide: session.typed.side, backHref: back, onSaveVideo,
      onClose: () => { closeTableResult(); onClose(); },
    });
  }

  // Opens the clip just analysed (clipId), or the session's most recently analysed one. With two analysed clips the
  // breakdown carries a Front and Side switch that opens the other. `origin` is the screen it was opened from ('sets'
  // from the Sets list, else the Film screen): Back and Done return there.
  async function showBreakdown(session, clipId, origin = 'capture') {
    current = session;
    const clip = breakdownClip(session, clipId);
    if (!clip) return;
    const video = await getVideo(videoKey(session, clip.clipId)).catch(() => null);
    $('capture').hidden = true;
    const shared = {
      // Save video goes to the device only; a cancelled share shows nothing.
      // The Blob is already loaded, so the tap reaches the share sheet with no wait in between.
      onSaveVideo: video ? () => saveSessionVideo(current, clip.clipId, video).then(next => {
        if (next) { current = next; toast('Saved to this phone'); }
      }) : null,
      onClose: () => {
        if (closeTarget(origin) === 'sets') { closeCapture(); show('sets'); return; }   // the list picks up a confirmed pattern
        if (!capture) openCapture(); $('capture').hidden = false; capture.open(current);
      },
    };
    if (isTableSession(session)) return openTableResult(session, { back: backFor(launch, session), ...shared });
    const views = clipViews(session);
    openBreakdown({
      ...shared,
      video, review: clip.review, fit: session.fit, pose: clip.data,
      confirmed: session.patternConfirmed ? session.pattern?.name : null,
      views: views.length > 1 ? views.map(v => ({ name: v.name, active: v.clipId === clip.clipId, onPick: () => showBreakdown(current, v.clipId, origin) })) : null,
      // Confirm keeps the pattern on the phone and, when the session is on the server, there too.
      onConfirm: async (pattern, studio) => {
        const next = { ...current, pattern: sessionPattern(pattern, studio), patternConfirmed: true };
        current = next;
        await putSession(next);
        if (needsAccountSave(next, who?.api)) {          // the pattern travels in the document
          const { session: saved } = await saveToAccount(who.api, next);
          if (!saved) return 'Kept on this phone. Not saved to your account yet.';
          current = saved;
        } else if (next.remoteId && who?.api) {
          try { await who.api.updateSession(next.remoteId, { pattern: next.pattern }); } catch {
            current = syncFailed(next);                  // the next open, or Save to account, sends it again in full
            await putSession(current).catch(() => {});
            return 'Kept on this phone. Not saved to your account yet.';
          }
        }
      },
      beforeStudio: () => putSession(current),
    });
  }

  // ---------- the screens: home, Sets, Studio; Back ----------
  mountHome($('home'), { who, onFilm: openCapture, onSets: () => show('sets'), onStudio: openStudio });
  const sets = mountSets($('sets'), { api: who?.api ?? null, toast, onOpen: openSet });
  // A set from Sets: a reviewed one opens its breakdown, a read table test its result (sent to the
  // account first when the account lacks it or is behind); one filmed or tracked and never reviewed goes back to the
  // Film screen.
  async function openSet(s) {
    if (openTarget(s) !== 'capture') {
      if (needsAccountSave(s, who?.api)) s = (await saveToAccount(who.api, s)).session ?? s;
      return showBreakdown(s, undefined, 'sets');
    }
    openCapture(); capture.open(s);
  }
  $('back').addEventListener('click', () => {
    const overlay = !$('breakdown').hidden || !!result || !!capture;
    if (!$('breakdown').hidden) closeBreakdown();
    closeTableResult();
    if (capture) closeCapture();
    if (screenId === 'home' && !overlay) location.href = '../';
    else show('home');
  });
  if (startScreen(location.hash) === 'studio') openStudio(); else { show('home'); if (launch) openCapture(launch); }

  window.__engineer = { P, show, openStudio, update: () => studio?.touch(), setRegion: id => { openStudio(); studio?.setRegion(id); },
    step: i => { openStudio(); studio?.step(i); }, openBreakdown, closeBreakdown, get rig() { return studio?.rig; } };
}


// The Studio's figure: the stage, rigs, frame loop, bar, chips, story and the Adjust sheet. Built once, the first time
// the Studio opens; the frame loop idles while the Studio is hidden.
function initStudio(P, { toast }) {
  let yawPending = Number.isFinite(P.yaw) ? P.yaw : null;
  let region = regionById(REGIONS, P.region);
  const view = $('view'), sheet = $('sheet'), card = $('story');
  let { width: W, height: H } = view.getBoundingClientRect();
  const { renderer, scene, camera, controls, ground, resize } =
    createStage(view, { width: Math.max(1, W), height: Math.max(1, H), clear: 0x000000 });
  view.prepend(renderer.domElement);                 // under the labels
  new ResizeObserver(() => {
    ({ width: W, height: H } = view.getBoundingClientRect());
    if (W > 0 && H > 0) resize(W, H);
  }).observe(view);

  // One finger orbits, two zoom (pan is off), a double tap goes back to the region's default view.
  controls.enablePan = false;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  let lastTap = null;
  renderer.domElement.addEventListener('touchend', e => {
    if (e.touches.length) return;
    const t = e.changedTouches[0], now = performance.now();
    if (lastTap && now - lastTap.at < 300 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) { resetCam(); lastTap = null; }
    else lastTap = { at: now, x: t.clientX, y: t.clientY };
  });
  renderer.domElement.addEventListener('dblclick', () => resetCam());

  // Each region's rig pair (compared figure A, the chosen pattern B) is built the first time the region is shown.
  const rigCache = new Map();
  const rigsFor = r => { if (!rigCache.has(r)) rigCache.set(r, [r.makeRig(scene), r.makeRig(scene)]); return rigCache.get(r); };
  let [rigA, rigB] = rigsFor(region);
  let dirty = true, highlight = [], story = null, stepIndex = null;

  // ---------- update / camera / animation (as the Studio's main.js) ---------------------------------------------
  const compareGap = () => region.compareGap ? region.compareGap(P) : .55;
  function layout() {
    const cmp = P.compare, gap = compareGap();
    rigB.root.position.x = cmp ? gap : 0;
    rigA.root.position.x = -gap; rigA.root.visible = cmp;
    $('compareLabels').style.display = cmp ? 'block' : 'none';
  }
  function update(phaseOverride) {
    const pk = region.phaseKey;
    const pB = phaseOverride == null ? P : { ...P, [pk]: phaseOverride };
    rigB.update({ ...pB, highlight });
    if (P.compare) rigA.update({ ...region.paramsFor(P, 'A'), [pk]: pB[pk] });
    ground.visible = P.ground;
    if (phaseOverride == null) commit();
  }
  // The bar and the link follow P once per change, not per rep frame (Safari throttles replaceState).
  function commit() {
    syncBar();
    try { history.replaceState(null, '', '#' + saveState(P)); } catch (e) {}
  }
  function setCam(name) {
    const [pos, tgt] = region.cams(P)[name];
    const close = pos.distanceTo(tgt) < 2;
    const k = P.compare ? (close ? 2.1 : 1.35) * (compareGap() / .55) : 1;
    const off = pos.clone().sub(tgt).multiplyScalar(k);
    if (yawPending != null) { off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yawPending * Math.PI / 180); yawPending = null; }   // the clip's angle, once
    camera.position.copy(tgt.clone().add(off)); controls.target.copy(tgt); controls.update();
  }
  function resetCam() { camState().camera = region.defaultCam; refreshGui(); setCam(region.defaultCam); }
  function labelPositions() {
    if (!P.compare) return;
    const names = figureLabels(region, P);
    for (const [id, rig, name] of [['labA', rigA, names.left], ['labB', rigB, names.right]]) {
      const at = labelPlace(region, P, rig.root.position.x, camera, W, H), el = $(id);
      el.style.left = at.left + 'px';
      el.style.top = at.top == null ? '' : (at.top - $('compareLabels').offsetTop) + 'px';
      el.textContent = name.toUpperCase();
    }
  }
  let t0 = performance.now();
  const repPhase = t => P[region.phaseKey] * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / P.repSeconds));
  const screen = $('studio');
  function frame() {
    requestAnimationFrame(frame);
    if (screen.hidden) return;                       // nothing draws, and the link is left alone, off the Studio
    if (P.playing) { update(repPhase((performance.now() - t0) / 1000)); if (dirty) { commit(); dirty = false; } }
    else if (dirty) { update(); dirty = false; }
    controls.update(); labelPositions();
    renderer.render(scene, camera);
  }

  // ---------- the Adjust sheet: every region's Studio folders, built once ---------------------------------------
  const gui = new GUI({ container: $('gui'), title: 'Adjust' });
  const refreshGui = () => gui.controllersRecursive().forEach(c => c.updateDisplay());
  const touch = () => { dirty = true; if (storyFor(region, P) !== story) resetStory(); else refreshCard(); drawChips(); };
  const regionGui = new Map();
  const camState = () => regionGui.get(region).cam;
  for (const r of REGIONS) {
    const cam = { camera: r.defaultCam };
    const { folders, view: vw0, afterShow } = r.buildGui(gui, P, touch, {
      onPlay: v => { t0 = performance.now(); if (!v) dirty = true; syncBar(); },
      onPosition: () => { layout(); setCam(camState().camera); drawChips(); } });
    const vw = vw0 || gui.addFolder('View');
    const camCtl = vw.add(cam, 'camera', Object.keys(r.cams(P))).name('Camera').onChange(v => { setCam(v); dirty = true; });
    regionGui.set(r, { folders: vw0 ? folders : [...folders, vw], camCtl, cam, afterShow });
  }
  function showRegionFolders() {
    for (const [r, g] of regionGui) for (const f of g.folders) f.show(r === region);
    regionGui.get(region).afterShow?.();
  }
  $('adjust').addEventListener('click', () => toggleSheet(sheet));
  $('sheetClose').addEventListener('click', () => closeSheet(sheet));

  // ---------- the bar: depth, Play, Compare, Share ------------------------------------------------------------
  // The depth slider takes the region's own name for its phase control ('Lift the other leg' for the stance).
  const phaseCtl = () => regionGui.get(region).folders.flatMap(f => f.controllersRecursive()).find(c => c.property === region.phaseKey);
  const phase = $('phase');
  phase.addEventListener('input', () => { P[region.phaseKey] = Number(phase.value); refreshGui(); dirty = true; refreshCard(); });
  const stepNoPlay = () => stepIndex != null && story[stepIndex].play === false;
  function syncBar() {
    phase.value = P[region.phaseKey];
    $('phaseName').textContent = phaseCtl()?._name ?? 'Depth';
    const play = $('play');
    play.disabled = stepNoPlay();
    play.setAttribute('aria-pressed', String(!!P.playing));
    play.textContent = P.playing ? 'Pause' : 'Play';
    $('compare').setAttribute('aria-pressed', String(!!P.compare));
  }
  $('play').addEventListener('click', () => {
    if (stepNoPlay()) return;
    P.playing = !P.playing; t0 = performance.now(); if (!P.playing) dirty = true;
    refreshGui(); syncBar();
  });
  $('compare').addEventListener('click', () => {
    P.compare = !P.compare; layout(); setCam(camState().camera); dirty = true; syncBar(); drawChips();
  });
  $('share').addEventListener('click', async () => {
    const url = location.origin + location.pathname + '#' + saveState(P);
    try {
      if (navigator.share) await navigator.share({ url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Could not share the link'); }
  });

  // ---------- chips and the story -----------------------------------------------------------------------------
  function chipRow(el, lead, active, onPick) {
    el.replaceChildren();
    if (lead) { const s = document.createElement('span'); s.className = 'lead'; s.textContent = lead; el.append(s); }
    for (const name of chipsFor(region, P)) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = name; b.setAttribute('aria-pressed', String(name === active));
      b.addEventListener('click', () => onPick(name));
      el.append(b);
    }
  }
  function drawChips() {
    chipRow($('chips'), null, P[region.presetKey], pick);
    $('beside').hidden = !P.compare;
    if (P.compare) chipRow($('beside'), 'Beside:', P[region.compareKey], name => { P[region.compareKey] = name; refreshGui(); dirty = true; drawChips(); });
  }
  function pick(name) {
    Object.assign(P, selectPattern(P, region, name));
    resetStory(); refreshGui(); dirty = true; drawChips();
  }
  function resetStory() {
    story = storyFor(region, P); stepIndex = story ? 0 : null; highlight = [];
    if (story) showStep(0); else card.replaceChildren();
  }
  function showStep(i) {
    stepIndex = i;
    const step = story[i];
    Object.assign(P, stepFigure(P, step));
    highlight = highlightFor(step);
    update(); dirty = false; refreshGui();
    drawCard();
  }
  function drawCard() {
    const step = story[stepIndex];
    renderStep(card, { index: stepIndex, count: story.length, step, lines: readLines(step, rigB.S, rigB.ms),
      onPrev: () => move(-1), onNext: () => move(1) });
  }
  // A slider moved on a story step: pose rigB now so the card's read lines follow, keeping the step where it is.
  function refreshCard() {
    if (!story || stepIndex == null) return;
    update(); dirty = false; drawCard();
  }
  function move(dir) {
    if (!story) return;
    const i = stepIndex + dir;
    if (i >= 0 && i < story.length) showStep(i);
  }
  attachSwipe(card, move);

  // ---------- region -----------------------------------------------------------------------------------------------
  // Switch the active region (as the Studio's setRegion): stop playing, swap the rigs, show its folders, its default
  // camera; then the chips and the story follow (there is a story only in Lower).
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
    g.camCtl.options(Object.keys(region.cams(P)));
    $('region').value = region.id;
    refreshGui();
    layout();
    setCam(region.defaultCam);
    resetStory(); drawChips();
    dirty = true;
  }
  const sel = $('region');
  for (const r of REGIONS) sel.add(new Option(r.id, r.id));
  sel.value = region.id;
  sel.addEventListener('change', () => setRegion(sel.value));

  showRegionFolders();
  layout();
  setCam(region.defaultCam);
  resetStory();
  drawChips();
  frame();

  return { touch: () => { dirty = true; }, setRegion, step: i => { if (story) showStep(i); }, get rig() { return rigB; } };
}
