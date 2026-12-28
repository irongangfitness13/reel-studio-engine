// Anatomy Studio full body: the shoulder-elevated hip extension figure (pelvis, legs and feet, lumbar spine, rib cage,
// shoulder girdle, arms, head), the bench and the ball, muscles, joint-load glows, and the side panel. Drawing only:
// every position comes from full/model.js (solveFull) and every effort and length from full/muscles.js.
/*
  FullRig(scene) extends upper/rig.js's UpperRig for its drawing kit (pooled bones, muscle tubes and glows; the rib
  cage built once and moved to the rib-cage frame; the shoulder girdle and arm drawing; the pelvis bones), and replaces
  update() with the hip extension. `root` holds everything, the bench included (main.js moves and hides it).

  Drawing choices:
  - The bench is a plain box: top at BENCH_H, front edge on z 0, running BENCH_DEPTH back (under the shoulders and
    head) and BENCH_HALF to each side. The upper back pivots on its front edge (the model keeps the rib cage's back
    on it).
  - The bench lies across the body (long axis along x, 2 BENCH_HALF ~1.2 m; BENCH_DEPTH along z): only the upper back
    rests on its near edge; pelvis and legs are off it on the feet side.
  - The arms rest on the bench top out to the sides: upper arms along x from the shoulders, elbows bent ~90 deg on the
    bench, forearms on it pointing toward the head end, palms down (targets placed, the arm solved to them as Upper's
    bar hold), so nothing dips into it.
  - The head sits on the rib cage's frame above C7; the neck bends forward (chin toward the chest) only as far as the
    back of the head needs to clear the bench top, so the head rests above the bench, never in it.
  - Rib flare is drawn on its own (the model gives it no geometry of its own when the low back arches more): the
    three lowest rib hoops and the costal arch (the lower front border of the rib cage) lift and open with
    angles.ribFlare (flareMatrix), so ribs down and ribs flared differ at the front of the rib cage, not only in the
    lumbar bend. The rectus abdominis and the obliques attach to the moved arch.
  - The muscles are lines of action between bony landmarks (pelvis, femur, tibia, lumbar spine, rib cage), drawn as
    tubes coloured by effort or by length (full/muscles.js lengths are already ratios to standing: rest 1). Lines near
    the hip are pushed out of the femoral head, as Upper pushes them out of the humeral head.
  - The lumbar spine is drawn on a curve (lumbarCurve), not the straight base-T12 segment: a cubic from the lumbar base
    to T12 whose end directions differ by the solved lumbar extension, split evenly about the segment (base tipped
    forward with the pelvis, top back toward the rib cage), so an arched low back reads as a lordosis (concave behind)
    and Ideal's stays a flat line. The vertebrae, the low-back muscle anchors and the low-back glow ride on it.
  - The feet are drawn flat on the floor pointing away from the bench (the foot frame's +z): talus on the ankle, the
    heel (calcaneus) under and just behind it (~4 cm), the midfoot joining it to the five metatarsals, then the toes,
    in one piece. Full's own feet: Lower's and Upper's are drawn by their own rigs, unchanged.
  - A small ball sits between the knees when the adductor squeeze is on (fSqueeze > 0.5).
  - Glows: lower back, front of each hip, high glute (the coach's "pinch", a sign, not a diagnosis), above GLOW_ON.
*/
import * as THREE from 'three';
import { V, clamp, DEG, orth } from '../core/math.js';
import { MAT, capsule } from '../core/stage.js';
import { UpperRig, trunkGroup, ribHoop, frontZ, MATS as U_MATS, fmt, row, bar, colourLegend } from '../upper/rig.js';
import { UA, scapula, clavicle, arm, armToTarget, spineAt } from '../upper/skeleton.js';
import { L1 } from '../lower/model.js';
import { solveFull, BENCH_H, F_DEFAULTS } from './model.js';
import { fullMuscleState, F_MUSCLES, deadliftMuscleState, DL_MUSCLES, standingMuscleState, rotationMuscleState } from './muscles.js';
import { BELL } from './deadlift.js';

export const BENCH_HALF = 0.62;            // m: the bench runs this far to each side of the midline
export const BENCH_DEPTH = 0.40;           // m: from its front edge (z 0) back
export const BALL_R = 0.05;                // the ball squeezed between the knees
// Every load Ideal reaches over the rep stays under this (top: lower back .18, front of the hip .16, high glute .15);
// Low back arching's lower back (.68) and No adductor squeeze's high glute (.38) are well over it.
export const GLOW_ON = 0.22;
const HEAD_CLEAR = 0.015;                  // hair and scalp between the back of the head and the bench top
const HEAD_AXES = [0.075, 0.095, 0.09];    // the drawn head (as Upper's)
const X = V(1, 0, 0), UP = V(0, 1, 0);
const qx = deg => new THREE.Quaternion().setFromAxisAngle(X, deg * DEG);

export const BALL_MAT = new THREE.MeshStandardMaterial({ color: 0x5b8fb9, roughness: .7 });
const BENCH_MAT = new THREE.MeshStandardMaterial({ color: 0x3a3b40, roughness: .9 });

// The arms rest on the bench top out to the sides: the upper arm runs out along x from the shoulder to an elbow resting
// on the bench (ARM_REST above its top, ELBOW_Z behind its near edge), the elbow bends ~90 deg and the forearm lies on
// the bench pointing toward the head end (FOREARM_DIR, turned a little in), the hand palm down.
export const ARM_REST = 0.05;              // bone centre line above the bench top (the arm's own thickness)
const ELBOW_Z = -0.04;
const FOREARM_DIR = side => V(-side * 0.3, 0, -1).normalize();
function restingTargets(side, shoulder) {
  const la = UA.upperArm, lb = UA.forearm + UA.grip, y = BENCH_H + ARM_REST;
  const dy = shoulder.y - y, dz = shoulder.z - ELBOW_Z;
  const elbow = V(shoulder.x + side * Math.sqrt(Math.max(0, la * la - dy * dy - dz * dz)), y, ELBOW_Z);
  return { elbow, hand: elbow.clone().addScaledVector(FOREARM_DIR(side), lb) };
}

