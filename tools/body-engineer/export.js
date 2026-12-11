// The page's two exports. Browser only (canvas, WebGL, download).
//   exportOverlay      transparent PNGs of the Ideal (and the ghost line), one per video frame, in a zip with the
//                      manifest.json that `reel-engine review --compose` reads (reel_engine/body/render.py read_overlay).
//   exportStudioFrames the Studio's own frame export of the fitted Goblet Ideal over one rep to the client's depth:
//                      reel material for `reel-engine alpha-clip`.
import { exportFrames as studioExport } from '../anatomy-studio/core/export.js';
import { poseAt } from './pose.js';
import { phaseAt, depthPhase } from './phase.js';
import { applyTo, smoothT, holdTransform } from './align.js';
import { zipStore } from './zip.js';
import { outlineAlpha } from './outline.js';

const $ = (id) => document.getElementById(id);
const pad4 = (n) => String(n).padStart(4, '0');
const blobBytes = async (b) => new Uint8Array(await b.arrayBuffer());
const toBlob = (canvas) => new Promise((res) => canvas.toBlob(res, 'image/png'));
const stemOf = (S) => String(S.review.video || 'video').replace(/\.[^.]+$/, '');
const busy = (on) => { const b = $('busy'); if (b) b.style.display = on ? 'flex' : 'none'; };

function download(bytes, name) {
  const blob = new Blob([bytes], { type: 'application/zip' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return blob;
}

// The frames the overlay covers by default: live = from the Ideal's entrance to the video's end; replay = the stretch.
export function overlayRange(S) {
  const sch = S.schedule;
  if (sch && sch.replay) return { from: sch.replay.from, to: sch.replay.to };
  if (sch && sch.ideal_in != null) return { from: sch.ideal_in, to: S.review.duration };
  return null;
}

// The page's schedule for the manifest: the engine renders on it (its clean reps and replay choice), not the review's.
export function manifestSchedule(S) {
  const sch = S.schedule || {};
  return { mode: sch.mode, skeleton_in: sch.skeleton_in ?? null, ideal_in: sch.ideal_in ?? null,
    replay: sch.replay ? { from: sch.replay.from, to: sch.replay.to } : null, clean_reps: S.cleanReps, show: S.show };
}

// PNG size of the overlay frames in the page's current mode. `over`: the video's pixels. `beside`: the 3D pane at the
// video's height and half its width (the engine pads the canvas by half the video's width when the PNGs are not wider
// than the video, and lays them at x = video width).
export function overlaySize(S) {
  const [W, H] = S.review.size;
  return S.mode === 'beside' ? { layout: 'beside', w: (W >> 1) - ((W >> 1) % 2), h: H } : { layout: 'over', w: W, h: H };
}
export const overlayName = (S) => { const { w, h } = overlaySize(S); return `${stemOf(S)}_overlay_${w}x${h}.zip`; };

// The command line to run next (shown in the panel): render the session's review as it is (--no-review), on the
// overlay's layout and schedule.
export function reviewCommand(S) {
  const video = (S.review && S.review.video) || '<video>';
  return `reel-engine review ${video} --exercise goblet-squat --session <session-folder> --compose ${overlayName(S)} --no-review -o ${stemOf(S)}.review.mp4`;
}

const middle = (lm, a, b, W, H) => (lm && lm[a] && lm[b] ? { x: ((lm[a][0] + lm[b][0]) / 2) * W, y: ((lm[a][1] + lm[b][1]) / 2) * H } : null);

// engineer = window.__engineer ({ S, ... }). Returns { name, blob, frames, layout, width, height }.
export async function exportOverlay(engineer, { from, to, fps = 30, download: save = true } = {}) {
  const S = engineer.S, ideal = S.ideal;
  if (!S.review || !ideal) throw new Error('Load a session with a suggested pattern first.');
  const range = overlayRange(S);
  if (from == null) from = range && range.from;
  if (to == null) to = range && range.to;
  if (from == null || to == null || !(to > from)) throw new Error('No Ideal to export: this set has no reps to show it against.');
  const { layout, w: PW, h: PH } = overlaySize(S);
  const n = Math.max(1, Math.floor((to - from) * fps + 1e-9));
  const reps = S.review.reps, [VW, VH] = S.review.size;
  const phaseAtT = (t) => {
    const d = depthPhase(poseAt(S.pose, t), S.review.hip_levels);
    if (d != null) return d;
    const r = reps.find((x) => t >= x.start && t < x.end); return r ? phaseAt(r, t) : 0;
  };
  const out = document.createElement('canvas'); out.width = PW; out.height = PH;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const dpr = ideal.stage.renderer.getPixelRatio(), wasPhase = ideal.phase;
  busy(true);
  const entries = [], frames = [];
  try {
    if (layout === 'beside') {                  // the 3D pane at the video's height, transparent, no floor
      const { renderer, ground } = ideal.stage;
      renderer.setPixelRatio(1); ideal.stage.resize(PW, PH); ground.visible = false;
      renderer.setClearColor(0x111214, 0);
      ideal.frame();
    }
    let tf = null, hold = null;
    for (let i = 0; i < n; i++) {
      const t = from + i / fps;
      ideal.update(phaseAtT(t)); ideal.render();
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, PW, PH);
      if (layout === 'beside') ctx.drawImage(ideal.canvas, 0, 0, PW, PH);
      else {
        const lm = poseAt(S.pose, t), pelvis = middle(lm, 'lHip', 'rHip', VW, VH), shoulder = middle(lm, 'lShoulder', 'rShoulder', VW, VH);
        let cur = null;
        if (pelvis && shoulder) cur = tf = smoothT(tf, ideal.overlayTransform(pelvis, shoulder, S.px), 0.4);   // the page's own transform, smoothed over the frames as in playback
        else tf = null;
        hold = holdTransform(hold, cur, t);     // a dropped landmark keeps the last placement for half a second
        if (hold) {
          const sz = ideal.size();
          ctx.save(); applyTo(ctx, hold.tf); ctx.globalAlpha = 0.55; ctx.drawImage(ideal.canvas, 0, 0, sz.w, sz.h); ctx.restore();
        }
      }
      const img = ctx.getImageData(0, 0, PW, PH);       // the 2 px rim, so the figure reads on a busy background
      ctx.putImageData(new ImageData(outlineAlpha(img.data, PW, PH, 2), PW, PH), 0, 0);
      const name = `frame_${pad4(i)}.png`;
      entries.push({ name, data: await blobBytes(await toBlob(out)) }); frames.push(name);
    }
  } finally {
    if (layout === 'beside') { ideal.stage.renderer.setPixelRatio(dpr); ideal._resolveMode(); ideal.resize(); }
    ideal._dirty = true; ideal._hlKey = null; ideal.update(wasPhase);
    S.tf = null; S.hold = null; busy(false);
  }
  const manifest = { fps, start: from, layout, frames, schedule: manifestSchedule(S) };
  entries.unshift({ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest)) });
  const bytes = zipStore(entries), name = overlayName(S);
  const blob = save ? download(bytes, name) : new Blob([bytes], { type: 'application/zip' });
  engineer.update && engineer.update();
  return { name, blob, frames: n, layout, width: PW, height: PH };
}

