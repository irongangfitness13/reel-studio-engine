// Body Engineer page: loads a session next to its video, draws the skeleton over it on the schedule, timeline strip.
import { loadReview, pxPerM, defaultMode, pickStudio, planShow } from './review.js';
import { overlaySchedule } from './schedule.js';
import { poseAt } from './pose.js';
import { draw } from './skeleton.js';
import { phaseAt, depthPhase } from './phase.js';
import { Ideal } from './ideal.js';
import { applyTo, smoothT, holdTransform, figureBounds } from './align.js';
import { createPanel } from './panel.js';
import { outlineAlpha } from './outline.js';
import { exportOverlay, exportStudioFrames, exportLesson, reviewCommand, lessonCommand } from './export.js';

const FADE = 0.5;
const $ = (id) => document.getElementById(id);
const video = $('video'), overlay = $('overlay'), tl = $('timeline'), drop = $('drop');

export const S = { files: null, video: null, fit: null, review: null, pose: null, plan: null, schedule: null, cleanReps: 3, px: null, t: 0, url: null,
  ideal: null, show: 'ideal', mode: 'overlay', replayMode: 'auto', repIdx: null, looping: false, tf: null, tfT: null, glowAtSpeed: false };

const panel = createPanel($('panel'), { S, setCleanReps: (n) => setCleanReps(n), setMode: (m) => setMode(m), setShow: (s) => setShow(s), setReplay: (m) => setReplay(m), changed: () => update(),
  exportOverlay: () => exportOverlay(window.__engineer), exportIdeal: () => exportStudioFrames(window.__engineer), exportLesson: () => exportLesson(window.__engineer),
  command: () => (S.plan ? lessonCommand(S) : reviewCommand(S)) });

const repIndexAt = (t) => { const i = S.review.reps.findIndex((r) => t >= r.start && t < r.end); return i < 0 ? null : i; };
const repAt = (t) => {
  const i = repIndexAt(t);
  return i == null ? null : { rep: S.review.reps[i], reads: S.review.reads.per_rep[i] || {} };
};

// Replay: the overlay belongs to the replayed pass only. While the video plays that is the loop after the raw pass
// (S.looping); paused, scrubbing the stretch shows it too. The page previews what the review MP4 does.
const inReplay = (sch, t) => !!sch.replay && (S.looping || video.paused) && t >= sch.replay.from && t <= sch.replay.to;

// 0..1 opacity of the skeleton at time t under the schedule.
function skeletonAlpha(t) {
  const sch = S.schedule;
  if (!sch) return 0;
  if (sch.mode === 'replay') return inReplay(sch, t) ? 1 : 0;
  if (sch.skeleton_in == null || t < sch.skeleton_in) return 0;
  return Math.min(1, (t - sch.skeleton_in) / FADE);
}

// Is the Ideal on screen at t? Live: from ideal_in on. Replay: through the replayed stretch only, on the replay pass.
function idealVisible(t) {
  const sch = S.schedule;
  if (!sch) return false;
  if (sch.mode === 'replay') return inReplay(sch, t);
  return sch.ideal_in != null && t >= sch.ideal_in;
}
const phaseNow = (t) => {
  const d = depthPhase(poseAt(S.pose, t), S.review.hip_levels);
  if (d != null) return d;
  const rep = S.review.reps.find((r) => t >= r.start && t < r.end); return rep ? phaseAt(rep, t) : 0;
};
const mid = (lm, a, b, W, H) => (lm && lm[a] && lm[b]
  ? { x: ((lm[a][0] + lm[b][0]) / 2) * W, y: ((lm[a][1] + lm[b][1]) / 2) * H } : null);

