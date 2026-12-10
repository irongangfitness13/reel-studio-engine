// Body Engineer page: loads a session next to its video, draws the skeleton over it on the schedule, timeline strip.
import { loadReview, pxPerM } from './review.js';
import { overlaySchedule } from './schedule.js';
import { poseAt } from './pose.js';
import { draw } from './skeleton.js';

const FADE = 0.5;
const $ = (id) => document.getElementById(id);
const video = $('video'), overlay = $('overlay'), tl = $('timeline'), drop = $('drop');

export const S = { files: null, video: null, fit: null, review: null, pose: null, schedule: null, cleanReps: 3, px: null, t: 0, url: null };

const repAt = (t) => {
  const i = S.review.reps.findIndex((r) => t >= r.start && t < r.end);
  return i < 0 ? null : { rep: S.review.reps[i], reads: S.review.reads.per_rep[i] || {} };
};

// 0..1 opacity of the skeleton at time t under the schedule.
function skeletonAlpha(t) {
  const sch = S.schedule;
  if (!sch) return 0;
  if (sch.mode === 'replay') return sch.replay && t >= sch.replay.from && t <= sch.replay.to ? 1 : 0;
  if (sch.skeleton_in == null || t < sch.skeleton_in) return 0;
  return Math.min(1, (t - sch.skeleton_in) / FADE);
}

function drawOverlay() {
  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);
  if (!S.review) return;
  const alpha = skeletonAlpha(S.t);
  if (alpha <= 0) return;
  const lm = poseAt(S.pose, S.t), cur = repAt(S.t);
  draw(ctx, lm, [overlay.width, overlay.height], cur ? cur.reads : {},
    { alpha, thresholds: S.review.thresholds || {}, height_m: S.fit && S.fit.height_m, pxPerM: S.px });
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
  drawOverlay();
  drawTimeline();
}

export function seek(t) {
  const dur = S.review ? S.review.duration : (video.duration || 0);
  video.currentTime = Math.max(0, Math.min(dur, t));
  S.t = video.currentTime;
  update();
}

export function setCleanReps(n) {
  S.cleanReps = n;
  $('clean').value = n;
  S.schedule = overlaySchedule(S.review.reps, n, S.review.duration);
  update();
}

export async function load(files) {
  const err = $('err');
  try {
    const got = await loadReview(files);
    if (S.url) URL.revokeObjectURL(S.url);
    Object.assign(S, { files, video: got.video, fit: got.fit, review: got.review, pose: got.pose });
    S.px = pxPerM(got.review, got.fit);
    S.cleanReps = got.review.clean_reps ?? 3;
    S.schedule = overlaySchedule(got.review.reps, S.cleanReps, got.review.duration);
    const [w, h] = got.review.size;
    overlay.width = w; overlay.height = h;           // canvas in the video's own pixels, scaled with it by CSS
    if (got.video) { S.url = URL.createObjectURL(got.video); video.src = S.url; }
    $('clean').value = S.cleanReps;
    $('info').textContent = `${got.review.exercise || ''} · ${got.review.view || ''} · ${got.review.reps.length} reps`;
    err.textContent = '';
    drop.classList.add('hidden'); $('reload').hidden = false;
    update();
  } catch (e) {
    err.textContent = e.message;
    drop.classList.remove('hidden');
  }
}

// frame loop: the video drives time
const tick = () => { if (S.review && (!video.paused || S.t !== video.currentTime)) update(); requestAnimationFrame(tick); };
requestAnimationFrame(tick);
video.addEventListener('seeked', update);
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
$('clean').addEventListener('change', (e) => { if (S.review) setCleanReps(Math.max(0, parseInt(e.target.value, 10) || 0)); });

// drop zone + file input
for (const ev of ['dragenter', 'dragover']) window.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) window.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
window.addEventListener('drop', (e) => { if (e.dataTransfer.files.length) load(e.dataTransfer.files); });
$('pick').addEventListener('change', (e) => { if (e.target.files.length) load(e.target.files); });
$('reload').addEventListener('click', () => { drop.classList.remove('hidden'); });

window.__engineer = { S, load, seek, setCleanReps, update };
