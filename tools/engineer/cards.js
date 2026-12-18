// The phone's card list, mirrored from the engine (reel_engine/body/cards/): id, name, kind, the filming lines and
// the Studio settings. tests/anatomy/engineer-phone-cards.test.mjs reads the Python as text to hold them equal.
export const CARDS = {
  squat: {
    id: 'squat', name: 'Squat', kind: 'reps-on-feet',
    film: {
      front: 'Film from the front, phone at hip height, whole body in frame including the feet. Stand still for a second before the first rep. Put the phone on something that does not move. Wear something that shows the knees. One set.',
      side: 'Film from the side, phone at hip height, whole body in frame including the feet. Either side is fine. Stand still for a second before the first rep. Put the phone on something that does not move. One set.',
    },
    studio: { region: 'Lower', exercise: 'Squat', uPosition: 'Goblet' },
  },
};

// Reviews saved before the card list named this one by its old id.
export const ALIASES = { 'goblet-squat': 'squat' };

export const cardFor = id => CARDS[ALIASES[id] ?? id] ?? null;
export const cardList = () => Object.values(CARDS);
export const filmLines = (card, view) => (view === 'auto' ? [card.film.front, card.film.side] : [card.film[view]]);
