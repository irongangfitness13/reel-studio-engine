// The Upper region (interface, patterns per position, cameras, export name, state) and the Upper rig built headless:
// core/scene.js (DOM + WebGL) is swapped for tests/anatomy/scene-stub.mjs by a resolve hook registered here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const THREE = await import('three');
const { upper, fallbackPattern, presetFallback, fitPatterns, sanitize, COMPARE_GAP } = await import(R + 'upper/region.js');
const { lower } = await import(R + 'lower/region.js');
const { UpperRig, HEAD_R, HUMERUS_R, GLOW_ON, glowSpots, tubeCurve, muscleColour, upperReadoutRows } = await import(R + 'upper/rig.js');
const { U_DEFAULTS, U_PRESETS, U_POSITIONS, presetsFor, applyPreset, solveUpper } = await import(R + 'upper/model.js');
const { SHARED_DEFAULTS, loadState, saveState } = await import(R + 'core/state.js');
const { ribDistance } = await import(R + 'upper/skeleton.js');
const { U_REST } = await import(R + 'upper/muscles.js');
const { scene, MAT } = await import(R + 'core/scene.js');

const base = (extra = {}) => ({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, region: 'Upper', ...extra });
const withPattern = (name, extra = {}) => ({ ...applyPreset(base(), name), ...extra });
const finite = v => v.toArray().every(Number.isFinite);
const GRID = U_POSITIONS.flatMap(pos => presetsFor(pos).flatMap(pre => [0, 0.5, 1].map(ph => [pos, pre, ph])));

test('region interface: contract members and keys', () => {
  for (const k of ['id', 'DEFAULTS', 'PRESETS', 'presetKey', 'compareKey', 'phaseKey', 'cams', 'defaultCam', 'labelY',
    'makeRig', 'paramsFor', 'buildGui', 'renderReadout', 'exportName']) assert.ok(k in upper, k);
  assert.equal(upper.id, 'Upper');
  assert.equal(upper.DEFAULTS, U_DEFAULTS);
  assert.equal(Object.keys(upper.PRESETS)[0], 'Ideal');
  assert.deepEqual([upper.presetKey, upper.compareKey, upper.phaseKey], ['uPreset', 'uCompareTo', 'uPhase']);
  for (const k of [upper.presetKey, upper.compareKey, upper.phaseKey]) assert.ok(k in U_DEFAULTS, k);
  for (const k of Object.keys(U_DEFAULTS)) assert.ok(!(k in lower.DEFAULTS) && !(k in SHARED_DEFAULTS), `${k} is new`);
});

test('cameras: the same seven names in every position, finite, defaultCam among them; push-up aims low', () => {
  const names = ['Front', 'Side', '45°', 'Back', 'Shoulder blades (behind)', 'Elbow close-up', 'Wrist close-up (side)'];
  const targets = {};
  for (const pos of U_POSITIONS) for (const ph of [0, 1]) {
    const c = upper.cams(base({ uPosition: pos, uPhase: ph }));
    assert.deepEqual(Object.keys(c), names, pos);
    for (const [n, [p, t]] of Object.entries(c)) assert.ok(finite(p) && finite(t) && p.distanceTo(t) > 0.5, `${pos} ${n}`);
    targets[pos + ph] = c.Front[1];
  }
  assert.ok(names.includes(upper.defaultCam));
  assert.ok(targets['Push-up0'].y < 0.5 && targets['Push-up1'].y < 0.5, 'push-up cameras aim low');
  assert.ok(targets['Bar hold0'].y > 0.7 && targets['Overhead1'].y > 0.9);
  // The shoulder-blade camera looks at the back: from behind standing, from above in the push-up.
  const bladesFrom = pos => { const [p, t] = upper.cams(base({ uPosition: pos })) ['Shoulder blades (behind)']; return p.clone().sub(t).normalize(); };
  assert.ok(bladesFrom('Bar hold').z < -0.5 && bladesFrom('Overhead').z < -0.5);
  assert.ok(bladesFrom('Push-up').y > 0.5);
});

