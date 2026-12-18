// Anatomy Studio lower body: the figure (bones, muscles, pressure map, force arrow, glows) and the side panel.
// Moved unchanged from the inline script; only the globals it read (scene, P, rigA, rigB) now come in as arguments.
import * as THREE from 'three';
import { V, clamp, DEG } from '../core/math.js';
import { MAT, capsule, sphere } from '../core/stage.js';
import { solve, muscleState, FOOT_PTS, L1, L2, ANKLE_H, REST, idealSourceValue } from './model.js';

export const GLUTES = ['gmax', 'gmed'];

export class LowerRig {
  constructor(scene) {
    this.root = new THREE.Group(); scene.add(this.root);
    this.dyn = new THREE.Group(); this.root.add(this.dyn);          // rebuilt every update (simple, small)
    this.footTex = {};
  }
  clear() { this.dyn.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.root.remove(this.dyn); this.dyn = new THREE.Group(); this.root.add(this.dyn); }
  update(p) {
    this.clear();
    const S = this.S = solve(p);
    let part = 'pelvis';                                   // which story part the next objects belong to (userData.part)
    const G = this.dyn, add = o => (G.add(o), o.traverse(c => { c.userData.part = part; }), o);
    const cut = p.cutaway;
    // ---- pelvis
    const P_ = (lat, y, z) => V(lat, y, z).applyQuaternion(S.pelvisQ).add(S.pelvis);
    if (p.bones) {
      for (const ls of [1, -1]) {
        const wing = sphere(1, P_(ls * .105, .075, -.01), MAT.bone, V(.032, .075, .062));
        wing.quaternion.copy(S.pelvisQ).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ls * .45, ls * .25)));
        add(wing);
        add(capsule(.013, P_(ls * .085, -.005, .03), P_(ls * .02, -.045, .05), MAT.bone));      // pubic ramus
        add(capsule(.012, P_(ls * .085, -.01, -.02), P_(ls * .06, -.07, -.05), MAT.bone));       // ischium
        add(sphere(.014, P_(ls * .062, -.072, -.052), MAT.bone));                                // ischial tuberosity
        add(sphere(.01, P_(ls * .125, .088, .064), MAT.bone));                                   // ASIS
      }
      add(sphere(1, P_(0, .06, -.085), MAT.bone, V(.045, .07, .03)));                             // sacrum
      if (!p.noContext) {
        part = 'spine';
        // spine, ribcage, head and arms: context only
        const base = P_(0, .11, -.075);
        for (let i = 0; i < 16; i++) {
          const c = base.clone().add(S.trunkDir.clone().multiplyScalar(.03 * i + .02));
          const v = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .02, 12), MAT.upper);
          v.position.copy(c); v.quaternion.setFromUnitVectors(V(0, 1, 0), S.trunkDir); add(v);
        }
        const chest = base.clone().add(S.trunkDir.clone().multiplyScalar(.33)).add(V(0, 0, .02));
        const rib = sphere(1, chest, new THREE.MeshStandardMaterial({ color: 0xe9e1d2, transparent: true, opacity: .07, wireframe: true, depthWrite: false }), V(.15, .16, .11));
        rib.quaternion.setFromUnitVectors(V(0, 1, 0), S.trunkDir); add(rib);
        add(sphere(.08, base.clone().add(S.trunkDir.clone().multiplyScalar(.62)), MAT.upper));
      }
    }
    // ---- legs
    for (const l of S.legs) {
      const show = !(cut && l.ls === -1);
      const F = (lat, y, z) => V(lat * l.ls, y, z).applyQuaternion(l.femurQ).add(l.knee);
      const T = (lat, y, z) => V(lat * l.ls, y, z).applyQuaternion(l.tibiaQ).add(l.ankle);
      const footBase = l.stance ? l.footPos : l.ankle.clone().sub(V(0, ANKLE_H, 0));
      const Ft = (lat, y, z) => V(lat * l.ls, y, z).applyQuaternion(l.footQ).add(footBase);
      const pr = l.stance ? p.pronation : 0;
      if (p.bones) {
        const bm = show ? MAT.bone : MAT.boneDim;
        part = 'femur';
        add(sphere(.024, l.hip, bm));                                                           // femoral head
        add(capsule(.012, F(.03, L1 - .045, -.005), l.hip, bm));                                // neck
        add(sphere(.017, F(.05, L1 - .04, -.01), bm));                                          // greater trochanter
        add(capsule(.014, F(0, .03, 0), F(.045, L1 - .055, -.005), bm));                        // shaft
        part = 'knee';
        add(sphere(.022, F(.022, .012, -.005), bm)); add(sphere(.022, F(-.022, .012, -.005), bm)); // condyles
        const pat = sphere(1, l.patella, bm, V(.02, .025, .01)); pat.quaternion.copy(l.femurQ); add(pat);
        const plateau = new THREE.Mesh(new THREE.CylinderGeometry(.038, .03, .02, 20), bm);
        plateau.position.copy(T(0, L2 - .03, -.005)); plateau.quaternion.copy(l.tibiaQ); add(plateau);
        part = 'tibia';
        add(capsule(.014, T(0, .03, 0), T(0, L2 - .05, .004), bm));                             // tibia
        add(sphere(.01, T(0, L2 - .07, .028), bm));                                             // tuberosity
        add(sphere(.012, T(-.022, 0, 0), bm));                                                  // medial malleolus
        add(capsule(.008, T(.03, -.005, -.01), T(.035, L2 - .06, -.015), bm));                  // fibula
        add(sphere(.012, T(.031, -.012, -.012), bm));                                           // lateral malleolus
        part = 'foot';
        // foot: rearfoot tips in and the arch drops with pronation
        const arch = 1 - .55 * pr, ev = -l.ls * 8 * pr * DEG;
        const rear = new THREE.Group(); rear.position.copy(Ft(0, 0, -.02)); rear.quaternion.copy(l.footQ)
          .multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), ev)); add(rear);
        const tal = sphere(.022, V(0, .052, .02), bm); tal.userData.part = part; rear.add(tal);
        const calc = capsule(.021, V(0, .028, -.04), V(0, .04, .03), bm); calc.userData.part = part; rear.add(calc);                         // calcaneus
        add(sphere(.012, Ft(-.022, .02 + .025 * arch, .05), bm));                               // navicular
        const mx = [-.032, -.016, 0, .016, .032];
        mx.forEach((x, i) => {
          const baseP = Ft(x * .7, .012 + (i < 3 ? .02 * arch : .012), .07 + (i === 0 ? 0 : .005));
          const head = Ft(x, .012, .13 + (2 - Math.abs(i - 1)) * .006);
          add(capsule(i === 0 ? .009 : .006, baseP, head, bm));
          add(capsule(i === 0 ? .008 : .005, head, Ft(x * 1.05, .008, head.clone().sub(footBase).length() + (i === 0 ? .05 : .035)), bm));
        });
      }
      if (p.ghost) {
        part = 'spine';
        add(capsule(.075, l.hip, l.knee, MAT.ghost)); add(capsule(.05, l.knee, l.ankle, MAT.ghost));
        add(capsule(.045, Ft(0, .03, -.04), Ft(0, .03, .16), MAT.ghost));
      }
      if (!l.stance) continue;
      // the big-toe line (up from the big toe's tip), and a knee marker (same as the reel's pose lines)
      if (p.toeLine && show) {
        part = 'knee';
        const toe = l.toWorld(FOOT_PTS.bigToeTip);
        add(capsule(.0035, toe, V(toe.x, l.knee.y + .12, toe.z), MAT.toe));
        add(capsule(.0035, toe.clone().add(l.lat.clone().multiplyScalar(-.03)), toe.clone().add(l.lat.clone().multiplyScalar(.03)), MAT.toe));
        add(sphere(.013, l.patella.clone().add(l.zF.clone().multiplyScalar(.012)), MAT.white));
      }
      // pressure map on the sole
      if (p.pressure && show) { part = 'foot'; add(this.pressurePlate(l, S.w)); }
      // ground reaction force: arrow from the centre of pressure toward the centre of mass, line on past the knee
      if (p.force && show) {
        part = 'force';
        const len = .55 * l.grf + .25;
        const tip = l.cop.clone().add(l.grfDir.clone().multiplyScalar(len));
        add(capsule(.008, l.cop, tip, MAT.grf));
        const cone = new THREE.Mesh(new THREE.ConeGeometry(.022, .06, 16), MAT.grf);
        cone.position.copy(tip); cone.quaternion.setFromUnitVectors(V(0, 1, 0), l.grfDir); add(cone);
        const far = l.cop.clone().add(l.grfDir.clone().multiplyScalar((S.com.y - l.cop.y) / l.grfDir.y));
        const lg = new THREE.BufferGeometry().setFromPoints([tip, far]);
        const line = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0xd4b896, dashSize: .02, gapSize: .015 }));
        line.computeLineDistances(); add(line);
        add(sphere(.014, l.cop, MAT.grf));
      }
      // joint loads: inner knee glows with valgus load, outer hip with abductor demand
      if (p.loads && show) {
        const kv = l.loads.valgus;
        part = 'knee';
        if (kv > .05) {
          const halo = sphere(.04, T(-.03, L2 - .025, 0), new THREE.MeshBasicMaterial({ color: 0xA82323, transparent: true, opacity: clamp(.25 + .55 * kv, 0, .85), depthWrite: false }));
          add(halo);
        }
        if (l.loads.varus > .05) add(sphere(.04, T(.035, L2 - .025, 0), new THREE.MeshBasicMaterial({ color: 0xA82323, transparent: true, opacity: clamp(.25 + .55 * l.loads.varus, 0, .85), depthWrite: false })));
        part = 'femur';
        const ha = l.loads.hipAbd;
        if (ha > .4) add(sphere(.035, F(.06, L1 - .03, -.01), new THREE.MeshBasicMaterial({ color: 0xd4b896, transparent: true, opacity: clamp(.15 + .35 * (ha - .4), 0, .6), depthWrite: false })));
        // Single-leg stance (1.11): red on the side of the hip when the thigh angles in under the pelvis (outer-hip
        // compression: a sign to look at, not a diagnosis)
        const oh = l.loads.outerHip || 0;
        if (oh > .15) add(sphere(.045, F(.065, L1 - .04, -.01), new THREE.MeshBasicMaterial({ color: 0xA82323, transparent: true, opacity: clamp(.25 + .5 * oh, 0, .85), depthWrite: false })));
      }
    }
    // ---- Single-leg stance (1.11): the pelvis line through both hip joints (gold) and a level line from the standing
    // hip (dashed), with the guides: a pelvis that drops on the free side opens a gap between them
    if (S.stance && p.toeLine) {
      part = 'pelvis';
      const [hl, hr] = [S.legs[0].hip, S.legs[1].hip], across = hr.clone().sub(hl).normalize();
      add(capsule(.0035, hl.clone().addScaledVector(across, -.08), hr.clone().addScaledVector(across, .08), MAT.toe));
      const lg = new THREE.BufferGeometry().setFromPoints([hl.clone().add(V(.08, 0, 0)), V(hr.x - .08, hl.y, hl.z)]);
      const level = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: .02, gapSize: .015 }));
      level.computeLineDistances(); add(level);
    }
    // ---- muscles
    this.ms = muscleState(p, S);
    part = 'muscle';
    if (p.muscles) for (const s of this.ms) {
      if (p.cutaway && s.l.ls === -1) continue;
      const curve = s.pts.length > 2 ? new THREE.CatmullRomCurve3(s.pts, false, 'centripetal') : new THREE.LineCurve3(s.pts[0], s.pts[1]);
      const geo = new THREE.TubeGeometry(curve, s.pts.length > 2 ? 28 : 8, s.m.r, 10, false);
      const tube = add(new THREE.Mesh(geo, this.muscleMat(p, s))); tube.userData.muscle = s.m.id;
    }
    this.applyHighlight(p.highlight);
    return S;
  }
  // Story highlight (render only, never stored): the named parts are lit, the rest dims. See README, Stories.
  applyHighlight(hi) {
    if (!Array.isArray(hi) || !hi.length) return;
    this.dyn.traverse(o => {
      if (!(o.isMesh || o.isLine)) return;
      const part = o.userData.part;
      if (o.material === MAT.boneDim) return;                           // the cutaway's dimmed leg stays as drawn
      if (o.material === MAT.bone) o.material = hi.includes(part) ? MAT.boneHi : MAT.boneDim;
      else if (part === 'spine') o.visible = false;
      else if (part === 'force') o.visible = hi.includes('foot');
      else if (part === 'foot') o.visible = hi.includes('foot');       // the pressure plate (the bones already took a material)
      else if (part === 'muscle' && !(hi.includes('glutes') && GLUTES.includes(o.userData.muscle))) {
        // muscleMat gives each tube its own material on every update, so it is faded in place: no clone, no new
        // material per frame, and the next update without a highlight draws the full material again.
        const m = o.material; m.transparent = true; m.opacity = .2; m.depthWrite = false;
      }
    });
  }
  muscleMat(p, s) {
    const key = p.colorBy + '|' + s.m.id + s.l.ls;
    let c, op = .92;
    if (p.colorBy === 'Length') {
      const dl = (s.len / REST.get(s.m.id + s.l.ls) - 1);
      const t = clamp(Math.abs(dl) / .2, 0, 1);
      c = new THREE.Color(0x777777).lerp(new THREE.Color(dl > 0 ? 0x4aa3ff : 0xff8a3d), t);
    } else if (s.weak) {
      c = new THREE.Color(0x8a8a8a); op = .55;
    } else {
      c = new THREE.Color(0x6b5848).lerp(new THREE.Color(0xe0453a), s.act);
    }
    return new THREE.MeshStandardMaterial({ color: c, roughness: .55, transparent: op < 1, opacity: op,
      emissive: c.clone().multiplyScalar(p.colorBy === 'Activity' && !s.weak ? .25 * s.act : .05) });
  }
  pressurePlate(l, w) {
    const k = l.ls;
    let tex = this.footTex[k];
    if (!tex) { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; tex = this.footTex[k] = new THREE.CanvasTexture(cv); }
    const cv = tex.image, cx = cv.getContext('2d');
    cx.clearRect(0, 0, 128, 256);
    const toPx = ([lat, , z]) => [64 + lat * 128 / .11 * 1.0 * -1 * -1, 256 - (z + .07) / .30 * 256];
    // sole outline
    cx.fillStyle = 'rgba(212,184,150,0.10)'; cx.strokeStyle = 'rgba(212,184,150,0.5)'; cx.lineWidth = 2;
    cx.beginPath(); cx.ellipse(...toPx([0, 0, .05]), 34, 116, 0, 0, Math.PI * 2); cx.fill(); cx.stroke();
    for (const key of ['heel', 'big', 'little', 'arch']) {
      if (w[key] < .01) continue;
      const [x, y] = toPx(FOOT_PTS[key]);
      const r = 18 + 70 * w[key];
      const gr = cx.createRadialGradient(x, y, 0, x, y, r);
      const a = clamp(w[key] * 2.2, 0, 1);
      gr.addColorStop(0, `rgba(255,${Math.round(200 - 150 * a)},60,${.95 * a + .05})`);
      gr.addColorStop(1, 'rgba(168,35,35,0)');
      cx.fillStyle = gr; cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); cx.fill();
    }
    tex.needsUpdate = true;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(.11, .30), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    plate.rotation.x = -Math.PI / 2;
    const g = new THREE.Group(); g.add(plate);
    g.position.copy(l.footPos).add(V(0, .002, 0)); g.quaternion.copy(l.footQ);
    plate.position.set(0, 0, .08);
    plate.scale.x = -l.ls;                     // lat > 0 is lateral: mirror for the right foot
    return g;
  }
}

