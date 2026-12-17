// Settings state: defaults split, URL-hash load/save, and the Region helpers' pure parts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHARED_DEFAULTS, loadState, saveState, regionById } from '../../tools/anatomy-studio/core/state.js';
import { register } from 'node:module';
// full/region.js draws with core/scene.js (DOM + WebGL): swap in tests/anatomy/scene-stub.mjs before loading it.
register('./scene-stub-resolver.mjs', import.meta.url);
const { full } = await import('../../tools/anatomy-studio/full/region.js');
import { DEFAULTS as lowerDefaults, PRESETS as lowerPresets, LEGACY_PRESETS, applyAliases } from '../../tools/anatomy-studio/lower/model.js';

// Literal copy of the Phase 1 DEFAULTS (index.html at commit 31f6c7c), with PRESETS['Ideal (tripod foot)'] spread in.
const PHASE1_DEFAULTS = {
  exercise: 'Squat', depth: 0.65, stance: 0.12, toeOut: 15, preset: 'Ideal (tripod foot)',
  pronation: 0, gluteMed: 0, knee: 0.15, heel: 0.40, big: 0.35, little: 0.25, lean: 0,
  playing: false, repSeconds: 3, colorBy: 'Activity', compare: false, compareTo: 'Ideal (tripod foot)',
  bones: true, muscles: true, ghost: false, pressure: true, force: true, loads: true, toeLine: true,
  cutaway: false, ground: true,
  exportSize: '1080x1920 (full reel)', exportMode: 'One rep', exportFit: true,
};

const lowerStub = { id: 'Lower', DEFAULTS: lowerDefaults, PRESETS: lowerPresets, presetKey: 'preset', compareKey: 'compareTo', aliases: applyAliases };
const upperStub = { id: 'Upper', DEFAULTS: { uPreset: 'Ideal', uCompareTo: 'Ideal' }, PRESETS: { Ideal: {} }, presetKey: 'uPreset', compareKey: 'uCompareTo' };
const regions = [lowerStub, upperStub];
const enc = o => encodeURIComponent(JSON.stringify(o));

// 1.10 (Ruling B): the default pattern is the coach's Ideal; every other default is Phase 1's.
const IDEAL_1_10 = { pronation: 0.3, gluteMed: 0, knee: 0, heel: 0.42, big: 0.42, little: 0.16, lean: 0 };
// 1.11 adds the two Single-leg stance sliders (0: they never act on the squats).
test('shared + lower defaults equal the Phase 1 DEFAULTS, with the 1.10 Ideal and the 1.11 stance sliders at 0', () =>
  assert.deepEqual({ ...SHARED_DEFAULTS, region: undefined, ...lowerDefaults },
    { ...PHASE1_DEFAULTS, region: undefined, preset: 'Ideal', compareTo: 'Ideal', ...IDEAL_1_10, hipShift: 0, hipDrop: 0, pelvisTilt: 0, femurBias: 0, cave: 0 }));

test('SHARED_DEFAULTS has region Lower and no region-specific keys', () => {
  assert.equal(SHARED_DEFAULTS.region, 'Lower');
  for (const k of Object.keys(lowerDefaults)) assert.ok(!(k in SHARED_DEFAULTS), k);
});

test('phase1HashOpensLower', () => {
  // A real Phase 1 link: Foot collapse, compare on, Side cam, with stale keys from older builds.
  // 1.10: its untouched Foot collapse opens as Knees caving (with that pattern's values), compareTo as Ideal.
  const phase1Hash = enc({ ...PHASE1_DEFAULTS, ...LEGACY_PRESETS['Foot collapse'], preset: 'Foot collapse', compare: true,
    compareTo: 'Ideal (tripod foot)', exportMode: 'One rep (3 s)', exportWhich: 'Current view', cam: 'Side' });
  const P = loadState(phase1Hash, regions);
  assert.equal(P.region, 'Lower');
  assert.equal(P.pronation, lowerPresets['Knees caving'].pronation);
  assert.equal(P.compare, true);
  assert.equal(P.preset, 'Knees caving');
  assert.equal(P.compareTo, 'Ideal');
  assert.equal(P.exportMode, 'One rep (3 s)');       // unknown values are kept harmlessly
  assert.equal(P.exportWhich, 'Current view');
  assert.equal(P.uPreset, 'Ideal');                  // the other region's defaults are present
});

test('a leading # is tolerated', () => assert.equal(loadState('#' + enc({ depth: 0.2 }), regions).depth, 0.2));

test('partial hash keeps defaults for the rest', () => {
  const P = loadState('{"depth":0.3}', regions);
  assert.equal(P.depth, 0.3);
  assert.deepEqual({ ...P, depth: lowerDefaults.depth }, { ...SHARED_DEFAULTS, ...lowerDefaults, ...upperStub.DEFAULTS });
});

