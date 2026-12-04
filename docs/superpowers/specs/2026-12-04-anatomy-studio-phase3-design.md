# Anatomy Studio, Phase 3: the weekly build from the Video Idea Tracker

## Intent

The studio (Lower: squat and single-leg squat; Upper: bar hold, overhead, push-up) should cover whatever the coach's
upcoming videos need, so each week's reel can have an anatomy cutaway showing the right version next to the fault.

The coach first asked for "all basic movements" (24 lifts). The better source, his own call, is his
**Iron Gang Video Idea Tracker** (Google Sheet, `16zj2vmBzO0BVDvtid2Plc2kg1D1zgDTTFeoxS8Cii1g`): the *Publishing
Calendar* tab gives each week's idea with Film By and Edit By dates, and the *Video Ideas* tab gives, per idea, the
problem, why it happens, the main exercise, cues, the misconception and the proof shot. So the studio grows in small
batches, in the order the videos need them, built by a weekly scheduled task.

**Decided by the coach:** the builder reads each row and works out the anatomy shot itself (no extra column for him
to fill in). **Decided by the coach (approach A below):** shared foundations are built now in a normal session; after
that a weekly scheduled task on his Mac adds one week's movement and faults as a PR.

What the calendar asks of the studio in the coming weeks (Week 5 onward; Weeks 1–2 are posted, 3–4 are filmed):

| Week | Film By | Row | Anatomy it needs |
|---|---|---|---|
| 5 | Dec 10 | Full Hip Extension vs Low Back Arching | Shoulder-elevated hip extension: hips finish vs lower back arches (ribs flare, pelvis tips forward) |
| 6 | Dec 17 | Hip Abduction Machine vs Single Leg Hip Control | Single-leg stance: pelvis level vs hip shifting out / other side dropping |
| 7 | Dec 24 | Elbow Pain During Skull Crushers | Skull crusher: stacked wrist + index/thumb pressure vs wrist bent back + pinky pressure, elbow load |
| 8 | Dec 31 | Pulling Up Through The Shoulders When Deadlifting | Deadlift: legs push the floor away vs shrug, yank back and lean at lockout |
| 9 | Jan 7 | Tight Hip Flexors | Rib/pelvis stack: hip flexors holding posture (ribs flared, pelvis forward) vs stacked |
| 11 | Jan 21 | Smith vs Goblet Squat | Goblet squat with Josh's foot pressure and squat sequence |
| 12 | Jan 28 | SA DB Row Posture | Single-arm DB row: neutral set-up vs hard lumbar arch, ribs flared |
| 13–17 | Feb–Mar | Front of knee, BOSU vs SL RDL, farmer carry, OH press front shoulder, leg press vs split squat | as the rows say |

Week 10 (GLP-1) and Week 4-type breathing videos may need no cutaway; the task decides from the row and says so.

## Goals

