// The phone's pose tracker: seek a clip frame by frame, run MediaPipe Pose Landmarker, and write the engine's own
// landmark file ({fps, start, frames: [{name: [x, y, vis, z]} | null]}). Browser only APIs are touched inside the
// functions that need them, never at load, so this module imports under Node for the tests.
// It imports nothing: the page's sync copies only ./ and ../anatomy-studio/, so the KEEP order lives in INDEX below
// and the tests check it against tools/body-engineer/pose.js and reel_engine/pose.py.

export const FPS = 15, WIDTH = 640, MAX_SECONDS = 90;

// MediaPipe landmark index of each kept name; the key order is the engine's KEEP order (reel_engine/pose.py).
export const INDEX = {
  nose: 0, lEar: 7, rEar: 8, lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28, lHeel: 29, rHeel: 30, lFoot: 31, rFoot: 32,
  lPinky: 17, rPinky: 18, lIndex: 19, rIndex: 20, lThumb: 21, rThumb: 22,
};

// The folder the six files are served from, relative to the engineer page: versioned, so a new MediaPipe is a new
// path and no phone mixes a cached old file with a new one. vendor-mediapipe.mjs's DIR is the same string.
export const MEDIAPIPE_DIR = 'vendor/mediapipe/0.10.14';

// The six files the phone needs from MediaPipe, relative to the folder the app serves them from.
export const MEDIAPIPE_FILES = [
  'vision_bundle.mjs',
  'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm',
  'wasm/vision_wasm_nosimd_internal.js', 'wasm/vision_wasm_nosimd_internal.wasm',
  'pose_landmarker_full.task',
];

const KEEP = Object.keys(INDEX);
const r = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

// One sample per 1/fps s from 0, never more than MAX_SECONDS * fps of them: a clip of exactly 90.0 s passes
// clipCheck and still gives the server's 1350 frames, not 1351.
export function sampleTimes(duration, fps = FPS) {
  const n = Math.min(Math.floor(duration * fps), MAX_SECONDS * fps - 1);
  const out = [];
  for (let i = 0; i <= n; i++) out.push(i / fps);
  // the last sample stays inside the clip, as Reel Studio does; never negative
  out[n] = Math.max(0, Math.min(out[n], duration - 0.01));
  return out;
}

export function frameOf(landmarks) {
  if (!landmarks || !landmarks.length) return null;
  const out = {};
  for (const name of KEEP) {
    const p = landmarks[INDEX[name]];
    if (!p) return null;
    out[name] = [r(p.x, 4), r(p.y, 4), r(p.visibility ?? 1, 2), r(p.z, 4)];
  }
  return out;
}

export const landmarkFile = (frames, fps = FPS) => ({ fps, start: 0, frames });

export function clipCheck(duration) {
  if (!(duration > 0)) return 'That video is empty.';
  if (duration > MAX_SECONDS) return `Film one clip, up to ${MAX_SECONDS} seconds.`;
  return null;
}

// `base` is a URL ending in "/", the folder holding the six MEDIAPIPE_FILES.
export async function loadLandmarker(base) {
  const { PoseLandmarker, FilesetResolver } = await import(new URL('vision_bundle.mjs', base).href);
  const fileset = await FilesetResolver.forVisionTasks(new URL('wasm/', base).href);
  const make = delegate => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: new URL('pose_landmarker_full.task', base).href, delegate },
    runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
  });
  try { return await make('GPU'); } catch { return make('CPU'); }
}

// Seek and wait for the frame. `seeked` is the usual answer. iPhone Safari can leave it out for a video picked from
// Photos (WebKit bugs 236604 and 194986), so two more signs count: a frame presented at the time (the browser's
// requestVideoFrameCallback, what WebKit's own maintainers advise) or the time settling at the target with data to
// draw. While the seek is pending, `hooks.reseek` (when hooks is given) asks for the same frame again with a fresh 8 s:
// the page calls it when it comes back from the background, where a seek can stall.
const AT = 0.03;   // seconds: a frame counts as the asked one within this (a 60 fps clip lands within 0.017)
function seek(video, t, hooks) {
  return new Promise((resolve, reject) => {
    if (Math.abs(video.currentTime - t) < 1e-4 && (video.readyState ?? 4) >= 2) return resolve();
    let timer = null, poll = null, frame = null;
    const done = fn => arg => {
      clearTimeout(timer); clearInterval(poll);
      if (frame !== null && typeof video.cancelVideoFrameCallback === 'function') video.cancelVideoFrameCallback(frame);
      frame = null;
      video.removeEventListener('seeked', onSeeked); if (hooks) hooks.reseek = null; fn(arg);
    };
    const onSeeked = done(resolve);
    const fail = done(() => reject(new Error(`The video would not seek (the frame at ${t.toFixed(2)} s, readyState ${video.readyState}).`)));
    const settled = () => video.seeking === false && video.readyState >= 2 && Math.abs(video.currentTime - t) < AT;
    const onFrame = (now, meta) => {
      if (Math.abs((meta && typeof meta.mediaTime === 'number' ? meta.mediaTime : video.currentTime) - t) < AT) { frame = null; return onSeeked(); }   // this callback has fired: nothing to cancel
      frame = video.requestVideoFrameCallback(onFrame);   // an older frame: wait for the next one
    };
    const ask = () => {
      clearTimeout(timer); timer = setTimeout(fail, 8000);
      video.currentTime = t;
      if (typeof video.requestVideoFrameCallback === 'function') frame = video.requestVideoFrameCallback(onFrame);
    };
    poll = setInterval(() => { if (settled()) onSeeked(); }, 100);
    video.addEventListener('seeked', onSeeked);
    if (hooks) hooks.reseek = ask;
    ask();
  });
}

// iPhone Safari starts a blob video's decoder only once it has played; a muted, inline play that is paused at once
// gets the first frames ready for seeking. Anything without play (the tests' fakes) is left alone.
async function prime(video) {
  if (typeof video.play !== 'function') return;
  try { await video.play(); } catch { /* not allowed here: seeking may still work */ }
  try { video.pause(); } catch { /* nothing to pause */ }
}

const makeCanvas = () => (typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1));

// `canvas` is only for tests; the browser makes its own. `seekHooks`, an object, gets `reseek` while a seek is pending
// (see seek). Returns { data: the landmark file, size: [w, h] }.
export async function trackVideo(videoEl, landmarker, { onProgress, signal, seekHooks, canvas = makeCanvas() } = {}) {
  const w = videoEl.videoWidth, h = videoEl.videoHeight;
  canvas.width = WIDTH; canvas.height = Math.max(1, Math.round(WIDTH * h / w));
  const ctx = canvas.getContext('2d');
  const times = sampleTimes(videoEl.duration);
  const n = times.length;
  const frames = [];
  await prime(videoEl);
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) throw new DOMException('Tracking stopped.', 'AbortError');
    await seek(videoEl, times[i], seekHooks);
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const result = landmarker.detectForVideo(canvas, Math.round(i * 1000 / FPS) + 1);
    frames.push(frameOf(result.landmarks?.[0]));
    if (onProgress && i % 5 === 0) onProgress(i / n);
  }
  if (signal?.aborted) throw new DOMException('Tracking stopped.', 'AbortError');
  onProgress?.(1);
  return { data: landmarkFile(frames), size: [w, h] };
}