test('cameras frame the whole rep: hands overhead and feet on the floor inside the view (Front, Side, 45°, Back)', () => {
  const cam = new THREE.PerspectiveCamera(32, 1500 / 950, 0.05, 50);
  for (const pos of U_POSITIONS) for (const pre of presetsFor(pos)) for (const ph of [0, 1]) {
    const P = withPattern(pre, { uPosition: pos, uPhase: ph }), c = upper.cams(P);
    const shift = pos === 'Push-up' ? -0.7 : 0, pts = [];
    for (const uPhase of [0, 1]) {
      const US = solveUpper({ ...P, uPhase });
      pts.push(...US.sides.flatMap(s => [s.arm.hand, s.arm.elbow]).map(q => q.clone().setZ(q.z + shift)));
      pts.push(...(US.plank ? US.plank.feet : US.lower.sides.map(f => f.toWorld([0, 0, 0.05]))).map(f => new THREE.Vector3(f.x, 0, f.z + shift)));
    }
    for (const n of ['Front', 'Side', '45°', 'Back']) {
      cam.position.copy(c[n][0]); cam.lookAt(c[n][1]); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      for (const q of pts) {
        const s = q.clone().project(cam);
        assert.ok(Math.abs(s.x) < 0.98 && Math.abs(s.y) < 0.98, `${pos} ${pre} ${ph} ${n}: ${q.toArray()} at ${s.x.toFixed(2)},${s.y.toFixed(2)}`);
      }
    }
  }
});

test('side by side: each position\'s pair stands far enough apart that nothing crosses the middle; Lower keeps 0.55', () => {
  assert.equal(lower.compareGap, undefined, 'Lower uses main.js\'s default 0.55');
  assert.equal(upper.compareGap(base({ uPosition: 'Overhead' })), 0.55);
  const rig2 = new UpperRig(scene);
  for (const pos of U_POSITIONS) {
    const gap = upper.compareGap(base({ uPosition: pos }));
    assert.equal(gap, COMPARE_GAP[pos]);
    const box = new THREE.Box3();
    for (const pre of presetsFor(pos)) for (const uGrip of [0.36, 0.6]) for (const uFlare of [15, 80]) for (const ph of [0, 0.5, 1]) {
      rig2.update(withPattern(pre, { uPosition: pos, uPhase: ph, uGrip, uFlare, ghost: true }));
      rig2.root.updateMatrixWorld(true); box.expandByObject(rig2.root);
    }
    assert.ok(Math.max(-box.min.x, box.max.x) < gap - 0.025, `${pos}: half-width ${box.max.x.toFixed(3)} vs gap ${gap}`);
  }
  rig2.root.removeFromParent();
});

test('links: an unknown position or bar loads as the default (with defined patterns); Lower is untouched', () => {
  const regions = [lower, upper], enc = o => saveState(o);
  assert.equal(upper.sanitize, sanitize);
  const P = loadState(enc({ region: 'Upper', uPosition: 'Throw', uBar: 'Mid bar' }), regions);
  assert.equal(P.uPosition, 'Bar hold'); assert.equal(P.uBar, 'High bar');
  assert.ok(presetsFor('Bar hold').includes(P.uPreset) && presetsFor('Bar hold').includes(P.uCompareTo));
  for (const n of Object.keys(upper.cams(P))) assert.ok(upper.cams(P)[n][0].toArray().every(Number.isFinite), n);
  // A Lower link carrying a bad Upper position still opens Lower exactly as a Lower link without it.
  const L = loadState(enc({ region: 'Lower', uPosition: 'Overhead press', depth: 0.4 }), regions);
  const L0 = loadState(enc({ region: 'Lower', depth: 0.4 }), regions);
  assert.equal(L.region, 'Lower'); assert.deepEqual(L, L0);
  for (const k of Object.keys(lower.DEFAULTS)) assert.equal(L[k], L0[k], k);
  // A good position keeps its offered patterns and fine-tuning.
  const G = loadState(enc({ region: 'Upper', uPosition: 'Push-up', uPreset: 'Elbows flared', uFlare: 70, uBar: 'Low bar' }), regions);
  assert.deepEqual([G.uPosition, G.uPreset, G.uFlare, G.uBar], ['Push-up', 'Elbows flared', 70, 'Low bar']);
});

