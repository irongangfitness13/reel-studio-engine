// Anatomy Studio upper body: the figure (rib cage, spine, head, clavicles, shoulder blades, arms, hands, the bar or the
// floor contacts, muscles, joint-stress glows) and the side panel. Drawing only: every position comes from
// upper/model.js (solveUpper) and every muscle line from upper/muscles.js; nothing here changes a number.
/*
  UpperRig(scene): `root` holds everything (main.js moves and hides it). Each update re-places the meshes kept in `dyn`
  (pooled: geometry is rebuilt only when a shape changes; what rides rigidly on the rib cage is one group moved to T;
  muscle tubes are swept into their own buffers), so a frame costs a few ms. For the bar hold and the overhead reach it
  re-poses a Phase 1 LowerRig (legs and pelvis, `noContext: true` so its context spine / rib cage / head are not drawn
  under ours) from US.lowerParams, the settings the model solved it with, only when those change.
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
  - Skull crusher: the lying legs come from US.plank as the push-up's (heels on the pad, not lifted), the bench from
    US.bench (a pad on two posts), a dumbbell in each hand (handle along the thumb axis through arm.hand) and gold spots
    where the hand presses the handle: three spots (thumb, index-finger knuckle, pinky side), each sized by its share of
    US.hand, as the foot's pressure map: between the index finger and thumb (Ideal) or on the pinky side (uPinky).
*/
import * as THREE from 'three';
import { V, clamp } from '../core/math.js';
import { MAT, capsule, sphere } from '../core/stage.js';
import { LowerRig } from '../lower/rig.js';
import { L1, HIP_HALF, FOOT_PTS, idealSourceValue } from '../lower/model.js';
import { UA, spineAt } from './skeleton.js';
import { solveUpper, SHORT_MAX } from './model.js';
import { upperMuscleState, U_REST } from './muscles.js';

export const PUSH_SHIFT = -0.7;            // m along z: the push-up plank, centred over the floor disc
export const HEAD_R = 0.023;               // drawn humeral head (the glenoid face is 2.5 cm from its centre)
export const HUMERUS_R = 0.011;            // drawn humeral shaft
export const BAR_HALF = 0.8;               // m: the bar's half-length (sleeves to the ends)
const RIB_DRAW = 0.985;                    // the drawn rib cage sits this fraction of the model's surface
const [RA, RB, RC] = UA.rib;
const UP = V(0, 1, 0);

export const MATS = {
  rib: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .8, transparent: true, opacity: .2, depthWrite: false }),
  hoop: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .7, transparent: true, opacity: .55 }),
  head: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .85, transparent: true, opacity: .45, depthWrite: false }),
  blade: new THREE.MeshStandardMaterial({ color: 0xe9e1d2, roughness: .65, side: THREE.DoubleSide }),
  bar: new THREE.MeshStandardMaterial({ color: 0x9a9ca3, roughness: .35, metalness: .8 }),
  contact: new THREE.MeshBasicMaterial({ color: 0xd4b896, transparent: true, opacity: .35, depthWrite: false }),
  bench: new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: .8, transparent: true, opacity: .55, depthWrite: false }),
  // Drawn over everything (the spots sit where the palm meets the handle, inside the fist): an overlay, like a pressure map.
  pressure: new THREE.MeshBasicMaterial({ color: 0xffc34d, depthTest: false, transparent: true, opacity: .95 }),
};
// A load above its position's threshold glows. Each sits above everything Ideal reaches in that position and below
// each pattern's headline load (peaks over the rep): bar hold Ideal lower back .310 < .33 < Limited ER wrist .353;
// overhead Ideal .060 < .15 < Limited ER under the acromion .189; push-up Ideal front of the shoulder .255 < .30 <
// Pinned front of the shoulder .337. The halo's opacity ramps up from the same threshold.
// Goblet: .33 as the bar hold. Its glowSpots are the upper-body ones (Ideal: lower back .30 at full depth under a .2 load,
// the rest lower); the knee, hips and ankle glows are drawn by the legs' own rig (LowerRig, loads on), where Ideal's
// knee and hips (.47-.71, a quad / hip-extensor demand scaled by the load) are not glow spots and Knees caving lights
// the inner knee.
// Pinned front of the shoulder .337; skull crusher Ideal inner elbow .280 < .32 < Wrist bent back wrist .340 at lockout
// (Pinky-side pressure inner elbow .358 by mid-rep). The halo's opacity ramps up from the same threshold.
export const GLOW_ON = { 'Bar hold': 0.33, 'Overhead': 0.15, 'Push-up': 0.30, 'Goblet': 0.33, 'Skull crusher': 0.32 };
// Skull crusher dumbbell: handle half-length and radius, each head's inner and outer end along the handle, head radius.
export const DB = { handle: 0.065, r: 0.015, inner: 0.07, outer: 0.115, head: 0.042 };