// Overlay mode: the Ideal's 3D canvas drawn onto the video canvas at the client's scale (px_per_m), its pelvis on
// the client's, not turned (ideal.overlayTransform), alpha .55, smoothed (exponential .4) over the
// frames; reset on a jump in time.
function drawIdealOverlay(ctx, lm) {
  const ideal = S.ideal, W = overlay.width, H = overlay.height;
  const pelvis = mid(lm, 'lHip', 'rHip', W, H), shoulder = mid(lm, 'lShoulder', 'rShoulder', W, H);
  if (video.paused || !S.tf || S.tfT == null || Math.abs(S.t - S.tfT) > 0.3) { S.tf = null; S.hold = null; }   // smooth playback only; stills land exactly
  let T = null;
  if (pelvis && shoulder) T = S.tf = smoothT(S.tf, ideal.overlayTransform(pelvis, shoulder, S.px), 0.4);
  S.hold = holdTransform(S.hold, T, S.t);       // a dropped landmark keeps the last placement for half a second
  if (!S.hold) return;
  T = S.hold.tf;
  const { w, h } = ideal.size();
  // the figure on a scratch canvas the size of the overlay, then its 2 px rim (as the export), then onto the video.
  // The rim pass reads and writes only the figure's box (OUTLINE_PAD covers the rim and the edge's antialiasing):
  // a whole 4K frame per animation frame is too slow, and outside the box there is nothing to outline.
  const box = figureBounds(T, w, h, OUTLINE_PAD, W, H);
  if (!box) return;
  if (!scratch) { scratch = document.createElement('canvas'); scratchCtx = scratch.getContext('2d', { willReadFrequently: true }); }
  if (scratch.width !== W || scratch.height !== H) { scratch.width = W; scratch.height = H; }
  scratchCtx.setTransform(1, 0, 0, 1, 0, 0); scratchCtx.clearRect(box.x, box.y, box.w, box.h);
  scratchCtx.save(); applyTo(scratchCtx, T); scratchCtx.globalAlpha = 0.55;
  scratchCtx.drawImage(ideal.canvas, 0, 0, w, h);
  scratchCtx.restore();
  const img = scratchCtx.getImageData(box.x, box.y, box.w, box.h);
  scratchCtx.putImageData(new ImageData(outlineAlpha(img.data, box.w, box.h, 2), box.w, box.h), box.x, box.y);
  ctx.drawImage(scratch, box.x, box.y, box.w, box.h, box.x, box.y, box.w, box.h);
}
const OUTLINE_PAD = 4;      // the 2 px rim plus the drawn figure's antialiased edge, with a pixel to spare
let scratch = null, scratchCtx = null;

function drawOverlay() {
  const ctx = overlay.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (!S.review) return;
  const lm = poseAt(S.pose, S.t), cur = repAt(S.t);
  if (S.ideal && S.mode === 'overlay') {
    if (idealVisible(S.t)) drawIdealOverlay(ctx, lm); else { S.tf = null; S.hold = null; }
    S.tfT = S.t;
  }
  const alpha = skeletonAlpha(S.t);
  if (alpha <= 0) return;
  draw(ctx, lm, [overlay.width, overlay.height], cur ? cur.reads : {},
    { alpha, thresholds: S.review.thresholds || {}, height_m: S.fit && S.fit.height_m, pxPerM: S.px, highlight: S.lit });
}