// ---------- readouts ---------------------------------------------------------------------------------
const fmt = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
function bar(label, v, hot) {
  return `<div class="row"><span>${label}</span><b>${Math.round(clamp(v, 0, 1.2) * 100)}%</b></div>
    <div class="bar"><i class="${hot ? 'hot' : ''}" style="width:${clamp(v, 0, 1) * 100}%"></i></div>`;
}
export function renderLowerReadout(el, P, rigA, rigB) {
  const S = rigB.S, ms = rigB.ms;
  const l = S.legs[0];
  const w = S.w;
  const rows = ms.filter(s => s.l.ls === 1).map(s => ({ name: s.m.name, d: (s.len / REST.get(s.m.id + 1) - 1) * 100, act: s.act, weak: s.weak }))
                 .sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 7);
  if (S.stance) return renderStanceReadout(el, P, S, l, w, rows, rigA, rigB);
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${P.exercise} · ${P.compare ? 'right: your settings, left: ' + P.compareTo : P.preset} · left leg</div>
    <h2>Joint angles</h2>
    <div class="row"><span>Knee bend</span><b>${fmt(l.kneeFlex)}°</b></div>
    <div class="row"><span>Hip bend (vs trunk)</span><b>${fmt(l.hipFlex)}°</b></div>
    <div class="row"><span>Ankle dorsiflexion</span><b>${fmt(l.dorsi)}°</b></div>
    <div class="row"><span>Knee vs big-toe line</span><b>${Math.abs(l.overBigToe) < .005 ? 'over it' : fmt(Math.abs(l.overBigToe * 100), 1) + ' cm ' + (l.overBigToe < 0 ? 'inside' : 'outside')}</b></div>
    <div class="row"><span>Femur rotation (thigh turned in / out)</span><b>${l.kneeFlex < 30 ? (l.femurBias > 0 ? 'starts turned out ' + fmt(l.femurBias) + '°' : '–') : fmt(Math.abs(l.femurRot)) + '° ' + (l.femurRot >= 0 ? 'in' : 'out')}</b></div>
    ${P.pelvisTilt ? `<div class="row"><span>Pelvis tilt (set)</span><b>${fmt(Math.abs(P.pelvisTilt))}° ${P.pelvisTilt > 0 ? 'forward' : 'back'}</b></div>` : ''}
    <div class="row"><span>Knee vs ground-force line</span><b>${fmt(Math.abs(l.kneeOffset * 100), 1)} cm ${l.kneeOffset < 0 ? 'inside' : 'outside'}</b></div>
    ${P.exercise === 'Squat' ? `<div class="row"><span>Ideal</span><b>${idealSourceValue()}</b></div>` : ''}
    <h2>Foot pressure</h2>
    <div class="row"><span>Inside heel · big-toe ball · little-toe side · arch</span><b>${[w.heel, w.big, w.little, w.arch].map(v => Math.round(v * 100)).join(' · ')}</b></div>
    <div class="maps">${P.compare ? '<figure><canvas id="mapA" width="64" height="128"></canvas><figcaption>' + P.compareTo.replace(/ \(.*/, '') + '</figcaption></figure>' : ''}<figure><canvas id="mapB" width="64" height="128"></canvas><figcaption>${P.compare ? 'Yours' : 'Left foot'}</figcaption></figure><div class="maplegend">toes ↑<br>inner ← → outer</div></div>
    <h2>Load on the joint (relative)</h2>
    ${bar('Inner-knee stress (knee caving inside)', l.loads.valgus, true)}
    ${l.loads.varus > .02 ? bar('Outer-knee stress (knees shoved out)', l.loads.varus, true) : ''}
    ${bar('Quads holding the knee', l.loads.quad)}
    ${bar('Hip extensors (glutes, hamstrings)', l.loads.hipExt)}
    ${bar('Hip abductors (glute med) holding the pelvis', l.loads.hipAbd)}
    ${bar('Calf / ankle', l.loads.ankle)}
    <h2>Muscles: length vs standing</h2>
    ${rows.map(r => `<div class="row"><span>${r.name}${r.weak ? ' <span class="tag">under-working</span>' : ''}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}%</b></div>`).join('')}
    <div class="legend note">${P.colorBy === 'Activity'
      ? 'Muscle colour = how hard it works:<span style="background:#6b5848"></span>idle<span style="background:#e0453a"></span>working<span style="background:#8a8a8a"></span>under-working'
      : 'Muscle colour = length:<span style="background:#4aa3ff"></span>lengthened<span style="background:#ff8a3d"></span>shortened'}</div>
    <div class="note">The coach's foot: pressure under the big-toe ball and inside heel, the big toe itself relaxed, just enough little-toe side to stop the foot collapsing; at the bottom the foot pronates and the thigh turns in, with the knee over the big toe. Caving is the knee inside that line; shoving the knees out turns the thigh out, rolls the foot onto its outside and blocks the ankle.</div>
    <div class="note">A teaching model: proportions from standard anthropometry, loads from where the ground-force line passes each joint (static). Use it to show cause and effect, not as a measurement.</div>`;
  for (const [id, rig] of [['mapA', rigA], ['mapB', rigB]]) {
    const cv = document.getElementById(id), src = rig.footTex[1];
    if (cv && src) cv.getContext('2d').drawImage(src.image, 0, 0, 64, 128);
  }
}

// Single-leg stance (1.11, the Week 6 row): the hip's story, standing on the left leg.
function renderStanceReadout(el, P, S, l, w, rows, rigA, rigB) {
  const st = S.stance;
  el.innerHTML = `
    <h1>Anatomy Studio</h1>
    <div class="sub">${P.exercise} · ${P.compare ? 'right: your settings, left: ' + P.compareTo : P.preset} · standing on the left leg</div>
    <h2>Pelvis and hip</h2>
    <div class="row"><span>Pelvis, free side</span><b>${st.drop < 0.5 ? 'level' : 'drops ' + fmt(st.drop) + '°'}</b></div>
    <div class="row"><span>Standing hip slid out sideways</span><b>${st.shiftCm < 0.5 ? 'no (hip over the foot)' : fmt(st.shiftCm, 1) + ' cm'}</b></div>
    <div class="row"><span>Trunk leans to the free side</span><b>${st.trunkLean < 0.5 ? 'no' : fmt(st.trunkLean) + '°'}</b></div>
    <div class="row"><span>Standing hip adduction (thigh angled in)</span><b>${fmt(st.hipAdd)}°</b></div>
    <div class="row"><span>Knee bend (standing leg)</span><b>${fmt(l.kneeFlex)}°</b></div>
    <h2>Foot pressure</h2>
    <div class="row"><span>Inside heel · big-toe ball · little-toe side · arch</span><b>${[w.heel, w.big, w.little, w.arch].map(v => Math.round(v * 100)).join(' · ')}</b></div>
    <div class="maps">${P.compare ? '<figure><canvas id="mapA" width="64" height="128"></canvas><figcaption>' + P.compareTo + '</figcaption></figure>' : ''}<figure><canvas id="mapB" width="64" height="128"></canvas><figcaption>${P.compare ? 'Yours' : 'Left foot'}</figcaption></figure><div class="maplegend">toes ↑<br>inner ← → outer</div></div>
    <h2>Load (relative)</h2>
    ${bar('Hip abductors (glute med) holding the pelvis', l.loads.hipAbd)}
    ${bar('Outer hip compression (side of the hip: a sign, not a diagnosis)', l.loads.outerHip, true)}
    ${bar('Calf / ankle', l.loads.ankle)}
    <h2>Muscles: length vs standing</h2>
    ${rows.map(r => `<div class="row"><span>${r.name}${r.weak ? ' <span class="tag">under-working</span>' : ''}</span><b>${r.d > 0 ? '+' : ''}${fmt(r.d)}%</b></div>`).join('')}
    <div class="legend note">${P.colorBy === 'Activity'
      ? 'Muscle colour = how hard it works:<span style="background:#6b5848"></span>idle<span style="background:#e0453a"></span>working<span style="background:#8a8a8a"></span>under-working'
      : 'Muscle colour = length:<span style="background:#4aa3ff"></span>lengthened<span style="background:#ff8a3d"></span>shortened'}</div>
    <div class="note">Cue: stand tall, hip over your foot, other hip level. Feel the side of the standing hip and the inner thigh working together, no gripping.</div>
    <div class="note">The seated abduction machine builds these muscles; standing on one leg is the job they do: keeping the pelvis level over the foot. The knee loads are the squats' and are not read here.</div>
    <div class="note">A teaching model: proportions from standard anthropometry, loads static and relative. Use it to show cause and effect, not as a measurement or a diagnosis.</div>`;
  for (const [id, rig] of [['mapA', rigA], ['mapB', rigB]]) {
    const cv = document.getElementById(id), src = rig.footTex[1];
    if (cv && src) cv.getContext('2d').drawImage(src.image, 0, 0, 64, 128);
  }
}
