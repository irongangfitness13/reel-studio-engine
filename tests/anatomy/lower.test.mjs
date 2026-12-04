// The lower-body model, moved out of the inline script, still produces the Phase 1 results.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundAll } from './serialize.mjs';
import { solve, REST } from '../../tools/anatomy-studio/lower/model.js';

// The fixture went through JSON, which turns -0 into 0; push the live values through it too.
const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-solve.json', import.meta.url), 'utf8'));

test('lower solve matches the Phase 1 fixture', () => {
  assert.ok(fixture.cases.length > 0);
  for (const { params, S } of fixture.cases) assert.deepEqual(viaJson(solve(params)), S);
});

test('REST lengths unchanged', () => assert.deepEqual(viaJson([...REST]), fixture.rest));

test('antTilt 0 and absent both match the fixture exactly', () => {
  for (const { params, S } of fixture.cases) {
    assert.deepEqual(viaJson(solve({ ...params, antTilt: 0 })), S);
  }
});

test('antTilt tips the pelvis forward and stays finite', () => {
  const base = fixture.cases.find(c => c.params.depth === 0.65).params;
  const plain = solve(base), tipped = solve({ ...base, antTilt: 12 });
  assert.ok(tipped.pelvisQ.x > plain.pelvisQ.x, 'pelvis x-rotation should grow with antTilt');
  for (const v of [...tipped.pelvisQ.toArray(), ...tipped.pelvis.toArray()]) assert.ok(Number.isFinite(v));
});