- **Foundation (this session, before any weekly run):**
  1. **Fix the lower-body foot model to the coach's teaching.** The current *Ideal (tripod foot)* keeps the foot rigid
     (pronation 0), pushes the knee slightly out (knee 0.15) and puts 25 % of the pressure on the little-toe ball. The
     coach's model (Video Ideas rows for Weeks 1, 2, 13, 11): pressure under the **big-toe ball and inside heel**, the
     big toe itself relaxed, just enough little-toe side to stop the foot collapsing; at the bottom the **foot
     pronates and the femur internally rotates** (that is where force comes from); the knee tracks **over the big
     toe**. *Caving* is the knee collapsing **inside** the big-toe line; *knees shoved out* is the opposite fault
     (femur externally rotated, glutes short, ankle range blocked, rigid high arch). The patterns become *Ideal* (the
     model above), *Knees caving* (past the big-toe line, inside heel lost; replaces *Foot collapse*), *Knees shoved
     out* (replaces *Knees out (overdone)*), *Weight on the toes* (forefoot loaded, inside heel lost), *Weak glute
     medius* (kept, may be re-tuned to the new model).
  2. **A Full-body region** for movements that need legs, pelvis, spine, rib cage and arms together. It reuses the
     Phase 1 legs and the Phase 2 trunk, shoulder girdle and arms (the bar hold already joins them). Lower and Upper
     stay as they are, apart from the foot fix, which Upper's bar hold picks up too (see "Calls made after review").
  3. **Rib cage and pelvis as their own controls** in the Full-body region: *Rib flare* and *Pelvic tilt*
     (anterior / posterior), with lumbar extension following from them, because most rows in the tracker turn on the
     rib-cage/pelvis stack. Loads and glows: lower back, front of hip; muscles added: glute max, hamstrings, adductors,
     hip flexors (psoas, rectus femoris), erector spinae, rectus abdominis, obliques.
  4. **Week 5** (films Dec 10) built on top: shoulder-elevated hip extension on a bench, object squeezed between the
     thighs; *Ideal* (exhale, ribs down, hips finish the extension, feet pushing through the floor) vs *Low back
     arching* (ribs flare, pelvis tips forward, lumbar extends, hips stop short, high glute pinch); bench as a plain
     prop.
- **The weekly task (set up at the end of the foundation work):** a local scheduled task on the coach's Mac, run
  weekly (Monday morning, his time). Each run:
  1. Reads the Publishing Calendar and finds the earliest week, not yet handled, whose Film By date is 10–24 days
     away (or already closer, if one was missed).
  2. Reads that week's Video Ideas row and works out the shot: the movement, the *Ideal* and fault patterns, the
     camera, what glows and which muscles change. Where the row says "JOSH:" or is thin, it builds what is clear and
     lists its open questions in the PR.
  3. If the row needs no anatomy, it records that and stops (no PR).
  4. Otherwise it builds the movement and patterns on a new branch, adds tests that each pattern moves its readings
     the right way, checks the shot in the browser, bumps the version, updates README and CHANGELOG, and opens a PR
     (not merged). The PR says which row it read, what the clip will show and the open questions.
  5. Records the week as handled in the ledger (see "Calls made after review"), so runs never repeat or skip a
     week, and ends with a macOS notification saying what it did (PR link, "no anatomy needed", or what went wrong).
- Clips themselves are made on request in a session (as done for the push-up), not by the task.

## Non-goals

- The 24-lift list as a target. Only what the tracker's rows need gets built.
- Writing to the tracker. The task only reads it.
- Merging, or pushing to main. Every change is a PR the coach reviews.
- Medical claims. The studio keeps its "teaching model, not a measurement" note; rows framed as "coaching model, not
  a diagnosis" stay framed that way.
- Changing the engine's rendering.

## Anti-goals (failure even if it works)

- A movement that contradicts the coach's teaching in the tracker (cues, foot pressure, what counts as the fault).
  The tracker's rows are the authority; where a row conflicts with the studio, the row wins.
- Anatomy a coach would call wrong at a glance (as in Phase 2).
- Breaking saved links: old links must still open. A link with *Ideal (tripod foot)*, *Foot collapse* or *Knees out
  (overdone)* opens the new *Ideal* / *Knees caving* / *Knees shoved out*. Upper links open (their squat now uses the
  new foot model).
- A weekly run that silently does nothing, builds the wrong week, or builds the same week twice.
- A weekly run that changes earlier movements' results without saying so in its PR.

## Constraints

- Same tech as Phases 1–2: static page, ES modules, Three.js 0.170, lil-gui 0.19.2, JSZip 3.10.1, no build step;
  Node tests (`tests/anatomy/*.test.mjs`) and the Python wrapper.
- Backward compatible links (above). New URL keys only; unknown keys kept.
- Versions: the foundation is 1.10.0; each weekly PR bumps the minor version with a CHANGELOG entry and README
  update.