test('patterns per position: the lists, and fallbacks when a position does not offer one', () => {
  assert.deepEqual(upper.compareOptions(base({ uPosition: 'Push-up' })), ['Ideal', 'Pinned shoulder blades', 'Elbows flared']);
  assert.deepEqual(upper.compareOptions(base({ uPosition: 'Bar hold' })),
    ['Ideal', 'Limited shoulder ER', 'Pinned shoulder blades', 'Limited ER + pinned blades']);
  assert.ok(upper.compareOptions(base({ uPosition: 'Overhead' })).includes('Tight lats'));
  assert.equal(fallbackPattern('Ideal', 'Push-up'), 'Ideal');
  assert.equal(fallbackPattern('Limited shoulder ER', 'Push-up'), 'Pinned shoulder blades');
  assert.equal(fallbackPattern('Limited ER + pinned blades', 'Push-up'), 'Pinned shoulder blades');
  assert.equal(fallbackPattern('Tight lats', 'Bar hold'), 'Limited shoulder ER');
  assert.equal(fallbackPattern('Elbows flared', 'Overhead'), 'Tight lats');
  // Your own (right-hand) pattern falls back to Ideal, except Limited ER + pinned blades, which keeps its pinning.
  assert.equal(presetFallback('Limited ER + pinned blades', 'Push-up'), 'Pinned shoulder blades');
  assert.equal(presetFallback('Limited shoulder ER', 'Push-up'), 'Ideal');
  assert.equal(presetFallback('Tight lats', 'Bar hold'), 'Ideal');
  assert.equal(presetFallback('Elbows flared', 'Overhead'), 'Ideal');
  assert.equal(presetFallback('Pinned shoulder blades', 'Push-up'), 'Pinned shoulder blades');
  for (const pos of U_POSITIONS) for (const name of Object.keys(U_PRESETS))
    for (const fb of [fallbackPattern, presetFallback]) assert.ok(presetsFor(pos).includes(fb(name, pos)), `${name} in ${pos}`);
  // fitPatterns: the right figure takes its fallback's sliders; an offered pattern (and its fine-tuning) is untouched.
  const P = fitPatterns(withPattern('Limited ER + pinned blades', { uPosition: 'Push-up', uCompareTo: 'Tight lats' }));
  assert.equal(P.uPreset, 'Pinned shoulder blades');
  assert.equal(P.uER, U_PRESETS['Pinned shoulder blades'].uER);
  assert.equal(P.uCompareTo, 'Pinned shoulder blades');
  const Q = fitPatterns(base({ uPosition: 'Overhead', uER: 70 }));
  assert.equal(Q.uPreset, 'Ideal'); assert.equal(Q.uER, 70);
  const E = fitPatterns(withPattern('Tight lats', { uPosition: 'Bar hold', uCompareTo: 'Tight lats' }));
  assert.equal(E.uPreset, 'Ideal'); assert.equal(E.uLat, U_PRESETS.Ideal.uLat);
  assert.equal(E.uCompareTo, 'Limited shoulder ER', 'the Left figure keeps its own fallback');
});

test('paramsFor: A is the compared pattern on the same position, phase, grip and bar; B is P', () => {
  const P = withPattern('Pinned shoulder blades', { uPosition: 'Bar hold', uPhase: 0.3, uGrip: 0.5, uBar: 'Low bar',
    uCompareTo: 'Limited shoulder ER', uER: 77 });
  assert.equal(upper.paramsFor(P, 'B'), P);
  const A = upper.paramsFor(P, 'A');
  assert.equal(A.uER, 35); assert.equal(A.uBlade, 1);
  for (const k of ['uPosition', 'uPhase', 'uGrip', 'uBar']) assert.equal(A[k], P[k], k);
  assert.equal(P.uER, 77, 'P itself is not changed');
});

test('exportName: anatomy_<position>_<pattern>_<W>x<H>.zip', () => {
  assert.equal(upper.exportName(withPattern('Pinned shoulder blades', { uPosition: 'Push-up' }), 1080, 1920),
    'anatomy_push-up_pinned-shoulder-blades_1080x1920.zip');
  assert.equal(upper.exportName(withPattern('Limited ER + pinned blades'), 536, 1920),
    'anatomy_bar-hold_limited-er-pinned-blades_536x1920.zip');
  assert.equal(upper.exportName(base({ uPosition: 'Overhead' }), 1080, 1080), 'anatomy_overhead_ideal_1080x1080.zip');
});

test('state: upper keys survive a save/load round trip with the real regions; lower keys untouched', () => {
  const regions = [lower, upper];
  const P = loadState(saveState(withPattern('Elbows flared', { uPosition: 'Push-up', uPhase: 0.8, uFlare: 70,
    uCompareTo: 'Pinned shoulder blades', compare: true, depth: 0.4 })), regions);
  assert.equal(P.region, 'Upper');
  assert.deepEqual(loadState(saveState(P), regions), P);
  assert.equal(P.uFlare, 70); assert.equal(P.uPreset, 'Elbows flared'); assert.equal(P.depth, 0.4);
  const bad = loadState(saveState({ region: 'Upper', uPreset: 'Nope', uCompareTo: 'Nope' }), regions);
  assert.equal(bad.uPreset, 'Ideal'); assert.equal(bad.uCompareTo, 'Ideal');
  const old = loadState(saveState({ depth: 0.3 }), regions);       // a Phase 1 link: no region
  assert.equal(old.region, 'Lower'); assert.equal(old.uPosition, 'Bar hold');
});

