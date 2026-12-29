// The table test's result screen: its words (table-result-logic.js), and the screen on a small stand-in document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { aboutDeg, resultRows, resultText, clientLines, videoNote, sideNote, warningLines, BAND_WORDS } from '../../tools/engineer/table-result-logic.js';
import { mount } from '../../tools/engineer/table-result.js';
import { CARD_COPY } from '../../tools/engineer/card-copy.js';

const review = { schema: 1, kind: 'table', exercise: 'shoulder-rotation', side: 'right', reads: [
  { id: 'shoulder_ir', label: 'Shoulder internal rotation', client_label: 'Forearm toward feet', unit: 'deg', value: 74.6, about: true, goal: 90, band: 'gate', layer: 'secondary exit', excursions: [74.6, 73.1, 72.0] },
  { id: 'shoulder_er', label: 'Shoulder external rotation', client_label: 'Forearm toward head', unit: 'deg', value: null, about: true, goal: 90, band: null, layer: null, excursions: [] }],
  flags: [{ id: 'shoulder_lift', value: 0.2, note: 'The shoulder lifted off the floor at the top' }], coach_notes: [], warnings: ['No Forearm toward head movement was found in the clip'] };
// A hidden limb: the engine names no side and gives no value, and only the coverage warning says why.
const HIDDEN = 'left ankle was seen in under three quarters of the clip; film the whole body from the side';
const hidden = { schema: 1, kind: 'table', exercise: 'slr', side: null, reads: [
  { id: 'slr', label: 'Straight leg raise', client_label: 'Straight leg raise', unit: 'deg', value: null, about: true, goal: 90, band: null, layer: null, excursions: [] }],
  flags: [], coach_notes: [], warnings: [HIDDEN] };
const slr = { ...hidden, side: 'left', warnings: [], reads: [{ ...hidden.reads[0], value: 62, band: 'secondary' }] };

test('aboutDeg rounds to whole degrees and says about', () => {
  assert.equal(aboutDeg(74.6), 'about 75 degrees'); assert.equal(aboutDeg(62.4), 'about 62 degrees');
  assert.equal(aboutDeg(null), 'No read'); assert.equal(aboutDeg(undefined), 'No read'); assert.equal(aboutDeg(0), 'about 0 degrees');
});
test('rows, client lines and notes', () => {
  const rows = resultRows(review);
  assert.equal(rows.length, 2); assert.equal(rows[0].bandWords, BAND_WORDS.gate); assert.equal(rows[1].bandWords, ''); assert.equal(rows[0].goal, 90);
  assert.deepEqual(rows.map(r => r.about), ['about 75 degrees', 'No read']);
  const lines = clientLines(review);
  assert.equal(lines.length, 1); assert.equal(lines[0].clientLabel, 'Forearm toward feet'); assert.equal(lines[0].number, 'about 75 degrees');
  assert.ok(lines[0].line.startsWith('About 75 degrees.')); assert.ok(!/[-–—]/.test(lines[0].line)); assert.ok(lines[0].line.length < 140);
  assert.ok(videoNote(review).length < 140);
  assert.equal(sideNote(review, 'left'), 'The clip shows the right side, not the left you picked.'); assert.equal(sideNote(review, 'right'), null); assert.equal(sideNote(review, null), null);
  assert.equal(sideNote(hidden, 'left'), null, 'no side from the engine is not a different side');
  assert.deepEqual(warningLines(review), ['No Forearm toward head movement was found in the clip', 'The shoulder lifted off the floor at the top']);
  assert.deepEqual(warningLines({ ...review, coach_notes: ['Check it'] }).at(-1), 'Check it');
  assert.deepEqual(warningLines(hidden), [HIDDEN]); assert.deepEqual(clientLines(hidden), []);
});
test('every band of every table card has words, and its client line is the card\'s own with the number in it', () => {
  for (const [exercise, copy] of Object.entries(CARD_COPY).filter(([, c]) => c.kind === 'table')) {
    for (const read of copy.reads) for (const [low, band] of read.bands) {
      assert.ok(BAND_WORDS[band], band);
      const one = { exercise, reads: [{ id: read.id, label: read.label, client_label: read.clientLabel, value: low, goal: read.goal, band }] };
      const { line } = clientLines(one)[0];
      assert.equal(line, copy.cues[read.id][band].replace('About N ', `About ${low} `));
      const most = read.id === 'shoulder_er' && band === 'gate_not_met' ? 170 : 140;   // wording the coach approved, on a screen that scrolls
      assert.ok(line.length < most && !/[-–—]|\bN\b|measured|inferred|confirmed/.test(line), line);
    }
  }
});
test('resultText is the whole result in one line', () => {
  assert.equal(resultText(slr, 'left'), 'Straight leg raise, left, about 62 degrees');
  assert.equal(resultText(review, 'left'), 'Shoulder internal and external rotation, right, forearm toward feet about 75 degrees, forearm toward head no read');
  assert.equal(resultText(hidden, 'left'), 'Straight leg raise, left, no read');
  assert.equal(resultText(hidden, null), 'Straight leg raise, no read');
});

