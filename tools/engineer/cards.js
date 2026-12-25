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
  slr: {
    id: 'slr', name: 'Straight leg raise', kind: 'table',
    film: {
      side: "Phone on the floor, on the side of the leg you're lifting, 6 to 8 feet away, head to feet in frame. Lie flat, arms by your sides. Press the resting leg into the floor, tighten the lifting thigh, pull the toes toward the shin, lift the straight leg slowly. Stop when the knee bends, the leg drifts, the hips turn or the other leg lifts. Three slow reps. One leg per clip.",
    },
    studio: null,
  },
  'hip-abduction': {
    id: 'hip-abduction', name: 'Hip abduction', kind: 'table',
    film: {
      front: 'Put the phone on the floor in front of you, about 6 to 8 feet away, head to feet in the frame. Lie on your side with a pillow under your bottom ribs. Bend your bottom hip and knee to right angles and keep your top leg long. Rest your head on your bottom arm and put your top hand on the floor in front of your chest. Roll your top hip slightly forward, then keep the top leg long and lift it. Then switch sides and turn around so you face the phone again. Stop when your foot turns up, the leg drifts forward, your hips roll back or your side crunches. Three slow reps. One side per clip.',
    },
    studio: null,
  },
  'shoulder-rotation': {
    id: 'shoulder-rotation', name: 'Shoulder internal and external rotation', kind: 'table',
    film: {
      side: "Put the phone on the floor, straight out from the elbow you're testing, about 4 to 6 feet away. Lie on your back with your knees bent and feet flat. Put your arm straight out to the side, elbow on the floor level with your shoulder, and bend the elbow so your fist points at the ceiling. First, rest your other hand on your ribs and let the forearm drop toward your feet. Come back up. Next, put that hand lightly on the front of your shoulder and let the forearm drop back toward your head. Then film the other arm. Stop when your shoulder starts to lift off the floor. A little lift counts. Three slow drops each way. One arm per clip.",
    },
    studio: null,
  },
};

// Reviews saved before the card list named this one by its old id.
export const ALIASES = { 'goblet-squat': 'squat' };

export const cardFor = id => CARDS[ALIASES[id] ?? id] ?? null;
export const cardList = () => Object.values(CARDS);
// The filming lines a view shows: only the ones the card has (a table card is filmed from one view).
export const filmLines = (card, view) => (view === 'auto' ? [card.film.front, card.film.side] : [card.film[view]]).filter(Boolean);
