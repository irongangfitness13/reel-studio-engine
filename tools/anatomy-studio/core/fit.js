// Fit the Studio's body to a client: segment lengths from the engine's fit.json (height_m + segments_m).
// fitFromJson is pure; applyFit pushes the lengths into the lower and upper models, which read them live.
// The torso scales the trunk: the lumbar segment (pelvis -> rib cage) takes the change, so the standing pelvis ->
// shoulder-midpoint distance is TRUNK0 * torso / STANDARD.torso (the line the Body Engineer aligns the Ideal on).
import { setLowerLengths } from '../lower/model.js';
import { setArmLengths } from '../upper/skeleton.js';
import { setLumbar, LUMBAR0, TRUNK0 } from '../upper/model.js';
import { refreshUpperRest } from '../upper/muscles.js';

const H0 = 1.78;
export const STANDARD = Object.freeze({
  height: H0, thigh: 0.245 * H0, shank: 0.246 * H0, ankle: 0.039 * H0, hipHalf: 0.085,
  torso: 0.30 * H0, upperArm: 0.186 * H0, forearm: 0.146 * H0, hand: 0.108 * H0,
});

// fit.json (snake_case) -> fit (camelCase, every STANDARD key). Anything missing is the standard body scaled by height.
export function fitFromJson(fitJson) {
  const j = fitJson || {}, seg = j.segments_m || {};
  const height = Number.isFinite(j.height_m) ? j.height_m : H0, k = height / H0;
  const pick = (v, std) => (Number.isFinite(v) ? v : std * k);
  return {
    height,
    thigh: pick(seg.thigh, STANDARD.thigh), shank: pick(seg.shank, STANDARD.shank), ankle: pick(seg.ankle, STANDARD.ankle),
    hipHalf: 0.085 * k,   // stance-independent
    torso: pick(seg.torso, STANDARD.torso), upperArm: pick(seg.upper_arm, STANDARD.upperArm),
    forearm: pick(seg.forearm, STANDARD.forearm), hand: pick(seg.hand, STANDARD.hand),
  };
}

// The lumbar length that gives a standing pelvis -> shoulder-midpoint distance of TRUNK0 * torso / STANDARD.torso
// (the standard torso gives LUMBAR0 exactly; never shorter than 5 cm).
export const trunkLumbar = (torso) => (Number.isFinite(torso)
  ? Math.max(0.05, LUMBAR0 + TRUNK0 * (torso / STANDARD.torso - 1)) : LUMBAR0);

let current = { ...STANDARD };
export const currentFit = () => ({ ...current });

export function applyFit(fit) {
  setLowerLengths({ L1: fit.thigh, L2: fit.shank, ANKLE_H: fit.ankle, HIP_HALF: fit.hipHalf });
  setArmLengths({ upperArm: fit.upperArm, forearm: fit.forearm, hand: fit.hand, grip: 0.45 * fit.hand });
  setLumbar(trunkLumbar(fit.torso));
  refreshUpperRest();   // after both setters: the upper rest pose stands on the lower body
  current = { ...fit };
}
export const resetFit = () => applyFit(STANDARD);
