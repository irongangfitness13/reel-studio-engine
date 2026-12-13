// The Full region's figure (FullRig built headless), readout, side-by-side gap and export name: core/scene.js (DOM +
// WebGL) is swapped for tests/anatomy/scene-stub.mjs by a resolve hook registered here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const THREE = await import('three');
const { full } = await import(R + 'full/region.js');
const { FullRig, compareCaption, fullReadoutRows, glowSpots, GLOW_ON, BENCH_HALF, BENCH_DEPTH, BALL_MAT, flareMatrix, ARM_REST }
  = await import(R + 'full/rig.js');
const { F_DEFAULTS, F_PRESETS, presetsFor, applyPreset, solveFull, BENCH_H } = await import(R + 'full/model.js');
const { F_MUSCLES } = await import(R + 'full/muscles.js');
const { muscleColour } = await import(R + 'upper/rig.js');
const { SHARED_DEFAULTS } = await import(R + 'core/state.js');
const { scene, MAT } = await import(R + 'core/scene.js');
const { labelPlace } = await import(R + 'core/labels.js');
const { upper } = await import(R + 'upper/region.js');
const { lower } = await import(R + 'lower/region.js');

const base = (extra = {}) => ({ ...SHARED_DEFAULTS, ...F_DEFAULTS, region: 'Full', ...extra });
const withPattern = (name, extra = {}) => ({ ...applyPreset(base(), name), ...extra });
const PRESETS = presetsFor('Hip extension');
const GRID = PRESETS.flatMap(pre => [0, 0.5, 1].map(ph => [pre, ph]));
const finite = v => v.toArray().every(Number.isFinite);
const isUnder = (o, root) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };

const rig = full.makeRig(scene);

test('makeRig builds a FullRig under the scene; labelY sits above the figure', () => {
  assert.ok(rig instanceof FullRig);
  assert.equal(rig.root.parent, scene);
  const y = full.labelY(base());
  assert.ok(Number.isFinite(y) && y > 0.8 && y < 1.6, `labelY ${y}`);
});

