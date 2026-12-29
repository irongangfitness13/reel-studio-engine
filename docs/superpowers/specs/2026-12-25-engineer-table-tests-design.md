# Engineer table tests: design

Date: 2026-12-25. Approved in conversation by Josh ("Run it") on 2026-12-25 after the first brainstorm message.
Status: approved design, ready to plan.

## Intent and why

Josh runs movement assessments at the table with a client and reads the result by eye. He wants to film each
test on the phone and have the Engineer read it too, for two reasons:

1. A second opinion on what his eye caught, flagged when the two disagree.
2. A number he can put in front of the client when he explains the result, so the client leaves with data,
   not only his word.

This is for the first session with a new client and the rescreen every four to six weeks (AT-40).

The test rules themselves were checked against the rebuilt Programming principles workbook before this design.
The workbook (`build/assessment.csv`, last changed 2026-12-15) is the source of truth for every threshold here.
Course material (Conor Harris, Pre-Script, David Grey) sits beside Josh's numbers as context and never overrides
them.

## What exists today

- The Engineer has one movement card, the squat (`reel_engine/body/cards/squat.py`), judged rep by rep from
  a standing clip. Cards declare a KIND; only `reps-on-feet` has an engine (`cards/kinds.py`). Review output
  is schema 3 with reads, patterns, suggestion and reps (`review.py`).
- The phone Engineer (`web/engineer/` in the training app, synced from `tools/engineer/` here) films or picks
  a clip, runs `engineerReview` (coach only, writes nothing) and shows the breakdown and the client face
  ("Show them"). Sessions save to `workspaces/{wid}/engineer/{sid}` with `clientUid`, `exercise`, clips and
  landmarks. Video never leaves the phone. Nothing in the main app reads those sessions.
- The training app's coach-only Assessment tab offers the Quick-Test (four loaded drills, scored 0 to 8 per
  side, app only, cut points labelled a starting proposal) and Full Triage (readiness gates, pass or fail,
  no degrees). Neither links to the Engineer. Clients see a Readiness label and plain sentences only.
- The workbook's table tests (AT-13 to AT-21) carry the numbers a camera reads cleanly, and the client
  filming kit (`client-guide/movement-assessment.html`, 14 clips) already says where the phone goes for each.

## Goals

- Film any of the four numbered table tests on the phone and get the Engineer's angle back in seconds.
- Show the coach's read and the Engineer's read side by side, with a flag when they disagree by more than
  the test's disagreement band.
- Save both reads with the date on the client's record, with history, so a retest shows change.
- Show the client the test name, the number, the goal and one plain line in Josh's voice. No diagnosis.
- Keep every threshold where the workbook puts it, cited by AT row, so the Engineer and the app judge from
  one place.

## Non-goals (this slice)

- Ober's test (AT-21): a hands-on push, pass or fail, in person only.
- The no-number tests (cervical rotation AT-13, pelvis rotation AT-14, side-lying shoulder abduction AT-15,
  seated trunk rotation AT-20): side-to-side comparison only. A natural follow-up once the four numbered
  tests land.
- Quick-Test drill cards (row, press, RDL, split squat). The split squat card is the next movement card.
- Feeding the layer (tertiary, secondary, primary) or the readiness gates automatically from the numbers.
  The coach still sets the gates. The record keeps the band so a later slice can.
- Anatomy view for tests. Client self-filming through the app (the filming kit stays the online path).
- Any edit to the workbook. A Quick-Test reconciliation proposal goes to Josh as a document; he decides.

## Anti-goals

- A number shown as exact. Every Engineer angle from a table test is inferred from 2D video and is shown as
  "about". The answer key already says video reads lower than hands; the client view says so too.
- Client footage, names or landmarks in the engine repo, the hub or a board. Fixtures are synthetic.
- Copy that claims a fix, a cure or a diagnosis.

## Constraints (carried from earlier Engineer work, all still binding)

- US units on anything a client or coach reads beside a client: whole degrees here. Metric inside the engine.
- No "measured / inferred / confirmed" shown. Inferred reads say "about".
- No dashes as punctuation in copy. Client lines under 140 characters. Iron Gang voice. All new copy
  `draft: True` for Josh's wording.