// One rig, re-posed through the grid (as the page does).
const rig = new UpperRig(scene);
const isUnder = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };

test('rig builds in every position, pattern and phase: finite, everything under root, legs only where Phase 1 legs belong', () => {
  for (const [pos, pre, ph] of GRID) {
    const tag = `${pos} ${pre} ${ph}`;
    const US = rig.update(withPattern(pre, { uPosition: pos, uPhase: ph, ghost: true }));
    assert.equal(US.position, pos);
    const lying = pos === 'Push-up' || pos === 'Skull crusher';        // these draw their own legs from US.plank
    assert.equal(rig.legs.root.visible, !lying, tag);
    let meshes = 0;
    scene.traverse(o => {
      if (!o.isMesh) return;
      assert.ok(isUnder(o, rig.root), `${tag}: every mesh hangs under root`);
      if (!isUnder(o, rig.legs.root) || rig.legs.root.visible) meshes++;
      assert.notEqual(o.material, MAT.upper, `${tag}: no Phase 1 context spine / rib cage / head (noContext)`);
      assert.ok(!o.material.wireframe, `${tag}: no Phase 1 wireframe rib cage`);
      const pos3 = o.geometry.getAttribute('position');
      assert.ok(pos3.array.every(Number.isFinite), `${tag}: finite geometry`);
    });
    assert.ok(meshes > 120, `${tag}: ${meshes} meshes`);
    if (lying) assert.equal(rig.legs.dyn.children.length, 0, `${tag}: no hidden legs left (export framing)`);
  }
  // Hiding root hides the lot (region switching).
  rig.root.visible = false;
  let shown = 0; scene.traverseVisible(o => { if (o.isMesh) shown++; });
  assert.equal(shown, 0);
  rig.root.visible = true;
});

test('bar hold legs are Phase 1 Ideal\'s squat when the blades are free', () => {
  const US = rig.update(withPattern('Ideal', { uPhase: 0.6 }));
  assert.deepEqual(rig.legs.S.legs[0].knee.toArray(), US.lower.legs[0].knee.toArray());
  assert.deepEqual(rig.legs.S.pelvis.toArray(), US.lower.pelvis.toArray());
});

test('drawn bones keep out of the rib cage and the elbow never bends backwards', () => {
  for (const [pos, pre, ph] of GRID) for (const uGrip of [0.36, 0.6]) {
    const US = solveUpper(withPattern(pre, { uPosition: pos, uPhase: ph, uGrip }));
    for (const { arm: a } of US.sides) {
      const tag = `${pos} ${pre} ${ph} grip ${uGrip}`;
      assert.ok(ribDistance(US.T, a.shoulder) > HEAD_R, `${tag}: humeral head clear of the ribs`);
      for (let i = 0; i <= 20; i++)
        assert.ok(ribDistance(US.T, a.shoulder.clone().lerp(a.elbow, 0.15 + 0.8 * i / 20)) > HUMERUS_R, `${tag}: shaft`);
      assert.ok(a.elbowFlex >= 0 && a.elbowFlex <= 150, tag);
      const ant = new THREE.Vector3(0, 0, 1).applyQuaternion(a.humerusQ), fore = a.wrist.clone().sub(a.elbow).normalize();
      if (a.elbowFlex > 1) assert.ok(fore.dot(ant) > 0, `${tag}: the forearm bends to the front of the arm`);
    }
  }
});

test('push-up: the drawn hand is the planted one (on the floor, fingers forward)', () => {
  for (const ph of [0, 1]) {
    const US = rig.update(withPattern('Ideal', { uPosition: 'Push-up', uPhase: ph }));
    for (const { arm: a } of US.sides) {
      assert.ok(a.hand.y > 0 && a.hand.y < 0.04, 'palm centre just above the floor');
      const fingers = new THREE.Vector3(0, -1, 0).applyQuaternion(a.handQ);
      assert.ok(fingers.z > 0.9, 'fingers point forward');
    }
  }
});

