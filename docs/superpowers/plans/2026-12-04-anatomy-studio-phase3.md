# Anatomy Studio Phase 3 (foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Full-body region with rib-flare and pelvic-tilt controls and its first movement (Week 5's
shoulder-elevated hip extension), fix the lower-body foot model to the coach's teaching, and set up the weekly
scheduled task (with its ledger) that builds later weeks from the Video Idea Tracker.

**Architecture:** A third region, `full/`, implements the region contract in `core/state.js` (as `lower/` and `upper/`
do): a pure model (`full/model.js`, `full/stack.js`, `full/muscles.js`) tested in Node, and a drawing (`full/rig.js`)
that reuses `core/scene.js` primitives and `upper/skeleton.js` bones. The foot fix changes `lower/model.js` presets
and formulas, maps old pattern names in a new `lower.sanitize`, and moves Upper's references to the new Ideal. The
weekly task is a Claude Code scheduled task whose week-picking and ledger logic live in a tested pure module
(`tools/anatomy-studio/weekly/ledger.mjs`), with its prompt in `weekly/TASK.md`.

**Tech Stack:** ES modules, Three.js 0.170, lil-gui 0.19.2, JSZip 3.10.1 (jsDelivr), Node test runner, Python
unittest wrapper; Claude Code scheduled tasks; Google Sheets connector (read-only).

**Spec:** `docs/superpowers/specs/2026-12-04-anatomy-studio-phase3-design.md`

## Global Constraints

