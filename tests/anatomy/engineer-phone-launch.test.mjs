// Launching a table test by query, and the Film screen it opens (capture.js on a small stand-in document).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLaunch, backHref, backFor, tableTyped } from '../../tools/engineer/launch.js';
import { mount } from '../../tools/engineer/capture.js';
import { CARDS } from '../../tools/engineer/cards.js';
import { newSession, addClip, afterReview } from '../../tools/engineer/session.js';

test('parseLaunch reads a table test launch and ignores the rest', () => {
  assert.deepEqual(parseLaunch('?test=slr&side=left&client=u1&back=assess'), { test: 'slr', side: 'left', client: 'u1', back: 'assess' });
  assert.deepEqual(parseLaunch('?test=shoulder-rotation'), { test: 'shoulder-rotation', side: null, client: null, back: null });
  assert.equal(parseLaunch('?test=squat'), null); assert.equal(parseLaunch(''), null); assert.equal(parseLaunch('?side=left'), null);
  assert.equal(parseLaunch('?test=slr&side=up').side, null);
  assert.equal(parseLaunch('?test=constructor'), null); assert.equal(parseLaunch('?test=slr&back=https://x.test').back, null);
});
test('backHref and tableTyped', () => {
  assert.equal(backHref({ test: 'slr', side: 'left', client: 'u1', back: 'assess' }), '/?client=u1&tab=gates');
  assert.equal(backHref({ test: 'slr', side: null, client: null, back: 'assess' }), null); assert.equal(backHref({ test: 'slr', side: null, client: 'u1', back: null }), null);
  assert.equal(backHref(null), null); assert.equal(backHref({ test: 'slr', side: null, client: 'a&b', back: 'assess' }), '/?client=a%26b&tab=gates');
  assert.deepEqual(tableTyped({ test: 'hip-abduction', side: 'right', client: null, back: null }), { view: 'front', exercise: 'hip-abduction', side: 'right' });
  assert.deepEqual(tableTyped({ test: 'slr', side: null, client: null, back: null }), { view: 'side', exercise: 'slr', side: null });
});

test('backFor gives the way back only for the client the launch came from', () => {
  const launch = parseLaunch('?test=slr&side=left&client=u1&back=assess');
  assert.equal(backFor(launch, { clientUid: 'u1' }), '/?client=u1&tab=gates');
  assert.equal(backFor(launch, { clientUid: 'u2' }), null); assert.equal(backFor(launch, { clientUid: null }), null);
  assert.equal(backFor(null, { clientUid: 'u1' }), null);
});

// ---------- the Film screen, on just enough of a document for capture.js to build its screens ----------
class Node {
  constructor(tag, doc) { Object.assign(this, { tag, ownerDocument: doc, kids: [], attrs: {}, on: {}, style: {}, hidden: false, disabled: false, className: '', textContent: '', id: '' }); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, f) { this.on[k] = f; }
  append(...k) { this.kids.push(...k); }
  add(o) { this.kids.push(o); }
  replaceChildren(...k) { this.kids = k; }
  fire(k) { return this.on[k]?.(); }
}
const all = (n, shown = true) => (typeof n === 'string' || (shown && n.hidden) ? [] : [n, ...n.kids.flatMap(k => all(k, shown))]);
const text = n => all(n).flatMap(x => [x.textContent, x.label, ...x.kids.filter(k => typeof k === 'string')]).filter(Boolean).join('\n');
const named = (n, name) => all(n).find(x => x.attrs['aria-label'] === name);
const button = (n, name) => all(n).find(x => x.tag === 'button' && x.textContent === name);
const pressed = row => row.kids.filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.textContent);
const settle = () => new Promise(r => setTimeout(r, 5));

