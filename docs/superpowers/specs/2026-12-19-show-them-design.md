# Show them: the client face on the phone breakdown

Design, 2026-12-19. Brainstormed with Josh after the Muscle & Motion research
(`docs/research/2026-12-19-muscle-and-motion.md`). Builds on Engineer round two (1.20.0, the Anatomy layout,
the card framework) and the breakdown opening on the Ideal (1.20.1, PR 24). The build branches from PR 24's
tip (`feat/engineer-open-ideal`, 73826b1) and rebases onto main once PR 24 merges; the 1.20.1 version and the
"opens on the Ideal" rule are assumed throughout.

## Intent and the why

Between sets, Josh holds the phone beside a client and shows them what their squat is doing. Today the breakdown is
his screen: a readout table, pattern chips, footage notes, Open in Studio, Adjust. The client sees numbers and coach
language. Josh wants the thing Muscle & Motion is good at (one mistake, wrong beside right, a one line fix, the
muscles coloured) on the body no other product shows: the client's own, from the rep they just did, with the Ideal
beside it, ranked root over symptom, in his words.

The moment lasts thirty seconds to a minute. The client should walk away with two things, in this order: a cue to
try on the next set with a feel check, and, one tap deeper, an understanding of what their body is doing and why.

Josh's decisions in the brainstorm: the client is the audience (12/19); the cue first, understanding one tap deeper,
progress against last time later (12/19); the card for every pattern now, the step by step story where one is
written (12/19); a Show them button on the breakdown, not a separate door (12/19); build it as a client face on the
same breakdown, not a separate screen (12/19).

## Goals

- One tap from the breakdown puts the client's own figure beside the Ideal, muscles coloured, with the pattern's
  headline, one cue and a feel check in Josh's voice. Nothing of the coach's screen shows.
- One more tap ("Why") tells the story on the client's own figure where a story exists, and the card (the cost, the
  second cue, the one measured line) where it does not.
- Works for every squat pattern today from the cue blocks that already exist, on every saved set, old or new.
- Each new movement card gets the client face for free by carrying its own cue blocks.
- Fast on an iPhone: no new WebGL contexts, no new downloads, no sign in.

## Non goals

- Progress against an earlier set (needs history the app does not keep; a later round).
- Muscle names, origins and insertions, an atlas, a muscle picker.
- Anything the client taps that changes the review, the pattern or the session.
- A client app or a shared link. The phone is Josh's; the client only looks.
- New stories. The Knees caving story exists; the others stay Josh's to write, and light up when they land.

## Anti goals (what would make this a failure even if it worked)

- A coach element leaking through: a minus sign, "inferred", a pattern chip, a Studio slider, a Delete button.
- Copy that diagnoses, promises, or says fixed, cured, healed or pain free.
- A story that shows the Studio's generic preset instead of the client's measured pattern.
- A second copy of the coaching words that drifts from the Python.

## Constraints

- US units on anything the client reads (inches, feet, pounds, whole degrees). Metric inside the engine only.
- Iron Gang voice: plain words, short sentences, the why, no dashes as punctuation, no hype.
- No "measured", "inferred" or "confirmed" shown. An inferred read says "about".
- Thresholds are Josh's and do not move. Fixtures regenerated, never hand edited (this design needs none).
- Nothing with a person in it is committed. Tests use the fixtures and made up labels.
- The phone page imports only `./`, `../anatomy-studio/`, `../body-engineer/`, `three`, `three/addons/`, `lil-gui`.
- WebGL contexts on the phone: the breakdown holds three (the Ideal and the two Anatomy panes). The client face adds
  none.

## Approaches considered

1. **A rendered client video.** Export a short video per set with the figure and the cue, as the Mac page's client
   export does. No new screen, but a thirty second render between sets, nothing to scrub, no Why tap. Dropped.
2. **A separate client screen.** A new module takes over the phone with its own two figures and copy. Clean
   separation, but it either rebuilds the figures (two more WebGL contexts on an iPhone) or borrows the breakdown's
   clock and panes across modules. Dropped for the coupling or the contexts.
3. **A client face on the breakdown** (chosen). The figures, the clock and the two Anatomy panes stay where they
   are. One switch hides every coach element and swaps in a client block built by a new module. The breakdown grows
   a toggle and nothing else.

## The design

### Entering and leaving

- A **Show them** button sits in the breakdown's controls row, beside the layout chips. It appears only when the
  set has a review and an Ideal drew. With no Studio figure for the card (a future movement) it still appears and
  the client face uses the Beside layout: the clip with the skeleton and the Ideal, no Anatomy panes.