test('empty hash gives defaults', () =>
  assert.deepEqual(loadState('', regions), { ...SHARED_DEFAULTS, ...lowerDefaults, ...upperStub.DEFAULTS }));

test('playing is forced off', () => assert.equal(loadState(enc({ playing: true }), regions).playing, false));

test('unknownPresetFallsBack', () => {
  const P = loadState(enc({ compareTo: 'Nope', uCompareTo: 'Nope', uPreset: 'Nope', preset: 'Nope' }), regions);
  assert.equal(P.compareTo, 'Ideal');
  assert.equal(P.uCompareTo, 'Ideal');
  assert.equal(P.uPreset, 'Ideal');
  assert.equal(P.preset, 'Ideal');
});

test('known presets are kept; old names are renamed before the fallback', () => {
  assert.equal(loadState(enc({ compareTo: 'Knees caving' }), regions).compareTo, 'Knees caving');
  assert.equal(loadState(enc({ compareTo: 'Foot collapse' }), regions).compareTo, 'Knees caving');
});

test('optional aliases(P): run for every region that has one, before the preset checks', () => {
  const seen = [];
  const aliased = { ...upperStub, aliases: P => { seen.push(P.uPreset); if (P.uPreset === 'Old') P.uPreset = 'Ideal'; } };
  const P = loadState(enc({ uPreset: 'Old' }), [lowerStub, aliased]);
  assert.deepEqual(seen, ['Old'], 'called once, with the name as the link had it');
  assert.equal(P.uPreset, 'Ideal');
});

test('other region keys survive a save/load round trip', () => {
  const P = loadState(enc({ region: 'Upper', uPreset: 'Ideal', depth: 0.4, compare: true, somethingNew: 7 }), regions);
  const Q = loadState(saveState(P), regions);
  assert.deepEqual(Q, P);
  assert.equal(Q.region, 'Upper');
  assert.equal(Q.somethingNew, 7);
});

test('saveState uses the same encoding as Phase 1', () => {
  const P = { a: 1, b: 'x y' };
  assert.equal(saveState(P), encodeURIComponent(JSON.stringify(P)));
});

test('bad JSON in the hash gives defaults', () => {
  const D = { ...SHARED_DEFAULTS, ...lowerDefaults, ...upperStub.DEFAULTS };
  for (const h of ['%7Bnot json', 'garbage', '%E0%A4%A', 'null', '42', '[1,2]', '"str"']) assert.deepEqual(loadState(h, regions), D, h);
});

test('regionById finds the region and falls back to the first', () => {
  assert.equal(regionById(regions, 'Upper'), upperStub);
  assert.equal(regionById(regions, 'Nope'), lowerStub);
});

test('an unknown region id in the hash resets to the first region', () =>
  assert.equal(loadState(enc({ region: 'Arms' }), regions).region, 'Lower'));

test('optional sanitize(P): run for every region that has one, after the preset checks; regions without it untouched', () => {
  const seen = [];
  const sane = { ...upperStub, DEFAULTS: { ...upperStub.DEFAULTS, uPosition: 'Bar hold' },
    sanitize: P => { seen.push(P.uPreset); if (P.uPosition !== 'Bar hold') P.uPosition = 'Bar hold'; } };
  const P = loadState(enc({ region: 'Lower', uPosition: 'Throw', uPreset: 'Nope', depth: 0.3 }), [lowerStub, sane]);
  assert.deepEqual(seen, ['Ideal'], 'called once, with the preset already checked');
  assert.equal(P.uPosition, 'Bar hold'); assert.equal(P.region, 'Lower'); assert.equal(P.depth, 0.3);
  // Without sanitize (Lower, and the stub Upper) loadState is what it was.
  assert.deepEqual(loadState(enc({ depth: 0.3, uPosition: 'Throw' }), regions).uPosition, 'Throw');
});

test('a third (Full) region leaves the first region and Lower\'s defaults alone', () => {
  const P = loadState('', [lowerStub, upperStub, full]);
  assert.equal(P.region, 'Lower');
  for (const k of Object.keys(lowerDefaults)) assert.equal(P[k], lowerDefaults[k], k);
});

test('sanitize repairs bad full links', () => {
  const P = loadState(enc({ region: 'Full', fPosition: 'Nope', fRib: 7, fTilt: -9 }), [lowerStub, upperStub, full]);
  assert.equal(P.region, 'Full'); assert.equal(P.fPosition, 'Hip extension'); assert.equal(P.fRib, 1); assert.equal(P.fTilt, -1);
});