- Static page, no build step; three 0.170, lil-gui 0.19.2, JSZip 3.10.1 from jsDelivr, as now.
- Pure modules (model, stack, muscles, ledger) import only `three`, `core/math.js` and sibling pure modules, so Node can load them.
- New URL keys only; unknown keys are kept; every old link opens. Full-region keys are prefixed `f`.
- Old pattern names map: `Ideal (tripod foot)` → `Ideal`, `Foot collapse` → `Knees caving`, `Knees out (overdone)` → `Knees shoved out`.
- Readout, README and labels say "big-toe ball and inside heel", never "tripod".
- The tracker's rows are the authority on cues and what counts as the fault; where a row and this plan disagree, the row wins and the PR says so.
- Version 1.10.0; README (studio and repo) and CHANGELOG updated.
- Branch `feature/anatomy-phase3`; PR targets `feature/anatomy-upper` (PR #4); never merge, never push to main.
- Commits: author `irongangfitness13 <350854632+irongangfitness13@users.noreply.github.com>`, trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- No Anthropic API, no secrets. `~/Documents/reel-studio` is never touched. The tracker is never written to.
- Test commands: `node --import ./tests/anatomy/register.mjs --test tests/anatomy/*.test.mjs` and `python -m unittest discover tests` (from the repo root, dev venv `~/.cache/reel-engine-dev/venv`).

## Review Focus

1. An old Lower link with `Ideal (tripod foot)` whose sliders were tweaked: the sliders are kept, only the name changes (Task 5 test `old link keeps tweaked sliders`).
2. A link with `region: 'Full'` and an unknown `fPosition` or out-of-range `fRib` / `fTilt`: the page still loads, values clamped / reset (Task 1 test `sanitize repairs bad full links`).
3. Calendar rows with a blank or unparseable Film By, a status of `Posted`, or no matching Video Ideas row: never picked, never crash (Task 6 test `pickWeek skips unusable rows`).
4. The ledger file missing or corrupt: the seed still marks Weeks 1–5 handled, so no run rebuilds them (Task 6 test `missing ledger falls back to seed`).
5. Side by side in the Full region: the two figures and their benches don't overlap (Task 3 test `compare gap clears the bench`).

---

### Task 1: Full-body region shell and the rib/pelvis stack

**Files:**
- Create: `tools/anatomy-studio/full/stack.js`, `tools/anatomy-studio/full/model.js` (settings, presets, `solveFull` stub returning the stack for a standing pose), `tools/anatomy-studio/full/region.js`
- Modify: `tools/anatomy-studio/main.js` (REGIONS = [lower, upper, full]; `__studio.solveFull`), `core/state.js` comment (list the third region)
- Test: `tests/anatomy/full.test.mjs`, `tests/anatomy/state.test.mjs`

**Interfaces:**
- Produces: `stackAngles({ fRib, fTilt }) -> { pelvicTilt, lumbarExt, ribFlare }` (degrees; pelvicTilt + = anterior). `fRib` 0 (ribs down) .. 1 (flared); `fTilt` -1 (posterior) .. 1 (anterior). Monotonic: lumbarExt rises with both fRib and fTilt; ribFlare rises with fRib; pelvicTilt follows fTilt (±15° at the ends) plus a smaller share of fRib (a flared rib cage tips the pelvis forward, per the Week 5 row's "a rib cage that flares doesn't allow for a neutral pelvis").
- Produces: `F_POSITIONS = ['Hip extension']`, `F_PRESETS` (name → slider values), `F_PRESET_POSITIONS`, `F_DEFAULTS = { fPosition: 'Hip extension', fPhase: 1, fPreset: 'Ideal', fCompareTo: 'Low back arching', fRib, fTilt, fHipFinish, fSqueeze }`, `solveFull(p) -> FS` (Task 2 fills it), and region `full` with `id: 'Full'`, `presetKey: 'fPreset'`, `compareKey: 'fCompareTo'`, `phaseKey: 'fPhase'`, `sanitize(P)`.

- [ ] **Step 1: Write failing tests** in `full.test.mjs`: `stackAngles` monotonic in each input (sample 0, .5, 1); `stackAngles({fRib:0,fTilt:0})` gives lumbarExt and ribFlare within 3° of 0. In `state.test.mjs`: `loadState('', [lower, upper, full])` still gives `region: 'Lower'` and Lower's defaults unchanged; `sanitize repairs bad full links`: hash `{region:'Full', fPosition:'Nope', fRib: 7, fTilt:-9}` loads with `fPosition: 'Hip extension'`, `fRib` 1, `fTilt` -1.
- [ ] **Step 2: Run** the Node command; expect the new tests to fail (modules missing).
- [ ] **Step 3: Implement** `stack.js`, the settings part of `full/model.js`, and `full/region.js` (GUI folders: Position [position, phase slider, Play the rep, Rep length, Pattern], Trunk stack [Rib flare, Pelvic tilt], Position options [Hip finish, Adductor squeeze], View; cameras Front / Side / 45° / Back / Lower back close-up; defaultCam `Side`). Pattern change applies the preset's sliders as Upper does. Wire into `main.js`. `makeRig` and `renderReadout` may be placeholders that draw nothing until Task 3.
- [ ] **Step 4: Run** all Node tests; expect PASS, including every existing Lower and Upper test.
- [ ] **Step 5: Commit** `Anatomy Studio: Full-body region shell and rib/pelvis stack`.

### Task 2: Week 5 movement model: shoulder-elevated hip extension

**Files:**
- Modify: `tools/anatomy-studio/full/model.js` (`solveFull` for 'Hip extension')
- Create: `tools/anatomy-studio/full/muscles.js`
- Test: `tests/anatomy/full.test.mjs`

**Interfaces:**
- Consumes: `stackAngles` (Task 1); `L1`, `L2`, `HIP_HALF` from `lower/model.js`; `HEIGHT` and helpers from `core/math.js`.
- Produces: `solveFull(p) -> FS = { position, phase, bench: { height: 0.40, edge }, pelvis: { pos, q, tilt }, hips: [{ side, hip, knee, ankle, hipExt, kneeFlex, femurER }], trunk: { lumbarBase, t12, dir }, rib: { base, q, flare }, angles: { hipExt, lumbarExt, pelvicTilt, ribFlare, kneeFlex, femurER }, loads: { lowBack, frontHip, highGlute }, }` (left side first, as Upper). `fullMuscleState(FS, p) -> { [name]: { act: 0..1.2, len: ratio to rest } }` for: glute max, hamstrings, adductors, erector spinae, rectus abdominis, obliques, psoas, rectus femoris.
- Patterns (F_PRESETS), per the Week 5 row (drill: shoulder-elevated hip extension, object between the thighs; cue "exhale, ribs down, push your feet through the floor"):
  - `Ideal`: fRib 0, fTilt 0 (slightly posterior allowed, ≤ -0.2), fHipFinish 1, fSqueeze 1.
  - `Low back arching`: fRib 0.9, fTilt 0.8, fHipFinish 0.4, fSqueeze 1.
  - `No adductor squeeze`: fRib 0.2, fTilt 0.2, fHipFinish 0.8, fSqueeze 0 (femur rotates out; the row: "the adductor squeeze removes the external rotation bias").

- [ ] **Step 1: Write failing tests**: at fPhase 1 (top), `Ideal` hipExt ≥ -3° and lumbarExt ≤ 8°; `Low back arching` hipExt ≤ -12°, lumbarExt ≥ 18°, pelvicTilt ≥ 8°; arching `loads.lowBack` > Ideal's by ≥ 0.3 and Ideal's ≤ 0.35; `No adductor squeeze` femurER ≥ Ideal's + 10°; feet stay on the floor (ankle y within 1 cm of ANKLE height at every phase 0, .5, 1) and the upper back stays on the bench edge (t12 to edge ≤ 3 cm); femur and shin lengths equal L1 and L2 within 1 mm; muscle checks: glute max act higher in Ideal than arching at the top, erector spinae act higher in arching, rectus abdominis act higher in Ideal.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** `solveFull`: feet fixed on the floor, the upper back pivots on the bench edge; phase 0 = hips low (hipExt ≈ -60°), phase 1 = top. The total trunk-to-thigh extension the top asks for is shared: `fHipFinish` of it at the hip, the rest made up in the lumbar spine (plus `stackAngles`' lumbarExt); knees placed by two-bone IK from hip to ankle. `fSqueeze` sets femurER (0 → +15° out). Loads relative 0..1.2 like Upper (`loadLevel`).
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `Anatomy Studio: hip extension model (Week 5)`.

### Task 3: Full-body drawing, readout and compare

**Files:**
- Create: `tools/anatomy-studio/full/rig.js` (`FullRig`, `renderFullReadout`, `glowSpots`)
- Modify: `tools/anatomy-studio/full/region.js` (makeRig, renderReadout, compareGap, labelY, exportName)
- Test: `tests/anatomy/full-region.test.mjs` (uses the existing `scene-stub` like `upper-region.test.mjs`)

**Interfaces:**
- Consumes: `solveFull`, `fullMuscleState` (Task 2); `MAT`, `capsule`, `sphere` from `core/scene.js`; `thorax`, `scapula`, `clavicle`, `arm` from `upper/skeleton.js`; `muscleColour` from `upper/rig.js`.
- Produces: `FullRig { root, update(p) }`; `renderFullReadout(el, P, rigA, rigB)`; `full.compareGap(P)`; `exportName(P, W, H) = anatomy_<position>_<preset>_<W>x<H>.zip` (slugged as Upper).

- [ ] **Step 1: Write failing tests**: `FullRig.update` on each preset and phase 0/.5/1 leaves no NaN in any mesh position; `compare gap clears the bench`: with `compareGap(P)`, the two benches' x-extents don't overlap and leave ≥ 5 cm between the figures' nearest points; `exportName` for Low back arching at 1080x1920 is `anatomy_hip-extension_low-back-arching_1080x1920.zip`; the readout rows include hip extension, lower-back arch, pelvic tilt, rib flare, and loads for lower back, front of hip, high glute.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** the drawing: pelvis, both legs, lumbar segment, rib cage, shoulder girdle and arms resting along the bench, head, a plain bench (box) and a small ball between the knees when fSqueeze > 0.5; muscles as lines of action coloured by `colorBy`; glows on lower back, front of hip, high glute (threshold so Ideal shows none at the top).
- [ ] **Step 4: Run** the Node tests; then open the studio (preview `anatomy-studio`), Region Full, and check by screenshot from Side and 45° at the top for Ideal and Low back arching, side by side: hips finish level in Ideal, visible arch and rib flare in the fault, glow only on the fault.
- [ ] **Step 5: Commit** `Anatomy Studio: Full-body drawing, readout and compare`.

### Task 4: Week 5 check against the tracker row

**Files:**
- Modify: as needed in `full/` (numbers only)
- Test: none new

- [ ] **Step 1:** Read the Video Ideas row "Full Hip Extension vs Low Back Arching" (sheet `16zj2vmBzO0BVDvtid2Plc2kg1D1zgDTTFeoxS8Cii1g`, tab `Video Ideas`) and its Client Questions notes if referenced. List every cue and fault it names.
- [ ] **Step 2:** Compare with what the Side camera shows for each pattern; adjust numbers where the picture disagrees with the row (directions in Task 2 tests must still hold).
- [ ] **Step 3:** Export one rep side by side (Ideal left, Low back arching right) at 1080x1920 through `__studio.exportFrames({noZip:true})` and `reel-engine alpha-clip`, save to `~/Desktop/week5_hip-extension.mov`.
- [ ] **Step 4: Commit** any number changes `Anatomy Studio: Week 5 tuned to the tracker row`.

### Task 5: Lower-body foot model fix

**Files:**
- Modify: `tools/anatomy-studio/lower/model.js` (PRESETS, `pressureWeights`, knee placement, readings), `lower/region.js` (pattern list, `sanitize`, readout and GUI wording), `lower/rig.js` (labels: "big-toe line"), `upper/model.js:314,424`, `upper/muscles.js:176` (use `LOWER_PRESETS['Ideal']`)
- Modify: `tests/anatomy/make-lower-fixture.mjs` (add a `--current` mode that imports `lower/model.js`), `tests/anatomy/lower.test.mjs`, `tests/anatomy/upper.test.mjs` (`lowerIdeal`)
- Create: `tests/anatomy/fixtures/lower-solve-1.10.json`

**Interfaces:**
- Produces: `PRESETS` keys in this order: `Ideal`, `Knees caving`, `Knees shoved out`, `Weight on the toes`, `Weak glute medius`; `LEGACY_PRESETS = { 'Ideal (tripod foot)': {...1.9 values}, 'Foot collapse': {...}, 'Knees out (overdone)': {...} }` and `PRESET_ALIASES` (old → new); `lower.sanitize(P)`.
- Model direction (per spec; numbers are the builder's): `Ideal` pressure mostly big-toe ball + heel (little ≤ 0.12), controlled pronation (about 0.3) with femoral internal rotation, knee over the big-toe line (0 cm ± 1 at depth .65). The `knee` slider becomes "Knee vs big-toe line" (-1 inside … +1 outside). `Knees caving`: knee ≥ 3 cm inside the line, inside-heel pressure down, inner-knee load up. `Knees shoved out`: knee ≥ 3 cm outside, femur externally rotated, little-toe pressure up, pronation ~0 (rigid high arch), ankle dorsiflexion at depth .65 at least 5° less than Ideal.

- [ ] **Step 1: Write failing tests** in `lower.test.mjs`: each direction above at depth .65; `Ideal` pressure weights big + heel ≥ 0.8; `old link keeps tweaked sliders`: hash with `preset: 'Ideal (tripod foot)'` and the 1.9 Ideal values loads as `preset: 'Ideal'` with the new Ideal values, while the same hash with `heel: 0.5` keeps `heel: 0.5` and the other stored sliders; `Foot collapse` → `Knees caving`, `Knees out (overdone)` → `Knees shoved out`, also for `compareTo`. Replace the deepEqual against `lower-solve.json` with a deepEqual against `lower-solve-1.10.json` (generated in Step 3) and a test that reports, for each 1.9 preset, which readings moved (this list goes into the CHANGELOG).
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** the model change and `sanitize` (the mapping must run before `loadState`'s preset fallback replaces an unknown name: call the alias map from `loadState` via an optional `region.aliases` member, documented in the `core/state.js` contract comment). Regenerate the fixture with `--current`. Update Upper's references; re-run Upper tests and note any bar-hold readings that moved.
- [ ] **Step 4: Run** all Node tests and `python -m unittest discover tests`; expect PASS. Screenshot Lower at depth .65 from `Feet (front, low)` for Ideal, Knees caving and Knees shoved out.
- [ ] **Step 5: Commit** `Anatomy Studio: foot model to big-toe ball and inside heel; caving and shoved-out patterns`.

### Task 6: Weekly picker and ledger

**Files:**
- Create: `tools/anatomy-studio/weekly/ledger.mjs`, `tools/anatomy-studio/weekly/TASK.md`
- Test: `tests/anatomy/weekly.test.mjs`

**Interfaces:**
- Produces: `LEDGER_PATH = ~/.local/share/reel-engine/anatomy-weekly.json`; `SEED = { 1: before-phase-3, 2: …, 3: …, 4: …, 5: { status: 'built', note: 'foundation' } }`; `readLedger(path) -> { [week]: { status, branch?, pr?, date, note } }` (missing or unparsable file → `SEED`; a valid file is merged over `SEED`); `writeLedger(path, ledger)`; `pickWeek(calendarRows, today, ledger) -> { week, row } | null` where `calendarRows` are the Publishing Calendar values (header row first: Week, Week Of, Series, Idea, …, Film By, …, Week Status) and `today` a `YYYY-MM-DD` string. Picks the lowest week not in the ledger whose Film By (first date in the cell, `MM/DD/YYYY`) is ≤ 24 days after today, skipping rows whose Week Status starts with `Posted`.
- `TASK.md` is the scheduled task's prompt: the five steps in the spec's "The weekly task", the Global Constraints above, the rule "the row wins", the branch rule (from the newest open-or-merged studio branch; PR targets it), "stop and record `waiting for the foundation`" when `full/` is not on that branch, and a final `osascript -e 'display notification …'` with the outcome.

- [ ] **Step 1: Write failing tests**: with today `2026-12-07` and the seed, `pickWeek` on the real calendar values (copy weeks 1–17 into a fixture `fixtures/calendar-2026-12.json`) returns week 6; with week 6 in the ledger it returns 7; `pickWeek skips unusable rows` (blank Film By, `Film By: TBD`, status `Posted`) returns the next usable one or null; a week whose Film By is already past but not in the ledger is picked (missed week); `missing ledger falls back to seed` (nonexistent path and a file containing `{oops`) → weeks 1–5 handled.
- [ ] **Step 2: Run**; expect FAIL.
- [ ] **Step 3: Implement** `ledger.mjs` and write `TASK.md`.
- [ ] **Step 4: Run**; expect PASS.
- [ ] **Step 5: Commit** `Anatomy Studio: weekly picker, ledger and task prompt`.

### Task 7: Docs, version, PR, and the scheduled task (controller)

**Files:**
- Modify: `pyproject.toml` (1.10.0), `CHANGELOG.md`, `tools/anatomy-studio/README.md` (Full region, Week 5, new Lower patterns and wording, Weekly builds section), repo `README.md` (one line on the Full region if the studio is listed there)

- [ ] **Step 1:** Version and docs. CHANGELOG 1.10.0 lists: Full region and hip extension; the foot model change with every pattern and Upper reading that moved (from Task 5's report); link compatibility; the weekly task. All tests pass.
- [ ] **Step 2: Commit** `Anatomy Studio 1.10.0: docs`; push the branch; open the PR against `feature/anatomy-upper` (body ends with the Claude Code line); bind it with the PR tools.
- [ ] **Step 3:** Seed the ledger with `writeLedger(LEDGER_PATH, SEED)` (Week 5's entry gets the PR link).
- [ ] **Step 4:** Create the scheduled task (local Claude Code scheduled task in `~/Documents/reel-studio-engine`, weekly, Mondays 06:00 local, prompt = `weekly/TASK.md`), then do one dry run by hand: run `pickWeek` with today's calendar and confirm it would pick Week 6.
