# Anatomy Studio

A 3D teaching model for reels with three regions: Lower, Upper and Full. Change how the foot loads the ground, how the hip
controls the knee and keeps the pelvis level on one leg, how the shoulder blades and shoulder joint share a movement, or how the rib cage and pelvis stack
in a hip extension, and watch what the bones, joints and muscles do, then export the shot as transparent frames for a cutaway.

It is a single HTML page (Three.js). Nothing to install; it needs an internet connection the first time to load
Three.js, lil-gui and JSZip from jsDelivr.

The [Body Engineer](../body-engineer/README.md) page uses this Studio's Goblet figure (fitted to a client, camera-matched to their video).

## Open it

Serve the folder and open it in Chrome or Safari:

```bash
python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio
```

then go to <http://127.0.0.1:8791>. (Opening `index.html` straight from Finder does not work: browsers block
modules on `file://`.)

## Region

The **Region** dropdown is the first control: **Lower** (squat, foot, hip and knee), **Upper** (shoulder blades,
shoulder joint, elbow and wrist) or **Full** (the whole body together: legs, pelvis, spine, rib cage and arms). Each
region keeps its own settings when you switch; the camera goes to the region's default view. The region is kept in
the link. A link made before the Upper region existed has no region in it and opens Lower.

## Lower body

- **Movement:** squat or single-leg squat, any depth; *Play the rep* animates it. *Single-leg stance* is the third
  (see below).
- **The foot model:** the weight sits under the **big-toe ball and inside heel**, with just enough little-toe side to
  stop the foot collapsing. At the bottom the foot pronates a little (controlled) and the thigh turns in, and the
  knee tracks over the big-toe line. That is the ideal. The knee going inside the big-toe line is *Knees caving*;
  the knee driven past it the other way is *Knees shoved out*.
- **Foot:** pressure under the inside heel, big-toe ball and little-toe side, arch lowering (pronation), stance width
  and toe-out. The pressure shows as a heat map under each foot and as a flat map in the panel (toes up, inner edge
  left).
- **Hip and knee:** **Knee cave (pelvis driven)** (0 to 1), the **Knee vs big-toe line (in ↔ out)** slider (inside,
  over it, outside), glute-medius weakness (the pelvis drops on a single leg), extra trunk lean, **Pelvis tilt (°
  forward)** (-10 to 20) and **Thigh starts turned out (°)** (0 to 25). The panel reads the knee against the big-toe
  line and the **Femur rotation** (thigh turned in or out, measured against the foot; with the knee nearly straight it
  shows a dash, or "starts turned out N°" when a turn-out is set).
  - **Knee cave** is one amount for how far along the coach's chain the rep goes. Moving it writes six sliders at once
    (Knee vs big-toe line, Foot pronation, Glute med weakness and the three pressure sliders) from a four row table in
    `lower/model.js` (`CAVE_ROWS`, at 0, 0.3, 0.7 and 1): exact at a row, a straight line between rows. The coach tunes
    the table. A saved link keeps the sliders it carries; it does not re-apply the table over them.
  - **Pelvis tilt** tips the pelvis forward (back when negative) on top of the rep's own tilt. The panel shows it as
    "Pelvis tilt (set)", in degrees, forward or back.
  - **Thigh starts turned out** turns the standing thigh about its own long axis, so the kneecap and the muscle
    attachments turn out. The knee does not move, and the free leg in a single-leg movement is not touched. The Femur
    rotation read keeps its sign (+ turned in) and is not changed by it.
  - Both drivers at 0 and the cave at 0 give the figure as it was before, to the digit.
- **Ground force:** the arrow from the centre of pressure, its line through the knee, and whether the knee sits inside
  or outside it. The big-toe line and a knee marker show where the knee should track.
- **Joint load glow:** red halo on the inner knee (knee caving inside) or outer knee (knees shoved out).
- **Muscles** colour by how hard they work (idle / working / grey when weak and under-working) or by length against
  standing (blue lengthened, orange shortened). The panel lists the biggest length changes and the relative load on the
  knee, hip extensors, hip abductors and ankle.