- Thresholds are Josh's: the bands below come from the workbook and do not move. The disagreement band
  (coach vs Engineer) is new and is my call: 10 degrees.
- `tools/engineer/card-copy.js` is generated (`python -m reel_engine.body.cards.export_copy`), never
  hand-edited. Fixtures regenerated, never hand-edited.
- Public engine repo: the client-name check must pass; no person in any committed file.
- Engine version bump, tag on Josh's word only; app pins the tag in `functions-engine/requirements.txt` and
  re-syncs with `scripts/sync-engineer.mjs`; Josh deploys.

## Approaches considered

1. **Table tests first** (chosen). Straight leg raise, hip abduction, shoulder IR and ER. Each is one angle
   against a threshold the workbook already states, from one fixed camera, with the client still. Least new
   engine work, most defensible number. Does not touch the Quick-Test.
2. **Quick-Test drills first.** Row, press, RDL, split squat through new movement cards like the squat's,
   reading rib, pelvis and knee position through loaded reps. More engine work per test, and the checkpoints
   are position calls, where eye and camera disagree most. Rejected for the first slice; the split squat
   card follows.
3. **Score the filming-kit clips on the desktop Studio after the fact.** Rejected: Josh wants the read at
   the table, with the client, on the phone.
4. **Coach's read only, saved with history, no Engineer.** Rejected: it gives the client Josh's word again,
   not data.

Josh picked 1.

## The tests

Names: coach label as the workbook has it; client label as the filming kit has it. Bands from
`build/assessment.csv`. "Side" is the limb that moves.

| Card id | Coach label | Client label | AT | Phone (from the kit) | Angle read | Goal | Bands |
|---|---|---|---|---|---|---|---|
| `slr` | Straight leg raise | Straight leg raise | AT-16 | On the floor, on the side of the lifting leg, 6 to 8 ft, head to feet in frame | Lifted leg (hip to ankle) against the resting leg (hip to ankle); against the floor line when the resting leg is not seen | 90 | under 45 tertiary; 45 to 69 secondary; 70 to 89 meets the secondary exit gate; 90 goal. Over 90 both sides: coach note "check for anterior orientation", not a pass |
| `hip-abduction` | Hip abduction | Side leg lift | AT-17 | On the floor in front of the client, 6 to 8 ft, head to feet in frame | Angle between the trunk line (middle of the shoulders to middle of the hips) and the thigh (top hip to top ankle); 0 when the leg lies along the trunk line | 45 | under 45 secondary; 45 and over meets the goal |
| `shoulder-rotation` | Shoulder internal and external rotation | Forearm toward feet, forearm toward head | AT-18, AT-19 | On the floor, straight out from the tested elbow, 4 to 6 ft | Forearm (elbow to wrist) against the vertical in the image plane. Toward the feet is IR, toward the head is ER; the body's head-to-feet direction comes from shoulder and hip positions. One clip gives two reads | 90 each | IR: under 50 tertiary; 50 to 69 secondary; 70 to 89 meets the gate with ER; 90 goal. ER: under 90 gate not met; 90 goal. Coach note when IR is 70 or more and ER under 60: "IR may be a cheat" (AT-18, AT-19) |

Every read is inferred (shown "about"). One clip per side per test; the client turns around between sides
as the kit says. Three slow reps per clip is the kit's instruction; the Engineer reports the peak of the
clip and each excursion's peak.

## Engine design

A new card KIND, `table`, beside `reps-on-feet`. Table cards are static-angle tests, not rep reads:

- `reel_engine/body/cards/table.py` (shared machinery) and one small module per test (`cards/slr.py`,
  `cards/hip_abduction.py`, `cards/shoulder_rotation.py`) registered in `cards/__init__.py` CARDS so
  `get_card` and the phone's card list find them. Each declares `ID`, `NAME`, `CLIENT_NAME`, `KIND = "table"`,
  `AT` (the workbook rows), `FILM` (the kit's phone position and set-up, in client words), `READS`
  (id, label, client label, goal, bands with their layer names, direction rules) and `CUES` (client lines
  per band, drafts).
- Review path: `review.review_pose` dispatches on the card's KIND. `table` goes to a new
  `reel_engine/body/table.py:review_table(data, size, card, stem)`, which skips fit, feet frame, reps and
  the yaw view check (a lying client has no stance and angles need no scale). It:
  1. Builds the angle series per read from landmarks (`geometry.angle_deg`), smoothed over 0.2 s
     (squat's `SMOOTH_S`), dropping frames where any needed landmark is under `geometry.VISIBLE`.
  2. Detects the moving side: the limb (left or right) whose series has the larger excursion. Reports it.
  3. Finds excursions: a rise of at least 10 degrees above the clip's starting baseline and return toward
     it. Each excursion's peak is kept; the read's value is the largest peak. For `shoulder-rotation`,
     excursions are split by direction (toward feet vs toward head) into the IR and ER reads.
  4. Flags, one per test, coach-facing: `slr` knee bend (knee angle under 165 degrees at the peak);
     `hip-abduction` hip roll back (trunk line leaning more than 15 degrees from the start at the peak);
     `shoulder-rotation` shoulder lift (shoulder landmark rising more than 10 percent of upper-arm length
     at the peak). Flags are notes, not reads; they do not change the value.
  5. Coverage: the share of frames where the needed landmarks were seen. Under 0.75 (squat's `COVERAGE`)
     the read is dropped with a warning naming what the camera missed.
  6. Returns `{"schema": 1, "kind": "table", "video", "test": card.ID, "side", "fps", "duration",
     "reads": [{"id", "label", "client_label", "unit": "deg", "value", "about": true, "goal", "band",
     "layer", "peak_frame", "excursions": [peaks]}], "flags": [{"id", "value", "note"}],
     "coach_notes": [...], "coverage", "warnings"}`. `band` is the workbook band name
     (`tertiary`, `secondary`, `gate`, `goal`, or `over` for SLR over 90); `layer` the workbook layer it
     points to.
- Bands and copy live in the card modules with the AT row cited in a comment. `export_copy` adds table
  cards to `card-copy.js` under the same top-level key by card id, with `kind: "table"`, `reads` (goal,
  bands), `film`, `cues`, `clientName`, and one shared `videoNote` line.
- Tests: synthetic landmark clips (`tests/body/synth.py` style) for a leg raise to a known angle, a side leg
  lift, a forearm drop both ways, each with left and right versions and a low-visibility version. Band
  edges tested at 44/45, 69/70, 89/90 (SLR and IR), 44/45 (abduction), 89/90 (ER). Copy tests: every cue
  under 140 characters, no dash punctuation, drafts flagged, card-copy.js equal to the Python.
- Version: engine 1.22.0. Tag v2026.12.4 on Josh's word after merge.

## Phone Engineer design (synced into the app's `web/engineer/`)

- The movement picker lists the three table tests under a "Table tests" group after the squat.
- Opened with `?test=<card id>&side=<left|right>&client=<uid>&back=assess`, the door screen pre-selects the
  test and the client, and the filming screen shows the kit's phone position for that test. Table tests take
  one clip. Height, weight and load are not asked for a table test.
- The breakdown for a table test is a result card, not the squat breakdown: the big number ("about 62
  degrees"), the goal, the band in coach words, the flags and coach notes, the detected side (with a note
  when it differs from the side picked), and the "Show them" face with the client label, the number, the
  goal and the band's client line plus the video note. No Anatomy, no Beside or Over layouts.
- The session saves as today (`exercise` = the card id, review doc as returned). With `back=assess`, a
  "Back to the assessment" button returns to the main app on that client's Assessment tab.

## Training app design

- The coach's Assessment tab gets a third card, "Table tests", beside Quick-Test and Full Triage. It holds
  a date and a grid: one row per test and side (SLR left and right, hip abduction left and right, shoulder IR
  left and right, shoulder ER left and right). Columns: Your read (whole degrees, typed, optional), Engineer
  (read only, "about N"), Flag, Film.
  - Film opens the phone Engineer with the query above. On return, the tab reads the newest Engineer session
    for that client and test since the draft's date and fills the Engineer column (IR and ER both from one
    shoulder session). A session is matched by `clientUid`, `exercise` and the detected side.
  - Flag: "Look again" when both reads exist and differ by more than 10 degrees. Coach notes from the
    Engineer (over 90 both sides, IR may be a cheat) show under the grid.
  - Coach enters their read before filming; the Engineer column is never editable.
  - Save writes `prof.tt = {date, tests: {<card id>: {<read id>: {l: {coach, engine, band, sid, engineVersion},
    r: {...}}}}, note}`; an earlier `tt` with a different date moves to `prof.ttHist` (last 12), as `qt` and
    `qtHist` do. Change history records it like other profile saves.
  - Earlier table tests show as a dated table under the card.
- Client view: when `prof.tt` exists, the client's home shows a "Your assessment" panel under Readiness:
  for each test with a value, the client label, "about N degrees" (Engineer read if present, else the
  coach's read), the goal, and the band's client line; then the video note. Copy comes from
  `/engineer/card-copy.js` (dynamic import), so the engine stays the one source of copy. Nothing on the
  client view names a layer, a stage or a gate.
- Exports: the client PDF/help are untouched this slice.
- Function: `engineerReview` passes the request through unchanged; `review_pose` dispatches by KIND. The
  function's requirements pin v2026.12.4. `scripts/sync-engineer.mjs` re-syncs and bumps the service worker
  ENGINEER key.

## Client copy (drafts, Josh's wording to come)

Shared video note: "These numbers come from video and read a little low. We compare you to you, side to side and over time."

| Test, band | Line |
|---|---|
| SLR under 45 | About N degrees. Goal is 90. That hamstring isn't tight, it's stuck in a bad position. We fix the position first. |
| SLR 45 to 69 | About N degrees. Goal is 90. The hip has some room to give. We earn the rest with position work, not stretching. |
| SLR 70 to 89 | About N degrees. Goal is 90. Close. Your hip owns most of this range. We keep it and clean up the last part. |
| SLR 90 and over | About N degrees. That's the goal. Now we make sure you own it under load, not just lying down. |
| Hip abduction under 45 | About N degrees. Goal is 45. The outside of your hip isn't doing its job yet. That's where your prep starts. |
| Hip abduction 45 and over | About N degrees. That's the goal. Your hip can get out to the side. We keep it there when you stand on one leg. |
| IR under 50 | About N degrees. Goal is 90. Your shoulder has a short list of positions right now. Rib cage first, then the shoulder. |
| IR 50 to 69 | About N degrees. Goal is 90. The shoulder has room. It borrows from the back to get there. We take the borrowing out. |
| IR 70 to 89 | About N degrees. Goal is 90. Most of the way. We keep this and tidy up the last part. |
| IR 90 | About N degrees. That's the goal. We check it against how your shoulder turns out, so it's not a cheat. |
| ER under 90 | About N degrees. Goal is 90. Your shoulder doesn't turn out all the way yet. We get your rib cage in position first, then build the rest before we load overhead. |
| ER 90 | About N degrees. That's the goal. Your shoulder turns out all the way. Good base for pressing and pulling. |

Coach notes (coach only): "Over 90 both sides. Not a pass in a flexible client: check for anterior orientation (AT-16)."
"IR 70 or more with ER under 60: the IR may be a cheat (AT-18, AT-19)."

## Quick-Test reconciliation (document, not code)

Written to the workbook project's `findings/research-inbox.md` as a new RI entry for Josh: the Quick-Test is
app only; it stages per pattern from four loaded drills, while AT-41 stages from palms-up raise, hanging
hollow and strict pull-up, which say little about squat or hinge; its cut points are a starting proposal.
Two options laid out: (a) add the Quick-Test to the workbook as the performance-client path with its own
stage rule, or (b) keep AT-41 as the stage and read the Quick-Test as pattern notes only. My
recommendation is (a), because that is how the app already behaves with uninjured clients and the rule should
live where the other rules live. Josh decides; nothing in the app or workbook changes until he does.

## Left to the builder

- Exact landmark indices and the smoothing helper reuse from `reads.py`.
- The excursion finder's return-toward-baseline tolerance.
- How the app deep-links to a client's Assessment tab on return, and the client home panel's exact place
  under Readiness.
- Synthetic clip generation details, within `tests/body/synth.py` conventions.
