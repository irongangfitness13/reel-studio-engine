// tests/anatomy/engineer-phone-track.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KEEP } from '../../tools/body-engineer/pose.js';
import { FPS, WIDTH, MAX_SECONDS, INDEX, MEDIAPIPE_FILES, sampleTimes, frameOf, landmarkFile, clipCheck, trackVideo } from '../../tools/engineer/track.js';

test('constants match the engine: 15 fps, 640 px, 90 s, the 25 KEEP names with pose.py\'s indices', () => {
  assert.equal(FPS, 15); assert.equal(WIDTH, 640); assert.equal(MAX_SECONDS, 90);
  assert.deepEqual(Object.keys(INDEX), KEEP);
  const py = readFileSync(new URL('../../reel_engine/pose.py', import.meta.url), 'utf8');
  for (const [name, i] of Object.entries(INDEX)) assert.match(py, new RegExp(`"${name}": ${i}\\b`), name);
  assert.equal(MEDIAPIPE_FILES.length, 6); assert.ok(MEDIAPIPE_FILES.includes('pose_landmarker_full.task'));
});
test('sampleTimes: one per 1/15 s, the last inside the clip', () => {
  const t = sampleTimes(2);
  assert.equal(t.length, 31); assert.equal(t[1], 1 / 15); assert.equal(t.at(-1), 1.99);
  assert.deepEqual(sampleTimes(0.005), [0]);
});
test('frameOf: the engine\'s tuple, rounded, null for no body', () => {
  const lm = Array.from({ length: 33 }, (_, i) => ({ x: i / 100 + 0.00004, y: 0.5, z: -0.12346, visibility: 0.987 }));
  const f = frameOf(lm);
  assert.deepEqual(f.nose, [0, 0.5, 0.99, -0.1235]); assert.deepEqual(f.rFoot, [0.32, 0.5, 0.99, -0.1235]);
  assert.deepEqual(Object.keys(f), KEEP);
  const noVis = Array.from({ length: 33 }, () => ({ x: 1, y: 1, z: 0 }));
  assert.deepEqual(frameOf(noVis).nose, [1, 1, 1, 0]);
  assert.equal(frameOf(undefined), null); assert.equal(frameOf(null), null); assert.equal(frameOf([]), null);
});
test('landmarkFile and clipCheck', () => {
  assert.deepEqual(landmarkFile([null, { nose: [0, 0, 1, 0] }]), { fps: 15, start: 0, frames: [null, { nose: [0, 0, 1, 0] }] });
  assert.equal(clipCheck(45), null); assert.equal(clipCheck(90), null);
  assert.equal(clipCheck(90.5), 'Film one set, up to 90 seconds.'); assert.equal(clipCheck(0), 'That video is empty.');
  for (const s of [clipCheck(91), clipCheck(0)]) for (const d of ['-', '–', '—']) assert.ok(!s.includes(d));
});

// Small fakes for the browser's video element, canvas and the landmarker.
function fakes({ duration = 1, videoWidth = 1280, videoHeight = 720, bodyFrom = 0 } = {}) {
  const listeners = {};
  const video = {
    duration, videoWidth, videoHeight, _t: 0, seeks: [],
    addEventListener(n, fn) { (listeners[n] ||= []).push(fn); },
    removeEventListener(n, fn) { listeners[n] = (listeners[n] || []).filter(f => f !== fn); },
    set currentTime(t) { this._t = t; this.seeks.push(t); queueMicrotask(() => (listeners.seeked || []).slice().forEach(f => f())); },
    get currentTime() { return this._t; },
  };
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage(...a) { canvas.drew = a; } }) };
  const calls = [];
  const landmarker = {
    detectForVideo(c, ts) {
      calls.push([c, ts]);
      const i = calls.length - 1;
      return { landmarks: i >= bodyFrom ? [Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }))] : [] };
    },
  };
  return { video, canvas, landmarker, calls };
}

test('trackVideo: seeks each sample, draws 640 px wide, builds the landmark file, reports progress', async () => {
  const { video, canvas, landmarker, calls } = fakes({ duration: 1 });
  const progress = [];
  const { data, size } = await trackVideo(video, landmarker, { canvas, onProgress: p => progress.push(p) });
  assert.deepEqual(size, [1280, 720]);
  assert.equal(data.fps, 15); assert.equal(data.start, 0); assert.equal(data.frames.length, 16);
  assert.equal(canvas.width, 640); assert.equal(canvas.height, 360);
  assert.equal(video.seeks.length, 15); assert.equal(video.seeks[0], 1 / 15); // the first sample is where the clip already sits
  assert.equal(calls[0][1], 1); assert.equal(calls[3][1], 201);
  assert.deepEqual(Object.keys(data.frames[0]), KEEP);
  assert.equal(progress.at(-1), 1); assert.ok(progress.length >= 3);
});
test('trackVideo: a frame with no body is null', async () => {
  const { video, canvas, landmarker } = fakes({ duration: 1, bodyFrom: 2 });
  const { data } = await trackVideo(video, landmarker, { canvas });
  assert.equal(data.frames[0], null); assert.equal(data.frames[1], null); assert.ok(data.frames[2]);
});
test('trackVideo: an aborted signal ends with an AbortError', async () => {
  const { video, canvas, landmarker } = fakes({ duration: 2 });
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(trackVideo(video, landmarker, { canvas, signal: ctl.signal }), e => e.name === 'AbortError');
});