- **Patterns:** *Ideal*, *Knees caving*, *Knees shoved out*, *Weight on the toes*, *Weak glute medius*. Pick one,
  then fine-tune the sliders. *Knees caving* is driven from the pelvis: pelvis tilt 12, thigh starts turned out 15 and
  cave 0.7, with the cave table's 0.7 row on the foot and knee sliders (pronation 0.35, glute med 0.5, knee -0.4, heel
  0.28, big toe ball 0.40, little toe side 0.32). It used to be pronation 0.8, knee -0.3, glute med 0.2, heel 0.25,
  big 0.50, little 0.10. *Knees shoved out* also blocks the ankle and leans the trunk forward, which is how it shows up in
  the knee-to-wall difference. Every other pattern keeps its figure, with the three new sliders at 0.
- **Old links:** a link made with an old name (the old *Ideal* name, *Foot collapse*, *Knees out (overdone)*) still
  opens. If its sliders were the old pattern's own, you get the new pattern's values; if they were tweaked, they are
  kept and only the name changes. A kept Knee value now means the big-toe line, not the 2nd-toe line, so the knee sits
  about 2-5 cm further in, because the line it is measured from moved from the 2nd toe to the big toe. Re-pick the
  pattern or nudge Knee if a saved link looks off. Slider values in a link that are out of range are pulled back into range.
  A link saved on *Knees caving* before 1.13 keeps its stored foot first sliders with cave 0 under the Knees caving
  name, because stored sliders win over the cave table on load.
- **Side by side:** a comparison figure on the left (any pattern) and your settings on the right, same depth, same
  rep timing. Labels follow the figures.
- **Cameras:** front, side, 45°, back, feet (front, low), knee close-up, foot pressure (above), plus mouse orbit / zoom.
- **Cutaway (left leg only)** hides the right leg to see the inner thigh; **Body outline** adds a faint skin.

### Single-leg stance

Pick **Movement: Single-leg stance**. You stand tall on the left leg with a soft knee; **Lift the other leg** (the
Depth slider) takes the free foot from just off the floor to knee up, and *Play the rep* lifts and lowers it.

- **Patterns** (the stance offers its own three; the squats keep theirs): *Ideal* (pelvis level, hip over the foot,
  trunk upright: "stand tall, hip over your foot, other hip level"), *Hip shifts out* (the pelvis slides out over the
  standing foot and the trunk leans the other way to stay balanced; the weight rolls to the outside of the foot) and
  *Other hip drops* (the pelvis drops on the free side).
- **Sliders** shown for the stance only: *Standing hip shifts out* and *Other hip drops*.
- **What it shows:** the pelvis drop, how far the hip slid out, the trunk lean, the standing hip's adduction (the
  thigh angled in under the pelvis), the hip abductors' demand, and **Outer hip compression** (red on the side of the
  hip: a sign to look at, not a diagnosis). Muscles: in Ideal glute med and the adductors work together; in both
  faults glute med eases off (grey, under-working) and TFL / IT band takes over. The inner and outer knee loads are the
  squats' and are not read here.
- **Pelvis guide:** with *Big-toe line + knee marker* on, a gold line through both hip joints and a dashed level line:
  a dropping pelvis opens a gap between them.
- **Camera:** *Pelvis (back)*, behind at pelvis height.

**Week 6 shot** (Seated Hip Abduction Machine vs Single Leg Hip Control): *Pelvis (back)* camera, side by side, *Ideal*
on your side and *Hip shifts out* or *Other hip drops* as the Left figure. The machine itself is filmed live, not
modelled.

The Upper bar hold squats on the same legs, so it uses the same foot model. Push-up and overhead reach are unchanged
apart from their standing legs.

## Stories

`stories/goblet-squat.js` holds the Knees caving chain as data for the phone page (Part 2 draws it; nothing in this
file draws). It is five steps in the coach's words: pelvis tipped forward, no inward turn left, the knee caves to make
room, the foot stays on its outside edge, the bill. Each step names a figure state (preset, depth, cave), a line of
plain words, the parts to light up and the readings to show. The other patterns have no story yet. `figureFor(step)`
gives the full pattern values for a step.

