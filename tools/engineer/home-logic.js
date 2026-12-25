// The home and the Sets list, the pure part: which screen the page opens on, and what one Sets row says. No DOM here,
// so tests/anatomy/engineer-phone-home.test.mjs reads it under Node.
import { cardFor } from './cards.js';
import { tableResult } from './session.js';
import { resultText } from './table-result-logic.js';

// A Studio link (a share, or the breakdown's handover) carries the Studio's state as URL encoded JSON with a region.
export const isStudioHash = hash => {
  try {
    const v = JSON.parse(decodeURIComponent(String(hash ?? '').replace(/^#/, '')));
    return !!v && typeof v === 'object' && typeof v.region === 'string';
  } catch { return false; }
};

export const startScreen = hash => (isStudioHash(hash) ? 'studio' : 'home');

// One Sets row: who, when (the year only when it is not this year; empty with no date), the movement, the pattern,
// where it is kept. `nameOf(uid)` looks up a client's name (the account's athlete list); without one, or with no
// match, a client's set reads Athlete. A read table test shows its result, which already names the test.
export function rowText(session, now = Date.now(), nameOf = null) {
  let when = '';
  if (Number.isFinite(session.createdAt)) {
    const at = new Date(session.createdAt);
    const day = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    when = at.getFullYear() === new Date(now).getFullYear() ? day : `${day}, ${at.getFullYear()}`;
  }
  const name = session.label || (session.clientUid ? (nameOf?.(session.clientUid) ?? 'Athlete') : 'No one yet');
  const table = tableResult(session);
  const pattern = table ? resultText(table.review, session.typed.side) : session.pattern ? `${session.pattern.name}${session.patternConfirmed ? ' (kept)' : ''}` : 'Not reviewed yet';
  return {
    name, when,
    movement: table ? '' : cardFor(session.exercise)?.name ?? session.exercise ?? '',
    pattern,
    saved: session.remoteId ? 'On the account' : 'On this phone',
  };
}

// Where the breakdown's Back and Done go: the Sets list when it was opened from there, else the Film screen's
// Analyse step. The origin is passed where the breakdown is opened, never read from the link.
export const closeTarget = origin => (origin === 'sets' ? 'sets' : 'capture');

// A reviewed set opens its breakdown, a read table test its result; one filmed or tracked and never reviewed goes back to the Film screen.
// A session's pattern is an object with a name, or null; a row's text (a string) never counts as one.
export const openTarget = session => (tableResult(session) ? 'table-result' : typeof session?.pattern?.name === 'string' ? 'breakdown' : 'capture');
