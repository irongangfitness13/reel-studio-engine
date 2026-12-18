// The home and the Sets list, the pure part: which screen the page opens on, and what one Sets row says. No DOM here,
// so tests/anatomy/engineer-phone-home.test.mjs reads it under Node.
import { cardFor } from './cards.js';

// A Studio link (a share, or the breakdown's handover) carries the Studio's state as URL encoded JSON with a region.
export const isStudioHash = hash => {
  try {
    const v = JSON.parse(decodeURIComponent(String(hash ?? '').replace(/^#/, '')));
    return !!v && typeof v === 'object' && typeof v.region === 'string';
  } catch { return false; }
};

export const startScreen = hash => (isStudioHash(hash) ? 'studio' : 'home');

// One Sets row: who, when (the year only when it is not this year), the movement, the pattern, where it is kept.
export function rowText(session, now = Date.now()) {
  const at = new Date(session.createdAt ?? 0);
  const day = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const when = at.getFullYear() === new Date(now).getFullYear() ? day : `${day}, ${at.getFullYear()}`;
  const name = session.label || (session.clientUid ? 'Athlete' : 'No one yet');
  const pattern = session.pattern ? `${session.pattern.name}${session.patternConfirmed ? ' (confirmed)' : ''}` : 'Not reviewed yet';
  return {
    name, when,
    movement: cardFor(session.exercise)?.name ?? session.exercise ?? '',
    pattern,
    saved: session.remoteId ? 'On the account' : 'On this phone',
  };
}

// A reviewed set opens its breakdown; one filmed or tracked and never reviewed goes back to the Film screen.
// A session's pattern is an object with a name, or null; a row's text (a string) never counts as one.
export const openTarget = session => (typeof session?.pattern?.name === 'string' ? 'breakdown' : 'capture');