// The rib cage's own axes in world.
const tDir = (T, x, y, z) => V(x, y, z).applyQuaternion(T.q).normalize();
// Head centre: on the rib cage's frame, above C7 and a little forward.
export const headCentre = T => spineAt(T, 0.30).add(tDir(T, 0, 1, 0).multiplyScalar(0.13)).add(tDir(T, 0, 0, 1).multiplyScalar(0.035));

// Meshes kept from frame to frame: each draw call takes the next slot and re-places its mesh, rebuilding the slot's
// geometry only when its shape key changes (a bone's radius and length, a tube's sample count). Slots left over at the
// end of a frame are taken out of the scene graph, not hidden: export framing (Box3.expandByObject) measures hidden
// meshes too. With ownMat, every slot keeps its own material (muscle colours, glow opacities change per frame).
class Pool {
  constructor(group, ownMat) { this.group = group; this.ownMat = ownMat; this.items = []; this.n = 0; }
  begin() { this.n = 0; }
  mesh(key, makeGeometry, mat) {
    let it = this.items[this.n++];
    if (!it) {
      it = { key: null, mesh: new THREE.Mesh(undefined, this.ownMat ? this.ownMat() : mat) };
      this.items.push(it);
    }
    const m = it.mesh;
    if (it.key !== key) { m.geometry.dispose(); m.geometry = makeGeometry(); it.key = key; }
    if (!this.ownMat) m.material = mat;
    m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1); m.renderOrder = 0;   // (the pressure spots set it)
    if (m.parent !== this.group) this.group.add(m);
    return m;
  }
  end() { for (let i = this.n; i < this.items.length; i++) this.items[i].mesh.removeFromParent(); }
}

