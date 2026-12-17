// Landmarks at source time t, interpolated between samples and lightly smoothed (port of reel_engine/pose.py at).
// data: { start, fps, frames: [ {name: [x, y, v]} | null ] }. No DOM.
export const KEEP = ['nose', 'lEar', 'rEar', 'lShoulder', 'rShoulder', 'lElbow', 'rElbow', 'lWrist', 'rWrist',
  'lHip', 'rHip', 'lKnee', 'rKnee', 'lAnkle', 'rAnkle', 'lHeel', 'rHeel', 'lFoot', 'rFoot',
  'lPinky', 'rPinky', 'lIndex', 'rIndex', 'lThumb', 'rThumb'];

export function poseAt(data, t) {
  if (!data || !data.frames || !data.frames.length) return null;
  const f = (t - data.start) * data.fps;
  const i0 = Math.floor(f);
  const n = data.frames.length;
  const pick = (i) => data.frames[Math.max(0, Math.min(n - 1, i))];
  const taps = [[i0 - 1, 0.25], [i0, 1 - (f - i0)], [i0 + 1, f - i0], [i0 + 2, 0.25]];
  const out = {};
  let any = false;
  for (const k of KEEP) {
    let x = 0, y = 0, v = 0, w = 0, z = 0, hasZ = true;
    for (const [i, wt] of taps) {
      const fr = pick(i);
      if (!fr || !fr[k]) continue;
      x += fr[k][0] * wt; y += fr[k][1] * wt; v += fr[k][2] * wt; w += wt;
      if (fr[k].length > 3) z += fr[k][3] * wt; else hasZ = false;
    }
    if (w > 0) { out[k] = hasZ ? [x / w, y / w, v / w, z / w] : [x / w, y / w, v / w]; any = true; }
  }
  return any ? out : null;
}