function drawTimeline() {
  const dpr = window.devicePixelRatio || 1, r = tl.getBoundingClientRect();
  if (tl.width !== Math.round(r.width * dpr) || tl.height !== Math.round(r.height * dpr)) {
    tl.width = Math.round(r.width * dpr); tl.height = Math.round(r.height * dpr);
  }
  const ctx = tl.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = r.width, h = r.height;
  ctx.clearRect(0, 0, w, h);
  if (!S.review) return;
  const dur = S.review.duration, x = (t) => 8 + (t / dur) * (w - 16), top = 6, bot = h - 18;
  ctx.fillStyle = '#26272b'; ctx.fillRect(8, top, w - 16, bot - top);
  S.review.reps.forEach((rep, i) => {
    ctx.fillStyle = i < S.cleanReps ? 'rgba(212,184,150,.28)' : 'rgba(212,184,150,.55)';
    ctx.fillRect(x(rep.start), top + 4, Math.max(1, x(rep.end) - x(rep.start)), bot - top - 8);
    ctx.fillStyle = '#D4B896'; ctx.fillRect(x(rep.hold[0]), top + 4, Math.max(2, x(rep.hold[1]) - x(rep.hold[0])), bot - top - 8);
    ctx.fillStyle = '#9a968e'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(rep.index), (x(rep.start) + x(rep.end)) / 2, h - 5);
  });
  const sch = S.schedule;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
  if (sch && sch.skeleton_in != null) {          // the clean-reps boundary: the skeleton comes in here
    ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x(sch.skeleton_in), 0); ctx.lineTo(x(sch.skeleton_in), bot + 4); ctx.stroke(); ctx.setLineDash([]);
  } else if (sch && sch.replay) {
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x(sch.replay.from), top, x(sch.replay.to) - x(sch.replay.from), bot - top);
  }
  ctx.strokeStyle = '#A82323'; ctx.lineWidth = 2;  // cursor
  ctx.beginPath(); ctx.moveTo(x(S.t), 0); ctx.lineTo(x(S.t), bot + 4); ctx.stroke();
}

export function update() {
  S.t = video.currentTime || 0;
  $('tnow').textContent = S.t.toFixed(1);
  if (S.review) { S.repIdx = repIndexAt(S.t); const lit = panel.update(); S.lit = S.glowAtSpeed ? lit : []; }
  if (S.ideal && S.review) { S.ideal.update(phaseNow(S.t)); S.ideal.highlight(S.lit); S.ideal.render(); }
  drawOverlay();
  drawTimeline();
}

export function seek(t) {
  S.looping = false;                        // the user took over: no more replay loop until the next raw pass ends
  const dur = S.review ? S.review.duration : (video.duration || 0);
  video.currentTime = Math.max(0, Math.min(dur, t));
  S.t = video.currentTime;
  update();
}

const rebuildSchedule = () => {
  const mode = { auto: 'auto', always: 'replay', never: 'live' }[S.replayMode] || 'auto';
  S.schedule = overlaySchedule(S.review.reps, S.cleanReps, S.review.duration, mode);
};
export function setCleanReps(n) {
  S.cleanReps = Math.max(1, Math.min(5, n | 0));
  if (S.review) rebuildSchedule();
  panel.sync();
  update();
}
export function setReplay(mode) {
  S.replayMode = mode; S.looping = false;
  if (S.review) rebuildSchedule();
  panel.sync(); update();
}

export async function load(files) {
  const err = $('err');
  try {
    const got = await loadReview(files);
    const px = pxPerM(got.review, got.fit), mode = defaultMode(got.review);
    const show = planShow(got.plan);                           // the plan's --show, so the exported frames follow the plan
    const ideal = buildIdeal(got.fit, got.review, px, mode, show);   // throws before S changes: a failed load keeps the last session
    if (S.ideal) S.ideal.dispose();
    if (S.url) URL.revokeObjectURL(S.url);
    S.url = null;
    Object.assign(S, { files, video: got.video, fit: got.fit, review: got.review, pose: got.pose, plan: got.plan, px, mode, ideal, show,
      tf: null, looping: false });
    S.cleanReps = Math.max(1, Math.min(5, got.review.clean_reps ?? 3));
    S.replayMode = 'auto'; S.lit = [];
    rebuildSchedule();
    panel.rebuild();
    const [w, h] = got.review.size;
    overlay.width = w; overlay.height = h;           // canvas in the video's own pixels, scaled with it by CSS
    if (got.video) { S.url = URL.createObjectURL(got.video); video.src = S.url; }
    else { video.removeAttribute('src'); video.load(); }   // no stale picture under the new skeleton
    $('info').textContent = `${got.review.exercise || ''} · ${got.review.view || ''} · ${got.review.reps.length} reps`;
    err.textContent = '';
    drop.classList.add('hidden'); $('reload').hidden = false;
    update();
  } catch (e) {
    err.textContent = e.message;
    drop.classList.remove('hidden');
  }
}

