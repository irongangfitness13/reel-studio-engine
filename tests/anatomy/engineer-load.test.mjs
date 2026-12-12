// tests/anatomy/engineer-load.test.mjs: the page's session loader (Node 22 has File) and the export's command/manifest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadReview, defaultMode, planShow } from '../../tools/body-engineer/review.js';

const json = (name, v) => new File([JSON.stringify(v)], name, { type: 'application/json' });
const vid = (name) => new File([new Uint8Array(8)], name, { type: name.endsWith('.mov') ? 'video/quicktime' : 'video/mp4' });
const review = (video, size = [1080, 1920]) => json(`${video.replace(/\.[^.]+$/, '')}.review.json`,
  { schema: 1, video, size, reps: [], reads: { per_rep: [], summary: {} } });
const pose = (stem) => json(`${stem}.pose.json`, { fps: 15, frames: [] });
const fit = () => json('fit.json', { schema: 1, px_per_m: { front: 500, side: 480 } });

test('loadReview: picks the pose and video by the review\'s stem, in any order', async () => {
  const got = await loadReview([pose('side'), vid('side.mov'), fit(), pose('front'), review('front.mov'), vid('front.mov')]);
  assert.equal(got.review.video, 'front.mov');
  assert.equal(got.video.name, 'front.mov');
  assert.equal(got.fit.px_per_m.front, 500);
  const noVideo = await loadReview([review('front.mov'), pose('front'), fit()]);
  assert.equal(noVideo.video, null);
  const transcoded = await loadReview([review('front.mov'), pose('front'), fit(), vid('front.mp4')]);
  assert.equal(transcoded.video.name, 'front.mp4');
});

test('loadReview: a video from another session is rejected', async () => {
  await assert.rejects(loadReview([review('front.mov'), pose('front'), fit(), vid('side.mov')]), /side\.mov is not this review's video/);
});

test('loadReview: a missing or mismatched pose is rejected', async () => {
  await assert.rejects(loadReview([review('front.mov'), fit(), vid('front.mov')]), /Missing front\.pose\.json/);
  await assert.rejects(loadReview([review('front.mov'), pose('side'), fit(), vid('front.mov')]), /side\.pose\.json is not this review's pose/);
  await assert.rejects(loadReview([review('front.mov'), pose('front'), vid('front.mov')]), /Missing fit\.json/);
});

test('loadReview: two reviews (a two-video folder) are rejected; none is too', async () => {
  await assert.rejects(loadReview([review('front.mov'), review('side.mov'), pose('front'), pose('side'), fit()]), /Several reviews/);
  await assert.rejects(loadReview([pose('front'), fit()]), /No <video>\.review\.json/);
  await assert.rejects(loadReview([json('front.review.json', { schema: 4 }), pose('front'), fit()]), /schema 1, 2 or 3/);
});

test('planShow: the page\'s Show follows the lesson plan loaded with the session', async () => {
  const plan = (show) => json('front.lesson.json', { schema: 1, video: '/clips/front.mov', show, stretches: [], freezes: [] });
  const got = await loadReview([review('front.mov'), pose('front'), fit(), plan('fault')]);
  assert.equal(planShow(got.plan), 'fault');
  assert.equal(planShow((await loadReview([review('front.mov'), pose('front'), fit(), plan('ideal')])).plan), 'ideal');
  assert.equal(planShow((await loadReview([review('front.mov'), pose('front'), fit()])).plan), 'ideal');   // no plan
  assert.equal(planShow({ id: 'x' }), 'ideal'); assert.equal(planShow({ show: 'other' }), 'ideal');
});

test('defaultMode: beside for landscape, overlay for portrait and square', () => {
  assert.equal(defaultMode({ size: [1920, 1080] }), 'beside');
  assert.equal(defaultMode({ size: [1080, 1920] }), 'overlay');
  assert.equal(defaultMode({ size: [1080, 1080] }), 'overlay');
});

test('export: the command renders the session\'s review (--no-review); the manifest carries the page\'s schedule', async () => {
  const { reviewCommand, manifestSchedule } = await import('../../tools/body-engineer/export.js');
  const S = { mode: 'overlay', show: 'fault', cleanReps: 4, review: { video: 'front.mov', size: [1080, 1920] },
    schedule: { mode: 'replay', skeleton_in: null, ideal_in: null, replay: { from: 1.5, to: 9 } } };
  const cmd = reviewCommand(S);
  assert.match(cmd, /--compose front_overlay_1080x1920\.zip --no-review -o front\.review\.mp4$/);
  assert.deepEqual(manifestSchedule(S), { mode: 'replay', skeleton_in: null, ideal_in: null, replay: { from: 1.5, to: 9 }, clean_reps: 4, show: 'fault' });
  S.schedule = { mode: 'live', skeleton_in: 12, ideal_in: 13, replay: null };
  assert.deepEqual(manifestSchedule(S), { mode: 'live', skeleton_in: 12, ideal_in: 13, replay: null, clean_reps: 4, show: 'fault' });
});
