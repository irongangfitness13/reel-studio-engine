// The Full region's settings and solve (pure: no DOM, no three).
//   Settings (F_DEFAULTS): fPosition, fPhase (0..1 through the rep), fPreset / fCompareTo (pattern names), and the four
//   story sliders: fRib (0 ribs down .. 1 flared), fTilt (-1 posterior .. 1 anterior pelvis), fHipFinish (0..1 how far
//   the hip finishes extending), fSqueeze (0..1 adductor squeeze).
//   solveFull(p) -> FS: for now the standing stack only (Task 2 adds the hip extension rep).
import { stackAngles } from './stack.js';

export const F_POSITIONS = ['Hip extension'];

// Each pattern sets all four sliders. Ideal must stay first: core/state.js falls back to a region's first preset.
export const F_PRESETS = {
  'Ideal': { fRib: 0, fTilt: -0.1, fHipFinish: 1, fSqueeze: 1 },
  'Low back arching': { fRib: 0.9, fTilt: 0.8, fHipFinish: 0.4, fSqueeze: 1 },
  'No adductor squeeze': { fRib: 0.2, fTilt: 0.2, fHipFinish: 0.8, fSqueeze: 0 },
};
export const F_PRESET_POSITIONS = {
  'Ideal': F_POSITIONS, 'Low back arching': F_POSITIONS, 'No adductor squeeze': F_POSITIONS,
};
export const presetsFor = position => Object.keys(F_PRESETS).filter(n => F_PRESET_POSITIONS[n].includes(position));
// The settings with a pattern's slider values applied (unknown names leave P unchanged apart from the name).
export const applyPreset = (P, name) => ({ ...P, ...(F_PRESETS[name] || {}), fPreset: name });

export const F_DEFAULTS = { fPosition: 'Hip extension', fPhase: 1, fPreset: 'Ideal', fCompareTo: 'Low back arching',
  ...F_PRESETS['Ideal'] };

export function solveFull(p) {
  const q = { ...F_DEFAULTS, ...p };
  return { position: q.fPosition, phase: q.fPhase, stack: stackAngles(q) };
}