// Rib flare at the front of the rib cage, in the rib cage's local coordinates: about a pivot at the back of the lower
// ribs, the front lifts (turns toward the head) and opens (forward and wider), in full at 25 deg of flare (stack.js's
// fRib 1). Identity with the ribs down.
const FLARE_PIVOT = V(0, -0.05, -0.10);
export function flareMatrix(ribFlare) {
  const f = clamp(ribFlare / 25, 0, 1);
  return new THREE.Matrix4().makeTranslation(FLARE_PIVOT.x, FLARE_PIVOT.y, FLARE_PIVOT.z)
    .multiply(new THREE.Matrix4().makeRotationX(-14 * f * DEG))
    .multiply(new THREE.Matrix4().makeScale(1 + 0.2 * f, 1, 1 + 0.3 * f))
    .multiply(new THREE.Matrix4().makeTranslation(-FLARE_PIVOT.x, -FLARE_PIVOT.y, -FLARE_PIVOT.z));
}
// The costal arch (the lower front border of the rib cage), from the bottom of the sternum (t 0) down and out (t 1).
const costal = (side, t) => {
  const x = side * 0.09 * t, y = -0.07 - 0.07 * t;
  return V(x, y, 0.99 * frontZ(x, y));
};

const STERNUM_TIP = V(0, -0.07, frontZ(0, -0.07));   // as upper/rig.js trunkGroup's sternum
const R = { 'Glute max': 0.024, 'Hamstrings': 0.016, 'Adductors': 0.018, 'Erector spinae': 0.015,
  'Rectus abdominis': 0.012, 'Obliques': 0.012, 'Psoas': 0.016, 'Rectus femoris': 0.013,
  'Upper trapezius': 0.013, 'Mid trap + rhomboids': 0.012, 'Lats': 0.016 };

// The lumbar spine as drawn: a cubic from the lumbar base (h 0) to T12 (h 1), evenly spaced by arc length (h). Its end
// directions are the base-T12 segment turned forward (base) and back (top) by half the lumbar extension each, so they
// differ by exactly angles.lumbarExt; LUMBAR_HANDLE (x the segment length) sets how full the middle is (a circle's
// would be ~.34; a little fuller reads as the arch at the side camera's distance). back(h) is the unit normal behind
// the curve in the body's mid plane. Everything here turns about the left-right axis, as the model does.
const LUMBAR_HANDLE = 0.44;
export function lumbarCurve(FS) {
  const { lumbarBase, t12, dir } = FS.trunk, half = FS.angles.lumbarExt / 2;
  const ax = FS.trunk.axis, k = LUMBAR_HANDLE * lumbarBase.distanceTo(t12);   // axis: only once the hips have turned
  const bend = deg => (ax ? new THREE.Quaternion().setFromAxisAngle(ax, deg * DEG) : qx(deg));
  const curve = new THREE.CubicBezierCurve3(lumbarBase.clone(),
    lumbarBase.clone().addScaledVector(dir.clone().applyQuaternion(bend(half)), k),
    t12.clone().addScaledVector(dir.clone().applyQuaternion(bend(-half)), -k), t12.clone());
  const tangent = h => curve.getTangentAt(clamp(h, 0, 1));
  return { point: h => curve.getPointAt(clamp(h, 0, 1)), tangent, back: h => { const t = tangent(h); return ax ? t.cross(ax).normalize() : V(0, t.z, -t.y); } };
}

// The rib cage's local -> world, and the frames the landmarks hang on.
const ribToWorld = (T, l) => l.clone().applyQuaternion(T.q).add(T.origin);
function frames(FS) {
  const pq = FS.pelvis.q, pp = FS.pelvis.pos;
  const P_ = (x, y, z) => V(x, y, z).applyQuaternion(pq).add(pp);
  const pFwd = V(0, 0, 1).applyQuaternion(pq);
  const C = lumbarCurve(FS);
  // Along the drawn lumbar curve (h 0 base .. 1 T12), lat to the side `side`, out behind it by b (- in front).
  const Lm = (side, h, lat, b) => C.point(h).add(FS.trunk.axis ? FS.trunk.axis.clone().multiplyScalar(side * lat) : V(side * lat, 0, 0)).addScaledVector(C.back(h), b);
  const legs = FS.hips.map(h => {
    const a = h.knee.clone().sub(h.hip).normalize(), front = orth(h.knee.clone().sub(h.ankle), a);
    const lat = front.clone().cross(a).multiplyScalar(h.side);
    const b = h.ankle.clone().sub(h.knee).normalize(), sFront = orth(h.knee.clone().sub(h.hip), b);
    const sLat = sFront.clone().cross(b).multiplyScalar(h.side);
    // Thigh: from the hip along the femur; shin: from the knee along the tibia; lat + lateral, fr + to the front.
    const F = (l, along, fr) => h.hip.clone().addScaledVector(a, along).addScaledVector(lat, l).addScaledVector(front, fr);
    const Tb = (l, along, fr) => h.knee.clone().addScaledVector(b, along).addScaledVector(sLat, l).addScaledVector(sFront, fr);
    return { ...h, a, front, lat, b, sFront, sLat, F, Tb };
  });
  return { P_, pFwd, C, Lm, legs };
}