// The Studio's frame export (its own renderer at the export size, so the page's 3D view is not resized): the fitted
// Goblet figure over one rep to the client's depth, fit to the frame, transparent. 9:16 by default.
export async function exportStudioFrames(engineer, opts = {}) {
  const S = engineer.S, ideal = S.ideal;
  if (!ideal) throw new Error('Load a session with a suggested pattern first.');
  const size = opts.size || '1080x1920';
  // a separate settings object: the Ideal's solve writes uPhase, the export reads it as the rep's peak (1 = the client's depth)
  const P = { ...ideal.P, uPhase: 1, exportSize: size, exportMode: opts.mode || 'One rep', exportFit: opts.fit ?? true };
  if (opts.repSeconds) P.repSeconds = opts.repSeconds;
  const region = { phaseKey: 'uPhase' };
  const repPhase = (t) => P.uPhase * (0.5 - 0.5 * Math.cos(2 * Math.PI * t / P.repSeconds));
  const update = (d) => ideal._solve(d == null ? 1 : d);
  const ghostWas = ideal.ghost.visible;
  ideal.highlight([]); ideal.ghost.visible = false;
  let shots;
  try {
    shots = await studioExport({ P, region, update, rigs: [ideal.rig], ground: ideal.stage.ground, camera: ideal.stage.camera,
      scene: ideal.stage.scene, repPhase }, { ...opts, size, noZip: true });
  } finally {
    ideal.ghost.visible = ghostWas;
    ideal._dirty = true; ideal._hlKey = null; ideal.update(ideal.phase);
  }
  const entries = [];
  for (let i = 0; i < shots.length; i++) entries.push({ name: `frame_${pad4(i)}.png`, data: await blobBytes(shots[i]) });
  const bytes = zipStore(entries), name = `${stemOf(S)}_ideal_${size.split(' ')[0]}.zip`;
  const blob = opts.download === false ? new Blob([bytes], { type: 'application/zip' }) : download(bytes, name);
  engineer.update && engineer.update();
  return { name, blob, frames: shots.length };
}
