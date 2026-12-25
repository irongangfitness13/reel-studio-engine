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
      front: 'Phone on the floor in front of you, 6 to 8 feet away, head to feet in frame. Lie on your side with your body in one straight line and the top leg straight. Lift the top leg slowly with the toes pointing forward. Stop when the hips roll, the leg drifts forward, the toes turn up or your waist hikes. Three slow reps. One leg per clip, then turn around for the other.',
    },
    studio: null,
  },
  'shoulder-rotation': {
    id: 'shoulder-rotation', name: 'Shoulder internal and external rotation', kind: 'table',
    film: {
      side: "Phone on the floor, straight out from the elbow you're testing, 4 to 6 feet away, head to hips in frame. Lie on your back, upper arm out level with the shoulder, elbow bent to a right angle, forearm straight up. Slowly turn the forearm toward your feet, come back up, then toward your head. Stop when the shoulder lifts, the elbow moves or your back arches. Three slow reps. One arm per clip.",
    },
    studio: null,
  },
};

// Reviews saved before the card list named this one by its old id.
export const ALIASES = { 'goblet-squat': 'squat' };

export const cardFor = id => CARDS[ALIASES[id] ?? id] ?? null;
export const cardList = () => Object.values(CARDS);
export const filmLines = (card, view) => (view === 'auto' ? [card.film.front, card.film.side] : [card.film[view]]);