// Each muscle's line of action for one leg's side (first point the origin, last the insertion).
function musclePoints(name, FS, fr, leg, flareM) {
  const s = leg.side, { P_, Lm } = fr, { F, Tb } = leg, T = FS.rib;
  const arch = t => ribToWorld(T, costal(s, t).applyMatrix4(flareM));
  const front = fr.pFwd.clone().add(V(0, 0, 1).applyQuaternion(T.q)).normalize();
  const belly = (a, b, out) => a.clone().lerp(b, 0.5).addScaledVector(front, out);
  const backZ = (x, y) => -frontZ(x, y) - 0.005;
  switch (name) {
    case 'Glute max': return [P_(s * .04, .06, -.10), P_(s * .10, -.01, -.085), F(.03, .09, -.03)];
    case 'Hamstrings': return [P_(s * .062, -.075, -.055), F(0, .55 * L1, -.045), Tb(0, .05, -.03)];
    case 'Adductors': return [P_(s * .02, -.05, .04), F(-.025, .25, -.005), F(-.02, .75 * L1, 0)];
    case 'Erector spinae': return [P_(s * .025, .05, -.11), Lm(s, .5, .025, .055),
      ribToWorld(T, V(s * .035, -.12, backZ(.035, -.12))), ribToWorld(T, V(s * .035, .04, backZ(.035, .04)))];
    case 'Rectus abdominis': { const a = P_(s * .015, -.035, .07), b = arch(.3); return [a, belly(a, b, .03), b]; }
    case 'Obliques': { const a = P_(s * .125, .07, .01), b = arch(1); return [a, belly(a, b, .02).add(V(s * .02, 0, 0)), b]; }
    case 'Psoas': return [Lm(s, .65, .03, -.02), P_(s * .065, -.01, .05), F(-.02, .06, -.015)];
    case 'Rectus femoris': return [P_(s * .095, .015, .07), F(0, .5 * L1, .055), F(0, L1, .045), Tb(0, .07, .035)];
  }
  throw new Error(`no line for ${name}`);
}

// Where each load glows: the lower back (mid-lumbar, behind the spine), the front of each hip joint, and the high
// glute (upper buttock, below the back of the iliac crest).
export function glowSpots(FS) {
  const { P_, pFwd, Lm } = frames(FS), L = FS.loads, out = [];
  out.push({ key: 'lowBack', v: L.lowBack, r: 0.05, at: Lm(0, .5, 0, .035) });
  for (const h of FS.hips) {
    out.push({ key: 'frontHip', v: L.frontHip, r: 0.035, at: h.hip.clone().addScaledVector(pFwd, 0.03).add(V(h.side * .01, 0, 0)) });
    out.push({ key: 'highGlute', v: L.highGlute, r: 0.04, at: P_(h.side * .075, .07, -.08) });
  }
  return out;
}

// ---- Week 8: the deadlift's shoulder-girdle muscles, glows and constants
// Every load Ideal reaches over the deadlift stays under this (the most: the lower back at the bottom, ~.26); the
// shrug's neck (.42) and the yank's lower back (.50) and front of the shoulder (.32) are over it.
export const DL_GLOW_ON = 0.29;
const NECK_FLEX = 10;                      // deg: the standing neck, chin a little down
const SPINOUS_Z = 0.03;                    // the spinous processes behind the back of the rib cage
// The shoulder girdle's lines of action for one side (s: the model's side, with scap, clav and arm).
export function deadliftMusclePoints(name, FS, fr, s) {
  const T = FS.rib, side = s.side, sc = s.scap, a = s.arm;
  const H = (x, y, z) => V(x * side, y, z).applyQuaternion(a.humerusQ).add(a.shoulder);
  const back = (x, y) => ribToWorld(T, V(x, y, -frontZ(x, y) - SPINOUS_Z * (x === 0 ? 1 : 0.5)));
  const up = UP.clone().applyQuaternion(T.q);
  switch (name) {
    case 'Upper trapezius': {
      const neck = ribToWorld(T, V(side * 0.015, 0.31, -0.085)), end = s.clav.sc.clone().lerp(s.clav.ac, 0.85);
      return [neck, neck.clone().lerp(end, 0.5).addScaledVector(up, 0.02), end];
    }
    case 'Mid trap + rhomboids': return [back(0, 0.13), sc.medialTop.clone().lerp(sc.medialBottom, 0.35)];
    case 'Lats': return [fr.P_(side * 0.07, 0.13, -0.06), back(side * 0.09, -0.15), sc.inferiorAngle.clone(), H(0.003, -0.06, 0.013)];
  }
  throw new Error(`no line for ${name}`);
}
// Where the deadlift's loads glow: the lower back, the top of each shoulder by the neck (the shrug), the front of
// each shoulder (the yank back).
export function deadliftGlowSpots(FS) {
  const { Lm } = frames(FS), L = FS.loads, T = FS.rib, out = [];
  const fwd = V(0, 0, 1).applyQuaternion(T.q);
  out.push({ key: 'lowBack', v: L.lowBack, r: 0.05, at: Lm(0, .5, 0, .035) });
  for (const s of FS.sides) {
    out.push({ key: 'neck', v: L.neck, r: 0.035, at: ribToWorld(T, V(s.side * 0.07, 0.25, -0.05)) });
    out.push({ key: 'frontShoulder', v: L.frontShoulder, r: 0.035, at: s.arm.shoulder.clone().addScaledVector(fwd, 0.03) });
  }
  return out;
}

