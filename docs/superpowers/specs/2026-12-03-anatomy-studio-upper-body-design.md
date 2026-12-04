# Anatomy Studio, Phase 2: upper body

## Intent

Anatomy Studio (Phase 1, `tools/anatomy-studio/`) lets a coach show, in a reel, how a change at one joint shows up
as stress somewhere else in the lower body. Phase 2 does the same for the upper body. It has to get two ideas across
clearly enough for an Instagram or TikTok audience:

1. **Limited shoulder external rotation (ER) puts more stress on the elbow, and on the wrist too.** The arm still has
   to reach the position, so the range the shoulder can't give is taken further down the chain.
2. **Keeping the shoulder blades pinned together** (a common "squeeze your shoulder blades" cue taken too far): which
   muscles are locked on, which are switched off, and the compensations that follow when the arm still has to move.

The user is a strength coach (Iron Gang Fitness) making short educational reels. The studio's output is transparent
frame sequences that the engine turns into cutaways (`reel-engine alpha-clip`), plus screen recordings and screenshots.

## Positions (chosen by the user)

1. **Back squat bar hold.** Bar across the upper back, hands on the bar. Grip width and high bar / low bar change how
   much ER the shoulders need. Story 1 above all; story 2 too, because many lifters pin their shoulder blades to make a
   "shelf". **Decided by the user:** pinning here is a fault, not a neutral cue. It adds elbow and wrist load, and it
   starts a chain down the body: the rib cage flares, the pelvis tips forward (anterior tilt), the centre of mass moves
   forward, and the hips, knees and ankles no longer share the squat well. So the bar hold shows the **whole body
   squatting**, not the arms alone (see "Bar hold uses the whole body" below).
2. **Overhead reach / press.** Arms going from the shoulders to fully overhead (animated like the squat rep). Story 2
   above all, because pinned blades can't rotate upward. Story 1 too: overhead needs ER.
3. **Push-up.** A full rep from the top (arms straight) to the bottom (chest near the floor). Story 2: the blades need
   to come together at the bottom and spread at the top. Elbow flare angle as its own control.

Throwing is out of scope (not gym content).

## Approaches

- **A. One studio with a Lower / Upper switch (chosen).** The same page gets a *Region* control. Upper body has its
  own positions, patterns, sliders and readout. Cameras, side-by-side compare, settings in the link and transparent
  export are shared. The code is split into files so the two regions don't tangle.
- B. A separate upper-body page. Simpler, but two tools with duplicated controls, and export or compare fixes made
  twice.
- C. One full-body figure (feet to hands). Most realistic for the bar hold, but roughly double the work, and the
  push-up would need the whole lower-body model re-posed horizontally. Possible later, once both halves exist.

The user picked A.

## Goals

- The three positions, each animated through its movement (bar hold: through a squat rep, so the arms stay on the bar
  while the trunk leans; overhead: arms down → overhead; push-up: top → bottom), with a depth/phase slider and *Play the
  rep*, like Phase 1.
- Controls that drive the two stories:
  - **Shoulder ER available** (degrees, per side, both sides the same unless the builder adds a split cheaply).
  - **Shoulder blade freedom** (0 = pinned back and down, 1 = free). Pinning limits upward rotation, protraction and
    posterior tilt.
  - **Lat / pec minor stiffness** (overhead: pulls the arm down and forward and tips the blade forward).
  - Position-specific: grip width and high bar / low bar (bar hold); press or reach (overhead, optional); elbow flare
    angle (push-up).
- **Patterns** (one click, then fine-tune), each flagged with the positions it applies to:
  - *Ideal* (enough ER, free blades)
  - *Limited shoulder ER*
  - *Pinned shoulder blades*
  - *Limited ER + pinned blades*
  - *Tight lats* (overhead)
  - *Elbows flared* (push-up)