test('muscle tubes are drawn outside the humeral head; the subscapularis needs it in the bar hold', () => {
  let pushed = false;
  for (const [pos, pre, ph] of GRID) {
    rig.update(withPattern(pre, { uPosition: pos, uPhase: ph }));
    for (const st of rig.ms) {
      const head = rig.US.sides.find(s => s.side === st.side).arm.shoulder;
      for (const q of tubeCurve(st, head).getPoints(120))
        assert.ok(q.distanceTo(head) > HEAD_R + st.m.r - 0.003, `${st.m.id} ${pos} ${pre} ${ph}`);
      if (st.m.id === 'subscap' && pos === 'Bar hold') pushed ||= new THREE.CatmullRomCurve3(st.pts, false, 'centripetal').getPoints(120).some(q => q.distanceTo(head) < HEAD_R);
    }
  }
  assert.ok(pushed, 'the raw subscapularis line does pass through the head somewhere in the bar hold');
});

test('muscle colours: length saturates at 20 %, grey for under-working, effort reddens', () => {
  const rest = U_REST.get('rhomb1'), st = (len, extra = {}) => ({ m: { id: 'rhomb' }, side: 1, len, act: 0.5, weak: false, ...extra });
  const hex = (len, by = 'Length', extra) => muscleColour(by, st(len, extra)).c.getHex();
  assert.equal(hex(rest), 0x777777);
  assert.equal(hex(1.2 * rest), 0x4aa3ff); assert.equal(hex(2 * rest), 0x4aa3ff, 'twice rest reads full blue, no overshoot');
  assert.equal(hex(0.8 * rest), 0xff8a3d); assert.equal(hex(0.55 * rest), 0xff8a3d);
  assert.deepEqual(muscleColour('Activity', st(rest, { weak: true })), { c: new THREE.Color(0x8a8a8a), op: 0.55 });
  assert.equal(hex(rest, 'Activity', { act: 1 }), 0xe0453a);
  assert.equal(hex(rest, 'Activity', { act: 0 }), 0x6b5848);
});

test('glows: one per load and arm (lower back once); per-position thresholds: Ideal never lights, each pattern lights its headline loads', () => {
  const spotsAt = (pre, extra) => {
    const US = solveUpper(withPattern(pre, extra)), spots = glowSpots(US);
    assert.equal(spots.length, 9);
    for (const g of spots) assert.ok(finite(g.at) && g.v === US.loads[g.key], g.key);
    return spots.filter(g => g.v > GLOW_ON[US.position]).map(g => g.key);
  };
  // Lit at some phase of the rep (21 samples, 0..1).
  const litOverRep = (pre, pos) => new Set([...Array(21).keys()].flatMap(i => spotsAt(pre, { uPosition: pos, uPhase: i / 20 })));
  assert.deepEqual(Object.keys(GLOW_ON).sort(), [...U_POSITIONS].sort());
  for (const pos of U_POSITIONS) assert.equal(litOverRep('Ideal', pos).size, 0, `Ideal ${pos} lights nothing`);
  const HEADLINE = {
    'Bar hold': { 'Limited shoulder ER': ['innerElbow', 'wrist'], 'Pinned shoulder blades': ['lowBack'],
      'Limited ER + pinned blades': ['innerElbow', 'wrist', 'lowBack'] },
    'Overhead': { 'Limited shoulder ER': ['subacromial'], 'Pinned shoulder blades': ['subacromial'],
      'Limited ER + pinned blades': ['lowBack', 'subacromial'], 'Tight lats': ['lowBack'] },
    'Push-up': { 'Pinned shoulder blades': ['frontShoulder'], 'Elbows flared': ['frontShoulder', 'subacromial'] },
    'Skull crusher': { 'Pinky-side pressure': ['innerElbow'], 'Wrist bent back': ['wrist', 'innerElbow'] },
  };
  for (const [pos, pats] of Object.entries(HEADLINE)) {
    assert.deepEqual(Object.keys(pats).sort(), presetsFor(pos).filter(n => n !== 'Ideal').sort(), `${pos}: every pattern listed`);
    for (const [pre, keys] of Object.entries(pats)) {
      const lit = litOverRep(pre, pos);
      for (const k of keys) assert.ok(lit.has(k), `${pos} ${pre} lights ${k}`);
    }
  }
  assert.ok(new Set(spotsAt('Tight lats', { uPosition: 'Overhead', uPhase: 1 })).has('lowBack'), 'Tight lats lights the lower back');
});