// ---- Week 9: standing posture. Every load Ideal reaches stays under this (.08); the flared, tipped pattern's front of
// the hip (.48) and lower back (.41) are over it.
export const ST_GLOW_ON = 0.22;
export function standingGlowSpots(FS) {
  const { pFwd, Lm } = frames(FS), L = FS.loads;
  return [{ key: 'lowBack', v: L.lowBack, r: 0.05, at: Lm(0, .5, 0, .035) },
    ...FS.hips.map(h => ({ key: 'frontHip', v: L.frontHip, r: 0.045, at: h.hip.clone().addScaledVector(pFwd, 0.035).add(V(h.side * .01, 0, 0)) }))];
}

// ---- Week 8's client question: half kneeling rotation. Two pointers say who is turning: one straight out of the pelvis,
// one straight out of the breastbone. Hips still, they part; hips turning with the shoulders, they stay close.
export const POINTER = { hips: 0x35B6A6, chest: 0xE0A33A, length: 0.42 };
const POINTER_MATS = { hips: new THREE.MeshBasicMaterial({ color: POINTER.hips }), chest: new THREE.MeshBasicMaterial({ color: POINTER.chest }) };
export function turnPointers(FS) {
  const flat = q => V(0, 0, 1).applyQuaternion(q).setY(0).normalize();
  const one = (key, from, q) => ({ key, from, to: from.clone().addScaledVector(flat(q), POINTER.length) });
  return [one('hips', V(0, 0, 0.07).applyQuaternion(FS.pelvis.q).add(FS.pelvis.pos), FS.pelvis.q),
    one('chest', ribToWorld(FS.rib, V(0, 0.03, frontZ(0, 0.03))), FS.rib.q)];
}

