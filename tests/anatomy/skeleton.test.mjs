// Upper skeleton geometry: rib cage, scapula on the ribs, clavicle, arm chain and arm-to-target IK.
import test from 'node:test';
import assert from 'node:assert/strict';
import { V, DEG, HEIGHT } from '../../tools/anatomy-studio/core/math.js';
import { UA, thorax, ribDistance, projectToRibs, scapula, clavicle, arm, armToTarget, spineAt, humerusAxis }
  from '../../tools/anatomy-studio/upper/skeleton.js';

const close = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} vs ${b} (eps ${eps})`);
const mirror = v => V(-v.x, v.y, v.z);
const vclose = (a, b, eps, msg = '') => assert.ok(a.distanceTo(b) <= eps, `${msg} ${a.toArray()} vs ${b.toArray()}`);
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.clone().normalize().dot(b.clone().normalize())))) / DEG;

// An upright trunk and a tipped, extended one (both in the sagittal plane, so left and right mirror).
const upright = () => thorax(V(0, 1.10, 0), V(0, 1, 0), 0);
const tipped = () => thorax(V(0, 0.95, -0.1), V(0, Math.cos(35 * DEG), Math.sin(35 * DEG)), 12);

// Seeded random numbers, so a failure reproduces.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

const GRID = [];
for (const upRot of [0, 15, 30, 45, 60])
  for (const protraction of [-20, -10, 0, 10, 25])
    for (const postTilt of [-15, 0, 10, 25]) GRID.push({ upRot, protraction, postTilt, elevation: 0 });

test('UA proportions', () => {
  close(UA.upperArm, 0.186 * HEIGHT, 1e-12);
  close(UA.forearm, 0.146 * HEIGHT, 1e-12);
  close(UA.hand, 0.108 * HEIGHT, 1e-12);
  assert.deepEqual(UA.rib, [0.15, 0.20, 0.11]);
  assert.ok(UA.clavicle > 0.14 && UA.clavicle < 0.17);
});

test('thorax: extension tips the rib cage back about the base', () => {
  const base = V(0, 1.1, 0);
  const T0 = thorax(base, V(0, 1, 0), 0), T1 = thorax(base, V(0, 1, 0), 15);
  const up0 = V(0, 1, 0).applyQuaternion(T0.q), up1 = V(0, 1, 0).applyQuaternion(T1.q);
  close(up0.z, 0, 1e-12);
  close(angle(up0, up1), 15, 1e-9);
  assert.ok(up1.z < 0, 'top goes back');
  assert.ok(T1.origin.z < T0.origin.z, 'centre moves back');
  close(T1.origin.distanceTo(base), T0.origin.distanceTo(base), 1e-12, 'pivots about the base');
  assert.ok(T0.origin.y > base.y, 'rib cage sits above the base');
  assert.deepEqual(T0.axes.toArray(), UA.rib);
});

test('ribDistance: signed, ~exact on the surface and along the axes', () => {
  const T = tipped();
  const toWorld = l => l.clone().applyQuaternion(T.q).add(T.origin);
  close(ribDistance(T, toWorld(V(0.15, 0, 0))), 0, 1e-12);
  close(ribDistance(T, toWorld(V(0, 0, -0.13))), 0.02, 1e-9, 'outside +');
  close(ribDistance(T, toWorld(V(0, 0.17, 0))), -0.03, 1e-9, 'inside -');
  for (const p of [V(0.3, 1.4, 0.2), V(-0.05, 1.2, -0.02), V(0.1, 0.9, -0.3)])
    close(ribDistance(T, projectToRibs(T, p)), 0, 1e-12, 'projected onto the surface');
});

test('scapula contacts stay on the rib cage across the range (both sides)', () => {
  for (const T of [upright(), tipped()]) for (const side of [1, -1]) for (const S of GRID) {
    const sc = scapula(T, side, S);
    assert.ok(sc.contacts.length >= 3);
    for (const c of sc.contacts) assert.ok(Math.abs(ribDistance(T, c)) < 0.006, `contact off ribs ${JSON.stringify(S)}`);
  }
});

test('scapula rest pose: medial border 6-7 cm from the spine, T2-T7, glenoid in the scapular plane', () => {
  const T = upright(), sc = scapula(T, 1, {});
  const local = p => p.clone().sub(T.origin).applyQuaternion(T.q.clone().invert());
  const spineX = spineAt(T, 0.1).x;                 // the spine is the trunk midline
  const mt = local(sc.medialTop), mb = local(sc.medialBottom);
  for (const p of [mt, mb]) assert.ok(p.x - spineX > 0.06 && p.x - spineX < 0.075, `medial border ${p.x}`);
  // T2 is ~0.24 m and T7 ~0.12 m above T12 (the base): the blade spans about that.
  const above = p => p.y - 1.10;
  assert.ok(above(sc.superiorAngle) > 0.22 && above(sc.superiorAngle) < 0.26, `superior ${above(sc.superiorAngle)}`);
  assert.ok(above(sc.inferiorAngle) > 0.08 && above(sc.inferiorAngle) < 0.13, `inferior ${above(sc.inferiorAngle)}`);
  // Scapular plane: medial border -> glenoid, 30-35 deg forward of the frontal plane.
  const g = sc.glenoid.clone().sub(sc.medialTop);
  const yaw = Math.atan2(g.z, g.x) / DEG;
  assert.ok(yaw > 30 && yaw < 36, `scapular plane ${yaw}`);
  // Glenoid, acromion and coracoid sit outside the ribs; the blade is on the back.
  for (const k of ['glenoid', 'acromion', 'coracoid']) assert.ok(ribDistance(T, sc[k]) > 0.005, k);
  assert.ok(sc.inferiorAngle.z < T.origin.z && sc.coracoid.z > sc.glenoid.z);
});

test('scapula stays a blade: no part sinks into the ribs, shape barely distorts', () => {
  const T = tipped(), rest = scapula(T, 1, {});
  const span = s => s.glenoid.distanceTo(s.inferiorAngle);
  const width = s => s.glenoid.distanceTo(s.medialTop);
  for (const S of GRID) {
    const sc = scapula(T, 1, S);
    for (const k of ['glenoid', 'acromion']) assert.ok(ribDistance(T, sc[k]) > 0.005, `${k} inside ${JSON.stringify(S)}`);
    assert.ok(ribDistance(T, sc.coracoid) > -0.01, `coracoid inside ${JSON.stringify(S)}`);
    close(span(sc), span(rest), 0.02, `glenoid-inferior angle ${JSON.stringify(S)}`);
    close(width(sc), width(rest), 0.02, `glenoid-medial border ${JSON.stringify(S)}`);
  }
});

test('the blade frame q agrees with the returned blade (within 1.5 cm over the brief grid)', () => {
  for (const T of [upright(), tipped()]) for (const side of [1, -1]) {
    const r = scapula(T, side, {}), qri = r.q.clone().invert();
    for (const S of GRID) {
      const sc = scapula(T, side, S), rot = sc.q.clone().multiply(qri);
      for (const k of ['superiorAngle', 'medialTop', 'medialBottom', 'inferiorAngle', 'acromion', 'coracoid']) {
        const implied = sc.glenoid.clone().add(r[k].clone().sub(r.glenoid).applyQuaternion(rot));
        assert.ok(implied.distanceTo(sc[k]) <= 0.015, `${k} ${implied.distanceTo(sc[k])} ${JSON.stringify(S)}`);
      }
    }
  }
});

test('the settled blade reaches the asked upward rotation (twist about its normal)', () => {
  for (const T of [upright(), tipped()]) {
    const r = scapula(T, 1, {}), qri = r.q.clone().invert();
    for (const S of GRID) {
      const sc = scapula(T, 1, S), R = sc.q.clone().multiply(qri), w = V(0, 0, 1).applyQuaternion(sc.q);
      close(2 * Math.atan2(V(R.x, R.y, R.z).dot(w), R.w) / DEG, S.upRot, 0.25, JSON.stringify(S));
    }
  }
});

test('scapula motions go the stated way', () => {
  const T = upright(), r = scapula(T, 1, {});
  const up = scapula(T, 1, { upRot: 40 });
  assert.ok(up.glenoid.y > r.glenoid.y, 'upward rotation raises the glenoid');
  assert.ok(up.inferiorAngle.x > r.inferiorAngle.x + 0.03, 'and swings the inferior angle out');
  const gUp = v => V(0, 1, 0).applyQuaternion(v.q);  // blade "up" axis
  assert.ok(gUp(up).x < gUp(r).x, 'blade turns so the glenoid faces up');
  const pro = scapula(T, 1, { protraction: 20 });
  assert.ok(pro.medialTop.x > r.medialTop.x + 0.02 && pro.glenoid.z > r.glenoid.z + 0.02, 'protraction slides it around and forward');
  const tilt = scapula(T, 1, { postTilt: 20 });
  assert.ok(tilt.acromion.z < r.acromion.z, 'posterior tilt takes the top back');
  const el = scapula(T, 1, { elevation: 20 });
  assert.ok(el.acromion.y > r.acromion.y + 0.03 && el.inferiorAngle.y > r.inferiorAngle.y + 0.03, 'elevation lifts it');
});

test('clavicle runs from the sternum to the acromion at a constant length (a strut)', () => {
  const T = upright(), rest = clavicle(T, 1, scapula(T, 1, {}));
  close(rest.sc.distanceTo(rest.ac), UA.clavicle, 1e-9);
  assert.ok(rest.sc.z > rest.ac.z && rest.ac.x > rest.sc.x + 0.1, 'runs out and back');
  for (const S of GRID) {
    const sc = scapula(T, 1, S), c = clavicle(T, 1, sc);
    vclose(c.ac, sc.acromion, 0);
    close(c.sc.distanceTo(c.ac), UA.clavicle, 1e-9, JSON.stringify(S));
  }
});

test('arm keeps bone lengths exact and clamps elbow flexion to [0, 150]', () => {
  const T = tipped(), r = rng(7);
  for (let i = 0; i < 300; i++) {
    const side = r() < 0.5 ? 1 : -1;
    const sc = scapula(T, side, { upRot: 60 * r(), protraction: -20 + 45 * r(), postTilt: -15 + 40 * r() });
    const A = { elevation: -30 + 220 * r(), plane: -200 + 400 * r(), er: -180 + 360 * r(),
      elbowFlex: -60 + 280 * r(), pronation: -120 + 240 * r(), wristExt: -90 + 180 * r() };
    const a = arm(sc.glenoid, sc.q, side, A);
    close(a.shoulder.distanceTo(a.elbow), UA.upperArm, 1e-9);
    close(a.elbow.distanceTo(a.wrist), UA.forearm, 1e-9);
    vclose(humerusAxis(a.humerusQ), a.elbow.clone().sub(a.shoulder).normalize(), 1e-12, 'humerusAxis');
    const flex = angle(a.elbow.clone().sub(a.shoulder), a.wrist.clone().sub(a.elbow));
    close(flex, Math.min(150, Math.max(0, A.elbowFlex)), 1e-5, 'flex');   // acos near 0 loses digits
    assert.ok(flex <= 150 + 1e-6 && flex >= -1e-6);
  }
});

test('arm angles mean what they say (rest blade, upright trunk, left side)', () => {
  const T = upright(), sc = scapula(T, 1, {});
  const dir = A => { const a = arm(sc.glenoid, sc.q, 1, A); return a.elbow.clone().sub(a.shoulder).normalize(); };
  vclose(dir({ elevation: 0 }), V(0, -1, 0), 1e-9, 'hangs');
  vclose(dir({ elevation: 90, plane: 90 }), V(0, 0, 1), 1e-9, 'flexion plane is forward');
  vclose(dir({ elevation: 90, plane: -90 }), V(1, 0, 0), 1e-9, 'abduction plane is lateral');
  vclose(dir({ elevation: 180, plane: 0 }), V(0, 1, 0), 1e-9, 'overhead');
  const scap = dir({ elevation: 90, plane: 0 });
  close(Math.atan2(scap.z, scap.x) / DEG, 33, 1, 'plane 0 = scapular plane');
  assert.ok(dir({ elevation: 40, plane: -180 }).z < -0.6, 'plane -180 is extension (back)');
  // Elbow bends forward, never backwards; ER turns the forearm out; at 90/90 the forearm points up.
  const fa = A => { const a = arm(sc.glenoid, sc.q, 1, A); return a.wrist.clone().sub(a.elbow).normalize(); };
  vclose(fa({ elbowFlex: 90 }), V(0, 0, 1), 1e-9, 'flexed elbow -> forearm forward');
  assert.ok(fa({ elbowFlex: 90, er: 45 }).x > 0.6, 'ER turns the forearm out');
  assert.ok(fa({ elbowFlex: 90, er: -45 }).x < -0.6, 'IR turns it in');
  vclose(fa({ elevation: 90, plane: -90, elbowFlex: 90 }), V(0, 0, 1), 1e-9, '90 abduction, ER 0 -> forward');
  vclose(fa({ elevation: 90, plane: -90, elbowFlex: 90, er: 90 }), V(0, 1, 0), 1e-9, '90/90 -> up');
  // Clinical, plane-referenced ER: forearm vertical at 90 deg elevation is ER 90 in every plane.
  for (const plane of [0, 90, -120, 45, -60]) {
    vclose(fa({ elevation: 90, plane, elbowFlex: 90, er: 90 }), V(0, 1, 0), 1e-9, `90/90 in plane ${plane}`);
    assert.ok(Math.abs(fa({ elevation: 90, plane, elbowFlex: 90, er: 0 }).y) < 1e-9, `ER 0 level in plane ${plane}`);
  }
  for (const plane of [0, -120]) {   // and armToTarget reads it back as 90
    const a = arm(sc.glenoid, sc.q, 1, { elevation: 90, plane, elbowFlex: 90, er: 90 });
    close(armToTarget(sc.glenoid, sc.q, 1, a.hand, a.elbow.clone().sub(a.shoulder)).er, 90, 1e-6, `read back ${plane}`);
  }
  // At the side the plane of elevation does not matter.
  for (const plane of [0, 90, -120]) vclose(fa({ elevation: 0, plane, elbowFlex: 90, er: 30 }),
    fa({ elevation: 0, plane: -90, elbowFlex: 90, er: 30 }), 1e-9, 'at the side');
  // Hand: on the forearm line at neutral wrist; wrist extension bends it back toward the dorsum.
  const a0 = arm(sc.glenoid, sc.q, 1, {});
  vclose(a0.hand.clone().sub(a0.wrist).normalize(), V(0, -1, 0), 1e-9);
  const palm = A => V(-1, 0, 0).applyQuaternion(arm(sc.glenoid, sc.q, 1, A).handQ);
  vclose(palm({}), V(-1, 0, 0), 1e-9, 'neutral: palm faces the thigh');
  vclose(palm({ pronation: 90 }), V(0, 0, -1), 1e-9, 'pronated: palm back');
  const aw = arm(sc.glenoid, sc.q, 1, { wristExt: 40 });
  assert.ok(aw.hand.x > aw.wrist.x + 0.03, 'extension bends the hand toward the back of the hand');
});

test('upward rotation of the blade adds to the arm elevation', () => {
  const T = upright();
  const elev = upRot => {
    const sc = scapula(T, 1, { upRot });
    const a = arm(sc.glenoid, sc.q, 1, { elevation: 100, plane: 0 });
    return angle(a.elbow.clone().sub(a.shoulder), V(0, -1, 0));
  };
  close(elev(50) - elev(0), 50, 6);
});

test('mirror symmetry: side -1 equals side 1 with x negated', () => {
  const r = rng(3);
  for (const T of [upright(), tipped()]) for (let i = 0; i < 40; i++) {
    const S = { upRot: 60 * r(), protraction: -20 + 45 * r(), postTilt: -15 + 40 * r(), elevation: -10 + 30 * r() };
    const L = scapula(T, 1, S), R = scapula(T, -1, S);
    for (const k of ['glenoid', 'acromion', 'inferiorAngle', 'superiorAngle', 'medialTop', 'medialBottom', 'coracoid'])
      vclose(R[k], mirror(L[k]), 1e-12, k);
    L.contacts.forEach((c, j) => vclose(R.contacts[j], mirror(c), 1e-12, 'contact'));
    const cl = clavicle(T, 1, L), cr = clavicle(T, -1, R);
    vclose(cr.sc, mirror(cl.sc), 1e-12); vclose(cr.ac, mirror(cl.ac), 1e-12);
    const A = { elevation: 180 * r(), plane: -180 + 300 * r(), er: -90 + 180 * r(), elbowFlex: 150 * r(),
      pronation: -90 + 180 * r(), wristExt: -60 + 120 * r() };
    const al = arm(L.glenoid, L.q, 1, A), ar = arm(R.glenoid, R.q, -1, A);
    for (const k of ['shoulder', 'elbow', 'wrist', 'hand']) vclose(ar[k], mirror(al[k]), 1e-12, k);
    for (const k of ['humerusQ', 'forearmQ', 'handQ'])     // a mirrored rotation: (x, -y, -z, w)
      for (const ax of [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)])
        vclose(ax.clone().applyQuaternion(ar[k]), mirror(mirror(ax).applyQuaternion(al[k])), 1e-12, k);
    const pole = al.elbow.clone().sub(al.shoulder);
    const tl = armToTarget(L.glenoid, L.q, 1, al.hand, pole), tr = armToTarget(R.glenoid, R.q, -1, ar.hand, mirror(pole));
    vclose(tr.elbow, mirror(tl.elbow), 1e-9);
    for (const k of ['er', 'elevation', 'plane', 'elbowFlex']) close(tr[k], tl[k], 1e-6, k);
  }
});

test('armToTarget round trip recovers the angles (ER within 1 deg)', () => {
  const r = rng(11);
  for (const T of [upright(), tipped()]) for (let i = 0; i < 200; i++) {
    const side = r() < 0.5 ? 1 : -1;
    const sc = scapula(T, side, { upRot: 60 * r(), protraction: -20 + 45 * r(), postTilt: -15 + 40 * r() });
    const A = { elevation: 10 + 150 * r(), plane: -170 + 300 * r(), er: -80 + 170 * r(),
      elbowFlex: 10 + 135 * r(), pronation: -90 + 180 * r(), wristExt: 0 };
    const a = arm(sc.glenoid, sc.q, side, A);
    const t = armToTarget(sc.glenoid, sc.q, side, a.hand, a.elbow.clone().sub(a.shoulder));
    const msg = JSON.stringify(A);
    close(t.er, A.er, 1, `er ${msg}`);
    close(t.elevation, A.elevation, 1e-6, `elevation ${msg}`);
    close(t.plane, A.plane, 1e-6, `plane ${msg}`);
    close(t.elbowFlex, A.elbowFlex, 1e-6, `flex ${msg}`);
    vclose(t.elbow, a.elbow, 1e-9); vclose(t.wrist, a.wrist, 1e-9);
  }
});

test('armToTarget: lengths exact, unreachable targets pulled in, flex capped at 150', () => {
  const T = upright(), sc = scapula(T, 1, {});
  const far = armToTarget(sc.glenoid, sc.q, 1, V(1.5, 2, 0.8), V(0, 0, -1));
  const sh = arm(sc.glenoid, sc.q, 1, {}).shoulder;
  close(far.elbow.distanceTo(sh), UA.upperArm, 1e-9);
  close(far.wrist.distanceTo(far.elbow), UA.forearm, 1e-9);
  assert.ok(far.elbowFlex < 3);   // pulled to just inside full extension
  const near = armToTarget(sc.glenoid, sc.q, 1, sh.clone().add(V(0, 0, 0.02)), V(0, -1, 0));
  close(near.elbowFlex, 150, 1e-6);
  close(near.elbow.distanceTo(sh), UA.upperArm, 1e-9);
  // Straight arm: ER still defined (from the pole), and consistent with arm().
  const st = arm(sc.glenoid, sc.q, 1, { elevation: 70, plane: 30, er: 25, elbowFlex: 0 });
  const back = armToTarget(sc.glenoid, sc.q, 1, st.hand, V(0, 0, -1).applyQuaternion(st.humerusQ));
  close(back.er, 25, 1);
});