- Tapping it sets `data-face="client"` on `#breakdown`. CSS hides every coach element under that attribute (the
  list below). The layout becomes Anatomy when available, else Beside; the layout the coach had is remembered and
  restored on exit. The clip's clock keeps running; the client can play, pause and scrub.
- The phone asks for the screen wake lock while the client face is up, as filming does, and releases it on exit.
- A small **Coach** tap (44 by 44 CSS px, top right corner, low contrast) returns to the coach's view with
  everything as it was. Nothing else on the client face leaves it. The Back bar is hidden too.

Hidden on the client face: the Back bar, the readout table, the footage notes, the pattern card (lead, also,
chips, Confirm, status), the "Showing" line, the layout chips, Open in Studio, Save video, Delete, Adjust, the
Front and Side switch, the pane tags "YOU" and the pattern name, and the Anatomy caption.

Shown: the two figures (or the clip and the Ideal), the timeline strip and Play, the client block, the Coach tap.

### The figures

- Left: the client's pattern as the Studio's Lower figure at their measured amounts, bodyweight, muscles coloured
  by activity as now. Right: the Ideal. Both follow the clip's hip phase as in Anatomy today.
- **Measured amounts for every pattern, not only the lead.** Today the review carries measured Studio settings for
  the suggested pattern only (`suggestion.studio_fault`); any other chip draws the Studio's generic preset. Under
  Josh's symptom rule Knees caving is often the runner up, so the one story that exists would usually play on a
  generic body, which is an anti goal. The engine's `suggest` therefore adds `suggestion.studios`: the measured
  settings (`card.studio_settings`) for every pattern that has a cue block. `studioFor(review, pattern)` reads it
  when present. A review from before this round has no `studios`: the client face then shows the suggested pattern
  whatever chip is active, and the coach sees a one line note under Show them saying so. This reaches into the
  engine, so the round ships a function redeploy and a tag (`v2026.12.3`) as well as hosting.
- The pane tags read **You** and **The goal** instead of the pattern name and "Ideal". The tag words are the
  client block module's, not the breakdown's, so the coach's tags are unchanged.
- A one line legend under the figures, in plain words: bright muscles are working, grey ones have let go. My
  call (Claude); Josh can reword it. The Studio's third colour state (idle) has no word on the client face.
- The pattern shown is the one the coach had active when they tapped Show them. If it is Ideal (the breakdown now
  opens on it), the client face shows the suggested pattern instead, since "You" must show their own pattern. The
  coach picks another chip first to show a different one.

### The client block (the cue first)

Under the figures, from the pattern's cue block:

1. **Headline**: the block's `headline` (names the driver).
2. **One cue**: `fix[0]`.
3. **Feel check**: a new `feel` line per pattern (see Copy). Where a block has none yet, the line is left out.
4. **Why** button (44 px tall, full width).

Nothing else. No numbers here. The block is one short paragraph a client reads in ten seconds.

For the Ideal pattern (a set with nothing to fix) the block is the Ideal's headline and its `also` line ("Your
squat is in a good spot. Keep it there."), no cue, no Why.

### Why (the understanding, one tap deeper)

Tapping Why replaces the client block with one of two things, with a **Back to the cue** tap at the bottom:

**The story**, where the pattern's Studio preset has one in `tools/anatomy-studio/stories/<card>.js`
(today: Knees caving). A step walker: the step's `title` and `line`, a dot per step, Next and Back taps, the
figures posed for the step. The step plays on the client's own figure, not the Studio's preset: the left pane
takes `studioFor(review, pattern)` (the client's measured pelvis tilt, thigh turn and the rest stay as measured on
every step) with the step's `cave` applied through the Studio's own `applyCave` table, exactly as the Studio poses
the step, and the pane phase set to the step's `depth`. No new scaling helper: `cave` drives only the six knee and
foot sliders it drives in the Studio, so step one ("Pelvis tipped forward", cave 0) still shows the client's tipped
pelvis and turned thigh. A future story key other than `cave` is out of scope. The right pane (the goal) is posed at
the same depth. The step's `highlight` lights the parts on both panes through
`AnatomyPane.highlight`. The step's `read` ids are not shown (numbers go). The clock pauses while a story plays and
resumes on Back to the cue.

**The card**, where there is no story. Three lines: the block's `cost`, its second cue `fix[1]`, and one measured
line. The measured line is the pattern's own `freeze` template for its first evidence read (`EVIDENCE[pattern][0]`),
filled with a magnitude in US units; the template carries the direction, so the readout's directional text is not
reused. The value follows the lesson video's rule, not the readout's: the worst rep for that read in the pattern's
fault direction (`PATTERN_SIGN`, `FAULT_SIGN`, `WORST_KEY_OF` such as `worst_back` for Rib cage flares back), the
larger of left and right where a read has sides, and only if it passes the read's threshold (`PATTERN_THRESHOLDS`
over `THRESHOLDS`). If no rep passes, or the block has no freeze line for that read, the measured line is left out:
a card never prints a value that points the wrong way. The tables the rule needs travel in the generated mirror
(below).

