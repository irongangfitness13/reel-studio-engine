// tests/anatomy/engineer-phone-session.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOAD_KINDS, loadNote, newSession, addClip, reviewPayload, afterReview, analyseLabel, sessionDoc, clipDocs, rememberTyped, videoFileName, markVideoSaved, reviewFailure, videoKey, needsAccountSave, saveFailureCopy,
  breakdownClip, clipViews, nextViews, syncFailed, synced, accountWrite, markFilmed, filmedKey, typedFields, deleteCopy,
  isTableSession, tableResult } from '../../tools/engineer/session.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const data = { fps: 15, start: 0, frames: [null, { nose: [0.5, 0.1, 0.99, 0] }] };
const typed = { ft: 6, in: 2, lb: 190, loadLb: 25, view: 'front' };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free'];

test('newSession converts the typed values and starts tracked with no clips', () => {
  const s = newSession({ clientUid: null, label: 'Tuesday prospect', typed });
  assert.equal(s.heightM, 1.88); assert.equal(s.weightKg, 86.2); assert.equal(s.loadKg, null); assert.deepEqual(s.load, { kind: 'none', lb: null });
  assert.equal(s.state, 'tracked'); assert.deepEqual(s.clips, []); assert.equal(s.fit, null); assert.equal(s.pattern, null);
  assert.equal(newSession({ clientUid: 'u1', label: '', typed: { ...typed, loadLb: '' } }).loadKg, null);
  assert.deepEqual(rememberTyped(s), { key: 'igt-engineer-typed:none', value: typed });
});
test('addClip and reviewPayload: the first clip has no session fit, the second carries the first\'s', () => {
  let s = addClip(newSession({ clientUid: 'u1', label: '', typed }), { data, size: [1080, 1920] });
  assert.equal(s.clips[0].clipId, 'c1'); assert.equal(s.clips[0].stem, 'front');
  const p1 = reviewPayload(s, 'c1');
  assert.deepEqual(p1, { data, size: [1080, 1920], exercise: 'squat', view: 'front', heightM: 1.88, weightKg: 86.2, loadKg: null, cleanReps: 3, stem: 'front', sessionFit: null });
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
  assert.equal(afterReview(s0, 'c1', { error: 'x', kind: 'denied' }).error, 'Only a coach can analyse here.');
  for (const s of [net.error, afterReview(s0, 'c1', { error: 'x', kind: 'denied' }).error, analyseLabel(net)]) for (const w of BAN) assert.ok(!s.includes(w), s);
});
test('sessionDoc is the spec\'s document; clipDocs carry the landmarks apart', () => {
  let s = addClip(newSession({ clientUid: 'u1', label: '', typed }), { data, size: [1080, 1920] });
  s = afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1.13.0' });
  const d = sessionDoc(s);
  assert.deepEqual(Object.keys(d).sort(), ['clientUid', 'clips', 'engineVersion', 'exercise', 'fit', 'heightM', 'label', 'load', 'loadKg', 'pattern', 'weightKg']);
  assert.deepEqual(d.clips[0], { view: 'front', review: s.clips[0].review, videoSaved: false });
  assert.ok(!JSON.stringify(d).includes('"frames"'));
  assert.deepEqual(clipDocs(s), [{ clipId: 'c1', view: 'front', stem: 'front', size: [1080, 1920], data }]);
});
test('a session saved before the load note still sends a load to Firestore', () => {
  const { load, ...old } = newSession({ clientUid: 'u1', label: '', typed });
  assert.deepEqual(sessionDoc(old).load, { kind: 'none', lb: null });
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

test('breakdownClip opens the clip just analysed, else the last analysed; clipViews names Front and Side for the switch', () => {
  let s = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  assert.equal(breakdownClip(s), null); assert.deepEqual(clipViews(s), []);
  s = afterReview(s, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1' });
  assert.equal(breakdownClip(s).clipId, 'c1'); assert.equal(breakdownClip(s, 'c9').clipId, 'c1');
  s = addClip({ ...s, typed: { ...s.typed, view: 'side' } }, { data, size: [1080, 1920] });
  assert.equal(breakdownClip(s).clipId, 'c1');                      // c2 not analysed yet
  s = afterReview(s, 'c2', { review: fx('goblet-side'), fit: { schema: 1 }, engineVersion: '1' });
  assert.equal(breakdownClip(s, 'c2').clipId, 'c2'); assert.equal(breakdownClip(s, 'c1').clipId, 'c1');
  assert.equal(breakdownClip(s).clipId, 'c2');                      // from Earlier sessions: the most recent
  assert.deepEqual(clipViews(s), [{ clipId: 'c1', name: 'Front' }, { clipId: 'c2', name: 'Side' }]);
  const auto = { ...s, clips: s.clips.map(c => ({ ...c, view: 'auto' })) };
  assert.deepEqual(clipViews(auto).map(v => v.name), ['Front', 'Side']);   // the engine's own view word
});

test('nextViews: the second clip is the view not yet used, and there is no third', () => {
  const s0 = newSession({ clientUid: null, label: '', typed });
  assert.deepEqual(nextViews(s0), ['front', 'side', 'auto']);
  const s1 = addClip(s0, { data, size: [1, 1] });
  assert.deepEqual(nextViews(s1), ['side']);
  assert.deepEqual(nextViews(addClip({ ...s0, typed: { ...typed, view: 'side' } }, { data, size: [1, 1] })), ['front']);
  assert.deepEqual(nextViews(addClip({ ...s0, typed: { ...typed, view: 'auto' } }, { data, size: [1, 1] })), ['front', 'side']);
  assert.deepEqual(nextViews(addClip({ ...s1, typed: { ...typed, view: 'side' } }, { data, size: [1, 1] })), []);
});

test('needsSync: a failed write to a session the account has is sent again in full; Confirm says where it stayed', () => {
  const base = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  const reviewed = afterReview(base, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1' });
  const api = {};
  assert.equal(reviewed.needsSync, false);
  assert.equal(syncFailed(reviewed), reviewed);                     // no account copy yet: nothing to mark
  const onAccount = synced(reviewed, 'r1');
  assert.equal(onAccount.state, 'saved'); assert.equal(onAccount.remoteId, 'r1'); assert.equal(onAccount.needsSync, false);
  assert.equal(needsAccountSave(onAccount, api), false);
  const behind = syncFailed(onAccount);
  assert.equal(behind.needsSync, true); assert.equal(needsAccountSave(behind, api), true); assert.equal(needsAccountSave(behind, null), false);
  assert.equal(needsAccountSave(syncFailed({ ...reviewed, remoteId: 'r1' }), api), true);   // a second clip that never reached it
  assert.deepEqual(accountWrite(reviewed), { update: false, doc: sessionDoc(reviewed), clips: clipDocs(reviewed) });
  assert.deepEqual(accountWrite(behind), { update: true, id: 'r1', doc: sessionDoc(behind), clips: clipDocs(behind) });
  assert.equal(synced(behind, 'r1').needsSync, false);
  assert.ok(!('needsSync' in sessionDoc(behind)) && !('patternConfirmed' in sessionDoc({ ...behind, patternConfirmed: true })));
  assert.equal(analyseLabel(behind), 'Analysed');
});

test('analyseLabel: saved reads as saved, reviewed as analysed, filmed as track again', () => {
  const base = addClip(newSession({ clientUid: null, label: '', typed }), { data, size: [1080, 1920] });
  const reviewed = afterReview(base, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1' });
  assert.equal(analyseLabel(reviewed), 'Analysed');
  assert.equal(analyseLabel(synced(reviewed, 'r1')), 'Saved to your account');
  assert.equal(analyseLabel(markFilmed(newSession({ clientUid: null, label: '', typed }), 'front')), 'Track again');
  for (const s of ['Analysed', 'Saved to your account', 'Track again']) for (const w of BAN) assert.ok(!s.includes(w));
});

test('filmed: the clip is kept before tracking, and tracking turns it into a tracked clip', () => {
  const s0 = newSession({ clientUid: null, label: '', typed });
  const f = markFilmed(s0, 'front');
  assert.equal(f.state, 'filmed'); assert.deepEqual(f.filmed, { clipId: 'c1', view: 'front' });
  assert.equal(filmedKey(f), f.id); assert.equal(needsAccountSave(f, {}), false);
  const t = addClip(f, { data, size: [1, 1] });
  assert.equal(t.state, 'tracked'); assert.equal(t.filmed, null); assert.equal(videoKey(t, 'c1'), filmedKey(f));
  // a second view filmed onto an analysed session keeps the session as it was, with the clip waiting
  const r = synced(afterReview(t, 'c1', { review: fx('goblet-front'), fit: { schema: 1 }, engineVersion: '1' }), 'r1');
  const f2 = markFilmed(r, 'side');
  assert.equal(f2.state, 'saved'); assert.deepEqual(f2.filmed, { clipId: 'c2', view: 'side' }); assert.equal(filmedKey(f2), r.id + ':c2');
  const t2 = addClip({ ...f2, typed: { ...f2.typed, view: 'side' } }, { data, size: [1, 1] });
  assert.equal(t2.state, 'tracked'); assert.equal(t2.filmed, null); assert.equal(videoKey(t2, 'c2'), filmedKey(f2));
  assert.ok(!('filmed' in sessionDoc(f2)));
});

test('typedFields: a client with nothing remembered gets empty fields, not the last person\'s', () => {
  assert.deepEqual(typedFields(null), { ft: '', in: '', lb: '', loadLb: '', exercise: 'squat', loadKind: 'none' });
  assert.deepEqual(typedFields({ ft: 6, in: 2, lb: 190, loadLb: '', view: 'side' }), { ft: 6, in: 2, lb: 190, loadLb: '', exercise: 'squat', loadKind: 'none' });
});

test('deleteCopy: the account copy stays only when there is one', () => {
  const s = newSession({ clientUid: null, label: '', typed });
  assert.equal(deleteCopy({ ...s, remoteId: 'r1' }), 'Delete this set from this phone? The account copy stays.');
  assert.equal(deleteCopy(s), 'Delete this set from this phone? It is not in your account, so it will be gone.');
  for (const t of [deleteCopy(s), deleteCopy({ ...s, remoteId: 'r1' })]) for (const w of BAN) assert.ok(!t.includes(w));
});

test('loadNote records the load and never sends it', () => {
  assert.deepEqual(LOAD_KINDS, [['none', 'None'], ['loaded', 'Loaded'], ['assisted', 'Assisted']]);
  assert.deepEqual(loadNote({ loadKind: 'none', loadLb: '' }), { kind: 'none', lb: null });
  assert.deepEqual(loadNote({}), { kind: 'none', lb: null });
  assert.deepEqual(loadNote({ loadKind: 'assisted', loadLb: '40' }), { kind: 'assisted', lb: null });
  assert.deepEqual(loadNote({ loadKind: 'loaded', loadLb: '35' }), { kind: 'loaded', lb: 35 });
  for (const bad of ['', '0', '-5', 'abc']) assert.throws(() => loadNote({ loadKind: 'loaded', loadLb: bad }), /Enter the load in pounds\./);
  const s = newSession({ clientUid: null, label: 'x', typed: { ft: 5, in: 10, lb: 180, loadKind: 'loaded', loadLb: 35, view: 'side', exercise: 'squat' } });
  assert.equal(s.loadKg, null); assert.deepEqual(s.load, { kind: 'loaded', lb: 35 }); assert.equal(s.exercise, 'squat');
  const c = addClip(s, { data, size: [1080, 1920] });
  assert.equal(reviewPayload(c, c.clips[0].clipId).loadKg, null);
  assert.deepEqual(sessionDoc(s).load, { kind: 'loaded', lb: 35 });
  assert.equal(newSession({ clientUid: null, label: '', typed }).exercise, 'squat');
  assert.deepEqual(typedFields(null), { ft: '', in: '', lb: '', loadLb: '', exercise: 'squat', loadKind: 'none' });
  assert.equal(typedFields({ exercise: 'goblet-squat', loadKind: 'loaded' }).loadKind, 'loaded');
  // a remembered load from before the load kinds: Loaded, so the pounds field shows it; none or zero stays None
  assert.equal(typedFields({ ft: 6, in: 0, lb: 190, loadLb: 25 }).loadKind, 'loaded');
  assert.equal(typedFields({ ft: 6, in: 0, lb: 190, loadLb: 25 }).loadLb, 25);
  for (const loadLb of ['', 0, undefined]) assert.equal(typedFields({ ft: 6, loadLb }).loadKind, 'none', String(loadLb));
  assert.equal(typedFields({ loadLb: 25, loadKind: 'assisted' }).loadKind, 'assisted');   // a kept kind wins
});

const tableTyped = { view: 'side', exercise: 'slr', side: 'left' };
const tableSession = () => addClip(newSession({ clientUid: null, label: '', typed: tableTyped }), { data, size: [1920, 1080] });
const tableReview = { schema: 1, kind: 'table', exercise: 'slr', side: 'left', reads: [{ id: 'slr', value: 62, goal: 90, band: 'secondary' }], flags: [], coach_notes: [], warnings: [] };

test('a table session has no height, weight or load and one clip', () => {
  const s = newSession({ clientUid: 'u1', label: '', typed: { ft: '', in: '', lb: '', view: 'side', exercise: 'slr', side: 'left' } });
  assert.equal(isTableSession(s), true); assert.equal(s.heightM, null); assert.equal(s.weightKg, null); assert.deepEqual(s.load, { kind: 'none', lb: null });
  assert.deepEqual(s.typed, { ft: '', in: '', lb: '', view: 'side', exercise: 'slr', side: 'left' });
  const withClip = addClip(s, { data, size: [1920, 1080] });
  assert.deepEqual(nextViews(withClip), []);
  const p = reviewPayload(withClip, 'c1');
  assert.equal(p.exercise, 'slr'); assert.equal(p.heightM, null); assert.equal(p.weightKg, null); assert.equal(p.sessionFit, null); assert.equal(p.view, 'side');
  assert.equal(analyseLabel(withClip), 'Read the test');
});
test('a load left in the typed values never reaches a table session', () => {
  const s = newSession({ clientUid: null, label: '', typed: { ...tableTyped, loadKind: 'loaded', loadLb: '' } });
  assert.deepEqual(s.load, { kind: 'none', lb: null });
});
test('afterReview keeps a table review with no pattern or fit', () => {
  const s = tableSession();
  assert.equal(tableResult(s), null);
  const r = afterReview(s, 'c1', { review: tableReview, fit: null, engineVersion: '1.23.0' });
  assert.equal(r.state, 'reviewed'); assert.equal(r.pattern, null); assert.equal(r.fit, null); assert.equal(r.engineVersion, '1.23.0');
  assert.deepEqual(tableResult(r), { review: tableReview, side: 'left' });
  assert.equal(analyseLabel(r), 'Analysed'); assert.equal(analyseLabel(synced(r, 'r1')), 'Saved to your account');
  const squat = newSession({ typed: { ft: 6, in: 0, lb: 180, view: 'front', exercise: 'squat' } });
  assert.equal(isTableSession(squat), false); assert.equal(tableResult(squat), null);
});
test('a table review that could not tell the side keeps its warnings and a null side', () => {
  const review = { ...tableReview, side: null, reads: [], warnings: ['The leg was hidden for most of the clip.'] };
  const r = afterReview(tableSession(), 'c1', { review, fit: null, engineVersion: '1.23.0' });
  assert.deepEqual(tableResult(r), { review, side: null });
});
test('sessionDoc carries the picked side of a table test, null when none was picked, and is absent on a squat', () => {
  assert.equal(sessionDoc(tableSession()).pickedSide, 'left');
  assert.equal(sessionDoc(newSession({ typed: { view: 'side', exercise: 'slr' } })).pickedSide, null);
  const squat = sessionDoc(newSession({ typed: { ft: 6, in: 0, lb: 180, view: 'front', exercise: 'squat', side: 'left' } }));
  assert.ok(!('pickedSide' in squat));
});
