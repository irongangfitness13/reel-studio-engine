// tests/anatomy/engineer-phone-home.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startScreen, isStudioHash, rowText, openTarget, closeTarget } from '../../tools/engineer/home-logic.js';

test('startScreen opens the Studio only for a Studio hash', () => {
  assert.equal(startScreen(''), 'home'); assert.equal(startScreen('#'), 'home'); assert.equal(startScreen('#nonsense'), 'home');
  assert.equal(startScreen('#' + encodeURIComponent(JSON.stringify({ region: 'Lower', preset: 'Ideal' }))), 'studio');
  assert.equal(isStudioHash('#' + encodeURIComponent(JSON.stringify({ region: 3 }))), false);
  assert.equal(isStudioHash('#' + encodeURIComponent('null')), false);
});
test('rowText describes a session for the Sets list', () => {
  const dec18 = new Date(2026, 11, 18, 9).getTime();
  const r = rowText({ label: '', clientUid: 'u1', createdAt: dec18, exercise: 'goblet-squat', pattern: { name: 'Knees caving' }, patternConfirmed: true, remoteId: 'r1' }, dec18);
  assert.deepEqual(r, { name: 'Athlete', when: 'Dec 18', movement: 'Squat', pattern: 'Knees caving (kept)', saved: 'On the account' });
  const u = rowText({ label: 'Tall guy', clientUid: null, createdAt: dec18, exercise: 'squat', pattern: null, patternConfirmed: false, remoteId: null }, dec18);
  assert.equal(u.pattern, 'Not reviewed yet'); assert.equal(u.saved, 'On this phone'); assert.equal(u.name, 'Tall guy');
  assert.equal(openTarget(u), 'capture'); assert.equal(openTarget({ pattern: { name: 'Ideal' } }), 'breakdown');
  const lastYear = rowText({ label: 'X', createdAt: new Date(2025, 11, 18, 9).getTime(), exercise: 'leg-press', pattern: null }, dec18);
  assert.equal(lastYear.when, 'Dec 18, 2025'); assert.equal(lastYear.movement, 'leg-press');
  const named = rowText({ label: '', clientUid: 'u1', createdAt: dec18, exercise: 'squat', pattern: null }, dec18, uid => (uid === 'u1' ? 'Tall guy' : undefined));
  assert.equal(named.name, 'Tall guy');
  assert.equal(rowText({ label: '', clientUid: 'u2', createdAt: dec18, pattern: null }, dec18, () => undefined).name, 'Athlete');
  assert.equal(rowText({ label: 'X', exercise: 'squat', pattern: null }, dec18).when, '');
  for (const t of Object.values(r)) for (const w of ['measured', 'inferred', 'confirmed']) assert.ok(!t.includes(w), t);
});
test('a read table test shows its result in the Sets list and opens the result screen', () => {
  const at = new Date(2026, 11, 18, 9).getTime();
  const read = { id: 'slr', client_label: 'Straight leg raise', value: 62, goal: 90, band: 'secondary' };
  const s = { label: 'Tall guy', createdAt: at, exercise: 'slr', typed: { side: 'left' }, pattern: null, clips: [{ clipId: 'c1', review: { kind: 'table', exercise: 'slr', side: 'left', reads: [read] } }] };
  assert.deepEqual(rowText(s, at), { name: 'Tall guy', when: 'Dec 18', movement: '', pattern: 'Straight leg raise, left, about 62 degrees', saved: 'On this phone' });
  assert.equal(openTarget(s), 'table-result');
  const unread = { ...s, clips: [{ clipId: 'c1', review: null }] };
  assert.equal(rowText(unread, at).pattern, 'Not reviewed yet'); assert.equal(rowText(unread, at).movement, 'Straight leg raise');
  assert.equal(openTarget(unread), 'capture'); assert.equal(openTarget({ ...s, clips: [] }), 'capture');
  const sets = readFileSync(new URL('../../tools/engineer/sets.js', import.meta.url), 'utf8');
  assert.match(sets, /\[t\.when, t\.movement\]\.filter\(Boolean\)\.join\(', '\)/);   // no comma left behind by an empty part
});
test('the breakdown has a Back at the top; Back and Done return to the screen it was opened from', () => {
  assert.equal(closeTarget('sets'), 'sets');
  for (const o of ['capture', undefined, null, 'nonsense']) assert.equal(closeTarget(o), 'capture', String(o));
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /const backBtn = button\('Back', \(\) => onClose\?\.\(\), \{ className: 'back' \}\)/);
  assert.match(bd, /const doneBtn = button\('Done', \(\) => onClose\?\.\(\)\)/);
  assert.match(bd, /root\.replaceChildren\(head, row,/);                       // the bar sits at the top
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /header \.back, #breakdown \.bd-head \.back \{[^}]*min-width:var\(--tap\); min-height:var\(--tap\)/);
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /showBreakdown\(s, undefined, 'sets'\)/);                   // from the Sets list
  assert.match(main, /onBreakdown: \(s, clipId\) => showBreakdown\(s, clipId, 'capture'\)/);   // from the Film screen
  assert.match(main, /if \(closeTarget\(origin\) === 'sets'\) \{ closeCapture\(\); show\('sets'\); return; \}/);
  assert.match(main, /showBreakdown\(current, v\.clipId, origin\)/);             // the Front and Side switch keeps it
  assert.ok(!/closeTarget\([^)]*location/.test(main), 'never read from the link');
});
test('index.html has the three doors and the three screens', () => {
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  for (const id of ['home', 'sets', 'studio', 'capture', 'breakdown']) assert.match(html, new RegExp(`<section id="${id}"`));
  assert.match(html, /id="back"/);
  assert.match(html, /#home \.door\s*\{[^}]*min-height:\s*64px/);
});
test('main.js mounts the home and builds the Studio lazily', () => {
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /import \{[^}]*startScreen[^}]*\} from '\.\/home-logic\.js'/);
  assert.match(main, /function openStudio\(/); assert.match(main, /function initStudio\(/);
  assert.match(main, /mountHome\(\$\('home'\)/); assert.match(main, /mountSets\(\$\('sets'\)/);
});
test('home.js and sets.js import under Node and carry the doors, the coach line and the empty list', async () => {
  const home = await import('../../tools/engineer/home.js'), sets = await import('../../tools/engineer/sets.js');
  assert.equal(typeof home.mount, 'function'); assert.equal(typeof sets.mount, 'function');
  const h = readFileSync(new URL('../../tools/engineer/home.js', import.meta.url), 'utf8');
  for (const id of ['door-film', 'door-sets', 'door-studio']) assert.ok(h.includes(`'${id}'`), id);
  for (const t of ['One set, front or side, judged against the Ideal', 'Every set on this phone', 'The Ideal figure, muscles and forces'])
    assert.ok(h.includes(t), t);
  assert.match(h, /Signed in as /); assert.match(h, /typeof who\?\.signOut === 'function'/);
  const s = readFileSync(new URL('../../tools/engineer/sets.js', import.meta.url), 'utf8');
  assert.ok(s.includes('No sets yet. Film one from the home screen.'));
  assert.match(s, /rowText\(/); assert.match(s, /onOpen\(/);
});