function film(options = {}) {
  const remembered = { 'igt-engineer-typed:none': JSON.stringify({ ft: 6, in: 0, lb: 180, view: 'front', exercise: 'squat' }) };
  const writes = [];
  const doc = { defaultView: { localStorage: { getItem: k => remembered[k] ?? null, setItem: (k, v) => writes.push([k, v]) } } };
  doc.createElement = tag => new Node(tag, doc);
  globalThis.Option = function Option(label, value) { return Object.assign(new Node('option', doc), { label, value }); };
  const root = new Node('section', doc);
  return { root, writes, capture: mount(root, { who: null, onBreakdown() {}, ...options }) };
}

test('a launch opens the Film screen on its test and side, with no view and no height', () => {
  const { root } = film({ launch: parseLaunch('?test=slr&side=left') });
  assert.equal(named(root, 'Movement').value, 'slr');
  assert.deepEqual(pressed(named(root, 'Side')), ['Left']);
  assert.equal(named(root, 'View'), undefined); assert.equal(named(root, 'Feet'), undefined);
  assert.equal(named(root, 'Client'), undefined, 'no client list without an account');
  assert.ok(text(root).includes(CARDS.slr.film.side));
  button(root, 'Right').fire('click');
  assert.deepEqual(pressed(named(root, 'Side')), ['Right']);
});

test('without a launch the squat opens as before, and picking a table test swaps the view for the side', () => {
  const { root } = film();
  const pick = named(root, 'Movement');
  assert.equal(pick.value, 'squat'); assert.ok(named(root, 'View')); assert.equal(named(root, 'Side'), undefined);
  assert.deepEqual(pick.kids.map(g => [g.tag, g.attrs.label, g.kids.map(o => o.value)]),
    [['optgroup', 'Movements', ['squat']], ['optgroup', 'Table tests', ['slr', 'hip-abduction', 'shoulder-rotation']]]);
  pick.value = 'hip-abduction'; pick.fire('change');
  assert.equal(named(root, 'View'), undefined); assert.deepEqual(pressed(named(root, 'Side')), []);
  assert.ok(text(root).includes(CARDS['hip-abduction'].film.front));
  pick.value = 'squat'; pick.fire('change');
  assert.ok(named(root, 'View')); assert.equal(named(root, 'Side'), undefined); assert.ok(text(root).includes(CARDS.squat.film.front));
});

const files = root => all(root).filter(x => x.tag === 'input' && x.attrs.type === 'file');

test('a table test cannot be filmed until a side is picked', async () => {
  const { root } = film({ launch: parseLaunch('?test=slr') });
  assert.deepEqual(files(root).map(i => i.disabled), [true, true]);
  assert.ok(text(root).includes('Pick the side first.'));
  // a file that reaches the page anyway starts nothing: the screen stays, with no message from reading the video
  const input = files(root)[1]; input.files = [{ name: 'clip' }];
  input.fire('change'); await settle();
  assert.equal(named(root, 'Movement').value, 'slr'); assert.ok(!text(root).includes('Tracking'));
  assert.equal(all(root).find(x => x.attrs.role === 'alert'), undefined); assert.equal(files(root)[1], input);
  button(root, 'Left').fire('click');
  assert.deepEqual(files(root).map(i => i.disabled), [false, false]);
  assert.ok(!text(root).includes('Pick the side first.'));
});

test('a launch with a side, and a squat, can be filmed at once', () => {
  const launched = film({ launch: parseLaunch('?test=slr&side=right') }).root;
  assert.deepEqual(files(launched).map(i => i.disabled), [false, false]); assert.ok(!text(launched).includes('Pick the side first.'));
  const { root } = film(), pick = named(root, 'Movement');
  assert.deepEqual(files(root).map(i => i.disabled), [false, false]); assert.ok(!text(root).includes('Pick the side first.'));
  pick.value = 'slr'; pick.fire('change'); assert.deepEqual(files(root).map(i => i.disabled), [true, true]);
  pick.value = 'squat'; pick.fire('change'); assert.deepEqual(files(root).map(i => i.disabled), [false, false]);
});

