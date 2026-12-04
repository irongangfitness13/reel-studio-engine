// Anatomy Studio upper body: the figure (rib cage, spine, head, clavicles, shoulder blades, arms, hands, the bar or the
// floor contacts, muscles, joint-stress glows) and the side panel. Drawing only: every position comes from
// upper/model.js (solveUpper) and every muscle line from upper/muscles.js; nothing here changes a number.
/*
  UpperRig(scene): `root` holds everything (main.js moves and hides it). Each update rebuilds `dyn` (as Phase 1's rig)
  and, for the bar hold and the overhead reach, re-poses a Phase 1 LowerRig (legs and pelvis, `noContext: true` so its
  context spine / rib cage / head are not drawn under ours) from US.lowerParams, the settings the model solved it with.
  The push-up draws its own straight legs and pelvis from US.plank, and is shifted PUSH_SHIFT along z so the plank sits
  over the middle of the floor disc (cameras add the same shift).

  Drawing choices that keep the anatomy honest:
  - The rib cage is a translucent ellipsoid drawn a hair inside the model's surface, with rib hoops, so the blades and
    the muscles (which sit on or just outside that surface) are never hidden in it.
  - The head and neck ride on the rib cage's frame (T), so they follow thoracic extension and the push-up plank.
  - The humeral shaft is drawn thin (HUMERUS_R) and the head HEAD_R: the pinned bar hold at phase 0 has the humerus axis
    ~2.9 cm off the ribs, so neither sinks into the cage (tested).
  - Muscle tubes are pushed out of the humeral head (a sphere of HEAD_R plus the tube's radius): the subscapularis line
    passes ~1 cm from the head centre in the bar hold. Only the drawn tube moves; lengths and efforts are muscles.js's.
  - The push-up hand is drawn from arm.hand / arm.handQ (the planted hand bends further than arm() would allow).
  - Push-up winging lifts the blade's inner border (wingLift along wingDir), fading to none 8 cm out, as the muscles do.
*/
import * as THREE from 'three';
import { V, clamp } from '../core/math.js';
import { MAT, capsule, sphere } from '../core/scene.js';
import { LowerRig } from '../lower/rig.js';
import { L1, HIP_HALF } from '../lower/model.js';
import { UA, spineAt } from './skeleton.js';
import { solveUpper } from './model.js';
import { upperMuscleState, U_REST } from './muscles.js';

export const PUSH_SHIFT = -0.7;            // m along z: the push-up plank, centred over the floor disc
export const HEAD_R = 0.023;               // drawn humeral head (the glenoid face is 2.5 cm from its centre)
export const HUMERUS_R = 0.011;            // drawn humeral shaft
const RIB_DRAW = 0.985;                    // the drawn rib cage sits this fraction of the model's surface
const [RA, RB, RC] = UA.rib;
const UP = V(0, 1, 0);

const MATS = {
  rib: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .8, transparent: true, opacity: .2, depthWrite: false }),
  hoop: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .7, transparent: true, opacity: .55 }),
  head: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .85, transparent: true, opacity: .45, depthWrite: false }),
  blade: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .65, side: THREE.DoubleSide }),
  bar: new THREE.MeshStandardMaterial({ color: 0x9a9ca3, roughness: .35, metalness: .8 }),
  contact: new THREE.MeshBasicMaterial({ color: 0xd4b896, transparent: true, opacity: .35, depthWrite: false }),
};
const glowMat = v => new THREE.MeshBasicMaterial({ color: 0xA82323, transparent: true, depthWrite: false,
  opacity: clamp(0.2 + 0.65 * (v - GLOW_ON) / 0.5, 0.2, 0.85) });
export const GLOW_ON = 0.25;               // a load above this glows (Ideal tops out at .35, so Ideal glows faintly at most)