The lower rig takes one render only key, `highlight`, an array of the story's part names; a part in it is lit, the rest
dims. It is never stored or put in a link.

## Upper body

Pick **Region: Upper**. Pick a **Position**, a **Pattern**, then fine-tune the sliders.

- **Positions:**
  - *Bar hold* is a back squat with the bar on the back, so the whole body squats under it. Extra controls: grip
    (hand from the middle, .36 to .60 m) and *High bar* or *Low bar*.
  - *Overhead* is the arms going from down to overhead.
  - *Push-up* goes from the top to the bottom. Extra control: elbow flare (15 to 80°).
  - *Goblet* is a squat holding a load at the chest in both hands (a sphere in front of the breastbone), so the
    whole body squats it. Extra controls: *Load (× body weight)* (0 to 0.6) and *Depth reached* (0 to 1). The Lower
    region's squat patterns (*Lower pattern*) and its *Foot* and *Hip & knee* folders apply, so Knees caving and the
    others show on the goblet squat too. The panel gives trunk lean, hip, knee and ankle bend, and each knee against
    the big-toe line.
- **Shoulder sliders:** *Shoulder joint ER available* (external rotation in the joint itself), *Shoulder blade
  freedom*, and *Lat / pec minor stiffness*.
- **Patterns:** each position offers the ones that tell its story. If you change position and your pattern isn't
  offered there, it becomes *Ideal* (*Limited ER + pinned blades* becomes *Pinned shoulder blades*).
  - Bar hold: *Ideal*, *Limited shoulder ER*, *Pinned shoulder blades*, *Limited ER + pinned blades*.
  - Overhead: the same four plus *Tight lats*.
  - Push-up: *Ideal*, *Pinned shoulder blades*, *Elbows flared* (the push-up asks little ER, so there are no
    limited-ER patterns).
- **What it shows:** where the shoulder blades, shoulder joint, elbow and wrist take the movement, the range each one
  still has, joint load glow (inner elbow, wrist, front of the shoulder, under the acromion, lower back), and the
  muscles coloured by effort or length. The panel lists the numbers.
- **The bar-hold chain:** with the blades pinned back, the ribs flare and the pelvis tips forward. That moves the
  centre of mass forward of mid-foot, so the hips, knees and ankles share the squat differently, and the lower back
  takes more load. With limited shoulder ER the elbows and wrists take the range instead (inner elbow, wrist loads).
- **Side by side** works in every position: a comparison figure on the left (any pattern the position offers) and your
  settings on the right.
- **Cameras for Upper:** front, side, 45°, back, shoulder blades (behind) and elbow close-up, plus mouse orbit / zoom.
  The whole-figure views back off until the whole movement fits.

## Full body

Pick **Region: Full**. It is for movements that need the legs, pelvis, spine, rib cage and arms together. The first
position is **Hip extension**: shoulder-elevated hip extension on a bench, with your feet on the floor, your upper
back on the bench edge and an object squeezed between your thighs.

- **Controls:** *Hip extension: start → finish* (and *Play the rep*), **Rib flare**, **Pelvic tilt: posterior ↔
  anterior**, **Hip finish** and **Adductor squeeze**. The lower-back arch follows the rib flare and the pelvic tilt,
  and is drawn as a curve, so an arched low back reads as a curve at a glance.
- **Patterns:** *Ideal* (ribs down, hips finish the extension, thighs squeezing the object), *Low back arching* (ribs
  flare, pelvis tips forward, the low back arches, the hips stop short) and *No adductor squeeze*.
- **What it shows:** load on the lower back, the front of the hip and the high glute (a sign to look at, not a
  diagnosis), and the muscles glute max, hamstrings, adductors, hip flexors (psoas and rectus femoris), erector
  spinae, rectus abdominis and obliques, coloured by effort or length. The panel lists the numbers.
- **Cameras for Full:** front, side, *Side, above* (the default), 45°, back and lower back close-up.
- **Side by side:** a label sits at each figure's feet and a caption says which is which for the camera in use:
  *nearer* and *behind* from the side views, *left* and *right* from the front or back. The caption follows the
  Camera dropdown, not a camera you have orbited by hand.

