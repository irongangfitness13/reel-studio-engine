// Weekly task ledger and picker. Node only: the page never imports this file.
// The ledger lives outside the repo so a "no anatomy needed" run can record itself without a commit.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const LEDGER_PATH = join(homedir(), '.local', 'share', 'reel-engine', 'anatomy-weekly.json');

const BEFORE = { status: 'before-phase-3', date: '2026-12-04', note: 'before Phase 3' };
export const SEED = {
  1: { ...BEFORE },
  2: { ...BEFORE },
  3: { ...BEFORE },
  4: { ...BEFORE },
  5: { status: 'built', branch: 'feature/anatomy-phase3', date: '2026-12-04', note: 'foundation' },
};

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const clone = o => JSON.parse(JSON.stringify(o));

// Missing or unreadable file -> the seed, so weeks 1-5 are never rebuilt. A valid file is merged over the seed.
export function readLedger(path = LEDGER_PATH) {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    if (!isObj(parsed)) return clone(SEED);
    return { ...clone(SEED), ...parsed };
  } catch {
    return clone(SEED);
  }
}

export function writeLedger(path = LEDGER_PATH, ledger) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(ledger, null, 2) + '\n');
}

const DAY = 86400000;
const parseIso = s => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? '').trim());
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
};
// First MM/DD/YYYY in the cell ("11/12/2026 (talking head 11/22)" -> 11/12/2026); NaN when absent or not a real date.
const parseFilmBy = cell => {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(cell ?? ''));
  if (!m) return NaN;
  const [mo, d, y] = [+m[1], +m[2], +m[3]];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d ? t : NaN;
};

// calendarRows: Publishing Calendar values, header row first. Columns are found by header name.
// Picks the lowest week not in the ledger whose Film By is at most 24 days after `today` (past dates count, so a
// missed week is still picked); rows that are Posted or have no usable Film By are skipped. null when none.
export function pickWeek(calendarRows, today, ledger = {}) {
  const t0 = parseIso(today);
  if (!Array.isArray(calendarRows) || calendarRows.length < 2 || Number.isNaN(t0)) return null;
  const head = calendarRows[0].map(h => String(h ?? '').trim().toLowerCase());
  const col = name => head.indexOf(name.toLowerCase());
  const [cWeek, cFilm, cStatus] = [col('Week'), col('Film By'), col('Week Status')];
  if (cWeek < 0 || cFilm < 0) return null;
  let best = null;
  for (const cells of calendarRows.slice(1)) {
    if (!Array.isArray(cells)) continue;
    const week = Number.parseInt(String(cells[cWeek] ?? '').trim(), 10);
    if (!Number.isInteger(week) || week < 1) continue;
    if (Object.prototype.hasOwnProperty.call(ledger ?? {}, String(week))) continue;
    if (cStatus >= 0 && /^posted/i.test(String(cells[cStatus] ?? '').trim())) continue;
    const film = parseFilmBy(cells[cFilm]);
    if (Number.isNaN(film) || (film - t0) / DAY > 24) continue;
    if (best && best.week <= week) continue;
    const row = {};
    calendarRows[0].forEach((h, i) => { row[String(h ?? '').trim()] = cells[i] ?? ''; });
    best = { week, row };
  }
  return best;
}
