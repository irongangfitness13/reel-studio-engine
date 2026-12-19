// The differences between the client's reads and the Ideal's, and the Ideal's reads off its Studio solve.
// Pure: no DOM, no three (the solve's vectors are only read).
import { FOOT_PTS } from '../anatomy-studio/lower/model.js';

// The midfoot as the engine reads it (reel_engine/body/cards/squat.py _com_over_midfoot): per foot, the mean of the
// ankle and the foot index (the toe tip), so the Ideal's value and the client's share one reference point. In the
// Studio the ankle is the solve's own and the toe tip is FOOT_PTS.bigToeTip. (The Studio's balance read, comFwd in
// upper/model.js, keeps its own midfoot between the heel and the ball, about 5.5 cm further back.)
const midFootZ = sides => sides.reduce((s, f) => s + (f.ankle.z + f.toWorld(FOOT_PTS.bigToeTip).z) / 2, 0) / sides.length;
const SIDES = ['left', 'right'];                   // US.lower.legs[0] is the subject's left (ls +1)
const SIDE_READS = ['knee_vs_toe_line', 'heel_lift'];
const SEGMENT = { knee_vs_toe_line: (s) => `shin-${s}`, heel_lift: (s) => `foot-${s}`,
  trunk_angle: () => 'trunk', load_over_midfoot: () => 'trunk', com_over_midfoot: () => 'trunk' };

// The Ideal's reads at the solve's current phase, in the card's units and shapes ({ value } or { left, right }).
export function idealReadsFrom(US) {
  const { legs, sides, external } = US.lower;
  const knee = {};
  SIDES.forEach((name, i) => {
    knee[name] = { value: (legs[i].knee.x - sides[i].toWorld(FOOT_PTS.bigToeTip).x) * sides[i].ls * 100 };   // + outside the big-toe line
  });
  const mid = midFootZ(sides);
  return {
    knee_vs_toe_line: knee,
    trunk_angle: { value: US.angles.trunkLean },
    heel_lift: { left: { value: 0 }, right: { value: 0 } },       // the Ideal keeps its heels down
    load_over_midfoot: { value: (external.point.z - mid) * 100 },
    com_over_midfoot: { value: ((US.lower.comTotal ?? US.lower.com).z - mid) * 100 },   // body plus any load; equals the body's at zero load
  };
}

const num = (r) => (r && Number.isFinite(r.value ?? r.mean) ? (r.value ?? r.mean) : null);

// One entry per read whose |client - ideal| exceeds its threshold: { read, side?, delta (client - ideal), segment }.
// Reads the client lacks (or that have no threshold) are skipped.
export function differences(thresholds, clientReads, idealReads) {
  const out = [];
  for (const id of Object.keys(SEGMENT)) {
    const th = thresholds && thresholds[id], c = clientReads && clientReads[id], g = idealReads && idealReads[id];
    if (th == null || !c || !g) continue;
    const pairs = SIDE_READS.includes(id) ? SIDES.map((s) => [s, c[s], g[s]]) : [[undefined, c, g]];
    for (const [side, cv, gv] of pairs) {
      const a = num(cv), b = num(gv);
      if (a == null || b == null) continue;
      const delta = a - b;
      if (Math.abs(delta) > th) out.push(side ? { read: id, side, delta, segment: SEGMENT[id](side) } : { read: id, delta, segment: SEGMENT[id]() });
    }
  }
  return out;
}

// The key under which the Ideal's highlight is up to date: the lit segments (any order) and the solve counter.
export const highlightKey = (lit, solveN) => `${[...lit].sort().join()}|${solveN}`;
