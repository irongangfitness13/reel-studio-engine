// The Full region's figure (FullRig built headless), readout, side-by-side gap and export name: core/scene.js (DOM +
// WebGL) is swapped for tests/anatomy/scene-stub.mjs by a resolve hook registered here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const THREE = await import('three');
const { full } = await import(R + 'full/region.js');
const { FullRig, renderFullReadout, fullReadoutRows, glowSpots, GLOW_ON, BENCH_HALF, BENCH_DEPTH, BALL_MAT, flareMatrix }
  = await import(R + 'full/rig.js');
const { F_DEFAULTS, F_PRESETS, presetsFor, applyPreset, solveFull, BENCH_H } = await import(R + 'full/model.js');
const { F_MUSCLES } = await import(R + 'full/muscles.js');
const { muscleColour } = await import(R + 'upper/rig.js');
const { SHARED_DEFAULTS } = await import(R + 'core/state.js');
const { scene } = await import(R + 'core/scene.js');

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
  assert.ok(2 * (gap - half) < 0.3, 'but not so far apart the pair is lost in the frame');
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
  assert.equal(full.renderReadout, renderFullReadout);
  const html = el.innerHTML.toLowerCase();
  for (const want of ['hip extension', 'lower-back arch', 'pelvic tilt', 'rib flare', 'lower back', 'front of the hip', 'high glute'])
    assert.ok(html.includes(want), want);
  assert.ok(!html.includes('nan') && !html.includes('undefined'), 'no NaN or undefined in the panel');
  assert.ok(!html.includes('tripod'), 'never "tripod"');
  assert.ok(html.includes('right: your settings, left: ideal'), 'compare caption');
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