- **Compensations shown, not just told.** When the arm can't get there the normal way, the model visibly does what a
  real body does:
  - Bar hold, ER short: the elbows drift up and back, the wrists bend back under the bar, and the inner elbow is loaded
    (valgus).
  - Bar hold, blades pinned: more elbow and wrist load on top of the above, and the chain down the body: rib flare,
    anterior pelvic tilt, centre of mass forward, hips/knees/ankles out of sequence through the squat.
  - Overhead, blade upward rotation or ER short, or tight lats: the arms stop in front of the ears, the ribs flare and
    the lower back arches to make up the rest, and the space under the acromion is squeezed (impingement).
  - Push-up, blades pinned (decided by the user): the main fault is at the **top**: no protraction, serratus anterior
    idle, the inner edge of the blade lifting (winging tendency). At the **bottom**, a smaller effect: the blade can't
    tip forward to follow the arm, so the shoulder joint goes further into extension and the front of the shoulder
    takes a bit more load. Elbow flare and depth add to the front-of-shoulder load and the squeeze under the acromion.
- **Readout** like Phase 1, in plain words: joint angles (shoulder elevation, ER needed vs available, blade upward
  rotation and retraction, elbow bend, wrist extension, rib flare / lower-back arch; in the bar hold also pelvic tilt,
  how far the centre of mass sits forward of the mid-foot, and the hip / knee / ankle share of the squat), relative
  loads (inner elbow, wrist, front of shoulder, under the acromion, lower back) and the muscles' length and effort.
- **Muscles** as lines of action, coloured by effort or by length, about 15: upper / middle / lower trapezius,
  rhomboids, serratus anterior, pec minor, pec major, latissimus dorsi, deltoid (front / side / back),
  infraspinatus + teres minor, subscapularis, biceps, triceps, wrist flexor-pronator group.
- **Glows** for joint stress, like Phase 1's knee halos: inner elbow, wrist, front of the shoulder, under the acromion,
  lower back.
- **Everything Phase 1 has** works the same in the upper region: side by side (a pattern on the left, your settings on
  the right), the cameras that make sense for the upper body (front, side, 45°, back, plus close-ups such as elbow and
  shoulder blade from behind), the settings in the link and the transparent export with auto-framing.

## Non-goals

- Throwing and sport-specific motions.
- Real measurements: no video pose import, motion capture, EMG or physics simulation.
- A full-body figure (approach C), a licensed anatomical mesh or skin.
- Hands and fingers in detail (a simple hand that grips is enough).
- Changes to the engine's rendering. (The engine's version, README and changelog are updated as usual.)

## Anti-goals (failure even if it "works")

- Anatomy a coach would call wrong at a glance: shoulder blades floating off the rib cage or sliding through it,
  elbows bending backwards, the humerus rotating impossibly, forearms passing through the bar.
- Numbers presented as measurements. As in Phase 1: standard proportions, static and relative loads, a visible note.
- Breaking Phase 1: links saved from Phase 1 must open exactly as before (no region in the link means Lower), and the
  lower body must look and calculate exactly the same.

## Constraints

- Same tech as Phase 1: a static page with ES modules, Three.js 0.170, lil-gui 0.19.2 and JSZip 3.10.1 from jsDelivr,
  no build step. It needs an HTTP server (the README already says how).
- Same anthropometry source as Phase 1 (1.78 m adult) for consistent proportions if both halves are ever joined.
- Settings stay in the URL hash; new keys only. Keys from the other region are kept, not deleted, so switching back
  and forth keeps each region's set-up.
- The export path doesn't change: transparent PNG zip → `reel-engine alpha-clip` → `"alpha": true` cutaway.
- Work on a branch with a PR, don't merge, ask before anything goes to main. Version 1.9.0 with a changelog entry.

## How the model works (decided)

The studio is a teaching model. The rules below are the decided approach, but the exact numbers are the builder's to
tune until it looks right to a coach's eye, as long as the direction of every effect is as stated.

**Skeleton.** A rib cage (ellipsoid-like shape as in Phase 1, now opaque enough to read), the thoracic and lumbar
spine able to extend (arch) and flex, the clavicle, the scapula gliding on the rib cage surface, the humerus, the radius
and ulna as one forearm segment with pronation shown, and a simple hand.

**Shoulder.** The arm's overall elevation is shared between the shoulder joint and the shoulder blade's upward
rotation, about 2:1 (the usual scapulohumeral rhythm). Pinning the blade caps its upward rotation (and its protraction
and posterior tilt) in proportion to the pinning. The shoulder joint has its own cap on elevation, and an ER range that
comes from the ER slider.

