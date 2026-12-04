// The rib/pelvis stack: how the rib cage, pelvis and low back stack on each other (Full region). Pure maths.
// fRib 0 (ribs down) .. 1 (flared); fTilt -1 (posterior) .. 1 (anterior). Degrees; pelvicTilt + = anterior.
// The pelvis follows fTilt (+-15 deg at the ends) plus a smaller share of fRib: a rib cage that flares doesn't allow
// for a neutral pelvis, it tips it forward. The low back extends with both (the lumbar spine takes up what the ribs
// and pelvis disagree on), and the rib flare is the ribs' own angle.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export function stackAngles({ fRib, fTilt }) {
  const r = clamp(fRib, 0, 1), t = clamp(fTilt, -1, 1);
  const pelvicTilt = 15 * t + 6 * r;
  return { pelvicTilt, lumbarExt: 0.8 * pelvicTilt + 16 * r, ribFlare: 25 * r };
}