// ---------- the screen ----------
class Node {
  constructor(tag, doc) { Object.assign(this, { tag, ownerDocument: doc, kids: [], attrs: {}, on: {}, dataset: {}, disabled: false, className: '', textContent: '', scrollTop: 0 }); if (tag === 'a') this.href = ''; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, f) { this.on[k] = f; }
  append(...k) { this.kids.push(...k); }
  replaceChildren(...k) { this.kids = k; }
  fire(k) { return this.on[k]?.(); }
}
const all = n => [n, ...n.kids.flatMap(all)];
const texts = n => all(n).map(x => x.textContent).filter(Boolean);
const button = (n, name) => all(n).find(x => x.tag === 'button' && x.textContent === name);
function screen(options) {
  const doc = {}; doc.createElement = tag => new Node(tag, doc);
  const root = new Node('section', doc);
  return { root, result: mount(root, { pickedSide: null, backHref: null, onClose() {}, onSaveVideo: null, ...options }) };
}

test('the coach side shows the number, the goal, the band, the side note and every warning', () => {
  const t = texts(screen({ review, pickedSide: 'left' }).root);
  for (const s of ['Shoulder internal and external rotation, right', 'Shoulder internal rotation', 'about 75 degrees', 'Goal 90 degrees', 'Meets the exit gate',
    'Shoulder external rotation', 'No read', 'The clip shows the right side, not the left you picked.', ...warningLines(review)]) assert.ok(t.includes(s), s);
  assert.ok(!t.some(s => /0\.2/.test(s)), 'a flag shows its note, never its value');
});
test('Show them swaps in the client\'s words only, and Coach swaps back', () => {
  const { root } = screen({ review, pickedSide: 'left' });
  root.scrollTop = 300; button(root, 'Show them').fire('click');
  const t = texts(root);
  assert.equal(root.scrollTop, 0);
  for (const s of ['Forearm toward feet', 'You', 'about 75 degrees', 'The goal', '90 degrees', clientLines(review)[0].line, videoNote(review)]) assert.ok(t.includes(s), s);
  for (const s of ['Meets the exit gate', 'Shoulder internal rotation', 'No read', ...warningLines(review), sideNote(review, 'left')]) assert.ok(!t.includes(s), s);
  button(root, 'Coach').fire('click');
  assert.ok(texts(root).includes('Meets the exit gate')); assert.ok(button(root, 'Show them'));
});
test('a side the engine could not read is said under the heading, to the coach only', () => {
  const NOTE = 'Side not read from the clip.';
  const { root } = screen({ review: hidden, pickedSide: 'left' }), t = texts(root);
  assert.equal(t[t.indexOf('Straight leg raise, left') + 1], NOTE);
  assert.ok(!texts(screen({ review: slr, pickedSide: 'left' }).root).includes(NOTE));
  const shown = screen({ review: { ...slr, side: null } }).root;
  button(shown, 'Show them').fire('click');
  assert.ok(!texts(shown).includes(NOTE));
});
test('a hidden limb shows No read with its reason, and has nothing to show the client', () => {
  const { root } = screen({ review: hidden, pickedSide: 'left' }), t = texts(root);
  for (const s of ['Straight leg raise, left', 'No read', HIDDEN]) assert.ok(t.includes(s), s);
  assert.equal(button(root, 'Show them'), undefined);
});
test('Back and Done close; the assessment link and Save video show only when there is one', async () => {
  let closed = 0;
  const bare = screen({ review: slr, onClose: () => { closed += 1; } }).root;
  button(bare, 'Back').fire('click'); button(bare, 'Done').fire('click');
  assert.equal(closed, 2);
  assert.equal(button(bare, 'Save video'), undefined); assert.equal(all(bare).find(x => x.tag === 'a'), undefined);
  let saves = 0;
  const { root, result } = screen({ review: slr, backHref: '/?client=u1&tab=gates', onSaveVideo: async () => { saves += 1; if (saves === 2) throw new Error('no'); } });
  const link = all(root).find(x => x.tag === 'a');
  assert.equal(link.href, '/?client=u1&tab=gates'); assert.equal(link.className, 'button'); assert.equal(link.textContent, 'Back to the assessment');
  const save = button(root, 'Save video');
  await save.fire('click'); assert.equal(saves, 1); assert.equal(save.disabled, false); assert.ok(!texts(root).includes('Could not save the video. Try again.'));
  await save.fire('click'); assert.equal(save.disabled, false); assert.ok(texts(root).includes('Could not save the video. Try again.'));
  result.dispose(); assert.deepEqual(root.kids, []);
});
test('the page has the screen, its taps are 44 px, and main.js mounts it over the Film screen', () => {
  const read = f => readFileSync(new URL('../../tools/engineer/' + f, import.meta.url), 'utf8');
  const html = read('index.html'), main = read('main.js');
  assert.match(html, /<section id="table-result" aria-label="Test result" hidden><\/section>/);
  assert.match(html, /#table-result a\.button \{[^}]*min-height:var\(--tap\)/);
  assert.match(main, /mountTableResult\(\$\('table-result'\)/);
  assert.ok(main.indexOf('return openTableResult(') < main.indexOf('openBreakdown({'), 'a table session leaves before the squat breakdown');
});
