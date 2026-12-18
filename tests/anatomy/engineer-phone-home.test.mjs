// tests/anatomy/engineer-phone-home.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startScreen, isStudioHash, rowText, openTarget } from '../../tools/engineer/home-logic.js';

test('startScreen opens the Studio only for a Studio hash', () => {
  assert.equal(startScreen(''), 'home'); assert.equal(startScreen('#'), 'home'); assert.equal(startScreen('#nonsense'), 'home');
  assert.equal(startScreen('#' + encodeURIComponent(JSON.stringify({ region: 'Lower', preset: 'Ideal' }))), 'studio');
  assert.equal(isStudioHash('#' + encodeURIComponent(JSON.stringify({ region: 3 }))), false);
  assert.equal(isStudioHash('#' + encodeURIComponent('null')), false);
});
test('rowText describes a session for the Sets list', () => {
  const dec18 = new Date(2026, 11, 18, 9).getTime();
  const r = rowText({ label: '', clientUid: 'u1', createdAt: dec18, exercise: 'goblet-squat', pattern: { name: 'Knees caving' }, patternConfirmed: true, remoteId: 'r1' }, dec18);
  assert.deepEqual(r, { name: 'Athlete', when: 'Dec 18', movement: 'Squat', pattern: 'Knees caving (confirmed)', saved: 'On the account' });
  const u = rowText({ label: 'Tall guy', clientUid: null, createdAt: dec18, exercise: 'squat', pattern: null, patternConfirmed: false, remoteId: null }, dec18);
  assert.equal(u.pattern, 'Not reviewed yet'); assert.equal(u.saved, 'On this phone'); assert.equal(u.name, 'Tall guy');
  assert.equal(openTarget(u), 'capture'); assert.equal(openTarget({ pattern: { name: 'Ideal' } }), 'breakdown');
  const lastYear = rowText({ label: 'X', createdAt: new Date(2025, 11, 18, 9).getTime(), exercise: 'leg-press', pattern: null }, dec18);
  assert.equal(lastYear.when, 'Dec 18, 2025'); assert.equal(lastYear.movement, 'leg-press');
  const named = rowText({ label: '', clientUid: 'u1', createdAt: dec18, exercise: 'squat', pattern: null }, dec18, uid => (uid === 'u1' ? 'Tall guy' : undefined));
  assert.equal(named.name, 'Tall guy');
  assert.equal(rowText({ label: '', clientUid: 'u2', createdAt: dec18, pattern: null }, dec18, () => undefined).name, 'Athlete');
  assert.equal(rowText({ label: 'X', exercise: 'squat', pattern: null }, dec18).when, '');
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
  for (const t of ['One set, front or side, judged against the Ideal', 'Every set on this phone and on the account', 'The Ideal figure, muscles and forces'])
    assert.ok(h.includes(t), t);
  assert.match(h, /Signed in as /); assert.match(h, /typeof who\?\.signOut === 'function'/);
  const s = readFileSync(new URL('../../tools/engineer/sets.js', import.meta.url), 'utf8');
  assert.ok(s.includes('No sets yet. Film one from the home screen.'));
  assert.match(s, /rowText\(/); assert.match(s, /onOpen\(/);
});
