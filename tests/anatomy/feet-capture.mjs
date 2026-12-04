// Captures the drawn feet (every mesh whose world centre is within FOOT_Y of the floor) and the lumbar vertebrae of the
// Lower and Upper figures, so a test can check that Full-only drawing changes leave them exactly as they were.
// fixtures/lower-upper-feet.json was written by make-feet-fixture.mjs at ac669ed (before Task 4 of Phase 3), and re-captured
// in Task 5 (the 1.10 foot model moves the Lower and Upper feet on purpose; Task 4's Full-only changes still leave them alone).
// Needs the scene-stub resolve hook registered (core/scene.js -> scene-stub.mjs).
const R = '../../tools/anatomy-studio/';
const FOOT_Y = 0.15;
const r6 = v => Math.round(v * 1e6) / 1e6 + 0;   // + 0: no -0 (JSON round trip)

export const CASES = {
  Lower: ['Ideal', 'Knees caving'].flatMap(preset => [0, 0.65].map(depth => ({ preset, depth }))),
  Upper: ['Bar hold', 'Overhead', 'Push-up'].flatMap(uPosition => [0, 0.5, 1].map(uPhase => ({ uPosition, uPhase }))),
};

export async function capture() {
  const { scene } = await import(R + 'core/scene.js');
  const { SHARED_DEFAULTS } = await import(R + 'core/state.js');
  const { lower } = await import(R + 'lower/region.js');
  const { LowerRig } = await import(R + 'lower/rig.js');
  const { PRESETS } = await import(R + 'lower/model.js');
  const { UpperRig } = await import(R + 'upper/rig.js');
  const { U_DEFAULTS } = await import(R + 'upper/model.js');
  const view = { bones: true, muscles: true, ghost: true, loads: true, pressure: false, force: false, toeLine: false };
  const grab = root => {
    root.updateMatrixWorld(true);
    const out = [];
    root.traverse(o => {
      if (!o.isMesh || !o.parent) return;
      const g = o.geometry.parameters || {};
      const vertebra = o.geometry.type === 'CylinderGeometry' && g.radiusTop === 0.019;
      const y = o.matrixWorld.elements[13];
      if (y < FOOT_Y || vertebra) out.push([o.geometry.type, ...Object.values(g).map(r6), ...o.matrixWorld.elements.map(r6)]);
    });
    return out;
  };
  const lowerRig = new LowerRig(scene), upperRig = new UpperRig(scene), out = { Lower: [], Upper: [] };
  for (const c of CASES.Lower) {
    lowerRig.update({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...PRESETS[c.preset], ...view, ...c });
    out.Lower.push({ ...c, meshes: grab(lowerRig.root) });
  }
  for (const c of CASES.Upper) {
    upperRig.update({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, region: 'Upper', ...view, ...c });
    out.Upper.push({ ...c, meshes: grab(upperRig.root) });
  }
  lowerRig.root.removeFromParent(); upperRig.root.removeFromParent();
  return out;
}
