// tests/anatomy/engineer-phone-breakdown.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { READ_LABELS, summaryLines, warningLines, patternChoices, patternSummary, studioFor, handover, studioHash, sessionPattern, openingPattern, startLayout, LAYOUT_KEY, LAYOUT_LABELS, partsFor, anatomyCaption } from '../../tools/engineer/breakdown-logic.js';
const fx = n => JSON.parse(readFileSync(new URL(`../body/fixtures/${n}.review.json`, import.meta.url), 'utf8'));
const front = fx('goblet-front'), side = fx('goblet-side-roll5');
const fit = { height_m: 1.88, segments_m: { thigh: 0.46, shank: 0.46, ankle: 0.07, torso: 0.56 }, stance_half_m: 0.2, toe_out_deg: 12 };
const BAN = ['-', '–', '—', 'tripod', 'measured', 'inferred', 'confirmed', 'fixed', 'cured', 'healed', 'pain free', 'cm', 'kg'];

test('every read id the card knows has a plain label', () => {
  const py = readFileSync(new URL('../../reel_engine/body/cards/squat.py', import.meta.url), 'utf8');
  for (const [, id] of py.matchAll(/_read\("([a-z_]+)"/g)) assert.ok(READ_LABELS[id], id);
  for (const l of Object.values(READ_LABELS)) for (const w of BAN) assert.ok(!l.includes(w), l);
});
test('summaryLines: client units, labels, sides, about for inferred', () => {
  const lines = summaryLines(front);
  const by = Object.fromEntries(lines.map(l => [l.label, l.value]));
  assert.equal(by['Pelvis drops to one side'], '5°');
  assert.match(by['Knee against the big toe line'], /^Left: .* in outside, right: .* in outside$/);
  assert.match(by['Rib cage turns'], /^about \d+°$/);
  for (const l of lines) for (const w of BAN) assert.ok(!(l.label + ' ' + l.value).includes(w), l.label);
});
test('signed reads keep their direction in words, never a minus sign', () => {
  const sideFx = fx('goblet-side');
  const by = rv => Object.fromEntries(summaryLines(rv).map(l => [l.label, l.value]));
  // the side fixture: hip_below_knee -4.33 cm (hip above the knee), trunk_minus_shin -15.4° (trunk more upright)
  assert.equal(by(sideFx)['Hip and knee'], 'Hip 1.7 in above the knee');
  assert.equal(by(sideFx)['Trunk against shin'], 'Trunk 15° more upright than the shin');
  // the front fixture: both knees 8.7 and 6.5 cm outside the line
  assert.equal(by(front)['Knee against the big toe line'], 'Left: 3.4 in outside, right: 2.6 in outside');
  // the other way round for each
  const flip = JSON.parse(JSON.stringify(sideFx));
  flip.reads.summary.hip_below_knee.worst = 4.332; flip.reads.summary.trunk_minus_shin.worst = 12.2;
  assert.equal(by(flip)['Hip and knee'], 'Hip 1.7 in below the knee');
  assert.equal(by(flip)['Trunk against shin'], 'Trunk 12° more forward than the shin');
  flip.reads.summary.hip_below_knee.worst = 0.1; flip.reads.summary.trunk_minus_shin.worst = -0.3;
  assert.equal(by(flip)['Hip and knee'], 'Hip level with the knee');
  assert.equal(by(flip)['Trunk against shin'], 'Trunk in line with the shin');
  const cave = JSON.parse(JSON.stringify(front));
  cave.reads.summary.knee_vs_toe_line.left.worst = -5.08; cave.reads.summary.knee_vs_toe_line.right.tag = 'inferred';
  assert.equal(by(cave)['Knee against the big toe line'], 'Left: 2.0 in inside, right: about 2.6 in outside');
  cave.reads.summary.knee_vs_toe_line.right = { worst: null, unit: 'cm', tag: 'measured' };
  assert.equal(by(cave)['Knee against the big toe line'], 'Left: 2.0 in inside, right: no read');
  for (const rv of [sideFx, front, flip, cave]) for (const l of summaryLines(rv)) {
    for (const w of [...BAN, '−']) assert.ok(!(l.label + ' ' + l.value).includes(w), `${l.label}: ${l.value}`);
  }
});
test('openingPattern: a confirmed pattern opens active and goes in the handover; otherwise the engine\'s lead', () => {
  assert.equal(openingPattern(front, null), front.suggestion.pattern);
  assert.equal(openingPattern(front, 'Knees caving'), 'Knees caving');
  assert.equal(openingPattern(front, 'Not a pattern'), front.suggestion.pattern);
  assert.equal(handover(front, fit, openingPattern(front, 'Knees caving')).preset, 'Knees caving');
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /let pattern = openingPattern\(review, confirmed\)/);
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /confirmed: session\.patternConfirmed \? session\.pattern\?\.name : null/);
});
test('warnings are the engine\'s own words; the side roll5 fixture carries its tilt warning', () => {
  assert.deepEqual(warningLines(front), []);
  assert.ok(warningLines(side).some(w => /tilted about 6 degrees/.test(w)));
});
test('pattern choices lead with the suggestion, then also, Ideal last', () => {
  const c = patternChoices(front);
  assert.equal(c[0], front.suggestion.pattern); assert.equal(c[1], front.suggestion.also); assert.equal(c.at(-1), 'Ideal');
  assert.deepEqual([...c].sort(), [...Object.keys(front.suggestion.presets)].sort());
  assert.deepEqual(patternSummary(front), { lead: 'Pelvis drops to one side', also: 'Knees shoved out' });
});
test('studioFor: the client\'s measured fault, the Ideal, or a preset over the client\'s stance', () => {
  assert.deepEqual(studioFor(front, front.suggestion.pattern), { ...front.suggestion.studio_fault, uLoad: 0 });
  assert.deepEqual(studioFor(front, 'Ideal'), { ...front.suggestion.studio_ideal, uLoad: 0 });
  const other = studioFor(front, 'Knees caving');
  assert.equal(other.preset, 'Knees caving'); assert.equal(other.stance, front.suggestion.studio_ideal.stance);
  assert.equal(other.cave, PRESETS['Knees caving'].cave);
});
test('the phone\'s Ideal is bodyweight: every Studio setting it builds is at zero load, even from a loaded review', () => {
  const sideFx = fx('goblet-side');
  assert.ok(sideFx.suggestion.studio_ideal.uLoad > 0, 'the fixture carries a load');
  assert.equal(studioFor(sideFx, 'Ideal').uLoad, 0);
  assert.equal(studioFor(sideFx, 'Knees caving').uLoad, 0);
  assert.equal(studioFor(sideFx, sideFx.suggestion.pattern).uLoad, 0);
});
test('handover carries the fit, the yaw and the pattern into a Studio hash', () => {
  const h = handover(front, fit, 'Knees caving');
  assert.equal(h.region, 'Lower'); assert.equal(h.exercise, 'Squat'); assert.equal(h.preset, 'Knees caving');
  assert.deepEqual(h.fit, fit); assert.equal(h.yaw, 0); assert.equal(h.compare, false); assert.equal(h.playing, false);
  assert.equal(handover(side, fit, 'Ideal').yaw, side.camera.yaw_deg < 0 ? -90 : 90);
  assert.equal(handover(front, fit, 'Pelvis drops to one side').preset, front.suggestion.presets['Pelvis drops to one side']);
  assert.ok(!('fit' in handover(front, null, 'Ideal')));
  const hash = studioHash(h);
  assert.ok(hash.startsWith('#')); assert.deepEqual(JSON.parse(decodeURIComponent(hash.slice(1))), h);
  assert.deepEqual(sessionPattern('Ideal', { a: 1 }), { name: 'Ideal', studio: { a: 1 } });
});
test('main.js applies a handed over fit and yaw; breakdown.js never imports the desktop modules', () => {
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /fitFromJson\(P\.fit\)/);
  assert.match(main, /function closeBreakdown\(\) \{[^}]*?resetFit\(\)/s);   // Done puts the shell's own fit back
  assert.match(main, /P\.yaw/);
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  for (const m of ['panel.js', 'body-engineer/main.js', 'export.js', 'zip.js', 'outline.js']) assert.ok(!bd.includes(m), m);
  for (const m of ['review.js', 'ideal.js', 'skeleton.js', 'align.js', 'camera.js', 'pose.js', 'phase.js']) assert.ok(bd.includes(`../body-engineer/${m}`), m);
});
test('Arch drops reads in inches of ankle drift, not a bare ratio; the constant is the engine\'s', async () => {
  const { PRONATION_FULL_CM, pronationText } = await import('../../tools/engineer/units.js');
  const py = readFileSync(new URL('../../reel_engine/body/cards/squat.py', import.meta.url), 'utf8');
  assert.equal(PRONATION_FULL_CM, Number(py.match(/^PRONATION_FULL_CM = ([\d.]+)/m)[1]));
  // the front fixture: both sides at the clamp (1.0, inferred): 2 cm of drift or more
  const by = Object.fromEntries(summaryLines(front).map(l => [l.label, l.value]));
  assert.equal(by['Arch drops'], 'Left: about 0.8 in or more, right: about 0.8 in or more');
  assert.equal(pronationText(0.5, 'inferred'), 'about 0.4 in'); assert.equal(pronationText(0, 'measured'), '0.0 in');
  assert.ok(!/%/.test(by['Arch drops']));
});

