# Engineer round two: the Body Engineer in your hand

Status: approved by Josh as written, 2026-12-18. Builder check done; its answers are folded in and the calls it forced are listed at the end.

## Intent

Josh films a client's set on the gym floor, looks at the breakdown between sets, and shows the client what is
happening in their body against a clean rep. The Mac Body Engineer already does the analysis: the clip with the
client's skeleton, a camera matched Ideal, the readout of client, Ideal and difference with red past threshold, and
the glow on the part a read names. The phone kept the clip, the Ideal and a flat list of the client's numbers, opened
on the Studio's whole scene instead of a home, showed the skeleton only after the clean reps, and knew one exercise.
On 12/18 a cable assisted squat was scored as a goblet squat from one shaky read and the breakdown told the coach
nothing he could use.

Round two brings the Mac page's content to the phone whole, rearranged for a thumb, adds an anatomy view that shows
the client's pattern as the Studio's figure next to the Ideal on the client's own clock, gives the engine a card
framework that can hold ten movements, and makes the squat bodyweight end to end.

## Who it is for

The coach, on the gym floor, between sets. The client looks over the coach's shoulder at the Anatomy view and the
exported video. Nothing on the phone is client facing except the exported video and the Studio figure.

## Goals

1. **A home.** The page opens on three doors: Film, Sets, Studio. The figure leaves the front page.
2. **The breakdown is the Mac page.** The clip with the skeleton from the first frame, the Ideal beside or over it,
   the readout (client, Ideal, difference, red past the card's threshold), the glow, the warnings, the pattern chips,
   Confirm, Open in Studio, Save video.
3. **An Anatomy view.** A third layout next to Beside and Over: the clip pane becomes the Studio's Lower figure in
   the client's pattern, muscles coloured by activity, the Ideal stays beside, both driven by the clip's clock.
4. **A card framework** with four kinds (reps on the feet, hold, hang, floor), a movement picker on the Film screen,
   and a load note (none, loaded in lb, assisted) that is recorded and not scored.
5. **The squat is bodyweight.** The card is `squat`; its Ideal and its reference are a bodyweight squat with the arms
   at the chest in a goblet hold with no bell; every squat set, loaded or assisted, is judged against it.
6. **Filming guardrails** the engine does not give today: a camera more than 20° off square warns, and the Film
   screen says the three rules before the set (stand still for a second first, straight on, phone on something that
   does not move).
7. **A model set guide** for one filming session that covers all ten movements, so no later card waits on filming.

## Non goals

- The other nine cards (hinge, split squat, static posture, push-up, inverted row, pull-up, side plank, knee raise,
  sit-up). Each is its own spec and plan on the framework this round builds. The order Josh set: squat, hinge and
  split squat first; the rest as fast as they can be built.
- How load changes the body. Later, on top of the bodyweight Ideal.
- A story for every pattern. Knees caving keeps its story; the readout and the glow carry the analysis this round.
- Rep grading (tempo, range, positions). Parked separately.
- Changes to the Mac Body Engineer page or to the exported review video's clean reps rule, beyond two shared pieces
  it inherits: `diff.js` gains the Ideal's centre of mass row, and the Studio hides the bell at zero load.

## Anti goals

- The phone forks the Studio's maths or the Mac page's reads. It imports them.
- A client sees "measured" or "inferred", a metric unit, a minus sign for a direction, or a dash as punctuation.
- A review made before this round changes. Existing goblet sessions on phones and in the account keep opening.
- A client's name or footage enters the engine repo or the business hub.

## Constraints

- Public engine repo with a client name check on every push. Footage, poses and fits never enter it.
- US units on anything the coach reads with a client beside him; metric inside the engine only.
- Thresholds are Josh's. None moves in this round unless he sees the numbers and says so.
- The training app serves the phone page by copying `tools/engineer/` with `scripts/sync-engineer.mjs`; imports stay
  `./` and `../anatomy-studio/`, no runtime fetch, no JSON import. The app's review function pins an engine tag, so a
  changed card or validator means a new tag (v2026.12.2) and a function redeploy by Josh.
- The app's gate `api` offers `review`, `saveSession`, `updateSession`, `athletes`. New fields ride in the session
  document; no new callable this round.
- Plain words, the iron-gang-voice skill for any line a client could read, no hype, no dashes as punctuation.

## Approaches

Three ways to get ten movements and a usable phone:

1. **One project.** One spec and plan for the phone and all ten cards. Nothing ships until the last card passes
   review; the model sets gate everything; the review surface is enormous. Dropped.
2. **Phone first, then movements as a pipeline.** This spec covers the phone's round two, the card framework and the
   squat made bodyweight. It ships in days. Each later movement is its own small spec: a card, a Studio figure where
   there is none, tests and Josh's model set, and they can run in parallel because the framework fixes the seams.
   Josh films all ten model sets in one session so no card waits. **Chosen by Josh, 2026-12-18.**
3. **Movements first, phone later.** The cards are the long pole, so start them and fix the phone at the end. Josh
   would see nothing change for weeks. Dropped.

## Decisions

### 1. The home

The page opens on a home with three doors, each at least 44 by 44 CSS px and reachable with a thumb:

- **Film**: the capture screen as today, with the movement picker and the load note added.
- **Sets**: the saved sessions, newest first. Each row: the athlete's label, the date, the movement, the confirmed or
  suggested pattern, and whether the account copy exists. Tapping opens the breakdown. Delete as today.
- **Studio**: the figure page as it is today (regions, chips, Compare, Adjust, Share).

A Share link whose hash is the Studio's own opens the Studio directly, as it does now, so links pasted on the Mac
keep working. The back arrow on every screen returns to the home. The home shows the signed in coach and Sign out.

### 2. The Film screen

The capture screen gains, above the height and weight fields:

- **Movement**: a picker listing the cards the engine has (`squat` only this round). The phone keeps a hand written
  card list (`tools/engineer/cards.js`: id, name, kind, filming lines, Studio settings) with a test that holds it
  equal to the Python registry, the way the page already mirrors other engine constants, so a new card is one entry
  in each place. The session document stores the card id in `exercise`.
- **Load**: three choices. *None* (the default), *Loaded* with a pounds field, *Assisted*. Stored as
  `load: { kind: 'none' | 'loaded' | 'assisted', lb: number | null }`. The review never receives a load this round:
  `loadKg` goes to the function as null for every set, so the Ideal is always at `uLoad` 0 and the centre of mass read
  is the body alone. The note is kept so that load's effect can be built later and so the coach sees what the set
  was.
- **Before the set**, in the card's own words: stand still for a second before rep one; film straight from the
  front or the side; put the phone on something that does not move. These replace the two FILM lines, per card.

### 3. The breakdown

From top to bottom, in portrait:

1. **The stage.** The clip with the skeleton on the left and the Ideal on the right in Beside, the Ideal over the
   clip in Over, and in Anatomy the Studio figure of the client's pattern on the left with the Ideal on the right. A
   three way toggle, Beside / Over / Anatomy, sits where Beside / Over sits today; Anatomy is offered when the card
   has a Studio figure (every card this round).
2. **The clock.** The scrubber across the set with the reps and holds marked, as the Mac timeline, and Play.
3. **Pattern chips.** The suggested pattern first and filled; the rest in the card's order; Ideal last.
4. **The readout.** One row per read the card names, in this order: the reads that decided the pattern, then the
   rest. Columns: the read's plain label, the client's value, the Ideal's value, the difference. The Ideal's value
   comes from the Studio solve where the solve has one: the knee against the big toe line, the trunk lean, the heel
   lift and, added this round, the centre of mass over the midfoot; the other rows say "no figure value" in the Ideal
   and difference columns. A row is red when the client's value passes the card's threshold, which is how the engine
   scores it; the difference column is shown only where both values exist. The client's value is the rep under the
   cursor while playing and the set's mean otherwise, as the Mac page. Values are in inches and whole degrees; an
   inferred read reads "about". Tapping a row seeks the clock to that read's worst moment and lights the part on
   both figures.
5. **Warnings**, in the engine's words, each one line.
6. **Actions**: Confirm the pattern, Change, Open in Studio, Save video, Done.

The skeleton shows from the first frame of the clip in the breakdown. The review's schedule (clean reps, replay) is
kept on the session and still governs the exported video; the breakdown ignores it.

The Ideal's reads come from the Studio solve at the Ideal's bottom (`idealReadsFrom` in
`tools/body-engineer/diff.js`, fed the solve at phase 1 as the Mac panel does), because the client's per rep values
are bottom values and the set value is their mean. Nothing is recomputed on the phone that the Mac page does not
already compute.

### 4. The Anatomy view

With Anatomy chosen, both panes become the Studio's Lower figure, the one the Studio shows for the Squat and the one
Josh teaches from: legs and pelvis with the muscles coloured by activity and the rib cage as a frame. The left pane
takes the client's pattern settings (`studioFor(review, pattern)`, the same settings the Studio handover uses) and
the right pane the Ideal's, so the two are like for like. In Beside and Over the Ideal stays the whole body Goblet
figure it is today. The camera sits at the same yaw as the Ideal's. Both figures take their depth from the clip's
clock through the same hip driven phase the Ideal already follows, so a pause at the client's bottom holds both at
that bottom. The glow a readout row lights appears on both figures. One finger orbits either
pane, a double tap returns the camera. Open in Studio still opens the full Studio with Compare available.

For Ideal as the chosen pattern, Anatomy shows two Ideals; that is allowed and says so in a caption.

### 5. The card framework

Every card in `reel_engine/body/cards/` carries, beside what it has today (`ID`, `NAME`, `VIEWS`, `PATTERNS`,
`THRESHOLDS`, `LOAD`, `STUDIO`, the reads and `summarise`):

- `KIND`: one of `reps-on-feet`, `hold`, `hang`, `floor`. The rep finder, the standing window and the footage checks
  are chosen by kind. This round implements `reps-on-feet` (the squat); the other three kinds exist as names with a
  finder that refuses with a plain message, so a later card can be written against a fixed contract.
- `FILM`: the per view filming lines, including the three rules.
- `STUDIO`: the Studio region and figure the card maps to (`{"region": "Lower", "exercise": "Squat",
  "uPosition": "Goblet"}`), or `None` for a card with no figure yet; the phone offers Anatomy only when it is set.

The registry lists cards by id and the app's validator takes its `EXERCISES` from the registry, so a shipped card is
accepted by the function without a second edit.

### 6. The squat, bodyweight

- The card's id becomes `squat` with `goblet-squat` kept as an alias in the registry, so saved sessions and the Mac
  page's command lines keep working. `NAME` is "Squat".
- `LOAD` becomes `{"kind": "hands", "entry": "lb", "optional": True}`: the load, when there is one, sits in the hands
  at the chest. With no load the Ideal's `uLoad` is 0 and the `load_over_midfoot` row is left out of the readout and
  the review's summary, since there is no load to place; `com_over_midfoot` carries that meaning. With a load the
  row stays, read as today.
- The Ideal is the Studio's Goblet figure at `uLoad` 0, and the Studio stops drawing the held bell when `uLoad` is
  0, in the Studio itself, so the Studio page and the Mac page's Ideal follow. The coach reference (`reel-engine reference`) is built from
  bodyweight model sets; the builder refuses a session whose typed load is not zero unless `--allow-load`, and the
  reference JSON records `load: 0`.
- The pattern rules and thresholds do not change. The 12/18 cable assisted set is judged as a squat against the
  bodyweight Ideal with its load note "assisted".

### 7. Filming guardrails

- The fit records the camera's yaw. A side view more than 20° from square adds a footage warning: "The phone was
  about N degrees off square. The side reads are less exact. Film straight from the side next time." Reads are not
  dropped. The front view keeps its existing 35° band: the yaw estimate near a front view rests on shoulder and hip
  widths, which vary 10 percent between people, and a 20° front warning would fire on square clips. A better front
  measure is its own small piece of work.
- The standing still warning stays as it is. The Film screen's rules make it rarer.

### 8. The model set guide

`docs/model-sets.md`: one filming session for the coach, all ten movements, front and side, bodyweight, a second of
standing still before each set, five reps with a one second pause where a rep has a bottom, the hold duration for
holds, the camera rules per kind. The squat section is what this round's reference builder ingests; the others wait
for their cards. The Studio README's "Shipping the coach's reference" points at it.

### 9. Versions and shipping

Engine 1.20.0, tagged v2026.12.2 so the app's review function can pin it. The app re-syncs `tools/engineer/` with
`scripts/sync-engineer.mjs`, repins the function and Josh deploys. Existing review documents keep schema 3; the
`load` note and the card id are additions.

## Left to the builder

- The exact layout at 375 and 430 px widths, the picker's look, the Sets rows and the readout's column widths. Josh
  approved the design without mockups (2026-12-18), so the builder settles these with the ui-ux-pro-max skill's
  mobile rules, and a design critique pass runs on the built screens before the branch is finished.
- How the Anatomy pane sizes against the Ideal pane in portrait and landscape.
- The glow mapping from a read to the Studio's highlight names for reads the Mac page does not glow today.
- Test fixtures for the picker, the load note, the yaw warning and the readout rows.

## Open rulings for Josh, carried from before

1. The pelvis tilt sign, and whether the phone's Adjust sheet counts as client facing.
2. The knee line threshold: the reference will carry the coach's own line; the review still flags against 1.5 cm.

## Calls made after the builder check

The reviewer's questions and how they were settled; Josh can flip any of these.

1. A loaded set is judged exactly as a bodyweight set this round: the load is recorded, never sent to the review,
   the Ideal is always at zero load, and the load over the midfoot row is gone. Josh's words: compare any loaded
   movement to a bodyweight version; how load changes the body comes later.
2. The Anatomy view uses the Studio's Lower figure in both panes, the Ideal included, because it is the figure with
   the muscles Josh teaches from. The whole body Goblet figure stays the Ideal in Beside and Over.
3. The readout's Ideal column shows a value only where the Studio solve gives one, and gains the centre of mass over
   the midfoot. Rows go red on the client's value against the card's threshold, as the engine scores them.
4. The Studio hides the bell at zero load. The Mac page's Ideal follows, which the non goals now allow.
5. The off square warning is for the side view only; the front keeps its wider band.
6. The movement picker is a hand kept list on the phone with a test against the engine's registry.
