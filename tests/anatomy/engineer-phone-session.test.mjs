// tests/anatomy/engineer-phone-session.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILM, newSession, addClip, reviewPayload, afterReview, analyseLabel, sessionDoc, clipDocs, rememberTyped, videoFileName, markVideoSaved, reviewFailure, videoKey, needsAccountSave, saveFailureCopy } from '../../tools/engineer/session.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const data = { fps: 15, start: 0, frames: [null, { nose: [0.5, 0.1, 0.99, 0] }] };
const typed = { ft: 6, in: 2, lb: 190, loadLb: 25, view: 'front' };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free'];

test('the filming lines are the card\'s', () => {
  const py = readFileSync(new URL('../../reel_engine/body/cards/goblet_squat.py', import.meta.url), 'utf8');
  for (const v of ['front', 'side']) assert.ok(py.includes(FILM[v].replace(' One set.', '')), v);
});
test('newSession converts the typed values and starts tracked with no clips', () => {
  const s = newSession({ clientUid: null, label: 'Tuesday prospect', typed });
  assert.equal(s.heightM, 1.88); assert.equal(s.weightKg, 86.2); assert.equal(s.loadKg, 11.3);
  assert.equal(s.state, 'tracked'); assert.deepEqual(s.clips, []); assert.equal(s.fit, null); assert.equal(s.pattern, null);
  assert.equal(newSession({ clientUid: 'u1', label: '', typed: { ...typed, loadLb: '' } }).loadKg, null);
  assert.deepEqual(rememberTyped(s), { key: 'igt-engineer-typed:none', value: typed });
});
test('addClip and reviewPayload: the first clip has no session fit, the second carries the first\'s', () => {
  let s = addClip(newSession({ clientUid: 'u1', label: '', typed }), { data, size: [1080, 1920] });
  assert.equal(s.clips[0].clipId, 'c1'); assert.equal(s.clips[0].stem, 'front');
  const p1 = reviewPayload(s, 'c1');
  assert.deepEqual(p1, { data, size: [1080, 1920], exercise: 'goblet-squat', view: 'front', heightM: 1.88, weightKg: 86.2, loadKg: 11.3, cleanReps: 3, stem: 'front', sessionFit: null });
  const r = fx('goblet-front'); const fit = { schema: 1, height_m: 1.88 };
  s = afterReview(s, 'c1', { review: r, fit, engineVersion: '1.13.0' });
  assert.equal(s.state, 'reviewed'); assert.deepEqual(s.fit, fit); assert.equal(s.pattern.name, r.suggestion.pattern);
  s = addClip({ ...s, typed: { ...s.typed, view: 'auto' } }, { data, size: [1080, 1920] });
  assert.equal(s.clips[1].stem, 'clip2'); assert.deepEqual(reviewPayload(s, 'c2').sessionFit, fit);
});
test('afterReview on a failure keeps the session pending with the landmarks and the right words', () => {
  const s0 = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  const net = afterReview(s0, 'c1', { error: 'fetch failed', kind: 'network' });
  assert.equal(net.state, 'pending'); assert.deepEqual(net.clips[0].data, data); assert.equal(analyseLabel(net), 'Analyse when connected');
  const eng = afterReview(s0, 'c1', { error: 'No body found in the clip.', kind: 'engine' });
  assert.equal(eng.error, 'No body found in the clip.'); assert.equal(analyseLabel(eng), 'Analyse again');
  assert.equal(analyseLabel(s0), 'Analyse');
  for (const s of [net.error, afterReview(s0, 'c1', { error: 'x', kind: 'denied' }).error, analyseLabel(net)]) for (const w of BAN) assert.ok(!s.includes(w), s);
});
test('sessionDoc is the spec\'s document; clipDocs carry the landmarks apart', () => {
  let s = addClip(newSession({ clientUid: 'u1', label: '', typed }), { data, size: [1080, 1920] });
  s = afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1.13.0' });
  const d = sessionDoc(s);
  assert.deepEqual(Object.keys(d).sort(), ['clientUid', 'clips', 'engineVersion', 'exercise', 'fit', 'heightM', 'label', 'loadKg', 'pattern', 'weightKg']);
  assert.deepEqual(d.clips[0], { view: 'front', review: s.clips[0].review, videoSaved: false });
  assert.ok(!JSON.stringify(d).includes('"frames"'));
  assert.deepEqual(clipDocs(s), [{ clipId: 'c1', view: 'front', stem: 'front', size: [1080, 1920], data }]);
});
test('the saved video is named by date and view, never by label, and the device flag never reaches Firestore', () => {
  let s = addClip({ ...newSession({ clientUid: 'u1', label: 'Tuesday prospect', typed }), createdAt: Date.UTC(2026, 11, 17, 15, 0) }, { data, size: [1080, 1920] });
  assert.equal(videoFileName(s, 'c1', 'video/quicktime'), 'engineer-2026-12-17-front.mov');
  assert.equal(videoFileName(s, 'c1', 'video/mp4'), 'engineer-2026-12-17-front.mp4'); assert.equal(videoFileName(s, 'c1', ''), 'engineer-2026-12-17-front.mp4');
  assert.equal(s.videoOnDevice, false); s = markVideoSaved(s); assert.equal(s.videoOnDevice, true);
  s = afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1.13.0' });
  const d = sessionDoc(s);
  assert.equal(d.clips[0].videoSaved, false); assert.ok(!('videoOnDevice' in d)); assert.ok(!JSON.stringify(d).includes('Tuesday prospect') || d.label === 'Tuesday prospect');
});

