// The breakdown screen: the clip with the skeleton (from the first frame) and the fitted Ideal, the Mac page's readout
// (the client, the Ideal, the difference; tap a row to see it), the engine's footage notes, the suggested pattern,
// Confirm and Change, and the handover to the Studio. Body Engineer's own modules do the drawing (no rim pass: that is
// desktop weight). A Show them button turns the screen into the client's face (their figure beside the goal, the
// headline, one cue, the feel check and a Why); the coach's elements hide under data-face, and Coach brings them back.
// All DOM is built inside mount, so this file imports under Node.
import { pxPerM } from '../body-engineer/review.js';
import { renderYaw } from '../body-engineer/camera.js';
import { poseAt } from '../body-engineer/pose.js';
import { draw } from '../body-engineer/skeleton.js';
import { phaseAt, depthPhase } from '../body-engineer/phase.js';
import { Ideal } from '../body-engineer/ideal.js';
import { applyTo, smoothT, holdTransform } from '../body-engineer/align.js';
import { DEFAULTS as LOWER_DEFAULTS } from '../anatomy-studio/lower/model.js';
import { warningLines, patternChoices, patternSummary, studioFor, handover, studioHash, openingPattern, startLayout, LAYOUT_KEY, LAYOUT_LABELS, partsFor, anatomyCaption, anatomyPanes, idealColumn } from './breakdown-logic.js';
import { readoutRows, worstRep, seekTime } from './readout.js';
import { cardFor } from './cards.js';
import { AnatomyPane } from './anatomy-pane.js';
import { TAGS, LEGEND, copyFor, clientPattern, faceNote, faceLayout, clientBlock, whyCard, faceStory, storyPaneSettings, storyPhase } from './client-face-logic.js';
import { renderFace, renderWhy } from './client-face.js';
import { holdAwake } from './awake.js';

const IDEAL_ALPHA = 0.55;