test('the phone opens Beside whatever the clip\'s orientation; Over only when this phone last picked it', () => {
  // The Ideal laid over the clip hid both the client and the figure on the first phone test (12/17), so Beside is the
  // default; the desktop Body Engineer keeps its own orientation rule (review.js defaultMode).
  for (const saved of [null, undefined, '', 'beside', 'nonsense']) assert.equal(startLayout(saved), 'beside', String(saved));
  assert.equal(startLayout('overlay'), 'overlay');
  assert.equal(LAYOUT_LABELS.beside, 'Beside'); assert.equal(LAYOUT_LABELS.overlay, 'Over');
  assert.equal(startLayout('anatomy'), 'anatomy'); assert.equal(startLayout('anatomy', false), 'beside');
  assert.deepEqual(Object.keys(LAYOUT_LABELS), ['beside', 'overlay', 'anatomy']);
  assert.deepEqual(partsFor(['shin-left', 'foot-right', 'trunk', 'shin-right']), ['tibia', 'foot', 'pelvis']);
  assert.equal(anatomyCaption('Ideal'), 'Both figures show the Ideal.');
  assert.equal(anatomyCaption('Knees caving'), 'Left: Knees caving. Right: the Ideal.');
  assert.match(LAYOUT_KEY, /^igt-engineer-/);
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.ok(!bd.includes('defaultMode'), 'the phone does not use the orientation rule');
  assert.match(bd, /mode = startLayout\(/);
  assert.match(bd, /function applyLayout\(/);
  assert.match(bd, /ideal\.setMode\(m\b/);                         // the Ideal follows the toggle
  assert.match(bd, /LAYOUT_LABELS\[/);                            // the chips carry the labels
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.bd-row\.portrait \{[^}]*flex-direction:\s*row/);      // a portrait clip and the Ideal side by side
  assert.match(html, /\.bd-row\.landscape \{[^}]*flex-direction:\s*column/);  // a landscape clip over the Ideal
});
test('the breakdown builds its readout from the Mac page\'s reads, the Ideal at its bottom, no schedule', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /import \{[^}]*\breadoutRows\b[^}]*\} from '\.\/readout\.js'/);
  assert.match(bd, /import \{[^}]*\bidealReadsFrom\b[^}]*\} from '\.\.\/body-engineer\/diff\.js'/);
  assert.ok(!bd.includes('schedule.js'), 'the skeleton draws from the first frame');
  assert.ok(bd.includes('uPhase: 1'));
  assert.match(bd, /function showRead\(r\) \{[^}]*heldRep = i;/);          // a tapped row shows its rep
  assert.match(bd, /if \(!playing && !dragging\) return heldRep;/);
  assert.match(bd, /'data-read': r\.id, 'data-side': r\.side/);          // rows are found again after a rebuild
  assert.match(bd, /tr\.dataset\.read === focused\.dataset\.read && tr\.dataset\.side === focused\.dataset\.side\)\?\.focus\(/);
  assert.match(bd, /pointerdown', e => \{ dragging = true; heldRep = null;/);   // a scrub lets go of it
});
test('the Anatomy layout: the Studio\'s Lower figure of the pattern beside the Ideal, offered only with a Studio figure', () => {
  const bd = readFileSync(new URL('../../tools/engineer/breakdown.js', import.meta.url), 'utf8');
  assert.match(bd, /import \{[^}]*\bAnatomyPane\b[^}]*\} from '\.\/anatomy-pane\.js'/);
  assert.ok(bd.includes('partsFor('), 'the lit segments reach the pane');
  assert.ok(bd.includes('anatomyCaption('), 'the caption under the stage');
  assert.match(bd, /cardFor\(review\.exercise\)\?\.studio/);              // offered only when the card has a Studio figure
  assert.match(bd, /startLayout\(.*, hasStudio\)/);                     // a saved Anatomy without one opens Beside
  assert.match(bd, /const hasStudio = !!\(cardFor\(review\.exercise\)\?\.studio && ideal\)/);   // and without a drawn Ideal
  assert.match(bd, /if \(m === 'anatomy' && !ensurePane\(\)\) \{[^}]*return applyLayout\('beside', false\);/);   // no empty panes
  assert.match(bd, /applyLayout\(mode, false\)/);                          // ... and the saved pick is not overwritten
  assert.match(bd, /pane\.update\(phaseNow\(t\)\)/);                       // both figures on the clip's clock
  assert.match(bd, /pane\.dispose\(\)/);                                   // no WebGL context left behind on Close
  for (const w of ['-', '–', '—']) for (const p of ['Ideal', 'Knees caving']) assert.ok(!anatomyCaption(p).includes(w));
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  assert.match(html, /\.bd-anatomy/);
});