export class FullRig extends UpperRig {
  constructor(scene) {
    super(scene);
    this.legs.root.removeFromParent(); this.legs = null;          // Upper's Phase 1 legs: the Full figure draws its own
    this.trunk = trunkGroup({ head: false, skipHoops: 3 });         // the head and the three lowest hoops are drawn here
    this.ribsLow = new THREE.Group(); this.ribsLow.matrixAutoUpdate = false;
    for (let i = 0; i < 3; i++) this.ribsLow.add(ribHoop(i));
    for (const side of [1, -1]) for (let i = 0; i < 8; i++)
      this.ribsLow.add(capsule(0.0045, costal(side, i / 8), costal(side, (i + 1) / 8), MAT.bone));
    this.trunk.add(this.ribsLow);
    const T0 = { origin: V(), q: new THREE.Quaternion() };          // the resting blades, in rib-cage coordinates
    this.scapL = Object.fromEntries([1, -1].map(side => [side, scapula(T0, side, {})]));
    this.bench = new THREE.Mesh(new THREE.BoxGeometry(2 * BENCH_HALF, BENCH_H, BENCH_DEPTH), BENCH_MAT);
    this.bench.position.set(0, BENCH_H / 2, -BENCH_DEPTH / 2);
    this.root.add(this.bench);
  }
  update(p) {
    const FS = this.FS = solveFull(p), T = FS.rib;
    if (FS.position !== 'Hip extension') return this.upright(FS, p);
    if (this.bench.parent !== this.root) this.root.add(this.bench);
    for (const pool of [this.bones, this.tubes, this.glows]) pool.begin();
    this.flareM = flareMatrix(FS.angles.ribFlare);
    this.ribsLow.matrix.copy(this.flareM); this.ribsLow.matrixWorldNeedsUpdate = true;
    const fr = frames(FS);
    // ---- trunk: rib cage (lower ribs flared), lumbar spine, neck and head, pelvis
    if (p.bones) {
      this.trunk.position.copy(T.origin); this.trunk.quaternion.copy(T.q);
      if (this.trunk.parent !== this.dyn) this.dyn.add(this.trunk);
      for (let i = 0; i < 5; i++) { const h = (i + 0.5) / 5; this.vertebra(fr.C.point(h), fr.C.tangent(h), 0.019); }
      this.pelvisBones(FS.pelvis.pos, FS.pelvis.q);
    } else this.trunk.removeFromParent();
    // The xiphoid joins the rigid sternum's tip to the top of the costal arch, wherever the flare has moved it.
    this.xiphoid = [ribToWorld(T, STERNUM_TIP), ribToWorld(T, costal(1, 0).applyMatrix4(this.flareM))];
    if (p.bones) this.cap(0.008, ...this.xiphoid, MAT.bone);
    this.headAndNeck(T, p);
    // ---- shoulder girdles and arms, resting on the bench
    this.sides = [1, -1].map(side => this.restingArm(T, side));
    for (const s of this.sides) this.side({ position: FS.position }, s, p);
    // ---- legs, feet and the ball
    for (const leg of fr.legs) this.leg(leg, p);
    if (Number(p.fSqueeze ?? F_DEFAULTS.fSqueeze) > 0.5) {
      const [L, Rt] = FS.hips, knees = L.knee.clone().lerp(Rt.knee, 0.5), hips = L.hip.clone().lerp(Rt.hip, 0.5);
      this.sph(BALL_R, knees.clone().lerp(hips, 0.15), BALL_MAT);
    }
    // ---- muscles (lines of action, left side first)
    const state = fullMuscleState(FS, p);
    this.ms = fr.legs.flatMap(leg => F_MUSCLES.map(name => ({ m: { id: name, name, r: R[name] }, side: leg.side,
      act: state[name].act, len: state[name].len, rest: 1, pts: musclePoints(name, FS, fr, leg, this.flareM), at: leg.hip })));
    if (p.muscles) for (const st of this.ms) this.muscleTube(st, st.at, p);
    // ---- joint-load glows
    if (p.loads) for (const g of glowSpots(FS)) if (g.v > GLOW_ON) {
      const m = this.glows.mesh(`s${g.r}`, () => new THREE.SphereGeometry(g.r, 20, 14));
      m.position.copy(g.at); m.material.opacity = clamp(0.2 + 0.65 * (g.v - GLOW_ON) / 0.5, 0.2, 0.85);
    }
    for (const pool of [this.bones, this.tubes, this.glows]) pool.end();
    return FS;
  }
  // ---- Week 8: the kettlebell deadlift, and Week 9: standing posture (no bell). Upright, no bench. The trunk, pelvis, legs and feet are drawn as Hip
  // extension's; the shoulder girdles and arms are the model's (FS.sides), the hands gripping the bell's handle or hanging open.
  upright(FS, p) {
    const T = FS.rib, dl = FS.position === 'Deadlift', rot = FS.position === 'Half kneeling rotation';
    this.bench.removeFromParent();                                   // out of the graph: export framing measures hidden meshes
    for (const pool of [this.bones, this.tubes, this.glows]) pool.begin();
    this.flareM = flareMatrix(FS.angles.ribFlare);
    this.ribsLow.matrix.copy(this.flareM); this.ribsLow.matrixWorldNeedsUpdate = true;
    const fr = frames(FS);
    if (p.bones) {
      this.trunk.position.copy(T.origin); this.trunk.quaternion.copy(T.q);
      if (this.trunk.parent !== this.dyn) this.dyn.add(this.trunk);
      for (let i = 0; i < 5; i++) { const h = (i + 0.5) / 5; this.vertebra(fr.C.point(h), fr.C.tangent(h), 0.019); }
      this.pelvisBones(FS.pelvis.pos, FS.pelvis.q);
    } else this.trunk.removeFromParent();
    this.xiphoid = [ribToWorld(T, STERNUM_TIP), ribToWorld(T, costal(1, 0).applyMatrix4(this.flareM))];
    if (p.bones) this.cap(0.008, ...this.xiphoid, MAT.bone);
    this.standingHead(T, p);
    this.sides = FS.sides;
    for (const s of this.sides) this.side({ position: rot ? 'Bar hold' : FS.position }, s, p);   // Bar hold: closed hands
    for (const leg of fr.legs) this.leg(leg, p);
    if (dl) this.kettlebell(FS.bell);
    if (rot) this.plateAndBall(FS, p);
    const one = dl ? deadliftMuscleState(FS, p) : rot ? null : standingMuscleState(FS);
    const legState = leg => (rot ? rotationMuscleState(FS, leg) : one);
    this.ms = [
      ...fr.legs.flatMap(leg => { const state = legState(leg); return F_MUSCLES.map(name => ({ m: { id: name, name, r: R[name] }, side: leg.side,
        act: state[name].act, len: state[name].len, rest: 1, pts: musclePoints(name, FS, fr, leg, this.flareM), at: leg.hip })); }),
      ...(dl ? this.sides : []).flatMap(s => DL_MUSCLES.map(name => ({ m: { id: name, name, r: R[name] }, side: s.side,
        act: one[name].act, len: one[name].len, rest: 1, pts: deadliftMusclePoints(name, FS, fr, s), at: s.arm.shoulder }))),
    ];
    if (p.muscles) for (const st of this.ms) this.muscleTube(st, st.at, p);
    const on = dl ? DL_GLOW_ON : ST_GLOW_ON;
    if (p.loads) for (const g of dl ? deadliftGlowSpots(FS) : rot ? [] : standingGlowSpots(FS)) if (g.v > on) {
      const m = this.glows.mesh(`s${g.r}`, () => new THREE.SphereGeometry(g.r, 20, 14));
      m.position.copy(g.at); m.material.opacity = clamp(0.2 + 0.65 * (g.v - on) / 0.5, 0.2, 0.85);
    }
    for (const pool of [this.bones, this.tubes, this.glows]) pool.end();
    return FS;
  }
  // The rotation's weight plate (a disc facing away from the chest, held at its edges), the medicine ball between the
  // legs while the squeeze is on, and the two pointers.
  plateAndBall(FS, p) {
    const { centre, normal, r } = FS.plate;
    const disc = this.bones.mesh(`plate${r}`, () => new THREE.CylinderGeometry(r, r, 0.03, 40), U_MATS.bar);
    disc.position.copy(centre); disc.quaternion.setFromUnitVectors(UP, normal);
    if (FS.angles.squeeze > 0.5) this.sph(FS.ball.r, FS.ball.centre, BALL_MAT);
    if (p.fPointers ?? F_DEFAULTS.fPointers) for (const t of turnPointers(FS)) {
      this.cap(0.012, t.from, t.to, POINTER_MATS[t.key]);
      this.sph(0.028, t.to, POINTER_MATS[t.key]);
    }
  }
  // Standing: the neck carries on from C7 bent forward NECK_FLEX on the rib cage (eyes a little ahead of the feet).
  standingHead(T, p) {
    const c7 = spineAt(T, 0.30), q = T.q.clone().multiply(qx(NECK_FLEX));
    const c = c7.clone().add(V(0, 0.13, 0.035).applyQuaternion(q));
    this.head = c; this.neckFlex = q;
    if (!p.bones) return;
    const up = UP.clone().applyQuaternion(q);
    for (let i = 0; i < 5; i++) this.vertebra(c7.clone().addScaledVector(up, 0.018 * i), up, 0.012);
    this.sph(1, c, U_MATS.head, V(...HEAD_AXES)).quaternion.copy(q);
  }
  // The kettlebell: the handle along x through the two hands, two horns down to the body, the body under them.
  kettlebell(b) {
    const at = (x, dy) => b.handle.clone().addScaledVector(b.axis, x).add(V(0, dy, 0));
    this.cap(0.011, at(-BELL.half, 0), at(BELL.half, 0), U_MATS.bar);
    for (const sx of [1, -1]) this.cap(0.012, at(sx * BELL.half, 0), at(sx * BELL.half * 0.8, -(b.drop - 0.6 * b.r)), U_MATS.bar);
    this.sph(b.r, at(0, -b.drop), U_MATS.bar);
    this.cap(0.03, at(-0.04, -b.drop - b.r + 0.012), at(0.04, -b.drop - b.r + 0.012), U_MATS.bar);   // the flat base
  }
  // The neck bends forward from C7 (in 2 deg steps) until the back of the head clears the bench top.
  headAndNeck(T, p) {
    const c7 = spineAt(T, 0.30);
    let q, c;
    for (let flex = 0; flex <= 90; flex += 2) {
      q = T.q.clone().multiply(qx(flex));
      c = c7.clone().add(V(0, 0.13, 0.035).applyQuaternion(q));
      const reach = Math.hypot(...HEAD_AXES.map((r, i) => r * V(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0).applyQuaternion(q).y));
      if (c.y - reach >= BENCH_H + HEAD_CLEAR) break;
    }
    this.head = c; this.neckFlex = q;
    if (!p.bones) return;
    const up = UP.clone().applyQuaternion(q);
    for (let i = 0; i < 5; i++) this.vertebra(c7.clone().addScaledVector(up, 0.018 * i), up, 0.012);
    this.sph(1, c, U_MATS.head, V(...HEAD_AXES)).quaternion.copy(q);
  }
  // A shoulder blade at rest on the ribs, its clavicle, and the arm solved to the hand resting on the bench (palm down).
  restingArm(T, side) {
    const L = this.scapL[side], scap = { q: T.q.clone().multiply(L.q) };
    for (const [k, v] of Object.entries(L)) if (v && v.isVector3) scap[k] = ribToWorld(T, v);
    scap.contacts = L.contacts.map(v => ribToWorld(T, v));
    // The shoulder (humeral head centre) is where arm() puts it for any angles; aim the elbow with the pole.
    const shoulder = arm(scap.glenoid, scap.q, side).shoulder, { elbow, hand } = restingTargets(side, shoulder);
    const line = hand.clone().sub(shoulder).normalize(), toElbow = elbow.clone().sub(shoulder);
    const need = armToTarget(scap.glenoid, scap.q, side, hand, toElbow.addScaledVector(line, -toElbow.dot(line)).normalize());
    let best = -Infinity, pronation = 0;
    for (let pr = -90; pr <= 90; pr += 15) {
      const up = V(side, 0, 0).applyQuaternion(arm(scap.glenoid, scap.q, side, { ...need, pronation: pr }).handQ).y;
      if (up > best) { best = up; pronation = pr; }
    }
    return { side, scap, clav: clavicle(T, side, scap), arm: arm(scap.glenoid, scap.q, side, { ...need, pronation }) };
  }
  leg(l, p) {
    const { F, Tb, side } = l;
    const Ft = (lat, y, z) => V(lat * side, y, z).applyQuaternion(l.footQ).add(l.footPos);
    if (p.bones) {
      const bm = MAT.bone;
      this.sph(0.024, l.hip, bm);                                                       // femoral head
      this.cap(0.012, l.hip, F(.04, .045, 0), bm);                                      // neck
      this.sph(0.017, F(.05, .05, -.01), bm);                                           // greater trochanter
      this.cap(0.014, F(.035, .06, 0), F(0, L1 - .03, 0), bm);                          // shaft
      this.sph(0.022, F(.022, L1 - .012, -.005), bm); this.sph(0.022, F(-.022, L1 - .012, -.005), bm);   // condyles
      this.sph(0.017, F(0, L1 - .01, .035), bm);                                        // patella
      this.cap(0.014, Tb(0, .03, 0), l.ankle.clone().addScaledVector(l.b, -.02), bm);   // tibia
      this.sph(0.01, Tb(0, .07, .028), bm);                                             // tuberosity
      this.cap(0.008, Tb(.03, .04, -.01), Tb(.033, l.knee.distanceTo(l.ankle) - .01, -.012), bm);   // fibula
      this.sph(0.012, l.ankle.clone().addScaledVector(l.sLat, -.022), bm);              // medial malleolus
      this.sph(0.012, l.ankle.clone().addScaledVector(l.sLat, .031).addScaledVector(l.sFront, -.012), bm);   // lateral
      // foot, flat on the floor, toes away from the bench: talus on the ankle, the heel (calcaneus) under and just
      // behind it, the midfoot (navicular-cuneiform line inside, cuboid outside) on to the metatarsal bases, then the
      // five metatarsals and toes (as Phase 1's, arch up)
      this.sph(0.022, Ft(0, .052, 0), bm);                                              // talus
      this.cap(0.02, Ft(0, .026, -.018), Ft(0, .034, .03), bm);                          // calcaneus
      this.cap(0.013, Ft(-.008, .045, .03), Ft(-.016, .034, .07), bm);                   // medial midfoot
      this.cap(0.012, Ft(.012, .03, .035), Ft(.018, .026, .072), bm);                    // lateral midfoot (cuboid)
      [-.032, -.016, 0, .016, .032].forEach((x, i) => {
        const head = Ft(x, .012, .13 + (2 - Math.abs(i - 1)) * .006);
        this.cap(i === 0 ? .009 : .006, Ft(x * .7, .012 + (i < 3 ? .02 : .012), .07 + (i === 0 ? 0 : .005)), head, bm);
        this.cap(i === 0 ? .008 : .005, head, Ft(x * 1.05, .008, head.clone().sub(l.footPos).length() + (i === 0 ? .05 : .035)), bm);
      });
    }
    if (p.ghost) {
      this.cap(0.075, l.hip, l.knee, MAT.ghost); this.cap(0.05, l.knee, l.ankle, MAT.ghost);
      this.cap(0.04, Ft(0, .04, 0), Ft(0, .04, .15), MAT.ghost);                         // the foot, on the floor
    }
  }
}

