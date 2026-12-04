# Anatomy Studio

A 3D teaching model for reels with two regions, Lower and Upper. Change how the foot loads the ground, how the hip
controls the knee, or how the shoulder blades and shoulder joint share a movement, and watch what
the bones, joints and muscles do, then export the shot as transparent frames for a cutaway.

It is a single HTML page (Three.js). Nothing to install; it needs an internet connection the first time to load
Three.js, lil-gui and JSZip from jsDelivr.

## Open it

Serve the folder and open it in Chrome or Safari:

```bash
python3 -m http.server 8791 --bind 127.0.0.1 --directory tools/anatomy-studio
```

then go to <http://127.0.0.1:8791>. (Opening `index.html` straight from Finder does not work: browsers block
modules on `file://`.)

## Region

The **Region** dropdown is the first control: **Lower** (squat, foot, hip and knee) or **Upper** (shoulder blades,
shoulder joint, elbow and wrist). Each region keeps its own settings when you switch; the camera goes to the
region's default view. The region is kept in the link. A link made before the Upper region existed has no region in
it and opens Lower exactly as before.

## Lower body

- **Movement:** squat or single-leg squat, any depth; *Play the rep* animates it.
- **Foot:** pressure under the heel, big-toe ball and little-toe ball (the tripod), arch collapse, stance width and
  toe-out. The pressure shows as a heat map under each foot and as a flat map in the panel (toes up, inner edge left).
- **Hip and knee:** knee caving in or pushed out, glute-medius weakness (the pelvis drops on a single leg), extra
  trunk lean.
- **Ground force:** the arrow from the centre of pressure, its line through the knee, and whether the knee sits inside
  or outside it. The 2nd-toe line shows where the knee "should" track.
- **Joint load glow:** red halo on the inner knee (valgus stress) or outer knee (varus stress).
- **Muscles** colour by how hard they work (idle / working / grey when weak and under-working) or by length against
  standing (blue lengthened, orange shortened). The panel lists the biggest length changes and the relative load on the
  knee, hip extensors, hip abductors and ankle.
- **Patterns:** *Ideal (tripod foot)*, *Foot collapse*, *Weak glute medius*, *Knees out (overdone)*, *Weight on the
  toes*. Pick one, then fine-tune the sliders.
- **Side by side:** a comparison figure on the left (any pattern) and your settings on the right, same depth, same
  rep timing. Labels follow the figures.
- **Cameras:** front, side, 45°, back, feet (front, low), knee close-up, foot pressure (above), plus mouse orbit / zoom.
- **Cutaway (left leg only)** hides the right leg to see the inner thigh; **Body outline** adds a faint skin.

The lower-body results are the same as before the Upper region was added.

## Upper body

Pick **Region: Upper**. Pick a **Position**, a **Pattern**, then fine-tune the sliders.

- **Positions:**
  - *Bar hold* is a back squat with the bar on the back, so the whole body squats under it. Extra controls: grip
    (hand from the middle, .36 to .60 m) and *High bar* or *Low bar*.
  - *Overhead* is the arms going from down to overhead.
  - *Push-up* goes from the top to the bottom. Extra control: elbow flare (15 to 80°).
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

The settings live in the page address (the part after `#`), so a bookmark or *Copy link to this setup* brings a set-up back.

**Accuracy:** proportions come from standard anthropometry (1.78 m adult), joint positions from inverse kinematics,
the force line from a static balance (centre of mass over centre of pressure), and loads from where that line passes
each joint. In the upper body the shoulder is shared between the shoulder blade, the shoulder joint, the elbow and the
wrist by simple rules, and the loads follow from how far each one is pushed. It shows cause and effect for teaching; it is not a measurement of any person.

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

## Scripting

The page exposes `window.__studio` for automation: `P` (the settings), `solve(P)` (the lower-body numbers behind the
readout), `solveUpper(P)` (the upper-body numbers), `setRegion('Lower' | 'Upper')`, `update()` and
`exportFrames({frames, size, mode, fit, noZip})`.

## Model tests

The models are tested in Node. Install Three.js once, then run:

```bash
npm install --prefix ~/.cache/reel-engine-dev/node three@0.170.0
node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs
```

`python -m unittest discover tests` runs the same tests; it skips them when `node` or the Three.js module is not found
(set `ANATOMY_THREE` to a different `three.module.js` path if needed).