**Week 5 shot** (Full Hip Extension vs Low Back Arching): two side views stacked, *Ideal* on top and *Low back
arching* below, each exported on its own and put together afterwards. Turn the muscles off; the arch reads best with
just the bones and the load glow.

The settings live in the page address (the part after `#`), so a bookmark or *Copy link to this setup* brings a set-up back.

**Accuracy:** proportions come from standard anthropometry (1.78 m adult), joint positions from inverse kinematics,
the force line from a static balance (centre of mass over centre of pressure), and loads from where that line passes
each joint. In the full body the lower-back arch follows from the rib flare and the pelvic tilt by a simple rule. In the upper body the shoulder is shared between the shoulder blade, the shoulder joint, the elbow and the
wrist by simple rules, and the loads follow from how far each one is pushed. It shows cause and effect for teaching; it is not a measurement of any person. A held load is a second mass in the balance; the body shifts back over the foot by the load's share of the total.

## Export a cutaway

1. Set up the shot (camera, pattern, side by side or not). The floor is left out of the export.
2. *Export (transparent frames)* folder: choose the **Size** (1080x1920 full reel, 536x1920 for one split-screen pane, square or
   landscape) and the **Clip** (*One rep* lasts the rep length; *Hold this pose* is 2 s).
   *Fit figure to frame* (on by default) keeps your camera angle but zooms so the whole movement fits.
3. *Render frames (.zip)*: transparent PNGs at 30 fps, saved to your Downloads folder.
4. Make a clip the engine can lay over a reel:

```bash
reel-engine alpha-clip ~/Downloads/anatomy_squat_foot-collapse_1080x1920.zip -o anatomy/collapse.mov --loop 2
```

`.mov` is ProRes 4444 (best for editing apps too); `.webm` is VP9 with alpha (much smaller). `--loop N` repeats a
one-rep export.

5. Use it as a cutaway with `"alpha": true`:

```json
{"source": "talking-head.mov",
 "cutaways": [{"source": "anatomy/collapse.mov", "at": 8.0, "duration": 4.0, "alpha": true},
              {"source": "anatomy/collapse.mov", "at": 14.0, "duration": 3.0, "alpha": true,
               "mode": "pip", "pip": {"corner": "top-right", "width": 0.45}}]}
```

## Weekly builds

`weekly/` holds a small picker (`ledger.mjs`) and the prompt (`TASK.md`) for a scheduled task on the coach's Mac that
runs Mondays at 06:00. Each run:

1. Reads the Publishing Calendar in the Video Idea Tracker (read only) and picks the lowest week not yet handled
   whose Film By date is within 24 days.
2. Reads that week's Video Ideas row and works out the shot: the movement, the ideal and the fault patterns, the
   camera, what glows and which muscles change. The row wins over the studio when they disagree.
3. Builds it on a new branch (in a separate worktree, so your checkout is never touched), adds tests, updates the
   README and CHANGELOG, bumps the minor version and opens **one pull request** for you to review. If a row needs no
   anatomy, it records that and stops.
4. Records the week in the ledger, then sends a macOS notification with the result: the pull request link, "no
   anatomy needed", "nothing due", "waiting for the foundation", or what went wrong.

The ledger is `~/.local/share/reel-engine/anatomy-weekly.json` (week, status, branch, pull request, date, note). A
week in it counts as handled, even if you closed the pull request. It is kept outside the repo, so a "no anatomy
needed" week records itself without a commit. The task never writes to the tracker and never merges or pushes to
`main`; every change is a pull request. It builds the shot in the studio only: clips are made on request.

## Scripting

The page exposes `window.__studio` for automation: `P` (the settings), `solve(P)` (the lower-body numbers behind the
readout), `solveUpper(P)` (the upper-body numbers), `solveFull(P)` (the full-body numbers), `setRegion('Lower' | 'Upper' | 'Full')`, `update()` and
`exportFrames({frames, size, mode, fit, noZip})`.

## Model tests

The models are tested in Node. Install Three.js once, then run:

```bash
npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0
node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs
```

`python -m unittest discover tests` runs the same tests; it skips them when `node` or the Three.js module is not found
(set `ANATOMY_THREE` to a different `three.module.js` path if needed).