test('rig builds for every pattern and phase 0 / .5 / 1: no NaN anywhere, every mesh under root', () => {
  for (const [pre, ph] of GRID) for (const ghost of [false, true]) for (const colorBy of ['Activity', 'Length']) {
    const tag = `${pre} ${ph} ghost ${ghost} ${colorBy}`;
    const FS = rig.update(withPattern(pre, { fPhase: ph, ghost, colorBy }));
    assert.equal(FS.position, 'Hip extension');
    rig.root.updateMatrixWorld(true);
    let meshes = 0;
    rig.root.traverse(o => {
      if (!o.isMesh) return;
      meshes++;
      assert.ok(isUnder(o, rig.root), tag);
      assert.ok(finite(o.position) && finite(o.scale) && [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w]
        .every(Number.isFinite), `${tag}: finite transform`);
      assert.ok(o.geometry.getAttribute('position').array.every(Number.isFinite), `${tag}: finite geometry`);
      assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${tag}: finite world matrix`);
      if (o.material.color) assert.ok([o.material.color.r, o.material.color.g, o.material.color.b].every(Number.isFinite), tag);
    });
    assert.ok(meshes > 100, `${tag}: ${meshes} meshes`);
    assert.equal(rig.ms.length, 2 * F_MUSCLES.length, `${tag}: every muscle on both sides`);
  }
});

test('compare gap clears the bench: the benches do not overlap and the figures stand >= 5 cm apart', () => {
  const gap = full.compareGap(base());
  assert.ok(gap > BENCH_HALF, `benches: gap ${gap} vs bench half-length ${BENCH_HALF}`);
  const rig2 = new FullRig(scene), box = new THREE.Box3();
  for (const [pre, ph] of GRID) for (const ghost of [false, true]) {
    rig2.update(withPattern(pre, { fPhase: ph, ghost }));
    rig2.root.updateMatrixWorld(true); box.expandByObject(rig2.root);
  }
  rig2.root.removeFromParent();
  const half = Math.max(-box.min.x, box.max.x);
  assert.ok(half >= BENCH_HALF - 1e-6, 'the bench is part of the figure');
  assert.ok(2 * (gap - half) >= 0.05, `figures: half-width ${half.toFixed(3)}, gap ${gap}`);
  assert.ok(2 * (gap - half) < 0.6, 'but not so far apart the pair is lost in the frame');
});

test('exportName: anatomy_<position>_<pattern>_<W>x<H>.zip', () => {
  assert.equal(full.exportName(withPattern('Low back arching'), 1080, 1920), 'anatomy_hip-extension_low-back-arching_1080x1920.zip');
  assert.equal(full.exportName(withPattern('No adductor squeeze'), 536, 1920), 'anatomy_hip-extension_no-adductor-squeeze_536x1920.zip');
  assert.equal(full.exportName(base(), 1080, 1080), 'anatomy_hip-extension_ideal_1080x1080.zip');
});

test('readout: hip extension, lower-back arch, pelvic tilt, rib flare, and the three loads', () => {
  const FS = solveFull(withPattern('Low back arching'));
  const labels = fullReadoutRows(FS).map(([l]) => l.toLowerCase());
  for (const want of ['hip extension', 'lower-back arch', 'pelvic tilt', 'rib flare'])
    assert.ok(labels.some(l => l.includes(want)), want);
  const P = withPattern('Low back arching', { compare: true, fCompareTo: 'Ideal' });
  const rigA = new FullRig(scene);
  rig.update(P); rigA.update(full.paramsFor(P, 'A'));
  const el = { innerHTML: '' };
  full.renderReadout(el, P, rigA, rig);
  const html = el.innerHTML.toLowerCase();
  for (const want of ['hip extension', 'lower-back arch', 'pelvic tilt', 'rib flare', 'lower back', 'front of the hip', 'high glute'])
    assert.ok(html.includes(want), want);
  assert.ok(!html.includes('nan') && !html.includes('undefined'), 'no NaN or undefined in the panel');
  assert.ok(!html.includes('tripod'), 'never "tripod"');
  assert.ok(html.includes('nearer: your settings, behind: ideal'), 'compare caption for the default camera');
  rigA.root.removeFromParent();
});

test('glows: Ideal shows none at any phase; Low back arching lights the lower back at the top', () => {
  const lit = (pre, ph) => {
    const FS = rig.update(withPattern(pre, { fPhase: ph }));
    for (const g of glowSpots(FS)) assert.ok(finite(g.at) && g.v === FS.loads[g.key], g.key);
    assert.equal(rig.glows.n, glowSpots(FS).filter(g => g.v > GLOW_ON).length, 'one halo per load over the threshold');
    return new Set(glowSpots(FS).filter(g => g.v > GLOW_ON).map(g => g.key));
  };
  for (const ph of [0, 0.25, 0.5, 0.75, 1]) assert.equal(lit('Ideal', ph).size, 0, `Ideal ${ph}`);
  assert.ok(lit('Low back arching', 1).has('lowBack'));
  assert.ok(lit('No adductor squeeze', 1).has('highGlute'));
  assert.equal(lit('Low back arching', 0).size, 0, 'nothing at the bottom');
  rig.update(withPattern('Low back arching', { loads: false }));
  assert.equal(rig.glows.n, 0, 'the glow switch hides them');
});

test('rib flare reads at the front of the rib cage: the lower front ribs lift and open in Low back arching, not in Ideal', () => {
  const front = (pre, ph) => {
    const FS = solveFull(withPattern(pre, { fPhase: ph }));
    const m = flareMatrix(FS.angles.ribFlare);
    const xiphoid = new THREE.Vector3(0, -0.08, 0.1).applyMatrix4(m), side = new THREE.Vector3(0.09, -0.14, 0.04).applyMatrix4(m);
    return { z: xiphoid.z, w: side.x };
  };
  const I = front('Ideal', 1), A = front('Low back arching', 1);
  assert.ok(Math.abs(I.z - 0.1) < 1e-9 && Math.abs(I.w - 0.09) < 1e-9, 'Ideal: ribs down, nothing moved');
  assert.ok(A.z - I.z >= 0.03, `the front lifts ${(A.z - I.z).toFixed(3)} m`);
  assert.ok(A.w - I.w >= 0.01, 'the lower ribs open');
  const B = front('Low back arching', 0);
  assert.ok(Math.abs(B.z - I.z) < 1e-9 && Math.abs(B.w - I.w) < 1e-9, 'no flare at the bottom');
  // The rig draws it: the rectus abdominis' top follows the lifted ribs.
  const top = pre => { rig.update(withPattern(pre)); return rig.ms.find(s => s.m.id === 'Rectus abdominis' && s.side === 1).pts.at(-1); };
  const FSI = solveFull(withPattern('Ideal')), FSA = solveFull(withPattern('Low back arching'));
  const local = (FS, p) => p.clone().sub(FS.rib.origin).applyQuaternion(FS.rib.q.clone().invert());
  assert.ok(local(FSA, top('Low back arching')).z - local(FSI, top('Ideal')).z >= 0.03);
});

test('nothing passes through the bench; the hands rest on it and the head rests above its edge', () => {
  const inBench = q => q.y < BENCH_H - 0.002 && q.z < -0.002 && q.z > -BENCH_DEPTH && Math.abs(q.x) < BENCH_HALF;
  const q = new THREE.Vector3();
  for (const [pre, ph] of GRID) for (const ghost of [false, true]) {
    const FS = rig.update(withPattern(pre, { fPhase: ph, ghost }));
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(o => {
      if (!o.isMesh || o === rig.bench) return;
      const pos = o.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        q.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        assert.ok(!inBench(q), `${pre} ${ph} ghost ${ghost}: ${q.toArray().map(v => v.toFixed(3))} inside the bench`);
      }
    });
    for (const s of rig.sides) {
      const h = s.arm.hand;
      assert.ok(h.z < 0 && h.z > -BENCH_DEPTH && Math.abs(h.x) < BENCH_HALF && h.y - BENCH_H < 0.06, `${pre} ${ph}: hand on the bench`);
    }
    assert.ok(rig.head.z < 0 && rig.head.y > BENCH_H, `${pre} ${ph}: head over the bench`);
    assert.ok(FS.contact.z <= 0.03, 'the upper back is on the edge');
  }
});

test('the ball sits between the knees only with the adductor squeeze on', () => {
  const balls = () => { let n = 0; rig.root.traverse(o => { if (o.isMesh && o.material === BALL_MAT && o.parent) n++; }); return n; };
  rig.update(withPattern('Ideal')); assert.equal(balls(), 1);
  const FS = rig.FS, [L, Rt] = FS.hips;
  let ball; rig.root.traverse(o => { if (o.isMesh && o.material === BALL_MAT) ball = o; });
  assert.ok(ball.position.x > Rt.knee.x && ball.position.x < L.knee.x, 'between the knees');
  rig.update(withPattern('No adductor squeeze')); assert.equal(balls(), 0);
  rig.update(withPattern('Ideal', { fSqueeze: 0.6 })); assert.equal(balls(), 1);
});

test('muscle colours: Full muscles colour by their own rest length (1 = standing), Upper is unchanged', () => {
  const st = len => ({ m: { id: 'Glute max' }, side: 1, len, act: 0.5, rest: 1 });
  assert.equal(muscleColour('Length', st(1)).c.getHex(), 0x777777);
  assert.equal(muscleColour('Length', st(1.2)).c.getHex(), 0x4aa3ff);
  assert.equal(muscleColour('Length', st(0.8)).c.getHex(), 0xff8a3d);
});

test('the bench lies across the body: long axis along x (~1.2 m), near edge on bench.edge, top at bench.height', () => {
  const FS = rig.update(base());
  rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig.bench), size = box.getSize(new THREE.Vector3());
  assert.ok(size.x >= 1.15 && size.x <= 1.3, `length along x ${size.x}`);
  assert.ok(size.x > 2.5 * size.z, 'long axis along x, not along the body (z)');
  assert.ok(Math.abs(box.min.x + box.max.x) < 1e-6, 'centred on the midline');
  assert.ok(Math.abs(box.max.y - FS.bench.height) < 1e-6 && Math.abs(box.max.z - FS.bench.edge.z) < 1e-6, "float32 geometry");
  // Only the upper back is over it: pelvis, knees and feet are all in front of its near edge.
  assert.ok(FS.pelvis.pos.z > 0.3 && FS.hips.every(h => h.knee.z > 0.3 && h.footPos.z > 0.3));
});

test('arms rest on the bench top out to the sides: elbows and hands at or above the top, inside its footprint, elbow ~90 deg', () => {
  for (const [pre, ph] of GRID) {
    rig.update(withPattern(pre, { fPhase: ph }));
    for (const { side, arm: a } of rig.sides) {
      const tag = `${pre} ${ph} side ${side}`;
      for (const [n, q] of [['elbow', a.elbow], ['wrist', a.wrist], ['hand', a.hand]]) {
        assert.ok(q.y >= BENCH_H, `${tag}: ${n} y ${q.y.toFixed(3)}`);
        assert.ok(q.y <= BENCH_H + ARM_REST + 0.01, `${tag}: ${n} rests on the top`);
        assert.ok(q.z < 0 && q.z > -BENCH_DEPTH && Math.abs(q.x) < BENCH_HALF, `${tag}: ${n} over the bench ${q.toArray()}`);
      }
      const upper = a.elbow.clone().sub(a.shoulder).normalize(), fore = a.wrist.clone().sub(a.elbow).normalize();
      assert.ok(upper.x * side > 0.9, `${tag}: upper arm out along x`);
      assert.ok(fore.z < -0.9, `${tag}: forearm toward the head end`);
      assert.ok(Math.abs(Math.acos(upper.dot(fore)) * 180 / Math.PI - 90) < 20, `${tag}: elbow about 90 deg`);
    }
  }
});

test("cameras: aimed at the lying figure; 'Side, above' (default) shows both side-by-side figures, the far one wholly above the near one", () => {
  const cams = full.cams(base());
  for (const [n, [pos, tgt]] of Object.entries(cams)) {
    assert.ok(finite(pos) && finite(tgt), n);
    if (n !== 'Lower back close-up') assert.ok(Math.abs(tgt.y - 0.4) < 0.05 && tgt.z > 0.3 && tgt.z < 0.6, `${n} target`);
  }
  assert.equal(full.defaultCam, 'Side, above');
  const [pos, tgt] = cams['Side, above'], d = pos.clone().sub(tgt);
  assert.ok(d.x > 0 && Math.abs(Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180 / Math.PI - 35) < 3, 'from the +x side, ~35 deg down');
  // As main.js frames it side by side: pulled back in proportion to the gap; the pair at x = +-gap.
  const gap = full.compareGap(base()), k = 1.35 * gap / 0.55;
  const cam = new THREE.PerspectiveCamera(32, 1500 / 950, 0.05, 50);
  cam.position.copy(tgt.clone().addScaledVector(d, k)); cam.lookAt(tgt); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  for (const ph of [0, 0.5, 1]) {
    const body = (pre, x) => {
      const FS = solveFull(withPattern(pre, { fPhase: ph })), pts = [FS.pelvis.pos, FS.trunk.lumbarBase, FS.trunk.t12, FS.rib.origin];
      for (const h of FS.hips) pts.push(h.hip, h.knee, h.ankle, h.footPos);
      rig.update(withPattern(pre, { fPhase: ph }));
      pts.push(rig.head); for (const s of rig.sides) pts.push(s.arm.shoulder, s.arm.elbow, s.arm.hand);
      return pts.map(q => q.clone().setX(q.x + x).project(cam));
    };
    const near = body('Ideal', gap), far = body('Low back arching', -gap);
    for (const s of [...near, ...far]) assert.ok(Math.abs(s.x) < 0.98 && Math.abs(s.y) < 0.98, `${ph}: in view`);
    const nearTop = Math.max(...near.map(s => s.y)), farBottom = Math.min(...far.map(s => s.y));
    assert.ok(farBottom > nearTop, `${ph}: far figure clear above the near one (${farBottom.toFixed(3)} vs ${nearTop.toFixed(3)})`);
  }
});

// A camera as main.js frames it: side by side it backs off by (close ? 2.1 : 1.35) x gap / 0.55.
function frameCam(region, P, name, W = 1500, H = 950) {
  const [pos, tgt] = region.cams(P)[name], close = pos.distanceTo(tgt) < 2;
  const gap = region.compareGap ? region.compareGap(P) : 0.55, k = (close ? 2.1 : 1.35) * gap / 0.55;
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 50);
  cam.position.copy(tgt.clone().add(pos.clone().sub(tgt).multiplyScalar(k))); cam.lookAt(tgt);
  cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  return { cam, gap };
}

test('side-by-side labels: in every Full camera (default first) the two labels land >= 60 px apart on a 1500 x 950 view', () => {
  const P = base({ compare: true, fCompareTo: 'Low back arching' });
  for (const name of [full.defaultCam, ...Object.keys(full.cams(P))]) {
    const { cam, gap } = frameCam(full, P, name);
    const A = labelPlace(full, P, -gap, cam, 1500, 950), B = labelPlace(full, P, gap, cam, 1500, 950);
    const apart = Math.hypot(A.left - B.left, A.top - B.top);
    assert.ok(apart >= 60, `${name}: labels ${apart.toFixed(0)} px apart`);
    for (const l of [A, B]) assert.ok(l.left > 0 && l.left < 1500 && l.top > 0 && l.top < 950, `${name}: on screen`);
  }
  // From the default camera each label stays with its own figure: your settings (near, +x) below the compared one.
  const { cam, gap } = frameCam(full, P, full.defaultCam);
  assert.ok(labelPlace(full, P, gap, cam, 1500, 950).top > labelPlace(full, P, -gap, cam, 1500, 950).top);
});

test('Lower and Upper labels are placed as before: centred over the figure at labelY, top left to the page', () => {
  for (const [region, P] of [[lower, { ...SHARED_DEFAULTS, ...lower.DEFAULTS, compare: true }],
    [upper, { ...SHARED_DEFAULTS, ...upper.DEFAULTS, region: 'Upper', compare: true }]]) {
    assert.equal(region.labelAnchor, undefined);
    const { cam, gap } = frameCam(region, P, region.defaultCam);
    const at = labelPlace(region, P, gap, cam, 1500, 950), p = new THREE.Vector3(gap, region.labelY(P), 0).project(cam);
    assert.deepEqual(at, { left: (p.x + 1) / 2 * 1500, top: null });
  }
});

test('the compare caption names the layout actually on screen, for every Full camera', () => {
  const P = base({ compare: true, fCompareTo: 'Low back arching' });
  for (const name of Object.keys(full.cams(P))) {
    const { cam, gap } = frameCam(full, P, name);
    const yours = new THREE.Vector3(gap, 0.45, 0.4), other = new THREE.Vector3(-gap, 0.45, 0.4);
    const cap = compareCaption(P, full.cams(P)[name]);
    if (cap.startsWith('nearer')) {
      assert.ok(cam.position.distanceTo(yours) < cam.position.distanceTo(other) - 0.5, `${name}: yours is nearer`);
      assert.equal(cap, 'nearer: your settings, behind: Low back arching');
    } else {
      const right = yours.clone().project(cam).x > other.clone().project(cam).x;
      assert.equal(cap, right ? 'right: your settings, left: Low back arching' : 'left: your settings, right: Low back arching', name);
    }
  }
  assert.ok(compareCaption(P, full.cams(P)[full.defaultCam]).startsWith('nearer'), 'the default view: nearer / behind');
  // The panel uses the active camera's caption.
  const el = { innerHTML: '' }, rigA = new FullRig(scene);
  rig.update(P); rigA.update(full.paramsFor(P, 'A'));
  full.renderReadout(el, P, rigA, rig, 'Front');
  assert.ok(el.innerHTML.includes('right: your settings, left: Low back arching'));
  full.renderReadout(el, P, rigA, rig, 'Side, above');
  assert.ok(el.innerHTML.includes('nearer: your settings, behind: Low back arching'));
  rigA.root.removeFromParent();
});

test('the xiphoid keeps the front of the rib cage joined when the ribs flare', () => {
  for (const pre of PRESETS) {
    const FS = rig.update(withPattern(pre));
    const [tip, arch] = rig.xiphoid, m = flareMatrix(FS.angles.ribFlare);
    const local = new THREE.Vector3(0, -0.07, 0).setZ(0.99 * 0.11 * Math.sqrt(1 - (0.07 / 0.2) ** 2)).applyMatrix4(m);
    assert.ok(arch.distanceTo(local.applyQuaternion(FS.rib.q).add(FS.rib.origin)) < 1e-9, `${pre}: ends on the moved arch`);
    let drawn = false;
    rig.root.traverse(o => { if (o.isMesh && o.position.distanceTo(tip.clone().add(arch).multiplyScalar(0.5)) < 1e-9) drawn = true; });
    assert.ok(drawn, `${pre}: the xiphoid is drawn between them`);
    if (pre === 'Low back arching') assert.ok(tip.distanceTo(arch) > 0.03, 'it bridges a real gap at full flare');
  }
});

// ---------- Week 5 (Task 4): the feet and the lumbar curve of the Full figure --------------------------------------
// A drawn part as a line segment with a radius: capsules (a .. b, radius) and spheres (a = b, radius x the largest scale).
function partOf(o) {
  const g = o.geometry, p = g.parameters || {};
  const c = o.getWorldPosition(new THREE.Vector3());
  if (g.type === 'CapsuleGeometry') {
    const half = new THREE.Vector3(0, p.length / 2, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
    return { a: c.clone().sub(half), b: c.clone().add(half), r: p.radius, ghost: o.material === MAT.ghost };
  }
  if (g.type === 'SphereGeometry') return { a: c.clone(), b: c.clone(), r: p.radius * Math.max(o.scale.x, o.scale.y, o.scale.z), ghost: false };
  return null;
}
// Shortest distance between two segments (sampled finely enough for 1 mm).
function segDist(P, Q) {
  let best = Infinity;
  for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++)
    best = Math.min(best, P.a.clone().lerp(P.b, i / 40).distanceTo(Q.a.clone().lerp(Q.b, j / 40)));
  return best;
}
// The drawn foot parts of one leg: bone (and outline) meshes centred low (< 6 cm up) on that side, near the ankle.
function footParts(r, leg) {
  r.root.updateMatrixWorld(true);
  const out = [];
  r.root.traverse(o => {
    if (!o.isMesh || !o.parent) return;
    const c = o.getWorldPosition(new THREE.Vector3());
    if (c.y > 0.06 || Math.sign(c.x) !== leg.side || c.distanceTo(leg.footPos) > 0.3) return;
    const part = partOf(o); if (part) out.push(part);
  });
  return out;
}

test('Full feet: flat on the floor, heel under the ankle, toes away from the bench, one continuous foot', () => {
  const r = new FullRig(scene);
  for (const pre of PRESETS) for (const ph of [0, 0.5, 1]) for (const ghost of [false, true]) {
    const FS = r.update(withPattern(pre, { fPhase: ph, ghost, muscles: false, loads: false }));
    for (const leg of FS.hips) {
      const tag = `${pre} ${ph} ghost ${ghost} side ${leg.side}`;
      const parts = footParts(r, leg), bones = parts.filter(q => !q.ghost);
      assert.ok(bones.length >= 12, `${tag}: ${bones.length} foot bones`);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(leg.footQ);
      const along = v => v.clone().sub(leg.ankle).dot(fwd);
      const heel = Math.min(...parts.map(q => Math.min(along(q.a), along(q.b)) - q.r));
      const toe = Math.max(...bones.map(q => Math.max(along(q.a), along(q.b)) + q.r));
      assert.ok(fwd.z > 0.95, `${tag}: the foot points away from the bench (+z)`);
      assert.ok(toe > 0.15 && toe > -heel + 0.1, `${tag}: toes ${toe.toFixed(3)} ahead of the ankle, heel ${heel.toFixed(3)}`);
      assert.ok(heel >= -0.041, `${tag}: heel ${(-heel * 100).toFixed(1)} cm behind the ankle (<= 4)`);
      for (const q of parts) assert.ok(Math.min(q.a.y, q.b.y) - q.r >= -0.005, `${tag}: part below the floor (${(Math.min(q.a.y, q.b.y) - q.r).toFixed(3)})`);
      // Continuous: every bone joins the rest (surface gap < 1 cm) - one piece from heel to toes.
      const seen = new Set([0]), todo = [0];
      while (todo.length) {
        const i = todo.pop();
        bones.forEach((q, j) => { if (!seen.has(j) && segDist(bones[i], q) - bones[i].r - q.r < 0.01) { seen.add(j); todo.push(j); } });
      }
      assert.equal(seen.size, bones.length, `${tag}: ${bones.length - seen.size} foot bones apart from the rest`);
    }
  }
  r.root.removeFromParent();
});

test('Lower and Upper feet (and Upper\'s lumbar vertebrae) are drawn exactly as before Task 4', async () => {
  const { capture } = await import('./feet-capture.mjs');
  const { readFileSync } = await import('node:fs');
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/lower-upper-feet.json', import.meta.url), 'utf8'));
  // The capture rounds to 1e-6, and a value sitting on a rounding edge can land one unit either way on a different
  // CPU (Apple silicon vs the x86 Linux runner on GitHub). Same structure and names exactly; numbers within 1.5e-6.
  const close = (a, e, path) => {
    if (typeof e === 'number' && typeof a === 'number') {
      assert.ok(Math.abs(a - e) <= 1.5e-6, `${path}: ${a} vs ${e}`);
    } else if (e && typeof e === 'object') {
      assert.equal(typeof a, 'object', `${path}: not an object`);
      assert.ok(a !== null && Array.isArray(a) === Array.isArray(e), `${path}: array/object mismatch`);
      assert.deepEqual(Object.keys(a), Object.keys(e), `${path}: keys`);
      for (const k of Object.keys(e)) close(a[k], e[k], `${path}.${k}`);
    } else {
      assert.equal(a, e, path);
    }
  };
  close(JSON.parse(JSON.stringify(await capture())), fixture, 'feet');
});

test('lumbar curve: the drawn low back bends by the solved lumbar extension (arched in Low back arching, flat in Ideal)', async () => {
  const { lumbarCurve } = await import(R + 'full/rig.js');
  const r = new FullRig(scene);
  const sag = v => Math.atan2(v.z, v.y) * 180 / Math.PI;
  for (const pre of PRESETS) for (const ph of [0, 0.5, 1]) {
    const tag = `${pre} ${ph}`;
    const FS = r.update(withPattern(pre, { fPhase: ph, muscles: false, loads: false }));
    const C = lumbarCurve(FS), { lumbarBase, t12, dir } = FS.trunk;
    assert.ok(C.point(0).distanceTo(lumbarBase) < 1e-9 && C.point(1).distanceTo(t12) < 1e-9, `${tag}: ends on the base and T12`);
    const bend = sag(C.tangent(0)) - sag(C.tangent(1));
    assert.ok(Math.abs(bend - FS.angles.lumbarExt) <= 5, `${tag}: bend ${bend.toFixed(1)} vs lumbarExt ${FS.angles.lumbarExt.toFixed(1)}`);
    // the drawn lumbar vertebrae ride on the curve
    r.root.updateMatrixWorld(true);
    const verts = [];
    r.root.traverse(o => { if (o.isMesh && o.parent && o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.radiusTop === 0.019) verts.push(o.getWorldPosition(new THREE.Vector3())); });
    assert.equal(verts.length, 5, tag);
    verts.sort((a, b) => a.distanceTo(lumbarBase) - b.distanceTo(lumbarBase));
    verts.forEach((v, i) => assert.ok(v.distanceTo(C.point((i + 0.5) / 5)) < 1e-6, `${tag}: vertebra ${i} on the curve`));
    // the middle one's distance from the base-T12 chord, + toward the front (the low back concave behind: lordosis)
    const front = new THREE.Vector3(0, -dir.z, dir.y);
    const dev = verts[2].clone().sub(lumbarBase).dot(front);
    if (pre === 'Low back arching' && ph === 1) {
      assert.ok(FS.angles.lumbarExt >= 30 && FS.angles.lumbarExt <= 35, `lumbarExt ${FS.angles.lumbarExt}`);
      assert.ok(dev >= 0.015, `${tag}: middle lumbar vertebra ${(dev * 100).toFixed(2)} cm in front of the chord`);
    }
    if (pre === 'Ideal') assert.ok(Math.abs(dev) < 0.005, `${tag}: Ideal's low back stays flat (${(dev * 100).toFixed(2)} cm)`);
    // the low-back glow sits behind the curve's middle
    const g = glowSpots(FS).find(s => s.key === 'lowBack');
    assert.ok(Math.abs(g.at.distanceTo(C.point(0.5)) - 0.035) < 1e-6, `${tag}: low-back glow 3.5 cm behind the curve`);
  }
  r.root.removeFromParent();
});
