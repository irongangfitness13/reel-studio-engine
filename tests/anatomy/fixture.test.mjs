// Sanity test: the committed Phase 1 baseline equals what the current inline-script model produces.
// TEMPORARY: Task 2 splits the model out of index.html's inline script, which removes what this test
// extracts from. Delete or replace this file in Task 2 (the fixture itself stays the baseline).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFixture, FIXTURE_PATH } from './make-lower-fixture.mjs';

test('lower-solve.json matches the current index.html model', async () => {
  const committed = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8'));
  const fresh = JSON.parse(JSON.stringify(await buildFixture()));
  assert.deepEqual(fresh, committed);
});