// Rib-cage local -> world, and the cage's own axes in world.
const tW = (T, x, y, z) => V(x, y, z).applyQuaternion(T.q).add(T.origin);
const tDir = (T, x, y, z) => V(x, y, z).applyQuaternion(T.q).normalize();
// Head centre: on the rib cage's frame, above C7 and a little forward.
export const headCentre = T => spineAt(T, 0.30).add(tDir(T, 0, 1, 0).multiplyScalar(0.13)).add(tDir(T, 0, 0, 1).multiplyScalar(0.035));

export class UpperRig {
  constructor(scene) {
    this.root = new THREE.Group(); scene.add(this.root);
    this.dyn = new THREE.Group(); this.root.add(this.dyn);
    this.legs = new LowerRig(this.root);       // Phase 1's legs and pelvis (bar hold, overhead), under our root
    this.legs.root.visible = false;
  }
  clear() {
    this.dyn.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.root.remove(this.dyn); this.dyn = new THREE.Group(); this.root.add(this.dyn);
  }
  update(p) {
    this.clear();
    const US = this.US = solveUpper(p);
    const G = this.dyn, add = o => (G.add(o), o);
    const push = US.position === 'Push-up';
    G.position.z = push ? PUSH_SHIFT : 0;
    // ---- legs and pelvis
    if (US.lowerParams) {
      this.legs.root.visible = true;
      this.legs.update({ ...US.lowerParams, noContext: true, bones: p.bones, muscles: p.muscles, ghost: p.ghost,
        colorBy: p.colorBy, pressure: false, force: false, loads: false, toeLine: false, cutaway: false });
    } else {
      this.legs.clear(); this.legs.root.visible = false;     // cleared too: export framing measures hidden meshes
      this.plankLegs(add, US, p);
    }
    const { T } = US;
    // ---- trunk: rib cage, sternum, spine, neck and head
    if (p.bones) {
      const cage = sphere(1, T.origin, MATS.rib, V(RA, RB, RC).multiplyScalar(RIB_DRAW)); cage.quaternion.copy(T.q); add(cage);
      for (let i = 0; i < 10; i++) add(ribHoop(T, -0.15 + i * 0.03));
      add(capsule(0.011, tW(T, 0, 0.135, frontZ(0, 0.135)), tW(T, 0, -0.07, frontZ(0, -0.07)), MAT.bone));   // sternum
      const { lumbarBase, t12 } = US.trunk;
      for (let i = 0; i < 5; i++) add(vertebra(lumbarBase.clone().lerp(t12, (i + 0.5) / 5), US.trunk.dir, 0.019));
      for (let i = 0; i < 12; i++) add(vertebra(spineAt(T, 0.012 + i * 0.024), tDir(T, 0, 1, 0), 0.016));
      const neck = spineAt(T, 0.30), up = tDir(T, 0, 1, 0);
      for (let i = 0; i < 5; i++) add(vertebra(neck.clone().addScaledVector(up, 0.018 * i), up, 0.012));
      const head = sphere(1, headCentre(T), MATS.head, V(0.075, 0.095, 0.09)); head.quaternion.copy(T.q); add(head);
    }
    // ---- shoulder girdles and arms
    for (const s of US.sides) this.side(add, US, s, p);
    // ---- the bar (bar hold) or the floor contacts (push-up)
    if (US.bar) add(barMesh(US.bar));
    if (push) {
      for (const h of US.plank.hands) add(contact(h, 0.055));
      for (const f of US.plank.feet) add(contact(f, 0.035));
    }
    // ---- muscles
    this.ms = upperMuscleState(p, US);
    if (p.muscles) for (const st of this.ms) add(muscleTube(st, US.sides.find(s => s.side === st.side).arm.shoulder, p));
    // ---- joint-stress glows (Phase 1 halo style)
    if (p.loads) for (const g of glowSpots(US)) if (g.v > GLOW_ON) add(sphere(g.r, g.at, glowMat(g.v)));
    return US;
  }
  side(add, US, s, p) {
    const { T } = US, a = s.arm, sc = s.scap, side = s.side;
    if (p.bones) {
      add(capsule(0.008, s.clav.sc, s.clav.ac, MAT.bone));                                   // clavicle
      add(bladeMesh(s));
      const lift = bladeLift(s);
      add(capsule(0.0065, lift(sc.medialTop), sc.acromion, MAT.bone));                       // spine of the scapula
      add(capsule(0.0055, sc.glenoid.clone().lerp(sc.superiorAngle, 0.12), sc.coracoid, MAT.bone));   // coracoid
      const glen = sphere(1, sc.glenoid, MAT.bone, V(0.006, 0.019, 0.014)); glen.quaternion.copy(sc.q); add(glen);
      // humerus
      const H = (x, y, z) => V(x * side, y, z).applyQuaternion(a.humerusQ).add(a.shoulder);
      add(sphere(HEAD_R, a.shoulder, MAT.bone));
      add(capsule(HUMERUS_R, H(0, -0.03, 0), H(0, -(UA.upperArm - 0.03), 0), MAT.bone));
      add(sphere(0.013, H(0.022, -(UA.upperArm - 0.008), 0), MAT.bone));                     // lateral epicondyle
      add(sphere(0.013, H(-0.03, -(UA.upperArm - 0.008), 0.002), MAT.bone));                 // medial epicondyle
      // forearm: the radius runs from the outer elbow to the thumb side of the wrist, so pronation crosses it over
      const F = (x, y, z) => V(x * side, y, z).applyQuaternion(a.forearmQ).add(a.elbow);
      const axis = a.wrist.clone().sub(a.elbow).normalize();
      const thumb = V(0, 0, 1).applyQuaternion(a.handQ); thumb.addScaledVector(axis, -thumb.dot(axis)).normalize();
      add(capsule(0.0085, F(-0.01, 0.012, -0.012), a.wrist.clone().addScaledVector(thumb, -0.012), MAT.bone));   // ulna
      add(capsule(0.009, F(0.016, -0.012, 0.004), a.wrist.clone().addScaledVector(thumb, 0.013), MAT.bone));     // radius
      handMeshes(add, a, side, US.position === 'Bar hold');
    }
    if (p.ghost) {
      add(capsule(0.045, a.shoulder, a.elbow, MAT.ghost));
      add(capsule(0.035, a.elbow, a.wrist, MAT.ghost));
    }
  }
  plankLegs(add, US, p) {
    const pl = US.plank;
    if (p.bones) {
      const P_ = (x, y, z) => V(x, y, z).applyQuaternion(pl.pelvisQ).add(pl.pelvis);
      for (const ls of [1, -1]) {
        const wing = sphere(1, P_(ls * .105, .075, -.01), MAT.bone, V(.032, .075, .062));
        wing.quaternion.copy(pl.pelvisQ).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ls * .45, ls * .25)));
        add(wing);
        add(capsule(.013, P_(ls * .085, -.005, .03), P_(ls * .02, -.045, .05), MAT.bone));
        add(capsule(.012, P_(ls * .085, -.01, -.02), P_(ls * .06, -.07, -.05), MAT.bone));
      }
      add(sphere(1, P_(0, .06, -.085), MAT.bone, V(.045, .07, .03)));
    }
    pl.hips.forEach((hip, i) => {
      const side = i === 0 ? 1 : -1;
      const ankle = pl.ankles.clone().add(V(side * HIP_HALF, 0, 0)), ball = pl.feet[i];
      const knee = hip.clone().lerp(ankle, L1 / hip.distanceTo(ankle));
      if (p.bones) {
        add(sphere(0.024, hip, MAT.bone));
        add(capsule(0.014, hip, knee, MAT.bone));
        add(sphere(0.022, knee, MAT.bone));
        add(capsule(0.014, knee, ankle, MAT.bone));
        add(sphere(0.02, ankle, MAT.bone));
        add(capsule(0.012, ankle, ball, MAT.bone));                                           // foot, heel up
        add(sphere(0.02, ankle.clone().add(pl.dir.clone().multiplyScalar(-0.05)), MAT.bone));  // heel
      }
      if (p.ghost) { add(capsule(0.075, hip, knee, MAT.ghost)); add(capsule(0.05, knee, ankle, MAT.ghost)); }
    });
  }
}