- Branches: the foundation goes on `feature/anatomy-phase3` (from `feature/anatomy-upper`, PR #4, unmerged). Each
  weekly branch starts from the newest studio branch and its PR targets that branch, until the coach merges the
  stack; after that, from main.
- No Anthropic API. The task runs as a Claude Code scheduled task on this Mac (needs the Mac awake), using the Google
  Sheets connector read-only, git and `gh`. It never sets secrets.
- The web app at `~/Documents/reel-studio` is not touched.
- Commits by irongangfitness13 with the Claude co-author trailer; PR bodies end with the Claude Code line.

## Approaches

- **A. Foundation here, then a weekly local scheduled task (chosen).** Design-heavy shared pieces get built with the
  coach; small weekly additions run unattended and land as PRs. Needs the Mac on when it runs; can reach the sheet,
  the repo and the browser to check the shot.
- B. The same weekly task in the cloud. Runs with the Mac off, but cannot reliably read the sheet or open the studio
  to check a shot, so more mistakes reach review.
- C. No schedule; batches built here on request. Most steering, but nothing happens unless the coach starts it.

## The lower-body change in detail (decided direction, builder's numbers)

The pronation slider stops meaning "fault" on its own: controlled pronation with the knee over the big toe is the
goal; pronation past that with the knee inside the big-toe line is the cave. The knee control becomes "knee vs the
big-toe line" (inside / over / outside). Loads: caving raises inner-knee (valgus) load; shoving out raises outer
knee and lowers ankle dorsiflexion range (the knee-to-wall difference in Week 2's row). Foot pressure defaults:
big-toe ball and inside heel carry most, little-toe side small. The readout and README say "big-toe ball and inside
heel", never "tripod". The Phase 1 before/after check is redone: patterns other than the changed ones must read the
same; the changed ones are listed in the CHANGELOG.

## Calls made after review (the designer's, not the coach's; he can overrule)

1. **Upper picks up the foot fix.** The bar hold squats on the same legs; teaching one foot model in Lower and
   another under the bar would contradict the coach. Upper's references to `'Ideal (tripod foot)'` move to the new
   Ideal; its fixtures are re-baselined and the CHANGELOG lists which Upper readings moved.
2. **Before/after check:** *Weak glute medius* may be re-tuned; every pattern whose readings move is listed in the
   CHANGELOG with the reason. The check's job is that nothing moves unexplained, not that nothing moves.
3. **Old links with an old preset name:** if the link's sliders still equal the old preset's values, the new
   preset's values are applied (the link meant "Ideal"); if the coach had tweaked them, his slider values are kept
   and only the label changes.
4. **Ledger:** a JSON file outside the repo, `~/.local/share/reel-engine/anatomy-weekly.json` (week → status, branch,
   PR, date, note), so a "no anatomy needed" run records itself without a commit. Seeded during the foundation work:
   Weeks 1–4 "before Phase 3", Week 5 "built in the foundation". A PR the coach closes unmerged still counts as
   handled (the note says so); later weekly branches start from the newest branch that is open or merged.
5. **How runs report:** a local macOS notification at the end of every run plus the scheduled task's own run
   history; nothing is sent to anyone.
6. **The tracker is readable now** (the Sheets connector works in the foundation session), so the foot model and
   Week 5 are checked against the actual rows, not this summary.
7. **Order under time pressure:** Week 5 needs the Full-body region and the rib/pelvis controls, not the foot fix, so
   the order is: Full-body region + rib/pelvis → Week 5 → foot fix → set up and seed the weekly task. The task's
   first run is Monday Dec 7, which picks Week 6 (films Dec 17); the foundation must be merged into the branch the
   task builds from by then, or that run records "waiting for the foundation" and notifies.

## Left to the builder

- Exact numbers for the new foot model, rib flare, pelvic tilt and the hip-extension movement, within the directions
  above.
- How the Full-body region is put together in code (reusing Phase 1 and 2 modules), its cameras and readout wording.
- The ledger file's name and format, and the scheduled task's exact prompt, as long as it does the five steps above.
- How each week's shot is framed (camera, side by side or not), from the row's proof shot.