// `confirmed` is the pattern the coach confirmed for the session (or null): the breakdown opens on it, else on the Ideal
// as the Mac page does. `views`, when the
// session has two analysed clips, is [{ name, active, onPick }]: a Front and Side switch above the reads.
export function mount(root, { video, review, fit, pose, confirmed = null, views = null, onConfirm, onOpenStudio, onSaveVideo, onClose }) {
  const doc = root.ownerDocument;
  const el = (tag, props = {}, ...kids) => {
    const n = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) { if (k === 'text') n.textContent = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); }
    n.append(...kids.filter(Boolean));   // a null child is skipped, never written as the text "null"
    return n;
  };
  const button = (text, onClick, props = {}) => { const b = el('button', { type: 'button', text, ...props }); b.addEventListener('click', onClick); return b; };

  const [W, H] = review.size || [1080, 1920];
  const storage = (() => { try { return doc.defaultView?.localStorage || null; } catch { return null; } })();
  let mode = 'beside';   // the starting layout is picked once the Ideal is drawn (below)
  const px = pxPerM(review, fit);
  const choices = patternChoices(review), { lead, also } = patternSummary(review);
  let pattern = openingPattern(review, confirmed), studio = studioFor(review, pattern);
  const copy = copyFor(review);   // the card's client words; no copy, no Show them

  // ---------- the clip, its overlay canvas, the Ideal's host and the timeline ----------
  const stage = el('div', { className: 'bd-stage' });
  stage.style.aspectRatio = `${W} / ${H}`;
  const videoEl = video ? el('video', { playsInline: true, muted: true, preload: 'auto' }) : null;
  const url = video ? URL.createObjectURL(video) : null;
  if (videoEl) { videoEl.muted = true; videoEl.setAttribute('playsinline', ''); videoEl.src = url; stage.append(videoEl); }
  const overlay = el('canvas', { className: 'bd-overlay', width: W, height: H });
  stage.append(overlay);
  // Each figure pane carries its label in data-tag (the CSS shows it): the pattern it shows, or Ideal.
  const idealHost = el('div', { className: 'bd-ideal hidden', 'data-tag': pattern });
  // Anatomy: two Studio Lower figures take the row, the client's pattern on the left and the Ideal on the right.
  const anatomyHost = el('div', { className: 'bd-anatomy hidden', 'data-tag': pattern });
  const anatomyIdealHost = el('div', { className: 'bd-anatomy hidden', 'data-tag': 'Ideal' });
  // The clip and the Ideal share a row: side by side for a portrait clip, one over the other for a landscape one.
  const row = el('div', { className: `bd-row ${W > H ? 'landscape' : 'portrait'}` }, stage, anatomyHost, anatomyIdealHost, idealHost);
  const caption = el('p', { className: 'note bd-caption', hidden: true });
  const timeline = el('canvas', { className: 'bd-timeline', 'aria-label': 'Timeline' });
  const playBtn = button('Play', () => toggle());
  const clock = el('span', { className: 'bd-clock', text: '0.0 s' });
  const layoutGroup = el('div', { className: 'chips bd-layout', role: 'group', 'aria-label': 'Layout' });   // filled below
  const controls = el('div', { className: 'bd-controls' }, playBtn, clock, layoutGroup);

  // ---------- the readout, the engine's footage notes, the pattern ----------
  const readWhen = el('p', { className: 'bd-when', text: 'Whole set' });
  const readBody = el('tbody');
  const readTable = el('table', {}, el('thead', {}, el('tr', {}, ...['Read', 'You', 'Ideal', 'Difference'].map(h => el('th', { scope: 'col', text: h })))), readBody);
  const reads = el('div', { className: 'bd-readout' }, el('h3', { text: 'Reads' }), readWhen, readTable);
  const warnings = warningLines(review);
  const warnBlock = warnings.length ? el('div', { className: 'bd-warnings', role: 'note' }, ...warnings.map(w => el('p', { text: w }))) : null;

  const status = el('p', { className: 'note bd-status', role: 'status' });
  const chips = el('div', { className: 'chips', role: 'group', 'aria-label': 'Pattern', hidden: true });
  const drawChips = () => {
    chips.replaceChildren(...choices.map(name => {
      const b = button(name, () => choose(name), { 'aria-pressed': String(name === pattern) });
      return b;
    }));
  };
  const showing = el('p', { className: 'bd-showing', text: pattern === lead ? '' : `Showing: ${pattern}` });
  const viewSwitch = views && views.length > 1 ? el('div', { className: 'chips bd-views', role: 'group', 'aria-label': 'View' },
    ...views.map(v => button(v.name, () => { if (!v.active) v.onPick(); }, { 'aria-pressed': String(!!v.active) }))) : null;
  const card = el('div', { className: 'bd-pattern' }, el('h3', { text: 'Pattern' }), el('p', { className: 'bd-lead', text: lead }),
    also ? el('p', { className: 'note', text: `Also showing: ${also}` }) : null, showing);
  const confirmBtn = button('Confirm', async () => {
    confirmBtn.disabled = true;
    try { const note = await onConfirm?.(pattern, studio); status.textContent = typeof note === 'string' ? note : `Saved: ${pattern}`; } catch (e) { status.textContent = 'Could not save the pattern.'; }
    confirmBtn.disabled = false;
  });
  const changeBtn = button('Change', () => { chips.hidden = !chips.hidden; changeBtn.setAttribute('aria-expanded', String(!chips.hidden)); }, { 'aria-expanded': 'false' });
  const studioBtn = button('Open in Studio', () => onOpenStudio?.(studioHash(handover(review, fit, pattern))));
  const saveBtn = video && onSaveVideo ? button('Save video', async () => {
    saveBtn.disabled = true;
    try { await onSaveVideo(); } catch (e) { status.textContent = 'Could not save the video.'; }
    saveBtn.disabled = false;
  }) : null;
  const doneBtn = button('Done', () => onClose?.());
  const actions = el('div', { className: 'bd-actions' }, confirmBtn, changeBtn, studioBtn, ...(saveBtn ? [saveBtn] : []), doneBtn);
  // The top bar, as the Film screen's: Back goes where Done goes, the screen the breakdown was opened from.
  const backBtn = button('\u25C0\uFE0E', () => onClose?.(), { className: 'back', 'aria-label': 'Back' });
  const head = el('div', { className: 'bd-head' }, backBtn, el('h2', { text: 'Breakdown' }));

  // ---------- the client face: Show them (added once the Ideal is drawn), the note under it, the block and Coach ----------
  // Coach and the block sit last: on the face every coach element between the timeline and them is hidden.
  let face = null, awake = null, story = null, storyPh = null, storyParts = null, wasPlaying = false;
  const noteEl = el('p', { className: 'note bd-face-note', text: faceNote(review, pattern) });
  const coachBtn = button('Coach', exitFace, { className: 'bd-coach', 'aria-label': 'Back to the coach view' });
  const faceEl = el('div', { className: 'bd-face' });

  root.replaceChildren(head, row, caption, controls, noteEl, timeline, ...(viewSwitch ? [viewSwitch] : []), reads, ...(warnBlock ? [warnBlock] : []), card, chips, actions, status, coachBtn, faceEl);

  // ---------- the Ideal ----------
  let ideal = null;
  try {
    if (studio) {
      ideal = new Ideal(idealHost, fit, studio, { ...review.camera, yaw_deg: renderYaw(review.camera) });   // the angle the Studio gets in the handover
      ideal.setScale(px, H);
      ideal.stage.controls.addEventListener('change', () => { dirty = true; });   // an orbit beside the clip draws while paused
    }
  } catch (e) { ideal = null; idealHost.hidden = true; status.textContent = 'The Ideal could not be drawn here. The skeleton still shows.'; }

  // ---------- the layout chips: Anatomy needs the card's Studio figure and a drawn Ideal beside it ----------
  const hasStudio = !!(cardFor(review.exercise)?.studio && ideal);
  mode = startLayout(storage ? storage.getItem(LAYOUT_KEY) : null, hasStudio);
  const layouts = Object.keys(LAYOUT_LABELS).filter(m => m !== 'anatomy' || hasStudio);
  const layoutBtns = layouts.map(m => button(LAYOUT_LABELS[m], () => applyLayout(m), { 'aria-pressed': String(m === mode) }));
  layoutGroup.append(...layoutBtns);
  // The face needs a drawn Ideal (the goal beside the client) and the card's words for the pattern it would show.
  const canShow = () => !!clientBlock(copy, clientPattern(review, pattern));
  const showBtn = ideal && copy ? button('Show them', enterFace) : null;
  if (showBtn) { controls.append(showBtn); showBtn.hidden = !canShow(); }

  // ---------- the readout table: the Ideal read at its own bottom, as the Mac page does ----------
  // Solved once per open from the Ideal's own settings (after the Ideal applied the client's fit), never from the
  // pattern the figure shows: the column the client is judged against does not follow the chips or the layout.
  let idealReads = null, lit = [], litKey = null, tableKey = null;
  try { idealReads = ideal ? idealColumn(review) : null; } catch { idealReads = null; }

  // ---------- the Anatomy panes: built the first time Anatomy is shown ----------
  // Two Studio Lower figures, the pattern and the Ideal, at one scale: both cameras fit the box that holds both.
  let panes = null;
  const ensurePanes = () => {
    if (panes) return panes;
    const built = [];
    try {
      const yaw = renderYaw(review.camera);
      for (const [i, p] of anatomyPanes(review, pattern).entries()) {
        const pane = new AnatomyPane(i === 0 ? anatomyHost : anatomyIdealHost, p.settings, yaw);
        pane.onChange = () => { dirty = true; };
        built.push(pane);
      }
      panes = built;
    } catch (e) {
      for (const p of built) p.dispose();
      panes = null; status.textContent = 'The anatomy figure could not be drawn here.';
    }
    return panes;
  };
  const fitPanes = () => {
    if (!panes) return;
    const box = panes[0].box().union(panes[1].box());
    for (const p of panes) p.resize(box);
  };

  // Lay the Ideal out: beside the clip at the client's scale, over it (then its stage renders off screen at a fixed
  // size and the overlay draws it onto the clip), or beside the anatomy figure with the clip out of sight (it keeps
  // playing: both figures follow its clock). Re-framing happens after the hosts have their new size.
  function applyLayout(m, keep = true) {
    if (m === 'anatomy' && !ensurePanes()) {   // no figure to draw (no WebGL, or the phone is out of contexts): Beside, no chip
      const chip = layoutBtns[layouts.indexOf('anatomy')]; if (chip) chip.hidden = true;
      return applyLayout('beside', false);
    }
    mode = m;
    const anatomy = m === 'anatomy', aspect = W > H ? '3 / 4' : `${W} / ${H}`;
    row.classList.toggle('anatomy', anatomy);
    stage.classList.toggle('away', anatomy);
    for (const h of [anatomyHost, anatomyIdealHost]) { h.className = anatomy ? 'bd-anatomy' : 'bd-anatomy hidden'; h.style.aspectRatio = aspect; }
    // The whole body Ideal steps aside in Anatomy (the two Lower figures take the row) and in Over (drawn on the clip).
    idealHost.className = m === 'beside' ? 'bd-ideal beside' : 'bd-ideal hidden';
    if (m !== 'overlay') { idealHost.style.aspectRatio = `${W} / ${H}`; idealHost.style.width = ''; idealHost.style.height = ''; }
    else { idealHost.style.aspectRatio = ''; idealHost.style.width = '480px'; idealHost.style.height = `${Math.round(480 * H / W)}px`; }
    caption.hidden = !anatomy;
    caption.textContent = anatomy ? anatomyCaption(pattern) : '';
    for (const [i, k] of layouts.entries()) layoutBtns[i].setAttribute('aria-pressed', String(k === m));
    if (ideal) { ideal.setMode(m === 'overlay' ? 'overlay' : 'beside'); ideal.resize(); }
    if (anatomy) fitPanes();
    tf = null; hold = null; dirty = true;
    if (keep) try { storage?.setItem(LAYOUT_KEY, m); } catch { /* private mode: the pick lasts this screen */ }
  }

  // A fresh pattern on the whole body figure, nothing left over from the last.
  const setIdealStudio = s => { if (ideal && s) { ideal.studio = s; ideal.setStudio({ ...LOWER_DEFAULTS, ...s }); } };
  function choose(name) {
    pattern = name; studio = studioFor(review, name);
    setIdealStudio(studio);
    showing.textContent = name === lead ? '' : `Showing: ${name}`;
    idealHost.setAttribute('data-tag', name); anatomyHost.setAttribute('data-tag', name);
    // The readout's Ideal column stays as solved at open; in Anatomy only the left figure takes the pattern.
    if (panes) { panes[0].setSettings(anatomyPanes(review, name)[0].settings); if (mode === 'anatomy') fitPanes(); }
    if (mode === 'anatomy') caption.textContent = anatomyCaption(name);
    noteEl.textContent = faceNote(review, name);
    if (face) drawFace(); else if (showBtn) showBtn.hidden = !canShow();
    drawChips(); dirty = true;
  }

  // The client face: the pattern their body can show, their figure tagged You beside The goal, the screen kept on.
  // The whole body figure is tagged The goal, so it draws the Ideal in every layout (hidden under Anatomy, shown in
  // Beside or Over); the Anatomy panes keep the client's pattern on the left. The layout chips are hidden on the face.
  function enterFace() {
    if (face || !canShow()) return;
    face = { mode, pattern };
    const shown = clientPattern(review, pattern); if (shown !== pattern) choose(shown);
    setIdealStudio(studioFor(review, 'Ideal'));
    root.dataset.face = 'client';
    anatomyHost.setAttribute('data-tag', TAGS.you); anatomyIdealHost.setAttribute('data-tag', TAGS.goal); idealHost.setAttribute('data-tag', TAGS.goal);
    applyLayout(faceLayout(hasStudio), false);
    awake = holdAwake(doc);
    showBtn.hidden = true;   // only reachable from Show them, so the button exists
    drawFace();
  }
  function drawFace() {
    const block = clientBlock(copy, pattern);
    if (!block) { faceEl.replaceChildren(); return; }
    renderFace(faceEl, { block, legend: mode === 'anatomy' ? LEGEND : '', onWhy: openWhy });
  }
  // Why: the Studio story on the client's own figure with the clock paused (only when the Anatomy panes are drawn),
  // else the card.
  function openWhy() {
    story = faceStory(review, pattern, hasStudio && mode === 'anatomy');
    if (story) { wasPlaying = playing; if (playing) toggle(); root.dataset.story = 'on'; showStep(0); }
    else { const card = whyCard(review, copy, pattern); if (card) renderWhy(faceEl, { card, onBack: closeWhy }); }
  }
  function showStep(i) {
    const step = story[i];
    storyPh = storyPhase(step); storyParts = [...step.highlight]; if (panes) panes[0].setSettings(storyPaneSettings(review, pattern, step));
    dirty = true;
    renderWhy(faceEl, { story, index: i, onStep: showStep, onBack: closeWhy });
  }
  // Back to the cue: the story's pose and highlight go, the left pane gets its pattern back, the clock runs if it ran.
  function closeWhy() {
    storyPh = null; storyParts = null; story = null;
    if (panes) panes[0].setSettings(anatomyPanes(review, pattern)[0].settings);
    delete root.dataset.story;
    if (wasPlaying) { wasPlaying = false; toggle(); }
    dirty = true;
    if (face) drawFace();
  }
  // Coach: the saved layout, pattern and pane tags come back, and the coach's pattern goes back on the whole body figure
  // (the face drew the Ideal there). The face marks go first and face is cleared before anything redraws, so a throw
  // further on can never leave the coach on the client's screen.
  function exitFace() {
    if (!face) return;
    delete root.dataset.face; delete root.dataset.story;
    const saved = face; face = null;
    closeWhy();
    awake?.release(); awake = null;
    choose(saved.pattern);
    idealHost.setAttribute('data-tag', pattern); anatomyHost.setAttribute('data-tag', pattern); anatomyIdealHost.setAttribute('data-tag', 'Ideal');
    applyLayout(saved.mode, false);
    showBtn.hidden = !canShow(); faceEl.replaceChildren();
  }
  drawChips();

  // ---------- time: the video's own, or a clock when there is no picture ----------
  let useVideo = !!videoEl, manualT = 0, last = performance.now(), playing = false, dragging = false, heldRep = null, dirty = true, tf = null, tfT = null, hold = null, raf = 0, gone = false;
  const now = () => (useVideo ? videoEl.currentTime || 0 : manualT);
  const setTime = t => { if (useVideo) videoEl.currentTime = t; else manualT = t; dirty = true; };
  const seek = t => setTime(Math.max(0, Math.min(review.duration, t)));
  function toggle() {
    playing = !playing;
    if (playing) heldRep = null;   // playing on: the rep follows the cursor again
    if (useVideo) { if (playing) videoEl.play().catch(() => { playing = false; sync(); }); else videoEl.pause(); }
    sync();
  }
  const sync = () => { playBtn.textContent = playing ? 'Pause' : 'Play'; playBtn.setAttribute('aria-pressed', String(playing)); };
  if (videoEl) {
    videoEl.addEventListener('ended', () => { playing = false; sync(); });
    videoEl.addEventListener('seeked', () => { dirty = true; });
    videoEl.addEventListener('error', () => {      // a format this browser cannot play: the skeleton carries on without the picture
      useVideo = false; videoEl.hidden = true; manualT = 0; playing = false; sync();
      status.textContent = 'This browser cannot play the clip. The skeleton still shows.';
    });
  }

  // ---------- what is drawn at time t (Body Engineer's drawing, no rim): the skeleton and the Ideal from frame one ----------
  const phaseNow = t => {
    const d = depthPhase(poseAt(pose, t), review.hip_levels);
    if (d != null) return d;
    const rep = review.reps.find(r => t >= r.start && t < r.end);
    return rep ? phaseAt(rep, t) : 0;
  };
  const mid = (lm, a, b) => (lm && lm[a] && lm[b] ? { x: ((lm[a][0] + lm[b][0]) / 2) * W, y: ((lm[a][1] + lm[b][1]) / 2) * H } : null);

  function drawIdealOverlay(ctx, lm, t) {
    const pelvis = mid(lm, 'lHip', 'rHip'), shoulder = mid(lm, 'lShoulder', 'rShoulder');
    if (!playing || !tf || tfT == null || Math.abs(t - tfT) > 0.3) { tf = null; hold = null; }   // smooth in playback, exact on a still
    let T = null;
    if (pelvis && shoulder) T = tf = smoothT(tf, ideal.overlayTransform(pelvis, shoulder, px), 0.4);
    hold = holdTransform(hold, T, t);
    if (!hold) return;
    const { w, h } = ideal.size();
    ctx.save(); applyTo(ctx, hold.tf); ctx.globalAlpha = IDEAL_ALPHA; ctx.drawImage(ideal.canvas, 0, 0, w, h); ctx.restore();
  }

  function drawOverlay(t) {
    const ctx = overlay.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const lm = poseAt(pose, t);
    if (ideal && mode === 'overlay') {
      drawIdealOverlay(ctx, lm, t);
      tfT = t;
    }
    // No read labels on the picture: the figure's numbers are in the table below, in inches and degrees.
    draw(ctx, lm, [W, H], {}, { alpha: 1, thresholds: review.thresholds || {}, height_m: fit && fit.height_m, pxPerM: px, highlight: lit });
  }

  function drawTimeline(t) {
    const dpr = root.ownerDocument.defaultView?.devicePixelRatio || 1, r = timeline.getBoundingClientRect();
    const cw = Math.round(r.width * dpr), ch = Math.round(r.height * dpr);
    if (timeline.width !== cw || timeline.height !== ch) { timeline.width = cw; timeline.height = ch; }
    const ctx = timeline.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = r.width, h = r.height, dur = review.duration || 1, x = v => 8 + (v / dur) * (w - 16), top = 6, bot = h - 6;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#26272b'; ctx.fillRect(8, top, w - 16, bot - top);
    for (const rep of review.reps) {
      ctx.fillStyle = 'rgba(212,184,150,.45)'; ctx.fillRect(x(rep.start), top + 3, Math.max(1, x(rep.end) - x(rep.start)), bot - top - 6);
      ctx.fillStyle = '#D4B896'; ctx.fillRect(x(rep.hold[0]), top + 3, Math.max(2, x(rep.hold[1]) - x(rep.hold[0])), bot - top - 6);
    }
    ctx.strokeStyle = '#A82323'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x(t), 0); ctx.lineTo(x(t), h); ctx.stroke();
  }

  let shownT = -1;
  function render(t) {
    shownT = t;
    clock.textContent = `${t.toFixed(1)} s`;
    const anatomy = mode === 'anatomy' && panes;
    if (ideal && !anatomy) { ideal.update(phaseNow(t)); ideal.highlight(lit); ideal.render(); }   // update re-solves and drops the tint: light it again
    if (anatomy) {   // both Lower figures on the clip's clock, the lit part on both; the clip is out of sight
      const parts = storyParts ?? partsFor(lit), ph = storyPh ?? phaseNow(t);   // a Why story step poses and lights the figures
      for (const p of panes) { p.highlight(parts); p.update(ph); p.render(); }
    } else drawOverlay(t);
    drawTimeline(t); renderReadout(t);
  }

  // The rep under the cursor while it plays or is scrubbed; the rep a tapped row went to while the clip sits there;
  // else the whole set.
  const repNow = t => { if (!playing && !dragging) return heldRep; const i = review.reps.findIndex(r => t >= r.start && t < r.end); return i < 0 ? null : i; };
  function renderReadout(t) {
    const repIdx = repNow(t), key = `${repIdx}|${lit.join()}`;
    if (key === tableKey) return;
    tableKey = key;
    readWhen.textContent = repIdx == null ? 'Whole set' : `Rep ${repIdx + 1}`;
    const focused = readBody.contains(doc.activeElement) ? doc.activeElement.closest('tr') : null;   // the rebuild must not drop a keyboard user
    readBody.replaceChildren(...readoutRows(review, repIdx, idealReads).map(readRow));
    if (focused) [...readBody.rows].find(tr => tr.dataset.read === focused.dataset.read && tr.dataset.side === focused.dataset.side)?.focus({ preventScroll: true });
  }
  function readRow(r) {
    const on = litKey === `${r.id}|${r.side}`;
    const tr = el('tr', { role: 'button', tabIndex: 0, className: [r.red ? 'over' : '', on ? 'lit' : ''].filter(Boolean).join(' '), 'aria-pressed': String(on), 'data-read': r.id, 'data-side': r.side ?? '' },
      el('th', { scope: 'row', text: r.label }), el('td', { text: r.client }), el('td', { text: r.ideal }), el('td', { text: r.diff }));
    const pick = () => showRead(r);
    tr.addEventListener('click', pick);
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    return tr;
  }
  // A tapped row: the clip goes to that read's worst rep and holds there, and its segment lights on both figures.
  function showRead(r) {
    const i = worstRep(review, r.id, r.side), t = seekTime(review, i);
    if (playing) toggle();
    if (t != null) seek(t);
    heldRep = i;   // the seek counts as a scrub: the table shows that rep while the clip sits there
    lit = [r.segment]; litKey = `${r.id}|${r.side}`; tableKey = null; dirty = true;
  }
  function tick() {
    if (gone) return;
    raf = requestAnimationFrame(tick);
    const nowMs = performance.now(), dt = (nowMs - last) / 1000; last = nowMs;
    if (!useVideo && playing) {
      manualT += dt;
      if (manualT >= review.duration) { playing = false; manualT = 0; sync(); }
    }
    const t = now();
    if (dirty || playing || t !== shownT) { dirty = false; render(t); }
  }

  // The timeline scrubs by finger or mouse.
  const scrub = e => { const r = timeline.getBoundingClientRect(); seek(((e.clientX - r.left - 8) / (r.width - 16)) * review.duration); };
  timeline.addEventListener('pointerdown', e => { dragging = true; heldRep = null; timeline.setPointerCapture?.(e.pointerId); scrub(e); });
  timeline.addEventListener('pointermove', e => { if (dragging) scrub(e); });
  timeline.addEventListener('pointerup', () => { dragging = false; dirty = true; });
  const onResize = () => { if (ideal) { ideal.resize(); } if (mode === 'anatomy') fitPanes(); dirty = true; };
  const view = doc.defaultView;
  view?.addEventListener('resize', onResize);
  const onVisible = () => { if (doc.visibilityState === 'visible') awake?.again(); };   // the phone drops the lock when hidden
  doc.addEventListener('visibilitychange', onVisible);

  applyLayout(mode, false);   // after the time state exists: it clears the overlay's held transform. Not kept: a card
  // without a Studio figure opens Beside and must not overwrite a saved Anatomy
  sync();
  raf = requestAnimationFrame(tick);

  return {
    dispose() {
      gone = true; cancelAnimationFrame(raf);
      view?.removeEventListener('resize', onResize);
      doc.removeEventListener('visibilitychange', onVisible);
      awake?.release(); awake = null;
      delete root.dataset.face; delete root.dataset.story;   // #breakdown outlives this mount
      if (videoEl) { videoEl.pause(); videoEl.removeAttribute('src'); videoEl.load?.(); }
      if (url) URL.revokeObjectURL(url);
      if (ideal) ideal.dispose();
      for (const p of panes ?? []) p.dispose();   // their WebGL contexts go too: a second open must not run out of them
      root.replaceChildren();
    },
  };
}