// The Ideal lives in #view; built per session from the Ideal's Studio sliders (or the fault pattern's, per S.show) (null without one). On a
// failure the half-built stage is removed and the current Ideal's fit put back (applyFit is module-wide), then it throws.
function buildIdeal(fit, review, px, mode, show) {
  const view = $('view'), had = new Set(view.children);
  const studio = pickStudio(review.suggestion, show);
  if (!studio) return null;
  try {
    const ideal = new Ideal(view, fit, studio, review.camera);
    ideal.setScale(px, review.size[1]);
    ideal.setMode(mode);
    return ideal;
  } catch (e) {
    for (const c of [...view.children]) if (!had.has(c)) c.remove();
    if (S.ideal) S.ideal.setFit(S.ideal.fitJson);
    throw new Error(`The Ideal could not be built: ${e.message}`);
  }
}
export function setMode(mode) {
  S.mode = mode; panel.sync();
  if (S.ideal) S.ideal.setMode(mode);
  update();
}
// Show: 'ideal' (the Ideal preset) or 'fault' (the client's suggested pattern). Swaps the figure's settings in place.
export function setShow(show) {
  S.show = show === 'fault' ? 'fault' : 'ideal';
  const studio = S.ideal && pickStudio(S.review && S.review.suggestion, S.show);
  if (studio) { S.ideal.studio = studio; S.ideal.setStudio(studio); }
  panel.rebuild();
  update();
}
new ResizeObserver(() => { if (S.ideal) { S.ideal.resize(); update(); } }).observe($('view'));

// Replay mode simulates the replay: after the raw pass, loop the replayed stretch (skeleton + Ideal) while playing.
video.addEventListener('ended', () => {
  const rp = S.schedule && S.schedule.mode === 'replay' && S.schedule.replay;
  if (!rp) return;
  S.looping = true; video.currentTime = rp.from; video.play().catch(() => {});
});

// frame loop: the video drives time
const tick = () => {
  const rp = S.schedule && S.schedule.replay;
  if (S.looping && rp && !video.paused && video.currentTime >= rp.to) video.currentTime = rp.from;
  if (S.review && (!video.paused || S.t !== video.currentTime)) update(); requestAnimationFrame(tick); };
requestAnimationFrame(tick);
video.addEventListener('seeked', update);
video.addEventListener('error', () => {           // a format this browser can't play (HEVC .mov in some browsers)
  if (!S.video || !video.getAttribute('src')) return;
  $('err').textContent = `This browser cannot decode ${S.video.name}. Convert it to H.264 MP4, or try Safari.`;
  drop.classList.remove('hidden');
});
video.addEventListener('loadedmetadata', update);

// timeline click / drag to seek
let dragging = false;
const seekFromEvent = (e) => {
  if (!S.review) return;
  const r = tl.getBoundingClientRect();
  seek(((e.clientX - r.left - 8) / (r.width - 16)) * S.review.duration);
};
tl.addEventListener('pointerdown', (e) => { dragging = true; tl.setPointerCapture(e.pointerId); seekFromEvent(e); });
tl.addEventListener('pointermove', (e) => { if (dragging) seekFromEvent(e); });
tl.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('resize', update);

// drop zone + file input
for (const ev of ['dragenter', 'dragover']) window.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) window.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
window.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) load(e.dataTransfer.files); });
$('pick').addEventListener('change', (e) => { if (e.target.files.length) load(e.target.files); });
$('reload').addEventListener('click', () => { drop.classList.remove('hidden'); });

window.__engineer = { S, load, seek, setCleanReps, setMode, setShow, setReplay, update, exportOverlay: (o) => exportOverlay(window.__engineer, o), exportStudioFrames: (o) => exportStudioFrames(window.__engineer, o),
  exportLesson: (o) => exportLesson(window.__engineer, o) };
