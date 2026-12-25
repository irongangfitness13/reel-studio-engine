// A table test opened by query from the coach's assessment (?test=slr&side=left&client=<uid>&back=assess), the pure
// part: what the query asks for, the way back, and the typed values its session starts with. No DOM, no storage.
import { cardFor } from './cards.js';

const SIDES = ['left', 'right'];

// Null unless `test` names a table card. Anything not understood reads as null, never as a guess.
export function parseLaunch(search) {
  const q = new URLSearchParams(search), card = cardFor(q.get('test')), side = q.get('side');
  if (card?.kind !== 'table') return null;
  return { test: card.id, side: SIDES.includes(side) ? side : null, client: q.get('client') || null, back: q.get('back') === 'assess' ? 'assess' : null };
}

// The client's Assessment tab in the training app, or null when the launch did not come from there.
export const backHref = launch => (launch?.back === 'assess' && launch.client
  ? `/?client=${encodeURIComponent(launch.client)}&tab=gates` : null);

// The way back for a session's result: only when it is for the client the launch came from (the coach can pick another).
export const backFor = (launch, session) => (session.clientUid === launch?.client ? backHref(launch) : null);

// The typed values of a table session: the one view its card is filmed from, and the side the coach picked.
export const tableTyped = ({ test, side }) => ({ view: Object.keys(cardFor(test).film)[0], exercise: test, side: side ?? null });