### Copy: where the words live and flow

- The coaching words stay in Python, one place: the card's cue module (`goblet_squat_cues.py` today, one per card).
  Every block gains a `feel` key: one sentence, the feel check in Josh's cue style ("You should feel this in the
  outside of your hip. Feel it in your knee? The hip let go."). The nine squat feel lines are written as drafts in
  this round with `"draft": True` kept on the block, for Josh to edit. `suggest.py` already copies every key but
  `draft` into the review's `suggestion.cue`, so `feel` flows there without a change; the lesson ignores it.
- The phone reads the words from a **generated mirror**, `tools/engineer/card-copy.js`, written by
  `python -m reel_engine.body.cards.export_copy` (new): per card id, `CUES` (each block without `draft`),
  `EVIDENCE`, `PATTERN_SIGN`, `FAULT_SIGN`, `PATTERN_THRESHOLDS` and `WORST_KEY_OF`. A Python test loads the mirror
  and asserts it equals the cards' tables, so a Python edit without a regenerate fails CI. The phone never reads `suggestion.cue` for the client face: the mirror is the latest edit and reaches
  the phone with a hosting deploy, no function redeploy, and it covers every old review.
- The story stays in `tools/anatomy-studio/stories/`, keyed by Studio preset name; the phone finds it through the
  review's `suggestion.presets[pattern]`. Patterns the Studio draws as Ideal (the rib cage patterns, the tuck) have
  no story and get the card.
- A new `docs/` note is not needed; `tools/engineer/README.md` gains a "Show them" section and the CHANGELOG an
  entry. Version 1.21.0, tag `v2026.12.3` after the merge, the app's review function re-pinned and redeployed with
  hosting.

### What the client never sees, as a test

A DOM text test lists the coach only elements (the table, the chips, the pane tags, the pattern card, the buttons
and the Back bar) and asserts the client face CSS hides each, and a logic test runs the client block builder over
every squat pattern in the fixtures and asserts: no "−" or "-" as punctuation, no "measured", "inferred" or
"confirmed", no "fixed", "cured", "healed", "pain free", no metric unit, and every line under 140 characters. The
words of a pattern may appear in the copy ("Your rib cage tips forward." is the headline); the ban is on the
coach's chip elements, not on the words.

### Old reviews, odd sets

- A review from before round two (goblet `uLoad`): `studioFor` already zeroes the load. The mirror has its cues.
- A review from before this round (no `suggestion.studios`): the client face shows the suggested pattern only, with
  a one line note for the coach under Show them. Reviewing the set again lifts it.
- A set with one clip, no Ideal drawn (WebGL failed): no Show them button.
- A review with the Ideal as its suggested pattern: the "good spot" block, no Why.
- A session with two clips (Front and Side): the client face shows the clip the coach had open. The switch is
  hidden; the coach switches before tapping Show them.
- Future card with no Studio figure: Beside layout, cue block and card only, no story.

## What is left to the builder

- Exact CSS for the client face (type sizes, the Coach tap's placement and contrast, the legend's look).
- The story walker's dots and transitions.
- How `export_cues` is wired into the repo's existing generate or build steps, and its test's location.
- The feel line drafts' exact wording, within the cue style and the voice guide; they ship flagged draft.
- The scaling rule's details for sliders that are not 0 to 1 (pelvis tilt in degrees): scale toward the Ideal's
  value by `amount`.

## Calls made after the builder check (Claude, 12/19; each one line to flip)

- A story step's `cave` goes through the Studio's `applyCave` table; the client's other measured amounts stay fixed
  on every step. No generic scaling of all sliders.
- The engine saves measured settings for every pattern (`suggestion.studios`); old reviews show the suggested
  pattern only. Chosen over porting `studio_settings` to the phone (a large mirror) or giving up coach control.
- The card's measured line follows the lesson video's fault direction rule and is left out rather than printed the
  wrong way.
- The generated mirror carries the evidence and sign tables as well as the cues, under one Python test.
- The pattern name ban in the test is on the coach's elements, not the words.
- The build branches from PR 24's tip.

## Open for Josh (none block the plan)

- The legend wording and the tag words "You" and "The goal".
- Whether the Coach tap should need a long press so a client's thumb cannot leave the face by accident.