test('saveVideo shares where files can be shared, downloads otherwise, and rethrows a cancelled share', async () => {
  const { saveVideo } = await import('../../tools/engineer/save.js');
  const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  const had = { navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), document: Object.getOwnPropertyDescriptor(globalThis, 'document') };
  const blob = new Blob(['x'], { type: 'video/quicktime' });
  try {
    const shared = [];
    set('navigator', { canShare: ({ files }) => files.length === 1, share: async a => { shared.push(a.files[0]); } });
    assert.equal(await saveVideo(blob, 'engineer-2026-12-17-front.mov'), 'shared');
    assert.equal(shared[0].name, 'engineer-2026-12-17-front.mov'); assert.equal(shared[0].type, 'video/quicktime');
    set('navigator', { canShare: () => true, share: async () => { throw new DOMException('cancelled', 'AbortError'); } });
    await assert.rejects(saveVideo(blob, 'a.mov'), { name: 'AbortError' });
    set('navigator', { canShare: () => true, share: async () => { throw new Error('No room'); } });
    await assert.rejects(saveVideo(blob, 'a.mov'), { message: 'No room' });
    const clicked = [];
    set('navigator', {});
    set('document', { createElement: () => ({ click() { clicked.push([this.download, this.href]); } }) });
    assert.equal(await saveVideo(blob, 'engineer-2026-12-17-side.mp4'), 'downloaded');
    assert.equal(clicked[0][0], 'engineer-2026-12-17-side.mp4'); assert.match(clicked[0][1], /^blob:/);
  } finally {
    for (const [k, d] of Object.entries(had)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
});

test('reviewFailure sorts the server\'s codes into the four kinds; a second clip puts the session back to tracked', () => {
  const code = c => reviewFailure({ code: 'functions/' + c, message: 'm' }).kind;
  assert.equal(code('permission-denied'), 'denied'); assert.equal(code('invalid-argument'), 'invalid');
  assert.equal(code('failed-precondition'), 'engine'); assert.equal(code('unavailable'), 'network');
  assert.equal(reviewFailure(new TypeError('Failed to fetch')).kind, 'network');
  assert.deepEqual(reviewFailure({ code: 'functions/failed-precondition', message: 'No body found in the clip.' }), { error: 'No body found in the clip.', kind: 'engine' });
  let s = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  s = { ...afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1' }), remoteId: 'r1' };
  s = addClip({ ...s, typed: { ...s.typed, view: 'side' } }, { data, size: [1080, 1920] });
  assert.equal(s.state, 'tracked'); assert.equal(s.remoteId, 'r1'); assert.equal(analyseLabel(s), 'Analyse');
  assert.equal(videoKey(s, 'c1'), s.id); assert.equal(videoKey(s, 'c2'), s.id + ':c2');
});

test('needsAccountSave: only a reviewed session with no remote id, and only where there is a server', () => {
  const base = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  const reviewed = afterReview(base, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1' });
  const api = {};
  assert.equal(needsAccountSave(reviewed, api), true);
  assert.equal(needsAccountSave(reviewed, null), false);
  assert.equal(needsAccountSave({ ...reviewed, remoteId: 'r1' }, api), false);
  assert.equal(needsAccountSave({ ...reviewed, remoteId: 'r1', state: 'saved' }, api), false);
  assert.equal(needsAccountSave(base, api), false);
  assert.equal(needsAccountSave(afterReview(base, 'c1', { error: 'x', kind: 'network' }), api), false);
});

test('saveFailureCopy: no signal, refused, anything else; plain words', () => {
  assert.equal(saveFailureCopy('network'), 'No signal. Try again when connected.');
  assert.equal(saveFailureCopy('denied'), 'Your sign in did not allow this. Sign in again.');
  for (const k of ['invalid', 'engine', undefined]) assert.equal(saveFailureCopy(k), 'Could not save to the account. Try again later.');
  for (const k of ['network', 'denied', 'invalid']) for (const w of BAN) assert.ok(!saveFailureCopy(k).includes(w), saveFailureCopy(k));
});
