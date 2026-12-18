// Anatomy Studio lower body: reading a reference curve over squat depth.
// A curve is eleven numbers at depths 0, 0.1, ... 1.0 (0 standing, 1 the coach's own bottom). Between bins the
// value is linear. Past 1.0 (a client who sits deeper than the coach) the line through the last two bins carries on,
// and stops at 1.25: beyond that the figure would be reading a guess, and the pelvis would drop through the floor.
// Pure, no imports, so the Lower solver and Node tests read it the same way the Python builder does.
export const BINS = 11;
export const D_MAX = 1.25;

export function curveAt(values, d) {
  if (d <= 0) return values[0];
  if (d > 1) {
    const x = Math.min(d, D_MAX);
    return values[9] + (values[10] - values[9]) * (x * (BINS - 1) - 9);
  }
  const f = d * (BINS - 1), i = Math.min(Math.floor(f), BINS - 2);
  return values[i] + (values[i + 1] - values[i]) * (f - i);
}