export class UpperRig {
  constructor(scene) {
    this.root = new THREE.Group(); scene.add(this.root);
    this.dyn = new THREE.Group(); this.root.add(this.dyn);
    this.trunk = trunkGroup();                 // rigid on the rib cage's frame: built once, moved to T each frame
    this.bones = new Pool(this.dyn);
    this.tubes = new Pool(this.dyn, () => new THREE.MeshStandardMaterial({ roughness: .55, transparent: true }));
    this.glows = new Pool(this.dyn, () => new THREE.MeshBasicMaterial({ color: 0xA82323, transparent: true, depthWrite: false }));
    this.legs = new LowerRig(this.root);       // Phase 1's legs and pelvis (bar hold, overhead), under our root
    this.legs.root.visible = false;
    this.legsKey = null;
  }
  cap(r, a, b, mat) {
    const len = Math.max(1e-4, a.distanceTo(b)), L = Math.round(len * 1e4) / 1e4;   // 0.1 mm steps: rigid bones keep one shape
    const m = this.bones.mesh(`c${r}|${L}`, () => new THREE.CapsuleGeometry(r, L, 6, 12), mat);
    m.position.copy(a).add(b).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).divideScalar(len));
    return m;
  }
  sph(r, p, mat, sc) {
    const m = this.bones.mesh(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14), mat);
    m.position.copy(p); if (sc) m.scale.copy(sc);
    return m;
  }
  update(p) {
    const US = this.US = solveUpper(p);
    const push = US.position === 'Push-up';
    this.dyn.position.z = push ? PUSH_SHIFT : 0;
    for (const pool of [this.bones, this.tubes, this.glows]) pool.begin();
    // ---- legs and pelvis (re-posed only when what they are drawn from changes: the overhead's legs stand still)
    if (US.lowerParams) {
      this.legs.root.visible = true;
      const lp = { ...US.lowerParams, noContext: true, bones: p.bones, muscles: p.muscles, ghost: p.ghost,
        colorBy: p.colorBy, pressure: false, force: false, loads: !!(US.held && p.loads), toeLine: false, cutaway: false };
      const key = JSON.stringify(lp);
      if (key !== this.legsKey) { this.legs.update(lp); this.legsKey = key; }
    } else {
      this.legs.clear(); this.legs.root.visible = false; this.legsKey = null;   // cleared too: export framing measures hidden meshes
      this.plankLegs(US, p);
    }
    const { T } = US;
    // ---- trunk: rib cage, sternum, thoracic spine, neck and head ride on T; the lumbar spine is drawn per frame
    if (p.bones) {
      this.trunk.position.copy(T.origin); this.trunk.quaternion.copy(T.q);
      if (this.trunk.parent !== this.dyn) this.dyn.add(this.trunk);
      const { lumbarBase, t12 } = US.trunk;
      for (let i = 0; i < 5; i++) this.vertebra(lumbarBase.clone().lerp(t12, (i + 0.5) / 5), US.trunk.dir, 0.019);
    } else this.trunk.removeFromParent();
    // ---- shoulder girdles and arms
    for (const s of US.sides) this.side(US, s, p);
    // ---- the bar (bar hold) or the floor contacts (push-up)
    if (US.bar) this.barMesh(US.bar);
    // the Goblet's held load: one sphere kept on dyn (made on first use, so the other positions' meshes are unchanged);
    // hidden and tiny after, since export framing measures hidden meshes
    if (US.held && !this.dyn.held) { this.dyn.held = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), MATS.bar); this.dyn.add(this.dyn.held); }
    const hm = this.dyn.held;
    if (hm) {
      // a bodyweight set holds no bell: the solve still places the hands on it, the figure does not draw it
      const show = !!US.held && (p.uLoad ?? 0) > 0;
      hm.visible = show;
      if (show) { hm.position.copy(US.held.centre); hm.scale.setScalar(US.held.radius); } else hm.scale.setScalar(1e-4);
    }
    if (push) {
      for (const h of US.plank.hands) this.contact(h, 0.055);
      for (const f of US.plank.feet) this.contact(f, 0.035);
    }
    if (US.bench) {
      this.benchMesh(US.bench);
      for (const s of US.sides) this.dumbbell(s.arm, s.side, US.hand);
    }
    // ---- muscles
    this.ms = upperMuscleState(p, US);
    if (p.muscles) for (const st of this.ms) this.muscleTube(st, US.sides.find(s => s.side === st.side).arm.shoulder, p);
    // ---- joint-stress glows (Phase 1 halo style)
    const on = GLOW_ON[US.position];
    if (p.loads) for (const g of glowSpots(US)) if (g.v > on) {
      const m = this.glows.mesh(`s${g.r}`, () => new THREE.SphereGeometry(g.r, 20, 14));
      m.position.copy(g.at); m.material.opacity = clamp(0.2 + 0.65 * (g.v - on) / 0.5, 0.2, 0.85);
    }
    for (const pool of [this.bones, this.tubes, this.glows]) pool.end();
    return US;
  }
  side(US, s, p) {
    const a = s.arm, sc = s.scap, side = s.side;
    if (p.bones) {
      this.cap(0.008, s.clav.sc, s.clav.ac, MAT.bone);                                       // clavicle
      this.bladeMesh(s);
      const lift = bladeLift(s);
      this.cap(0.0065, lift(sc.medialTop), sc.acromion, MAT.bone);                           // spine of the scapula
      this.cap(0.0055, sc.glenoid.clone().lerp(sc.superiorAngle, 0.12), sc.coracoid, MAT.bone);   // coracoid
      this.sph(1, sc.glenoid, MAT.bone, V(0.006, 0.019, 0.014)).quaternion.copy(sc.q);
      // humerus
      const H = (x, y, z) => V(x * side, y, z).applyQuaternion(a.humerusQ).add(a.shoulder);
      this.sph(HEAD_R, a.shoulder, MAT.bone);
      this.cap(HUMERUS_R, H(0, -0.03, 0), H(0, -(UA.upperArm - 0.03), 0), MAT.bone);
      this.sph(0.013, H(0.022, -(UA.upperArm - 0.008), 0), MAT.bone);                       // lateral epicondyle
      this.sph(0.013, H(-0.03, -(UA.upperArm - 0.008), 0.002), MAT.bone);                   // medial epicondyle
      // forearm: the radius runs from the outer elbow to the thumb side of the wrist, so pronation crosses it over
      const F = (x, y, z) => V(x * side, y, z).applyQuaternion(a.forearmQ).add(a.elbow);
      const axis = a.wrist.clone().sub(a.elbow).normalize();
      const thumb = V(0, 0, 1).applyQuaternion(a.handQ); thumb.addScaledVector(axis, -thumb.dot(axis)).normalize();
      this.cap(0.0085, F(-0.01, 0.012, -0.012), a.wrist.clone().addScaledVector(thumb, -0.012), MAT.bone);   // ulna
      this.cap(0.009, F(0.016, -0.012, 0.004), a.wrist.clone().addScaledVector(thumb, 0.013), MAT.bone);     // radius
      this.handMeshes(a, side, US.position === 'Bar hold' || US.position === 'Skull crusher' || US.position === 'Deadlift');
    }
    if (p.ghost) {
      this.cap(0.045, a.shoulder, a.elbow, MAT.ghost);
      this.cap(0.035, a.elbow, a.wrist, MAT.ghost);
    }
  }
  // The pelvis bones (as Phase 1's): iliac wings, pubic rami, ischia and the sacrum, in the pelvis frame (origin the
  // hip-joint midpoint, +x left, +y up toward the trunk, +z forward).
  pelvisBones(pelvis, pelvisQ) {
    const P_ = (x, y, z) => V(x, y, z).applyQuaternion(pelvisQ).add(pelvis);
    for (const ls of [1, -1]) {
      this.sph(1, P_(ls * .105, .075, -.01), MAT.bone, V(.032, .075, .062)).quaternion
        .copy(pelvisQ).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ls * .45, ls * .25)));
      this.cap(.013, P_(ls * .085, -.005, .03), P_(ls * .02, -.045, .05), MAT.bone);
      this.cap(.012, P_(ls * .085, -.01, -.02), P_(ls * .06, -.07, -.05), MAT.bone);
    }
    this.sph(1, P_(0, .06, -.085), MAT.bone, V(.045, .07, .03));
  }
  plankLegs(US, p) {
    const pl = US.plank;
    if (p.bones) this.pelvisBones(pl.pelvis, pl.pelvisQ);
    pl.hips.forEach((hip, i) => {
      const side = i === 0 ? 1 : -1;
      const ankle = pl.ankles.clone().add(V(side * HIP_HALF, 0, 0)), ball = pl.feet[i];
      const knee = hip.clone().lerp(ankle, L1 / hip.distanceTo(ankle));
      if (p.bones) {
        this.sph(0.024, hip, MAT.bone);
        this.cap(0.014, hip, knee, MAT.bone);
        this.sph(0.022, knee, MAT.bone);
        this.cap(0.014, knee, ankle, MAT.bone);
        this.sph(0.02, ankle, MAT.bone);
        this.cap(0.012, ankle, ball, MAT.bone);                                              // foot, heel up
        this.sph(0.02, pl.heels ? pl.heels[i] : ankle.clone().add(pl.dir.clone().multiplyScalar(-0.05)), MAT.bone);   // heel
      }
      if (p.ghost) { this.cap(0.075, hip, knee, MAT.ghost); this.cap(0.05, knee, ankle, MAT.ghost); }
    });
  }
  vertebra(at, dir, r) {
    const m = this.bones.mesh(`v${r}`, () => new THREE.CylinderGeometry(r, r, 0.016, 12), MAT.bone);
    m.position.copy(at); m.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
  }
  // The blade: a flat plate through its border points (fan from the centre), lifted by any winging; one geometry,
  // rewritten in place each frame.
  bladeMesh(s) {
    const sc = s.scap, lift = bladeLift(s);
    const neck = sc.glenoid.clone().lerp(sc.medialTop, 0.12);
    const ring = [sc.superiorAngle, sc.medialTop, sc.medialBottom, sc.inferiorAngle,
      sc.inferiorAngle.clone().lerp(neck, 0.55), neck, sc.superiorAngle.clone().lerp(neck, 0.5)].map(lift);
    const c = ring.reduce((m, q) => m.add(q), V()).divideScalar(ring.length);
    const g = this.bones.mesh('blade', () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ring.length * 9), 3));
      return geo;
    }, MATS.blade).geometry;
    const pos = g.attributes.position;
    for (let i = 0; i < ring.length; i++) {
      c.toArray(pos.array, i * 9); ring[i].toArray(pos.array, i * 9 + 3); ring[(i + 1) % ring.length].toArray(pos.array, i * 9 + 6);
    }
    pos.needsUpdate = true; g.computeVertexNormals(); g.boundingBox = g.boundingSphere = null;
  }
  // A simple hand: four metacarpals to the knuckles, four fingers and a thumb. Gripping, the fingers curl round the
  // grip centre (arm.hand, where the bar sits) and the palm sits behind it; open, they run on straight.
  handMeshes(a, side, grip) {
    const q = a.handQ, down = V(0, -1, 0).applyQuaternion(q), th = V(0, 0, 1).applyQuaternion(q);
    const back = V(side, 0, 0).applyQuaternion(q);              // the palm faces -back
    const w = a.wrist, c = a.hand, R = 0.024;
    this.sph(1, w.clone().addScaledVector(down, 0.05).addScaledVector(back, grip ? 0.014 : 0), MAT.bone,
      V(0.012, 0.045, 0.036)).quaternion.copy(q);               // hand local: x through the palm, y along, z across
    for (const [j, z] of [-0.026, -0.009, 0.009, 0.026].entries()) {
      const base = w.clone().addScaledVector(th, z * 0.6).addScaledVector(down, 0.012);
      if (grip) {
        const knuckle = c.clone().addScaledVector(th, z).addScaledVector(back, R).addScaledVector(down, 0.006);
        this.cap(0.0065, base.addScaledVector(back, 0.004), knuckle, MAT.bone);
        const at = deg => c.clone().addScaledVector(th, z)
          .addScaledVector(back, R * Math.cos(deg * Math.PI / 180)).addScaledVector(down, R * Math.sin(deg * Math.PI / 180));
        const pts = [knuckle, at(80), at(150), at(205 - 8 * Math.abs(j - 1.5))];
        for (let i = 1; i < pts.length; i++) this.cap(0.0062, pts[i - 1], pts[i], MAT.bone);
      } else {
        const knuckle = w.clone().addScaledVector(th, z).addScaledVector(down, 0.095);
        this.cap(0.0065, base, knuckle, MAT.bone);
        this.cap(0.006, knuckle, knuckle.clone().addScaledVector(down, 0.085 - 0.012 * Math.abs(j - 1.5)), MAT.bone);
      }
    }
    const tBase = w.clone().addScaledVector(th, 0.022).addScaledVector(down, 0.01);
    const tMid = w.clone().addScaledVector(th, 0.045).addScaledVector(down, 0.045).addScaledVector(back, grip ? -0.01 : 0);
    const tTip = grip ? c.clone().addScaledVector(th, 0.04).addScaledVector(back, -R)
      : tMid.clone().addScaledVector(down, 0.04).addScaledVector(th, 0.01);
    this.cap(0.0075, tBase, tMid, MAT.bone); this.cap(0.0065, tMid, tTip, MAT.bone);
  }
  barMesh(bar) {
    const seg = (r, a, b) => this.cap(r, bar.centre.clone().addScaledVector(bar.axis, a), bar.centre.clone().addScaledVector(bar.axis, b), MATS.bar);
    seg(bar.radius, -BAR_HALF + 0.14, BAR_HALF - 0.14);
    for (const s of [1, -1]) { seg(0.03, s * (BAR_HALF - 0.14), s * (BAR_HALF - 0.12)); seg(0.025, s * (BAR_HALF - 0.12), s * BAR_HALF); }
  }
  // The skull crusher's bench: the pad (top at bench.y) on two posts to the floor.
  benchMesh(b) {
    const len = b.z1 - b.z0, T = 0.06, L = Math.round(len * 1e4) / 1e4;
    const m = this.bones.mesh(`bench|${L}`, () => new THREE.BoxGeometry(2 * b.halfWidth, T, L), MATS.bench);
    m.position.set(0, b.y - T / 2, (b.z0 + b.z1) / 2);
    for (const z of [b.z0 + 0.15, b.z1 - 0.15]) this.cap(0.025, V(0, b.y - T, z), V(0, 0.025, z), MATS.bench);
  }
  // A dumbbell in the hand: the handle along the thumb axis through the grip centre, a head at each end, and the
  // pressure spots on the palm side of the handle, one per part of the hand, sized by its share (hand: US.hand).
  dumbbell(a, side, hand) {
    const c = a.hand, th = V(0, 0, 1).applyQuaternion(a.handQ), back = V(side, 0, 0).applyQuaternion(a.handQ);
    const at = d => c.clone().addScaledVector(th, d);
    this.cap(DB.r, at(-DB.handle), at(DB.handle), MATS.bar);
    for (const s of [1, -1]) this.cap(DB.head, at(s * DB.inner), at(s * DB.outer), MATS.bar);
    for (const k of HAND_KEYS) {                                    // the palm faces -back
      const r = spotRadius(hand[k]);
      this.sph(1, at(HAND_SPOT[k]).addScaledVector(back, -(DB.r + 0.003)), MATS.pressure, V(r, r, r)).renderOrder = 10;
    }
  }
  contact(p, r) {
    const m = this.bones.mesh(`d${r}`, () => new THREE.CircleGeometry(r, 32), MATS.contact);
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.001, p.z);
  }
  muscleTube(st, headAt, p) {
    const curve = tubeCurve(st, headAt), S = st.pts.length > 2 ? TUBE_SEGS : TUBE_SEGS / 2;
    const pts = curve.getPoints(S);                  // even in the curve's parameter: cheap, and close enough to even
    const m = this.tubes.mesh(`t${S}`, () => tubeGeometry(S));
    sweepTube(m.geometry, pts, st.m.r);
    const { c, op } = muscleColour(p.colorBy, st), mat = m.material;
    mat.color.copy(c); mat.opacity = op;
    mat.emissive.copy(c).multiplyScalar(p.colorBy === 'Activity' && !st.weak ? .25 * st.act : .05);
  }
}