// ---------- readout --------------------------------------------------------------------------------------------------
export function fullReadoutRows(FS) {
  const A = FS.angles, rows = [];
  rows.push(['Hip extension (0 = hip straight)', A.hipExt < -1 ? `${fmt(A.hipExt)}° (${fmt(-A.hipExt)}° short)` : `${fmt(A.hipExt)}°`]);
  rows.push(['Lower-back arch (lumbar extension)', `${fmt(A.lumbarExt)}°`]);
  rows.push(['Pelvic tilt', Math.abs(A.pelvicTilt) < 0.5 ? 'level'
    : `${fmt(Math.abs(A.pelvicTilt))}° ${A.pelvicTilt > 0 ? 'forward (anterior)' : 'back (posterior)'}`]);
  rows.push(['Rib flare', A.ribFlare < 0.5 ? 'ribs down' : `${fmt(A.ribFlare)}°`]);
  rows.push(['Knee bend', `${fmt(A.kneeFlex)}°`]);
  rows.push(['Thighs turned out', A.femurER < 0.5 ? 'no (squeezing the ball)' : `${fmt(A.femurER)}°`]);
  return rows;
}
// Which way the pair reads from a camera ([pos, target]): main.js stands your settings at +x, the compared pattern at -x.
// From the subject's left side (Side, Side above, 45°, the close-up) your settings are the nearer figure; from the front
// they are on the right, from behind on the left.
export function compareCaption(P, cam) {
  const d = cam[0].clone().sub(cam[1]), other = P.fCompareTo;
  if (d.x > 0.3 * d.length()) return `nearer: your settings, behind: ${other}`;
  return d.z >= 0 ? `right: your settings, left: ${other}` : `left: your settings, right: ${other}`;
}
// The deadlift's readout rows (left side).
export function deadliftReadoutRows(FS) {
  const A = FS.angles, rows = [];
  const cm = Math.round(A.shoulderAhead * 100);
  rows.push(['Hip hinge (hip bend)', `${fmt(Math.max(0, -A.hipExt))}°`]);
  rows.push(['Knee bend', `${fmt(A.kneeFlex)}°`]);
  rows.push(['Trunk lean', Math.abs(A.trunkLean) < 1 ? 'upright' : `${fmt(Math.abs(A.trunkLean))}° ${A.trunkLean > 0 ? 'forward' : 'back'}`]);
  rows.push(['Shoulders vs hips', Math.abs(cm) <= 2 ? 'stacked over the hips' : `${Math.abs(cm)} cm ${cm > 0 ? 'in front of' : 'behind'} the hips`]);
  rows.push(['Shoulder blades lifted (shrug)', A.elevation < 1 ? 'no' : `${fmt(A.elevation)}°`]);
  rows.push(['Shoulder blades pulled back', A.retraction < 1 ? 'no (reaching forward a little)' : `${fmt(A.retraction)}°`]);
  rows.push(['Lower-back arch (lumbar extension)', `${fmt(A.lumbarExt)}°`]);
  rows.push(['Rib flare', A.ribFlare < 0.5 ? 'ribs down' : `${fmt(A.ribFlare)}°`]);
  rows.push(['Leg drive (pushing the floor away)', `${fmt(A.legDrive * 100)}%`]);
  return rows;
}
function renderDeadliftReadout(el, P, rigB, cam) {
  const FS = rigB.FS, L = FS.loads;
  const muscles = rigB.ms.filter(s => s.side === 1).map(s => ({ name: s.m.name, d: (s.len - 1) * 100, act: s.act }))
    .sort((a, b) => b.act - a.act);
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${FS.position} · ${P.compare ? (cam ? compareCaption(P, cam) : 'right: your settings, left: ' + P.fCompareTo) : P.fPreset} · left side</div>
    <h2>Joint angles</h2>
    ${deadliftReadoutRows(FS).map(([l, v]) => row(l, v)).join('')}
    <h2>Load on the joint (relative)</h2>
    ${bar('Lower back', L.lowBack)}
    ${bar('Top of the shoulders and neck', L.neck)}
    ${bar('Front of the shoulder (a sign, not a diagnosis)', L.frontShoulder)}
    <h2>Muscles: length vs standing · effort</h2>
    ${muscles.map(r => `<div class="row"><span>${r.name}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}% · ${fmt(r.act * 100)}%</b></div>`).join('')}
    ${colourLegend(P.colorBy)}
    <div class="note">Cue: push the floor away, your arms are ropes. Whole-foot pressure, like you're about to jump. At the top the shoulders reach forward a little: no shrug, no yank back, no lean.</div>
    <div class="note">A teaching model: standard proportions (1.78 m adult), joint positions from simple rules, loads static and relative. Use it to show cause and effect, not as a measurement or a diagnosis.</div>`;
}
// The standing readout. The rows are the posture's; the lengths say what the posture does to each line, not how long the
// person's muscle is (the Week 9 row).
export function standingReadoutRows(FS) {
  const A = FS.angles;
  return [
    ['Pelvic tilt', Math.abs(A.pelvicTilt) < 2 ? 'level' : `${fmt(Math.abs(A.pelvicTilt))}° ${A.pelvicTilt > 0 ? 'forward (anterior)' : 'back (posterior)'}`],
    ['Rib flare', A.ribFlare < 0.5 ? 'ribs down' : `${fmt(A.ribFlare)}°`],
    ['Lower-back arch (lumbar extension)', `${fmt(A.lumbarExt)}°`],
    ['Hip bend from the pelvis tipping', `${fmt(Math.max(0, -A.hipExt))}°`],
  ];
}
function renderStandingReadout(el, P, rigB, cam) {
  const FS = rigB.FS, L = FS.loads;
  const muscles = rigB.ms.filter(s => s.side === 1).map(s => ({ name: s.m.name, d: (s.len - 1) * 100, act: s.act }))
    .sort((a, b) => b.act - a.act);
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${FS.position} · ${P.compare ? (cam ? compareCaption(P, cam) : 'right: your settings, left: ' + P.fCompareTo) : P.fPreset} · left side</div>
    <h2>Joint angles</h2>
    ${standingReadoutRows(FS).map(([l, v]) => row(l, v)).join('')}
    <h2>Load on the joint (relative)</h2>
    ${bar('Front of the hip (where it can feel tight: a sign, not a diagnosis)', L.frontHip)}
    ${bar('Lower back', L.lowBack)}
    <h2>Muscles: length in this posture · effort</h2>
    ${muscles.map(r => `<div class="row"><span>${r.name}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}% · ${fmt(r.act * 100)}%</b></div>`).join('')}
    ${colourLegend(P.colorBy)}
    <div class="note">Tight is a feeling. The length here is what the posture does to the muscle, not how long your muscle is. Change the position first: ribs down, long exhale.</div>
    <div class="note">A teaching model: standard proportions (1.78 m adult), joint positions from simple rules, loads static and relative. Use it to show cause and effect, not as a measurement or a diagnosis.</div>`;
}
const turned = d => (Math.abs(d) < 0.5 ? 'straight ahead' : `${fmt(Math.abs(d))}° to the ${d > 0 ? 'left' : 'right'}`);
export function rotationReadoutRows(FS) {
  const A = FS.angles;
  return [
    ['Shoulders turned', turned(A.shoulderTurn)],
    ['Hips turned', turned(A.hipTurn)],
    ['Turn made above the hips', `${fmt(Math.abs(A.trunkTurn))}°`],
    ['Adductor squeeze (holding the hips)', `${fmt(A.squeeze * 100)}%`],
    ['Rib flare', A.ribFlare < 0.5 ? 'ribs down' : `${fmt(A.ribFlare)}°`],
  ];
}
function renderRotationReadout(el, P, rigB, cam) {
  const FS = rigB.FS, hex = c => '#' + c.toString(16).padStart(6, '0');
  const muscles = rigB.ms.filter(s => s.side === 1).map(s => ({ name: s.m.name, act: s.act })).sort((a, b) => b.act - a.act);
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${FS.position} · ${P.compare ? (cam ? compareCaption(P, cam) : 'right: your settings, left: ' + P.fCompareTo) : P.fPreset} · left foot in front</div>
    <h2>Who is turning</h2>
    ${rotationReadoutRows(FS).map(([l, v]) => row(l, v)).join('')}
    ${P.fPointers ? `<div class="note"><b style="color:${hex(POINTER.chest)}">Gold</b>: where the chest points. <b style="color:${hex(POINTER.hips)}">Teal</b>: where the hips point.</div>` : ''}
    <h2>Muscles: effort</h2>
    ${muscles.map(r => row(r.name, `${fmt(r.act * 100)}%`)).join('')}
    ${colourLegend(P.colorBy)}
    <div class="note">Cue: squeeze something between your legs so the inner thighs hold your hips still, then let the shoulders and torso turn. Go on a diagonal, not flat across.</div>
    <div class="note">A teaching model: standard proportions (1.78 m adult), joint positions from simple rules, loads static and relative. Use it to show cause and effect, not as a measurement or a diagnosis.</div>`;
}
export function renderFullReadout(el, P, rigA, rigB, cam) {
  if (rigB.FS.position === 'Half kneeling rotation') return renderRotationReadout(el, P, rigB, cam);
  if (rigB.FS.position === 'Standing') return renderStandingReadout(el, P, rigB, cam);
  if (rigB.FS.position === 'Deadlift') return renderDeadliftReadout(el, P, rigB, cam);
  const FS = rigB.FS, L = FS.loads;
  const muscles = rigB.ms.filter(s => s.side === 1).map(s => ({ name: s.m.name, d: (s.len - 1) * 100, act: s.act }))
    .sort((a, b) => b.act - a.act);
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${FS.position} · ${P.compare ? (cam ? compareCaption(P, cam) : 'right: your settings, left: ' + P.fCompareTo) : P.fPreset} · left side</div>
    <h2>Joint angles</h2>
    ${fullReadoutRows(FS).map(([l, v]) => row(l, v)).join('')}
    <h2>Load on the joint (relative)</h2>
    ${bar('Lower back', L.lowBack)}
    ${bar('Front of the hip', L.frontHip)}
    ${bar('High glute (the pinch: a sign, not a diagnosis)', L.highGlute)}
    <h2>Muscles: length vs standing · effort</h2>
    ${muscles.map(r => `<div class="row"><span>${r.name}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}% · ${fmt(r.act * 100)}%</b></div>`).join('')}
    ${colourLegend(P.colorBy)}
    <div class="note">Cue: exhale, ribs down, in and back. Push your feet through the floor and finish with the hips and legs, not the low back. Ribs flare: stop, exhale, reset.</div>
    <div class="note">A teaching model: standard proportions (1.78 m adult), joint positions from simple rules, loads static and relative. Use it to show cause and effect, not as a measurement or a diagnosis.</div>`;
}
