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