// ---------- drawing helpers ------------------------------------------------------------------------------------------
// Where the hand presses the dumbbell handle, along the thumb axis from the grip centre (m): between the index finger
// and the thumb (+.022) at uPinky 0, under the little finger (-.03) at 1.
// Where each part of the hand presses the handle, along the thumb axis from the grip centre (m), and the spot's radius
// for a share of the pressure (0 .. 1): 4 mm with none, 20 mm with all of it.
export const HAND_KEYS = ['thumb', 'index', 'pinky'];
export const HAND_SPOT = { thumb: 0.034, index: 0.014, pinky: -0.032 };
export const spotRadius = share => 0.004 + 0.016 * clamp(share || 0, 0, 1);
export const frontZ = (x, y) => RC * Math.sqrt(Math.max(0, 1 - (x / RA) ** 2 - (y / RB) ** 2));
// Rib hoop i (0 the lowest .. 9) in the rib cage's local coordinates: sloping down toward the front, just inside the
// surface.
export function ribHoop(i) {
  const y = -0.15 + i * 0.03, pts = [];
  for (let k = 0; k <= 48; k++) {
    const th = k / 48 * 2 * Math.PI, yy = y - 0.03 * (1 + Math.cos(th)) / 2;
    const r = Math.sqrt(Math.max(0, 1 - (yy / RB) ** 2)) * RIB_DRAW * 0.995;
    pts.push(V(RA * r * Math.sin(th), yy, RC * r * Math.cos(th)));
  }
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.0035, 6, true), MATS.hoop);
}
// What rides rigidly on the rib cage's frame, built once in its local coordinates (T0: origin 0, no rotation):
// the translucent cage, ten rib hoops, the sternum, the thoracic vertebrae, the neck and the head. Options (the Full
// region draws its own head and lower ribs): head false leaves out the neck and head; skipHoops leaves out that many of
// the lowest hoops.
export function trunkGroup({ head = true, skipHoops = 0 } = {}) {
  const T0 = { origin: V(0, 0, 0), q: new THREE.Quaternion() }, g = new THREE.Group();
  g.add(sphere(1, V(0, 0, 0), MATS.rib, V(RA, RB, RC).multiplyScalar(RIB_DRAW)));
  for (let i = skipHoops; i < 10; i++) g.add(ribHoop(i));
  g.add(capsule(0.011, V(0, 0.135, frontZ(0, 0.135)), V(0, -0.07, frontZ(0, -0.07)), MAT.bone));   // sternum
  const vert = (at, r) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.016, 12), MAT.bone); m.position.copy(at); g.add(m); };
  for (let i = 0; i < 12; i++) vert(spineAt(T0, 0.012 + i * 0.024), 0.016);
  if (head) {
    const neck = spineAt(T0, 0.30);
    for (let i = 0; i < 5; i++) vert(neck.clone().add(V(0, 0.018 * i, 0)), 0.012);
    g.add(sphere(1, headCentre(T0), MATS.head, V(0.075, 0.095, 0.09)));
  }
  return g;
}
// Push-up winging lifts the inner border off the ribs: full at the border, none 8 cm out along the blade (as muscles.js).
function bladeLift(s) {
  if (!s.wingLift || !s.wingDir) return p => p.clone();
  const along = V(s.side, 0, 0).applyQuaternion(s.scap.q);   // the blade's medial -> lateral direction
  return p => p.clone().addScaledVector(s.wingDir, s.wingLift * clamp(1 - p.clone().sub(s.scap.medialTop).dot(along) / 0.08, 0, 1));
}
// Muscle tube: the line from muscles.js, smoothed, with any sample inside the humeral head (plus the tube's radius)
// pushed out to its surface.
// A sample inside goes out to the head's surface square to the line (keeping how far along it is), so the line bends
// smoothly round the head on the side it passes, instead of every sample jumping out radially.
export function tubeCurve(st, headAt) {
  const clear = HEAD_R + st.m.r;
  const base = st.pts.length > 2 ? new THREE.CatmullRomCurve3(st.pts, false, 'centripetal') : new THREE.LineCurve3(st.pts[0], st.pts[1]);
  const n = st.pts.length > 2 ? 64 : 16;
  // Most lines pass nowhere near the head: a coarse look (with a centimetre to spare) settles those without the
  // even-spacing work.
  if (base.getPoints(64).every(q => q.distanceTo(headAt) > clear + 0.01)) return base;
  base.arcLengthDivisions = 2 * n;
  return new THREE.CatmullRomCurve3(base.getSpacedPoints(n).map((q, i) => {   // even spacing along the line
    const d = q.clone().sub(headAt);
    if (d.length() >= clear) return q;
    const t = base.getTangentAt(i / n), along = d.dot(t), perp = d.addScaledVector(t, -along);
    const out = perp.lengthSq() > 1e-12 ? perp.normalize() : V(1, 0, 0).cross(t).normalize();   // dead centre: any side
    return headAt.clone().addScaledVector(t, along).addScaledVector(out, Math.sqrt(Math.max(0, clear * clear - along * along)));
  }), false, 'centripetal');
}
const TUBE_SEGS = 48, TUBE_SIDES = 8;   // a tube's segments along (straight lines: half) and sides round
// A tube's geometry for S segments: TUBE_SIDES vertices round each of the S + 1 rings (filled in by sweepTube).
function tubeGeometry(S) {
  const g = new THREE.BufferGeometry(), N = (S + 1) * TUBE_SIDES, idx = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  for (let i = 0; i < S; i++) for (let j = 0; j < TUBE_SIDES; j++) {
    const a = i * TUBE_SIDES + j, b = a + TUBE_SIDES, d = i * TUBE_SIDES + (j + 1) % TUBE_SIDES, c = d + TUBE_SIDES;
    idx.push(a, d, b, b, d, c);                     // counter-clockwise seen from outside
  }
  g.setIndex(idx);
  return g;
}
// Sweep a circle of radius r along pts with parallel-transported frames (no twisting), into g's buffers.
const RING = Array.from({ length: TUBE_SIDES }, (_, j) => [Math.cos(j / TUBE_SIDES * 2 * Math.PI), Math.sin(j / TUBE_SIDES * 2 * Math.PI)]);
function sweepTube(g, pts, r) {
  const S = pts.length - 1, pos = g.attributes.position.array, nor = g.attributes.normal.array;
  const t = V(), n = V(), b = V();
  for (let i = 0; i <= S; i++) {
    t.copy(pts[Math.min(i + 1, S)]).sub(pts[Math.max(i - 1, 0)]).normalize();
    if (i === 0) n.set(Math.abs(t.x) < 0.9 ? 1 : 0, Math.abs(t.x) < 0.9 ? 0 : 1, 0);
    n.addScaledVector(t, -n.dot(t)).normalize();
    b.crossVectors(t, n);
    const p = pts[i];
    for (let j = 0; j < TUBE_SIDES; j++) {
      const [cs, sn] = RING[j], k = (i * TUBE_SIDES + j) * 3;
      const nx = cs * n.x + sn * b.x, ny = cs * n.y + sn * b.y, nz = cs * n.z + sn * b.z;
      nor[k] = nx; nor[k + 1] = ny; nor[k + 2] = nz;
      pos[k] = p.x + r * nx; pos[k + 1] = p.y + r * ny; pos[k + 2] = p.z + r * nz;
    }
  }
  g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  g.boundingBox = g.boundingSphere = null;
}
// Colours as Phase 1: effort (idle -> working, grey = under-working) or length against standing. The length colour
// saturates at +-20 % (the rhomboids reach ~2x rest overhead and the serratus ~0.55x: past 20 % they read full colour).
// Rest length: st.rest when the muscle carries its own (the Full region's, whose lengths are already ratios to standing),
// else Upper's U_REST.
export function muscleColour(colorBy, st) {
  if (colorBy === 'Length') {
    const dl = st.len / (st.rest ?? U_REST.get(st.m.id + st.side)) - 1, t = clamp(Math.abs(dl) / 0.2, 0, 1);
    return { c: new THREE.Color(0x777777).lerp(new THREE.Color(dl > 0 ? 0x4aa3ff : 0xff8a3d), t), op: 0.92 };
  }
  if (st.weak) return { c: new THREE.Color(0x8a8a8a), op: 0.55 };
  return { c: new THREE.Color(0x6b5848).lerp(new THREE.Color(0xe0453a), st.act), op: 0.92 };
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
export const fmt = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
export const row = (label, value) => `<div class="row"><span>${label}</span><b>${value}</b></div>`;
export const colourLegend = colorBy => `<div class="legend note">${colorBy === 'Activity'
  ? 'Muscle colour = how hard it works:<span style="background:#6b5848"></span>idle<span style="background:#e0453a"></span>working<span style="background:#8a8a8a"></span>under-working'
  : 'Muscle colour = length:<span style="background:#4aa3ff"></span>lengthened<span style="background:#ff8a3d"></span>shortened'}</div>`;
export function bar(label, v) {
  return `<div class="row"><span>${label}</span><b>${Math.round(clamp(v, 0, 1.2) * 100)}%</b></div>
    <div class="bar"><i class="hot" style="width:${clamp(v, 0, 1) * 100}%"></i></div>`;
}
// Where the hand presses, in words.
export const pressureWords = pinky => (pinky < 0.15 ? 'between the index finger and thumb'
  : pinky > 0.6 ? `on the pinky side (${fmt(pinky * 100)}%)` : `drifting to the pinky side (${fmt(pinky * 100)}%)`);
export function upperReadoutRows(US) {
  const A = US.angles, pos = US.position, rows = [];
  if (pos === 'Skull crusher') {
    rows.push(['Upper arm (vs trunk)', `${fmt(A.elevation)}°`]);
    rows.push(['Elbow bend', `${fmt(A.elbowFlex)}°`]);
    rows.push(['Wrist bent back', A.wristExt < 0.5 ? 'stacked' : `${fmt(A.wristExt)}°`]);
    rows.push(['Hand tipped to the pinky side', A.wristDev < 0.5 ? 'no' : `${fmt(A.wristDev)}°`]);
    rows.push(['Hand pressure', pressureWords(A.pinky)]);
    const h = US.hand;
    rows.push(['Thumb · index knuckle · pinky side', `${fmt(h.thumb * 100)} · ${fmt(h.index * 100)} · ${fmt(h.pinky * 100)}`]);
    return rows;
  }
  rows.push(['Arm raised (vs trunk)', `${fmt(A.elevation)}°`]);
  rows.push(['Shoulder joint elevation', `${fmt(A.ghElevation)}°`]);
  rows.push(['Blade upward rotation', `${fmt(A.upRot)}°`]);
  rows.push(['Blade forward / back', `${fmt(Math.abs(A.protraction))}° ${A.protraction < 0 ? 'pulled back' : 'forward'}`]);
  if (pos !== 'Goblet') rows.push(['Shoulder joint ER: needed · available', `${fmt(A.erNeed)}° · ${fmt(A.erAvail)}°`]);
  if (pos !== 'Goblet' && A.erDeficit > 0.5) rows.push(['Shoulder joint ER short by', `${fmt(A.erDeficit)}°`]);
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
  } else if (pos === 'Goblet') {
    rows.push(['Trunk lean (from upright)', `${fmt(A.trunkLean)}°`]);
    rows.push(['Hip flexion', `${fmt(A.hipFlex)}°`]);
    rows.push(['Knee bend', `${fmt(A.kneeFlex)}°`]);
    rows.push(['Ankle dorsiflexion', `${fmt(A.dorsi)}°`]);
    rows.push(['Centre of mass (body + load) ahead of mid-foot', `${fmt(A.comFwd * 100, 1)} cm`]);
    US.lower.legs.forEach((leg, i) => {
      const f = US.lower.sides[i], d = (leg.knee.x - f.toWorld(FOOT_PTS.bigToeTip).x) * f.ls * 100;
      rows.push([`Knee vs big-toe line, ${i === 0 ? 'left' : 'right'} (+ outside)`, `${d > 0 ? '+' : ''}${fmt(d, 1)} cm`]);
    });
    rows.push(['Load (× body weight)', fmt(US.lower.external.frac ?? 0, 2)]);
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
  const gob = US.position === 'Goblet';
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${US.position} · ${P.compare ? 'right: your settings, left: ' + P.uCompareTo : P.uPreset} · left side</div>
    <h2>Joint angles</h2>
    ${[...upperReadoutRows(US), ...(gob ? [['Ideal', idealSourceValue()]] : [])].map(([l, v]) => row(l, v)).join('')}
    <h2>Load on the joint (relative)</h2>
    ${gob ? `${bar('Knee', L.knee)}${bar('Hips', L.hips)}${bar('Inner knee (pulled in)', L.innerKnee)}${bar('Outer knee', L.outerKnee)}${bar('Hip abductors', L.hipAbd)}${bar('Ankle', L.ankle)}` : ''}
    ${bar(US.position === 'Skull crusher' ? 'Inner elbow' : 'Inner elbow (pulled open)', L.innerElbow)}
    ${bar('Wrist', L.wrist)}
    ${bar('Front of the shoulder', L.frontShoulder)}
    ${bar('Squeeze under the acromion', L.subacromial)}
    ${bar('Lower back', L.lowBack)}
    <h2>Muscles: length vs standing · effort</h2>
    ${muscles.map(r => `<div class="row"><span>${r.name}${r.weak ? ' <span class="tag">under-working</span>' : ''}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}% · ${fmt(r.act * 100)}%</b></div>`).join('')}
    ${colourLegend(P.colorBy)}
    <div class="note">A teaching model: standard proportions (1.78 m adult), joint positions from simple rules, loads static and relative. Use it to show cause and effect, not as a measurement.</div>`;
}
