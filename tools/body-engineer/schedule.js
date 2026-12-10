// When the review overlay appears (port of reel_engine/body/schedule.py overlay_schedule). No DOM.
export function overlaySchedule(reps, cleanReps, duration, mode = 'auto') {
  const n = reps.length;
  if (n === 0) return { skeleton_in: null, ideal_in: null, replay: null, mode: 'live' };
  const live = mode === 'auto' ? n >= cleanReps + 3 : (mode === 'live' && n > cleanReps);
  if (live) {
    const skeletonIn = reps[cleanReps].start;
    return { skeleton_in: skeletonIn, ideal_in: skeletonIn + 1.0, replay: null, mode: 'live' };
  }
  return { skeleton_in: null, ideal_in: null, mode: 'replay',
    replay: { from: Math.max(0, reps[0].start - 0.5), to: Math.min(duration, reps[n - 1].end + 0.5) } };
}
