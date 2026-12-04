// The weekly picker and ledger (Node only; ledger.mjs is never loaded by the page). Tests use temp dirs and never
// touch the real ledger path.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pickWeek, readLedger, writeLedger, SEED, LEDGER_PATH } from '../../tools/anatomy-studio/weekly/ledger.mjs';

const calendar = JSON.parse(readFileSync(new URL('./fixtures/calendar-2026-12.json', import.meta.url), 'utf8'));
const tmp = () => mkdtempSync(join(tmpdir(), 'anatomy-weekly-'));
const HEAD = calendar[0];
const rowOf = (week, filmBy, status = 'Planned') => {
  const r = HEAD.map(() => '');
  r[HEAD.indexOf('Week')] = String(week);
  r[HEAD.indexOf('Idea')] = `Idea ${week}`;
  r[HEAD.indexOf('Film By')] = filmBy;
  r[HEAD.indexOf('Week Status')] = status;
  return r;
};

test('seed marks weeks 1-5 handled', () => {
  assert.deepEqual(Object.keys(SEED), ['1', '2', '3', '4', '5']);
  for (const w of [1, 2, 3, 4]) assert.equal(SEED[w].status, 'before-phase-3');
  assert.equal(SEED[5].status, 'built');
  assert.equal(SEED[5].note, 'foundation');
  assert.ok(LEDGER_PATH.endsWith('/.local/share/reel-engine/anatomy-weekly.json'));
});

test('pickWeek on the real calendar returns week 6, then 7 once 6 is recorded', () => {
  const p = pickWeek(calendar, '2026-12-07', SEED);
  assert.equal(p.week, 6);
  assert.equal(p.row['Idea'], 'Seated Hip Abduction Machine vs Single Leg Hip Control');
  assert.equal(pickWeek(calendar, '2026-12-07', { ...SEED, 6: { status: 'pr', date: '2026-12-07' } }).week, 7);
});

test('a PR closed unmerged still counts as handled', () => {
  const led = { ...SEED, 6: { status: 'pr', pr: 'x', date: '2026-12-07', note: 'closed unmerged by the coach' } };
  assert.notEqual(pickWeek(calendar, '2026-12-07', led).week, 6);
});

test('Film By is the first date in the cell; the 24-day window is inclusive', () => {
  // Week 2 style cell: first date counts.
  const rows = [HEAD, rowOf(8, '12/31/2026 (talking head 01/05/2027)')];
  assert.equal(pickWeek(rows, '2026-12-07', {}).week, 8); // 24 days
  assert.equal(pickWeek(rows, '2026-12-06', {}), null);   // 25 days
});

test('pickWeek skips unusable rows', () => {
  const rows = [HEAD, rowOf(6, ''), rowOf(7, 'TBD'), rowOf(8, '12/20/2026', 'Posted'), rowOf(9, '12/22/2026', 'Posted (late)'),
    rowOf(10, 'garbage 99/99/9999'), rowOf(11, '12/23/2026')];
  assert.equal(pickWeek(rows, '2026-12-07', {}).week, 11);
  assert.equal(pickWeek(rows.slice(0, 6), '2026-12-07', {}), null);
  assert.equal(pickWeek([HEAD], '2026-12-07', {}), null);
  assert.equal(pickWeek([], '2026-12-07', {}), null);
  assert.equal(pickWeek(null, '2026-12-07', {}), null);
  // status text that merely contains "Posted" later is not a Posted row
  assert.equal(pickWeek([HEAD, rowOf(6, '12/17/2026', 'Planned (not Posted yet)')], '2026-12-07', {}).week, 6);
});

test('a missed week (Film By already past, not in the ledger) is picked', () => {
  const rows = [HEAD, rowOf(6, '12/01/2026'), rowOf(7, '12/10/2026')];
  assert.equal(pickWeek(rows, '2026-12-07', {}).week, 6);
});

test('nothing is due when the next week is more than 24 days out', () => {
  assert.equal(pickWeek(calendar, '2026-12-07', Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, {}]))), null);
});

test('columns are found by header name, not position', () => {
  const head = ['Week Status', 'Film By', 'Idea', 'Week'];
  assert.equal(pickWeek([head, ['Planned', '12/10/2026', 'X', '6']], '2026-12-07', {}).week, 6);
  assert.equal(pickWeek([['Week', 'Idea'], ['6', 'X']], '2026-12-07', {}), null); // no Film By column
});

test('missing ledger falls back to seed', () => {
  const dir = tmp();
  assert.deepEqual(readLedger(join(dir, 'nope.json')), SEED);
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, '{oops');
  assert.deepEqual(readLedger(bad), SEED);
  writeFileSync(bad, '[1,2]');
  assert.deepEqual(readLedger(bad), SEED);
  for (const w of [1, 2, 3, 4, 5]) assert.ok(readLedger(bad)[w]);
  assert.equal(pickWeek(calendar, '2026-12-07', readLedger(bad)).week, 6);
});

test('ledger round trip merges over the seed and creates the directory', () => {
  const path = join(tmp(), 'deep', 'dir', 'ledger.json');
  assert.ok(!existsSync(path));
  writeLedger(path, { 6: { status: 'pr', branch: 'feature/anatomy-week-6-x', pr: 'https://example/pr/1', date: '2026-12-07', note: 'n' } });
  const led = readLedger(path);
  assert.equal(led[6].status, 'pr');
  assert.equal(led[6].branch, 'feature/anatomy-week-6-x');
  assert.deepEqual(led[1], SEED[1]);
  assert.equal(pickWeek(calendar, '2026-12-07', led).week, 7);
  // a file overriding a seed week wins
  writeLedger(path, { 5: { status: 'pr', date: 'd', note: 'redo' } });
  assert.equal(readLedger(path)[5].status, 'pr');
});