// ---------- drawing helpers ------------------------------------------------------------------------------------------
const frontZ = (x, y) => RC * Math.sqrt(Math.max(0, 1 - (x / RA) ** 2 - (y / RB) ** 2));
// One rib: a hoop round the cage at height y (rib-cage local), sloping down toward the front, just inside the surface.
function ribHoop(T, y) {
  const pts = [];
  for (let i = 0; i <= 48; i++) {
    const th = i / 48 * 2 * Math.PI, yy = y - 0.03 * (1 + Math.cos(th)) / 2;
    const r = Math.sqrt(Math.max(0, 1 - (yy / RB) ** 2)) * RIB_DRAW * 0.995;
    pts.push(tW(T, RA * r * Math.sin(th), yy, RC * r * Math.cos(th)));
  }
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.0035, 6, true), MATS.hoop);
}
function vertebra(at, dir, r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.016, 12), MAT.bone);
  m.position.copy(at); m.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
  return m;
}
// Push-up winging lifts the inner border off the ribs: full at the border, none 8 cm out along the blade (as muscles.js).
function bladeLift(s) {
  if (!s.wingLift || !s.wingDir) return p => p.clone();
  const along = V(s.side, 0, 0).applyQuaternion(s.scap.q);   // the blade's medial -> lateral direction
  return p => p.clone().addScaledVector(s.wingDir, s.wingLift * clamp(1 - p.clone().sub(s.scap.medialTop).dot(along) / 0.08, 0, 1));
}
// The blade: a flat plate through its border points (fan from the centre), lifted by any winging.
function bladeMesh(s) {
  const sc = s.scap, lift = bladeLift(s);
  const neck = sc.glenoid.clone().lerp(sc.medialTop, 0.12);
  const ring = [sc.superiorAngle, sc.medialTop, sc.medialBottom, sc.inferiorAngle,
    sc.inferiorAngle.clone().lerp(neck, 0.55), neck, sc.superiorAngle.clone().lerp(neck, 0.5)].map(lift);
  const c = ring.reduce((m, q) => m.add(q), V()).divideScalar(ring.length);
  const pos = [];
  for (let i = 0; i < ring.length; i++) pos.push(...c.toArray(), ...ring[i].toArray(), ...ring[(i + 1) % ring.length].toArray());
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return new THREE.Mesh(g, MATS.blade);
}
// A simple hand: four metacarpals to the knuckles, four fingers and a thumb. Gripping, the fingers curl round the grip
// centre (arm.hand, where the bar sits) and the palm sits behind it; open, they run on straight.
function handMeshes(add, a, side, grip) {
  const q = a.handQ, down = V(0, -1, 0).applyQuaternion(q), th = V(0, 0, 1).applyQuaternion(q);
  const back = V(side, 0, 0).applyQuaternion(q);              // the palm faces -back
  const w = a.wrist, c = a.hand, R = 0.024;
  const palm = sphere(1, w.clone().addScaledVector(down, 0.05).addScaledVector(back, grip ? 0.014 : 0), MAT.bone,
    V(0.012, 0.045, 0.036));                                    // hand local: x through the palm, y along, z across
  palm.quaternion.copy(q); add(palm);
  for (const [j, z] of [-0.026, -0.009, 0.009, 0.026].entries()) {
    const base = w.clone().addScaledVector(th, z * 0.6).addScaledVector(down, 0.012);
    if (grip) {
      const knuckle = c.clone().addScaledVector(th, z).addScaledVector(back, R).addScaledVector(down, 0.006);
      add(capsule(0.0065, base.addScaledVector(back, 0.004), knuckle, MAT.bone));
      const at = deg => c.clone().addScaledVector(th, z)
        .addScaledVector(back, R * Math.cos(deg * Math.PI / 180)).addScaledVector(down, R * Math.sin(deg * Math.PI / 180));
      const pts = [knuckle, at(80), at(150), at(205 - 8 * Math.abs(j - 1.5))];
      for (let i = 1; i < pts.length; i++) add(capsule(0.0062, pts[i - 1], pts[i], MAT.bone));
    } else {
      const knuckle = w.clone().addScaledVector(th, z).addScaledVector(down, 0.095);
      add(capsule(0.0065, base, knuckle, MAT.bone));
      add(capsule(0.006, knuckle, knuckle.clone().addScaledVector(down, 0.085 - 0.012 * Math.abs(j - 1.5)), MAT.bone));
    }
  }
  const tBase = w.clone().addScaledVector(th, 0.022).addScaledVector(down, 0.01);
  const tMid = w.clone().addScaledVector(th, 0.045).addScaledVector(down, 0.045).addScaledVector(back, grip ? -0.01 : 0);
  const tTip = grip ? c.clone().addScaledVector(th, 0.04).addScaledVector(back, -R)
    : tMid.clone().addScaledVector(down, 0.04).addScaledVector(th, 0.01);
  add(capsule(0.0075, tBase, tMid, MAT.bone)); add(capsule(0.0065, tMid, tTip, MAT.bone));
}
function barMesh(bar) {
  const g = new THREE.Group(), seg = (r, a, b) => g.add(capsule(r, bar.centre.clone().addScaledVector(bar.axis, a),
    bar.centre.clone().addScaledVector(bar.axis, b), MATS.bar));
  seg(bar.radius, -0.66, 0.66);
  for (const s of [1, -1]) { seg(0.03, s * 0.66, s * 0.68); seg(0.025, s * 0.68, s * 0.8); }
  return g;
}
function contact(p, r) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 32), MATS.contact);
  m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.001, p.z);
  return m;
}
// Muscle tube: the line from muscles.js, smoothed, with any sample inside the humeral head (plus the tube's radius)
// pushed out to its surface.
// A sample inside goes out to the head's surface square to the line (keeping how far along it is), so the line bends
// smoothly round the head on the side it passes, instead of every sample jumping out radially.
export function tubeCurve(st, headAt) {
  const clear = HEAD_R + st.m.r;
  const base = st.pts.length > 2 ? new THREE.CatmullRomCurve3(st.pts, false, 'centripetal') : new THREE.LineCurve3(st.pts[0], st.pts[1]);
  const n = st.pts.length > 2 ? 64 : 16;
  return new THREE.CatmullRomCurve3(base.getSpacedPoints(n).map((q, i) => {   // even spacing along the line
    const d = q.clone().sub(headAt);
    if (d.length() >= clear) return q;
    const t = base.getTangentAt(i / n), along = d.dot(t), perp = d.addScaledVector(t, -along);
    const out = perp.lengthSq() > 1e-12 ? perp.normalize() : V(1, 0, 0).cross(t).normalize();   // dead centre: any side
    return headAt.clone().addScaledVector(t, along).addScaledVector(out, Math.sqrt(Math.max(0, clear * clear - along * along)));
  }), false, 'centripetal');
}
function muscleTube(st, headAt, p) {
  const curve = tubeCurve(st, headAt);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, curve.points.length, st.m.r, 10, false), muscleMat(p, st));
}
// Colours as Phase 1: effort (idle -> working, grey = under-working) or length against standing. The length colour
// saturates at +-20 % (the rhomboids reach ~2x rest overhead and the serratus ~0.55x: past 20 % they read full colour).
export function muscleColour(colorBy, st) {
  if (colorBy === 'Length') {
    const dl = st.len / U_REST.get(st.m.id + st.side) - 1, t = clamp(Math.abs(dl) / 0.2, 0, 1);
    return { c: new THREE.Color(0x777777).lerp(new THREE.Color(dl > 0 ? 0x4aa3ff : 0xff8a3d), t), op: 0.92 };
  }
  if (st.weak) return { c: new THREE.Color(0x8a8a8a), op: 0.55 };
  return { c: new THREE.Color(0x6b5848).lerp(new THREE.Color(0xe0453a), st.act), op: 0.92 };
}
function muscleMat(p, st) {
  const { c, op } = muscleColour(p.colorBy, st);
  return new THREE.MeshStandardMaterial({ color: c, roughness: .55, transparent: op < 1, opacity: op,
    emissive: c.clone().multiplyScalar(p.colorBy === 'Activity' && !st.weak ? .25 * st.act : .05) });
}
// Where each load glows: inner elbow (medial epicondyle), wrist, front of the shoulder, under the acromion (above the
// humeral head, along the trunk), lower back (mid-lumbar, behind the spine).
export function glowSpots(US) {
  const { T, loads: L } = US, out = [];
  const up = tDir(T, 0, 1, 0), fwd = tDir(T, 0, 0, 1);
  for (const s of US.sides) {
    const a = s.arm, H = (x, y, z) => V(x * s.side, y, z).applyQuaternion(a.humerusQ).add(a.shoulder);
    out.push({ key: 'innerElbow', v: L.innerElbow, r: 0.035, at: H(-0.035, -(UA.upperArm - 0.006), 0.004) });
    out.push({ key: 'wrist', v: L.wrist, r: 0.03, at: a.wrist.clone() });
    out.push({ key: 'frontShoulder', v: L.frontShoulder, r: 0.035, at: a.shoulder.clone().addScaledVector(fwd, 0.028) });
    out.push({ key: 'subacromial', v: L.subacromial, r: 0.03, at: a.shoulder.clone().addScaledVector(up, 0.03) });
  }
  const { lumbarBase, t12 } = US.trunk;
  out.push({ key: 'lowBack', v: L.lowBack, r: 0.05, at: lumbarBase.clone().lerp(t12, 0.5).addScaledVector(fwd, -0.03) });
  return out;
}