test('readout rows: plain words, the rulings\' labels, reached grip and "well short"', () => {
  const rows = (P) => Object.fromEntries(upperReadoutRows(solveUpper(P)));
  const bar = rows(withPattern('Limited shoulder ER'));
  for (const k of ['Shoulder joint ER: needed · available', 'Shoulder joint ER short by', 'Hip flexion', 'Pelvic tilt (forward)',
    'Centre of mass ahead of mid-foot', 'Knee bend', 'Ankle dorsiflexion', 'Elbow bend', 'Wrist bent back']) assert.ok(k in bar, k);
  assert.match(bar['Shoulder joint ER: needed · available'], /° · 35°$/);
  assert.equal(rows(base())['Grip (hand from the middle)'], '40 cm');
  assert.match(rows(base({ uGrip: 0.25 }))['Grip (hand from the middle)'], /^\d+ cm \(asked 25: too narrow to reach\)$/);
  assert.equal(rows(base({ uPosition: 'Overhead', uPhase: 1 }))['Arms short of the ears'], 'by the ears');
  const worst = base({ uPosition: 'Overhead', uPhase: 1, uBlade: 0, uLat: 1, uER: 0 });
  assert.ok(solveUpper(worst).angles.shortOfEars > 40);
  assert.match(rows(worst)['Arms short of the ears'], /well short/);
  const push = rows(withPattern('Pinned shoulder blades', { uPosition: 'Push-up', uPhase: 0 }));
  assert.equal(push['Elbow flare (seen from above)'], 'arms straight');
  assert.match(push['Shoulder blade lifting off the ribs'], /%$/);
  assert.match(rows(base({ uPosition: 'Push-up', uPhase: 1 }))['Elbow flare (seen from above)'], /^\d+°$/);
});

// A recording stand-in for lil-gui: folders keep their title, controllers chain.
function fakeGui() {
  const folders = [];
  const ctl = () => { const c = { name: () => c, onChange: () => c, show: () => c, hide: () => c, options: () => c, updateDisplay() {} }; return c; };
  const make = title => { const f = { title, add: ctl, addFolder: t => make(t), show() {}, hide() {}, controllersRecursive: () => [] }; return f; };
  const gui = make('root');
  gui.addFolder = t => { const f = make(t); folders.push(f); return f; };
  gui.controllersRecursive = () => [];
  gui.folders = folders;
  return gui;
}

test('Goblet: GUI folders, sanitize ranges, export name, cameras fit the load', () => {
  const P = { ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, region: 'Upper', uPosition: 'Goblet', uLoad: 2, uDepthMax: -1 };
  upper.sanitize(P);
  assert.equal(P.uLoad, 0.6); assert.equal(P.uDepthMax, 0);
  assert.equal(upper.exportName({ ...P, uPreset: 'Ideal', preset: 'Knees caving' }, 1080, 1920), 'anatomy_goblet_knees-caving_1080x1920.zip');
  const cams = upper.cams({ ...P, uLoad: 0.3, uDepthMax: 0.85 });
  assert.ok(cams.Front && cams.Side && cams['45°']);
  const gui = fakeGui(); const { folders } = upper.buildGui(gui, { ...P, uLoad: 0.2, uDepthMax: 0.85 }, () => {}, { onPlay() {}, onPosition() {} });
  assert.ok(folders.some(f => f.title === 'Load'));
  assert.ok(folders.some(f => f.title === 'Foot') && folders.some(f => f.title === 'Hip & knee'));
});

test('Goblet rig hides the bell at zero load and shows it with one', () => {
  const rig = upper.makeRig(scene);
  const base = { ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, uPosition: 'Goblet', uPhase: 1 };
  rig.update({ ...base, uLoad: 0 });
  assert.ok(rig.dyn.held);
  assert.equal(rig.dyn.held.visible, false);
  rig.update({ ...base, uLoad: 0.25 });
  assert.equal(rig.dyn.held.visible, true);
  assert.ok(Math.abs(rig.dyn.held.scale.x - 0.09) < 1e-6);
});

test('Goblet rig draws the held load and the readout names the knee line', () => {
  const rig = upper.makeRig(scene);
  rig.update({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, uPosition: 'Goblet', uPhase: 1, uLoad: 0.25 });
  assert.ok(rig.root.children.length > 0);
  assert.ok(rig.dyn.held, 'a held-load mesh exists');
  const el = { innerHTML: '' };
  upper.renderReadout(el, { ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...U_DEFAULTS, uPosition: 'Goblet', uPhase: 1 }, rig, rig, 'Front');
  assert.match(el.innerHTML, /big-toe line/); assert.match(el.innerHTML, /Load/);
});
