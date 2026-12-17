// A story is data the page reads: a short chain of steps, each one a figure state, a line of plain words and the
// parts to light up. Part 2 renders it; nothing here draws. The copy is the coach's own words (2026-12-17).
import { DEFAULTS, PRESETS, applyCave } from '../lower/model.js';

// What a step may light up, and which readings it may show beside the figure.
export const HIGHLIGHTS = ['pelvis', 'femur', 'knee', 'foot', 'glutes'];
export const READ_IDS = ['femurBias', 'kneeLine', 'innerKnee', 'hipExt'];

// One entry per squat pattern. Only Knees caving has a story so far; the others stay null until the coach writes them.
export const STORIES = {
  'Ideal': null,
  'Knees caving': [
    {
      title: 'Pelvis tipped forward',
      line: 'The bowl spills out the front. The thigh sits turned out before the rep starts.',
      figure: { preset: 'Knees caving', depth: 0, cave: 0 },
      highlight: ['pelvis', 'femur'],
      play: true,
    },
    {
      title: 'No inward turn left',
      line: 'A squat needs the thigh to turn in on the way down. This one is already turned out, so there is nothing to spend.',
      figure: { preset: 'Knees caving', depth: 0.4, cave: 0.3 },
      highlight: ['femur'],
      read: ['femurBias'],
      play: true,
    },
    {
      title: 'The knee caves to make room',
      line: 'Not a knee problem. The knee is buying the space the hip would not give.',
      figure: { preset: 'Knees caving', depth: 0.8, cave: 0.7 },
      highlight: ['knee'],
      read: ['kneeLine'],
      play: true,
    },
    {
      title: 'The shin cannot rotate, so the foot stays on its outside edge',
      line: 'It cannot pronate. Pressure never gets to the big toe ball and inside heel.',
      figure: { preset: 'Knees caving', depth: 0.8, cave: 0.7 },
      highlight: ['foot'],
      play: true,
    },
    {
      title: 'The bill',
      line: 'The inside of the knee takes the stress. The glutes never get a position they can work from: less force, less power, less growth.',
      figure: { preset: 'Knees caving', depth: 0.8, cave: 1.0 },
      highlight: ['knee', 'glutes'],
      read: ['innerKnee', 'hipExt'],
      play: false,
      notes: [],
    },
  ],
  'Knees shoved out': null,
  'Weight on the toes': null,
  'Weak glute medius': null,
};

// The full pattern values for a step: defaults, then the named preset, then the step's own values, then the cave table.
export function figureFor(step) {
  const f = step.figure;
  const P = { ...DEFAULTS, ...PRESETS[f.preset], exercise: 'Squat', ...f };
  return typeof f.cave === 'number' ? applyCave(P, f.cave) : P;
}