// ---------- readout --------------------------------------------------------------------------------------------------
const fmt = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const row = (label, value) => `<div class="row"><span>${label}</span><b>${value}</b></div>`;
function bar(label, v) {
  return `<div class="row"><span>${label}</span><b>${Math.round(clamp(v, 0, 1.2) * 100)}%</b></div>
    <div class="bar"><i class="hot" style="width:${clamp(v, 0, 1) * 100}%"></i></div>`;
}
const SHORT_MAX = 10;   // deg: the model shows up to this much shortfall as the arms stopping short (model.js)
export function upperReadoutRows(P, US) {
  const A = US.angles, pos = US.position, rows = [];
  rows.push(['Arm raised (vs trunk)', `${fmt(A.elevation)}°`]);
  rows.push(['Shoulder joint elevation', `${fmt(A.ghElevation)}°`]);
  rows.push(['Blade upward rotation', `${fmt(A.upRot)}°`]);
  rows.push(['Blade forward / back', `${fmt(Math.abs(A.protraction))}° ${A.protraction < 0 ? 'pulled back' : 'forward'}`]);
  rows.push(['Shoulder joint ER: needed · available', `${fmt(A.erNeed)}° · ${fmt(A.erAvail)}°`]);
  if (A.erDeficit > 0.5) rows.push(['Shoulder joint ER short by', `${fmt(A.erDeficit)}°`]);
  rows.push(['Elbow bend', `${fmt(A.elbowFlex)}°`]);
  rows.push(['Wrist bent back', `${fmt(A.wristExt)}°`]);
  if (pos === 'Bar hold') {
    rows.push(['Rib flare (upper back arching)', `${fmt(A.ribFlare)}°`]);
    rows.push(['Pelvic tilt (forward)', `${fmt(A.pelvicTilt)}°`]);
    rows.push(['Centre of mass ahead of mid-foot', `${fmt(A.comFwd * 100, 1)} cm`]);
    rows.push(['Hip flexion', `${fmt(A.hipFlex)}°`]);
    rows.push(['Knee bend', `${fmt(A.kneeFlex)}°`]);
    rows.push(['Ankle dorsiflexion', `${fmt(A.dorsi)}°`]);
    const asked = US.bar.grip, got = US.bar.gripReached;
    rows.push(['Grip (hand from the middle)', Math.abs(got - asked) > 0.0005
      ? `${fmt(got * 100)} cm (asked ${fmt(asked * 100)}: too narrow to reach)` : `${fmt(asked * 100)} cm`]);
  } else if (pos === 'Overhead') {
    rows.push(['Upper back arch (thoracic)', `${fmt(A.thoracicExt)}°`]);
    rows.push(['Lower back arch (lumbar)', `${fmt(A.lumbarExt)}°`]);
    rows.push(['Rib flare (total)', `${fmt(A.ribFlare)}°`]);
    const s = A.shortOfEars;
    rows.push(['Arms short of the ears', s < 0.5 ? 'by the ears'
      : s > SHORT_MAX + 0.5 ? `${fmt(s)}°: well short, the back can't arch any further` : `${fmt(s)}°`]);
  } else {
    rows.push(['Elbow flare (seen from above)', A.elbowFlex < 5 ? 'arms straight' : `${fmt(A.flare)}°`]);
    rows.push(['Chest off the floor', `${fmt(US.chestClearance * 100)} cm`]);
    rows.push(['Body angle to the floor', `${fmt(US.plank.angle)}°`]);
    rows.push(['Shoulder blade lifting off the ribs', US.winging > 0.02 ? `${fmt(US.winging * 100)}%` : 'no']);
  }
  return rows;
}
export function renderUpperReadout(el, P, rigA, rigB) {
  const US = rigB.US, ms = rigB.ms, L = US.loads;
  const muscles = ms.filter(s => s.side === 1).map(s => ({ name: s.m.name, d: (s.len / U_REST.get(s.m.id + 1) - 1) * 100,
    act: s.act, weak: s.weak })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 7);
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${US.position} · ${P.compare ? 'right: your settings, left: ' + P.uCompareTo : P.uPreset} · left side</div>
    <h2>Joint angles</h2>
    ${upperReadoutRows(P, US).map(([l, v]) => row(l, v)).join('')}
    <h2>Load on the joint (relative)</h2>
    ${bar('Inner elbow (pulled open)', L.innerElbow)}
    ${bar('Wrist', L.wrist)}
    ${bar('Front of the shoulder', L.frontShoulder)}
    ${bar('Squeeze under the acromion', L.subacromial)}
    ${bar('Lower back', L.lowBack)}
    <h2>Muscles: length vs standing · effort</h2>
    ${muscles.map(r => `<div class="row"><span>${r.name}${r.weak ? ' <span class="tag">under-working</span>' : ''}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}% · ${fmt(r.act * 100)}%</b></div>`).join('')}
    <div class="legend note">${P.colorBy === 'Activity'
      ? 'Muscle colour = how hard it works:<span style="background:#6b5848"></span>idle<span style="background:#e0453a"></span>working<span style="background:#8a8a8a"></span>under-working'
      : 'Muscle colour = length:<span style="background:#4aa3ff"></span>lengthened<span style="background:#ff8a3d"></span>shortened'}</div>
    <div class="note">A teaching model: standard proportions (1.78 m adult), joint positions from simple rules, loads static and relative. Use it to show cause and effect, not as a measurement.</div>`;
}
