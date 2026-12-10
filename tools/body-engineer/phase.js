// 0 at rep start, rising linearly to 1 at hold[0], 1 through the hold, falling to 0 at end; 0 outside.
// Port of reel_engine/reps.py phase_at. No DOM.
export function phaseAt(rep, t) {
  const [h0, h1] = rep.hold;
  if (t <= rep.start || t >= rep.end) return 0;
  if (t < h0) return h0 > rep.start ? (t - rep.start) / (h0 - rep.start) : 1;
  if (t <= h1) return 1;
  return rep.end > h1 ? (rep.end - t) / (rep.end - h1) : 1;
}
