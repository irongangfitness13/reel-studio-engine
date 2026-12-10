// 0 at rep start, rising linearly to 1 at hold[0], 1 through the hold, falling to 0 at end; 0 outside.
// Port of reel_engine/reps.py phase_at. No DOM.
export function phaseAt(rep, t) {
  const [h0, h1] = rep.hold;
  if (t <= rep.start || t >= rep.end) return 0;
  if (t < h0) return h0 > rep.start ? (t - rep.start) / (h0 - rep.start) : 1;
  if (t <= h1) return 1;
  return rep.end > h1 ? (rep.end - t) / (rep.end - h1) : 1;
}

// Squat depth 0..1 from the client's own hips: (hip y - standing y) / (deepest y - standing y), clamped.
// lm: poseAt output; levels: the review's hip_levels. null when a hip is unseen (visibility < 0.5) or there is no depth range.
export function depthPhase(lm, levels) {
  if (!lm || !levels || !lm.lHip || !lm.rHip || lm.lHip[2] < 0.5 || lm.rHip[2] < 0.5) return null;
  const range = levels.deepest_y - levels.standing_y;
  if (!(range > 0)) return null;
  return Math.max(0, Math.min(1, ((lm.lHip[1] + lm.rHip[1]) / 2 - levels.standing_y) / range));
}