**Required vs available.** Each position and phase defines what the hand and forearm need (the bar's place and the
grip; arms overhead; hands on the floor under the chest). From that, the model works out the shoulder ER and elevation
needed. Whatever the shoulder joint and blade can't give is the deficit.

**Where the deficit goes (the compensation chain).**
- Bar hold, ER deficit: shared out between the elbows rising and moving back (more shoulder extension and abduction),
  the wrists bending back, and the forearm no longer sitting under the bar. Inner-elbow (valgus) load and wrist load
  grow with the deficit.
- Bar hold, pinned blades (decided by the user: a fault). Pinning raises the elbow and wrist load (on its own a little,
  with limited ER clearly more, so *Limited ER + pinned* reads highest on the elbow). It also drives the chain down the
  body, growing with the pinning: the thoracic spine extends and the ribs flare, the pelvis tips forward, the centre of
  mass moves forward of the mid-foot, and the squat's sharing between hips, knees and ankles goes wrong (*my call on
  the shape:* the hips travel back early and the trunk tips forward to keep balance, the knees and ankles contribute
  less, and lower-back load rises). The direction of each effect is fixed; how much is the builder's to tune.
- Overhead, elevation deficit (pinned blade, low ER or tight lats): first the arms stop short in front of the ears;
  once it passes a threshold, the thoracic and lumbar spine extend and the ribs flare to make up the rest. The squeeze
  under the acromion grows with the elevation reached with too little upward rotation and ER.
- Push-up: pinned blades stop protraction at the top (biggest effect: serratus grey, winging tendency shown). At the
  bottom the blade can't tip forward, so the humeral head drifts forward (smaller effect). Front-of-shoulder load grows
  with that drift, the elbow flare and the depth. Wider flare also squeezes under the acromion.

**Bar hold uses the whole body.** The user's answer means the bar hold needs legs and a pelvis that react. The bar hold
reuses Phase 1's lower-body figure and squat (same proportions, same balance and ground-force logic) with the upper
body on top, and adds two new inputs to it that only the upper region sets: pelvic tilt and a forward shift of the
centre of mass. With both at zero, the lower body must squat exactly as Phase 1's *Ideal* does. The Lower region itself
is unchanged. The overhead and push-up positions don't need this (overhead shows trunk and pelvis; push-up shows a
straight or sagging body line, the builder's choice).

**Muscle effort.** Same idea as Phase 1: each muscle's effort comes from what the position asks of it and how far it is
from its comfortable length, and a pinned or weak muscle shows grey when it should be working but isn't (for example
the serratus anterior and lower trapezius with pinned blades overhead; the rhomboids and middle trapezius are red,
working hard, when pinned).

**Loads** are relative (0–100 %+) like Phase 1's bars, calibrated so *Ideal* reads low in every position and each
pattern clearly raises the load it's about.

## Layout and code (decided)

- `index.html` keeps the page, styles and the lil-gui panel. The code moves into modules next to it, along these lines:
  a shared scene module (renderer, cameras, compare layout, link state, readout shell, export and auto-framing), the
  Phase 1 lower-body model, and the new upper-body model. Exact file names are the builder's.
- *Region* (Lower / Upper) is the first control. Switching shows the region's folders and hides the other's, swaps the
  figure and readout, and picks a sensible camera.
- The lower body is moved, not rewritten. A check that Phase 1 still produces the same results (solve output for each
  pattern at a few depths, compared before and after the split) is part of the work.

## Left to the builder

- Exact proportions of the scapula, clavicle and rib cage; joint limits; the deficit-sharing numbers and load
  calibration, within the rules above.
- How the push-up and overhead positions show the rest of the body. The push-up must make the body angle readable.
  (The bar hold's whole body is decided above.)
- The exact camera list for the upper region, and the readout's wording and order (plain words, like Phase 1).
- How to test the solver (in-page self-check, or tests with Node, which is installed) — but there must be automated
  checks that each pattern moves its readings the right way.
- The default set-up when Upper is first opened.
