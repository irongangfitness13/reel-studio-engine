# Body Engineer lesson, round 2: Josh's answers on the first real lessons

Date: 2026-12-11. Follows `2026-12-10-body-engineer-teaching-video-design.md` (binding where this is silent).
Lands on `feature/body-engineer-lesson` (PR #9). Josh decided the four items below on 2026-12-11 and approved this design the same day; the "how" is mine.

## 1. A rib flare-back read and pattern (side view)

Intent: on Josh's own set the ribs flare *back* 9–12° at the bottom relative to standing. The card has no pattern
for it, so the side lesson headlines a centre-of-mass drift it cannot freeze on.

- `rib_tilt` stays one signed read (relative to standing, positive = forward). Its per-rep record keeps both
  extremes with their times: `worst` (most forward, as today) and `worst_back` / `worst_back_t` (most backward,
  signed minimum of the same smoothed series, same edge exclusion).
- New pattern **"Rib cage flares back"** (name is draft until the cue rewrite), driver `ribs`, evidence
  `["rib_tilt"]`, rule `_rib_flares` = scaled(−worst_back, start, full). It joins PATTERNS, DRIVER, EVIDENCE, RULES,
  CUES (headline, cost, two fixes, one freeze line for `rib_tilt` with a `{value}` slot, direction in the words).
- Direction is per pattern, as the knee line already is: `PATTERN_SIGN = {("Rib cage flares back", "rib_tilt"): −1}`
  generalises `KNEE_SIGN`; `_fault_way`, `pick_freezes` and `worst_rep` consult it, and under the flare-back headline
  they read `worst_back` instead of `worst`. "Rib cage tips forward" is unchanged.
- Thresholds: **start 6°, full 15°** (Josh, 2026-12-11; on his set the 9–12° flare scores about 0.7 and headlines
  the side lesson).
- Fixtures regenerated; the fixture headline test asserts whatever the regenerated side fixture gives, with the
  driver values in the PR body.

## 2. A second pattern on the verdict card (front view)

Intent: the front set is a near-tie (pelvis 0.463 vs knees 0.462); Josh wants both said.

- `suggest.rank` already orders patterns. When the runner-up is not Ideal and scores within **0.05** of the winner,
  the plan's verdict gains `also`: the runner-up's pattern and a line of copy.
- The review document carries the runner-up as `suggestion["also"]` (None when there is none), so the page and
  the plan agree.
- Copy: a new per-pattern cue `also` in CUES, one short sentence in the second person naming the fault (draft; the
  cue rewrite sets the wording). Example shape: "Your knees also push out past the toe line."
- Card layout: the `also` line is an `explanation`-style overlay at y 0.80 (`max_h` 0.10), below the two fix
  lines; nothing else moves. VERDICT_S becomes 11 s when `also` is present, 8 s otherwise; `total()` and the 60 s
  warning follow. Freezes are unchanged (they come from the headline's evidence; the front already freezes the knee
  line as freeze 2).

## 3. Cue copy in Josh's voice

Every block in `goblet_squat_cues.py` (now nine patterns, with the `also` lines) is redrafted with the
`iron-gang-voice` skill, stays `"draft": True`, and comes back to Josh as a table for a second pass before the
lessons are re-rendered. Constraints from the first design hold: US units, no confidence words, no dashes, a freeze
line carries the direction and takes the magnitude.

## 4. Overlay frames keyed by stretch (the glow-at-speed limit)

Intent: when the slow rep is also shown at speed, its glow and 60 fps Ideal frames appear in the at-speed pass too,
because the renderer places sequence frames by source time alone.

- The overlay manifest already groups frames per stretch (`s{stretch:02}_{frame:04}.png`, `stretches[j]`), as does
  the skeleton zip. `read_sequence` keeps the stretch index on each frame.
- `sequence_listing` resolves an output frame to the clip it falls in (clips are the plan's stretches in order,
  one clip per stretch) and takes a frame only from that stretch's list, by source time with the hold rule. A
  stretch with no frames shows nothing. A manifest whose stretch count differs from the spec's clip count is a
  `SpecError` naming both.
- Test: two stretches over the same source second, one at 60 fps with a marker colour; the output frames of the
  other stretch never show the marker.

## Approaches considered

- Flare-back as a second one-way read (`rib_flare_back`) instead of a second extreme on `rib_tilt`: simpler plumbing
  but two reads of one angle, two freeze lines, and the page would show both. Rejected.
- The `also` line inside the cost box instead of its own overlay: cheaper layout, but the cost box is the
  headline's cost and the near-tie is a different fault. Rejected.
- Dropping the at-speed pass of the slow rep instead of keying frames: shorter lesson, but the spec wants the worst
  rep seen at speed first. Rejected.

## Out of scope

Footage robustness (body-frame reads, per-frame scale, world landmarks, pre-review footage check, stabilisation):
the next phase, to brainstorm after this lands.