test('the launched client is picked before and after the client list arrives', async () => {
  let arrive;
  const api = { athletes: () => new Promise(r => { arrive = r; }) };
  const { root } = film({ who: { api }, launch: parseLaunch('?test=slr&client=u2') });
  const picker = named(root, 'Client');
  assert.equal(picker.value, 'u2'); assert.ok(picker.kids.some(o => o.value === 'u2'));
  arrive([{ uid: 'u1', name: 'Client one' }, { uid: 'u2', name: 'Client two' }]); await settle();
  assert.equal(picker.value, 'u2');
  assert.deepEqual(picker.kids.map(o => o.label), ['No one yet', 'Client one', 'Client two']);
});

test('the Film screen says test for a table test and set for a squat', () => {
  const { root } = film(), pick = named(root, 'Movement');
  assert.ok(text(root).includes('Film a set')); assert.ok(!text(root).includes('Film the test'));
  pick.value = 'slr'; pick.fire('change');
  assert.equal(text(root).match(/Film the test/g).length, 2, 'the title and the door'); assert.ok(!text(root).includes('Film a set'));
  pick.value = 'squat'; pick.fire('change');
  assert.equal(text(root).match(/Film a set/g).length, 2); assert.ok(!text(root).includes('Film the test'));
});

test('tracking a table test speaks of a clip, a squat of a set', () => {
  const src = readFileSync(new URL('../../tools/engineer/capture.js', import.meta.url), 'utf8');
  assert.match(src, /`Tracking the body, about a minute for a 60 second \$\{isTableSession\(base\) \? 'clip' : 'set'\}`/);
});

const tracked = () => addClip(newSession({ clientUid: 'u1', label: '', typed: tableTyped({ test: 'slr', side: 'left' }) }), { data: { frames: [] }, size: [1920, 1080] });

test('a tracked table test reads the test, then hands its session on; Done keeps the launch but not the side', () => {
  const opened = [];
  const { root, capture } = film({ launch: parseLaunch('?test=slr&side=left'), onBreakdown: s => opened.push(s) });
  capture.open(tracked());
  assert.ok(text(root).includes('Straight leg raise, left: tracked'));
  const done = afterReview(tracked(), 'c1', { review: { kind: 'table', side: 'left', reads: [] }, fit: null, engineVersion: '1' });
  capture.open(done);
  assert.equal(button(root, 'Add the other view'), undefined); assert.equal(button(root, 'Show breakdown'), undefined);
  button(root, 'Show the result').fire('click');
  assert.equal(opened[0], done);
  button(root, 'Done').fire('click');
  assert.equal(named(root, 'Movement').value, 'slr'); assert.deepEqual(pressed(named(root, 'Side')), []);
});

test('a kept table clip is tracked again without the typed form, and nothing is remembered for the client', async () => {
  const { root, writes, capture } = film();
  const s = { ...newSession({ clientUid: 'u1', label: '', typed: tableTyped({ test: 'slr', side: 'left' }) }), state: 'filmed', filmed: { clipId: 'c1', view: 'side' } };
  capture.open(s); await settle();                     // no store under Node: the clip is not found
  assert.equal(named(root, 'Feet'), undefined);
  assert.ok(text(root).includes('The clip is no longer on this phone. Film the test again.'));
  assert.deepEqual(writes, []);
  const src = readFileSync(new URL('../../tools/engineer/capture.js', import.meta.url), 'utf8');
  assert.match(src, /async function resumeFilmed\(s\) \{\s*if \(isTableSession\(s\)\) return trackAgain\(s\);/);
  assert.equal(src.match(/keepTyped\(/g).length, 1, 'only the typed form remembers typed values');
});

test('main.js opens the launch at once and never sends a table session to the squat breakdown', () => {
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /const launch = parseLaunch\(location\.search\);/);
  assert.match(main, /if \(isTableSession\(session\)\) return openTableResult\(session, \{ back: backFor\(launch, session\), /);
});
