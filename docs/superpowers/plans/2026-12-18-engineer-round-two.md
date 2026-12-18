# Engineer Round Two Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the phone Engineer a home, the Mac page's full breakdown, an Anatomy view, a card framework with a movement picker, and a squat card that judges every set against a bodyweight Ideal.

**Architecture:** The engine (`reel_engine/body/`) gains card kinds, a card alias, per card filming rules, a side off square warning and a bodyweight reference builder. The shared Studio hides the bell at zero load and `diff.js` gains the Ideal's centre of mass. The phone page (`tools/engineer/`) gets three screens (home, sets, studio) in front of the figure, a Film screen with a movement picker and load note, and a breakdown that imports the Mac page's reads, timeline and skeleton whole, plus an Anatomy layout built on two `LowerRig` stages. Pure logic lives in small modules with Node tests; DOM code is checked as text, as the page's tests do today.

**Tech Stack:** Python 3.14 (unittest), ES modules with three.js 0.170 (Node 22 `--test` with the repo's resolvers), MediaPipe pose, Firebase callable in the training app.

**Spec:** `docs/superpowers/specs/2026-12-18-engineer-round-two-design.md`

## Global Constraints

- US units on anything the coach reads with a client beside him: inches, pounds, whole degrees. Metric only inside the engine.
- No "measured", "inferred" or "confirmed" shown; an inferred read says "about". No dash as punctuation in any copy. No hype.
- Thresholds are Josh's: `THRESHOLDS`, `PATTERN_THRESHOLDS` and the 1.5 cm knee line do not move.
- A loaded set is judged as a bodyweight set: the review never receives a load (`loadKg: null`), the Ideal is at `uLoad` 0, `load_over_midfoot` is left out when the review has no load.
- Phone imports stay `./`, `../anatomy-studio/`, `../body-engineer/`, `three`, `three/addons/`, `lil-gui`; no runtime fetch, no JSON import, no CDN URL in page modules (engineer-phone-page.test.mjs enforces this).
- Public repo: no footage, poses, fits, client names or people in any committed file. Fixtures are regenerated, never hand edited; this plan regenerates none.
- Existing reviews (`exercise: "goblet-squat"`, with a load) keep opening on the phone and in `lesson.py`.
- Engine version 1.20.0; the app pins tag v2026.12.2 (tagged after merge, on Josh's word).
- Commits end with `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`. Commit by path.
- Test commands. Node, from the worktree root: `export PATH="/opt/homebrew/bin:$PATH"; node --import ./tests/anatomy/register.mjs --test tests/anatomy/<file>.test.mjs` (all: `tests/anatomy/*.test.mjs`, 340 pass at base). Python: `PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.<module> -q` (all: `-m unittest discover -s tests -t . -q`, 413 OK, 18 skipped at base).

## Review Focus

1. A saved session from before this round (`exercise: "goblet-squat"`, `load.kg` 11.3) opens on the new phone: the card resolves through the alias, the load row shows because the document carries it, Anatomy is offered. Pinned in Task 6 (`cardFor`) and Task 9 (readout rows from `goblet-side.review.json`).
2. A review document with no `suggestion.evidence` (every document made before this round) lists its rows in card order and does not throw. Pinned in Task 9.
3. A phone that saved the Anatomy layout opens a card with no Studio figure: the layout falls back to Beside. Pinned in Task 10 (`startLayout(saved, hasStudio)`).
4. The coach picks Loaded and leaves the pounds blank, or types 0: the Film screen refuses with a plain line instead of saving NaN. Pinned in Task 6 (`loadNote`).
5. A Sets row for a session that was filmed but never reviewed (no pattern, state `pending` or `tracked`) says so and reopens the Film screen instead of a breakdown. Pinned in Task 8 (`rowText`, `openTarget`).

---

### Task 1: The card registry: alias, kinds, and the squat's new id

**Files:**
- Create: `reel_engine/body/cards/kinds.py`
- Rename: `reel_engine/body/cards/goblet_squat.py` → `reel_engine/body/cards/squat.py` (`git mv`)
- Modify: `reel_engine/body/cards/__init__.py`, `reel_engine/body/review.py`, `reel_engine/body/draw.py` (import at :12), `reel_engine/body/reference.py` (import at :222, defaults `"goblet-squat"` at :44, :49, :57, :213), `reel_engine/cli.py` (`--exercise` default at :414, usage lines :8 and :11-12), `tools/body-engineer/export.js:60` (`--exercise squat`)
- Test: `tests/body/test_cards.py`, `tests/body/test_review.py`; the Node tests that read the card module by path change their path: `tests/anatomy/engineer-phone-breakdown.test.mjs` (:13, :99), `tests/anatomy/engineer-phone-session.test.mjs` (:12)

**Interfaces:**
- Produces: `squat.ID == "squat"`, `squat.NAME == "Squat"`, `squat.KIND == "reps-on-feet"`. `cards.CARDS == {"squat": squat}`, `cards.ALIASES == {"goblet-squat": "squat"}`, `cards.get_card(card_id)` resolves aliases and raises `KeyError` naming the known ids otherwise. `kinds.KINDS == ("reps-on-feet", "hold", "hang", "floor")`, `kinds.rep_finder(kind)` returns `reps.find_reps` for `"reps-on-feet"` and raises `kinds.KindNotReady` (a `ValueError`) with the message `"The engine does not review {kind} sets yet."` for the other three, `KeyError` for an unknown kind. `review_pose` writes `doc["exercise"] = card.ID` and finds reps through `kinds.rep_finder(card.KIND)`.

- [ ] **Step 1: Write the failing tests in `tests/body/test_cards.py`**

```python
def test_registry_lists_the_squat_and_aliases_the_old_id(self):
    self.assertEqual(list(cards.CARDS), ["squat"])
    self.assertIs(cards.get_card("goblet-squat"), cards.get_card("squat"))
    self.assertEqual(cards.get_card("squat").ID, "squat")
    self.assertEqual(cards.get_card("squat").NAME, "Squat")
    with self.assertRaises(KeyError):
        cards.get_card("leg-press")

def test_every_card_has_a_known_kind(self):
    for card in cards.CARDS.values():
        self.assertIn(card.KIND, kinds.KINDS)

def test_rep_finder_by_kind(self):
    self.assertIs(kinds.rep_finder("reps-on-feet"), reps.find_reps)
    for k in ("hold", "hang", "floor"):
        with self.assertRaises(kinds.KindNotReady) as cm:
            kinds.rep_finder(k)
        self.assertEqual(str(cm.exception), f"The engine does not review {k} sets yet.")
```

Replace the existing assertion at :125-128 (`list(CARDS) == ["goblet-squat"]`) with the first test. In `tests/body/test_review.py` add to `test_writes_fit_and_review` (or a new test beside it): a review run with `"goblet-squat"` writes `doc["exercise"] == "squat"`.

- [ ] **Step 2: Run the tests to see them fail**

Run: `PYTHONPATH=. ~/.local/share/reel-engine/venv/bin/python3.14 -m unittest tests.body.test_cards tests.body.test_review -q`
Expected: FAIL (`kinds` missing, `CARDS` keyed `"goblet-squat"`).

- [ ] **Step 3: Rename the module and update its importers**

`git mv reel_engine/body/cards/goblet_squat.py reel_engine/body/cards/squat.py`. Set `ID = "squat"`, `NAME = "Squat"`, add `KIND = "reps-on-feet"` beside them. Update `draw.py:12`, `reference.py:222`, the four `"goblet-squat"` defaults in `reference.py`, `cli.py:414` and its usage lines, `export.js:60`, and the three Node test paths.

- [ ] **Step 4: Write `kinds.py` and the registry**

`kinds.py`: `KINDS`, `class KindNotReady(ValueError)`, `def rep_finder(kind: str)`. `cards/__init__.py`: `CARDS = {m.ID: m for m in (squat,)}`, `ALIASES = {"goblet-squat": "squat"}`, `get_card` resolves `ALIASES.get(card_id, card_id)`.

- [ ] **Step 5: `review.py`: write the card's id and find reps by kind**

At :150 `"exercise": card.ID`. Where `review_pose` calls `reps_mod.find_reps(...)` (before :121), call `kinds.rep_finder(card.KIND)(...)` with the same arguments. `run_review` likewise. The fixture test `test_fixture_reviews_still_validate` must still pass with `"exercise": "goblet-squat"` in the fixtures.

- [ ] **Step 6: Run the full Python and Node suites**

Run both full commands from Global Constraints. Expected: Python OK (count rises by 3 or 4), Node 340 pass.

- [ ] **Step 7: Commit**

```bash
git add -A -- reel_engine/body/cards reel_engine/body/review.py reel_engine/body/draw.py reel_engine/body/reference.py reel_engine/cli.py tools/body-engineer/export.js tests/body/test_cards.py tests/body/test_review.py tests/anatomy/engineer-phone-breakdown.test.mjs tests/anatomy/engineer-phone-session.test.mjs
git commit -m "Cards: the squat card, kinds, and an alias for goblet-squat"
```

---

### Task 2: The squat card is bodyweight: filming rules, load handling, evidence on the suggestion

**Files:**
- Modify: `reel_engine/body/cards/squat.py`, `reel_engine/body/suggest.py`, `tools/engineer/session.js` (:9 `FILM`: the same two strings, so `engineer-phone-session.test.mjs:12-15` stays green until Task 6 retires it)
- Test: `tests/body/test_cards.py`, `tests/body/test_reads.py`, `tests/body/test_suggest.py`

**Interfaces:**
- Consumes: Task 1's module name.
- Produces: `squat.FILM == {"front": <text>, "side": <text>}` and `VIEWS[v]["film"] is FILM[v]`. `squat.LOAD == {"kind": "hands", "entry": "lb", "optional": True}`. `squat.STUDIO == {"region": "Lower", "exercise": "Squat", "uPosition": "Goblet"}`. With `fit["load_kg"]` falsy, `reads_side` rows carry no `load_over_midfoot` key and `summarise` has none. `suggest.suggest(...)` returns a dict with `"evidence": card.EVIDENCE.get(pattern, [])` (the suggested pattern's reads, in the card's order).

The exact filming copy (no dashes, Josh's voice):

```
front: "Film from the front, phone at hip height, whole body in frame including the feet. Stand still for a second before the first rep. Put the phone on something that does not move. Wear something that shows the knees. One set."
side:  "Film from the side, phone at hip height, whole body in frame including the feet. Either side is fine. Stand still for a second before the first rep. Put the phone on something that does not move. One set."
```

- [ ] **Step 1: Write the failing tests**

`test_cards.py`:
```python
def test_film_rules_name_the_three_rules(self):
    for v in ("front", "side"):
        self.assertIs(squat.VIEWS[v]["film"], squat.FILM[v])
        for rule in ("Film from the", "Stand still for a second", "does not move"):
            self.assertIn(rule, squat.FILM[v])
    self.assertEqual(squat.LOAD, {"kind": "hands", "entry": "lb", "optional": True})
    self.assertEqual(squat.STUDIO, {"region": "Lower", "exercise": "Squat", "uPosition": "Goblet"})
```
`test_reads.py` (use the existing side synth clip and the `_reads` harness there):
```python
def test_load_row_only_when_there_is_a_load(self):
    rows_bw = squat.reads_side(d, dict(fit, load_kg=None), reps_, SIZE)
    rows_ld = squat.reads_side(d, dict(fit, load_kg=11.3), reps_, SIZE)
    self.assertNotIn("load_over_midfoot", rows_bw[0])
    self.assertIn("load_over_midfoot", rows_ld[0])
    self.assertNotIn("load_over_midfoot", squat.summarise(rows_bw))
```

`test_suggest.py`:
```python
def test_suggestion_carries_the_pattern_evidence(self):
    s = suggest.suggest(squat, summary, fit)
    self.assertEqual(s["evidence"], squat.EVIDENCE[s["pattern"]])
```

- [ ] **Step 2: Run them to see them fail**

Run: `... -m unittest tests.body.test_cards tests.body.test_reads tests.body.test_suggest -q`. Expected: FAIL on `FILM`, `LOAD`, the load row, `evidence`.

- [ ] **Step 3: Implement in `squat.py`**

Replace `_FRONT_FILM`/`_SIDE_FILM` with `FILM`, each view's copy as one string literal (Task 6's test looks for the whole string in the file), and point `VIEWS[v]["film"]` at it. Put the same two strings in `tools/engineer/session.js` `FILM`. Set `LOAD` and `STUDIO` to the values above (`studio_settings` keeps reading `STUDIO["uPosition"]`). In `_reads` (:651), skip the spec whose id is `load_over_midfoot` when `not c.load_kg` (the import time check at :573 compares function ids to `VIEWS`, so leave both tables alone). `summarise` already iterates only ids present.

- [ ] **Step 4: Implement in `suggest.py`**

In `suggest(card, summary, fit, load_kg=None)` add `"evidence": list(card.EVIDENCE.get(pattern, []))` to the returned dict.

- [ ] **Step 5: Run the full Python suite, then the Node suite**

Expected: Python OK, Node 340 pass.

- [ ] **Step 6: Commit**

```bash
git add -- reel_engine/body/cards/squat.py reel_engine/body/suggest.py tools/engineer/session.js tests/body/test_cards.py tests/body/test_reads.py tests/body/test_suggest.py
git commit -m "Squat card: filming rules, no load row without a load, evidence on the suggestion"
```

---

### Task 3: Side view off square warning

**Files:**
- Modify: `reel_engine/body/footage.py`
- Test: `tests/body/test_footage.py`

**Interfaces:**
- Produces: `footage.SIDE_OFF_SQUARE_DEG = 20.0`, `footage.SIDE_OFF_SQUARE = "The phone was about {deg} degrees off square. The side reads are less exact. Film straight from the side next time."`. `check(...)` appends it, with `deg = 5 * round((90 - abs(yaw)) / 5)`, when `view == "side"`, the camera's yaw estimate exists (the no pairs fallback warning "Could not see the feet, head and shoulders clearly" is absent from `fit["camera"]["warnings"]`) and `90 - abs(fit["camera"]["yaw_deg"]) >= SIDE_OFF_SQUARE_DEG`. Never for a front view. Reads are not dropped.

- [ ] **Step 1: Write the failing tests** (use `run(d, view)` at `test_footage.py:9`; `synth.squat("side", yaw_deg=22)` estimates near 68 so the clip is about 22 off; `synth.squat("side")` is square)

```python
def test_side_off_square_warns_and_front_does_not(self):
    off = run(synth.squat("side", yaw_deg=22), view="side")
    self.assertTrue(any(w.startswith("The phone was about") and "off square" in w for w in off["warnings"]))
    square = run(synth.squat("side"), view="side")
    self.assertFalse(any("off square" in w and "side reads" in w for w in square["warnings"]))
    front = run(synth.squat("front", yaw_deg=22), view="front")
    self.assertFalse(any("side reads" in w for w in front["warnings"]))
```

Keep `test_warnings_use_no_dashes` (:231) covering the new constant.

- [ ] **Step 2: Run it to see it fail**

Run: `... -m unittest tests.body.test_footage -q`. Expected: FAIL (no such warning).

- [ ] **Step 3: Implement**

Add the constants beside `OFF_SQUARE` (:68) and the rule after the side tilt check (:188), reading `fit["camera"]["yaw_deg"]` and `fit["camera"]["warnings"]`. Return dict gains `"side_off_square_deg": <int or None>`.

- [ ] **Step 4: Run the Python suite**

Expected: OK. If the yaw estimate for `yaw_deg=22` lands under the band, raise the synth yaw to 25 and say so in the report.

- [ ] **Step 5: Commit**

```bash
git add -- reel_engine/body/footage.py tests/body/test_footage.py
git commit -m "Footage: warn when a side clip is filmed off square"
```

---

### Task 4: The reference builder refuses a loaded set

**Files:**
- Modify: `reel_engine/body/reference.py`, `reel_engine/cli.py` (:157-159, :412-420, usage :11-12), `tests/body/synth_session.py` (:8, `load_kg=11.3` → `load_kg=None`)
- Test: `tests/body/test_reference.py`, `tests/test_cli_reference.py`

**Interfaces:**
- Produces: `reference.build(session, exercise="squat", reps=None, allow_warnings=False, allow_load=False)`. A clip whose review has `load["kg"]` truthy raises `ReferenceError(f"{stem}: filmed with a load of {kg} kg; the reference is bodyweight. Pass --allow-load to build from it anyway.")` unless `allow_load`. The reference JSON gains top level `"load": 0` (the load in kg when allowed). CLI: `--allow-load` flag passed through.

- [ ] **Step 1: Write the failing tests**

`test_reference.py`:
```python
def test_refuses_a_loaded_session_unless_allowed(self):
    session = synth_session.session(self.tmp)            # bodyweight after this task
    loaded = synth_session.session(self.tmp2, load_kg=11.3)   # add a load_kg parameter to the helper
    with self.assertRaises(ReferenceError) as cm:
        reference.build(loaded, "squat")
    self.assertIn("the reference is bodyweight", str(cm.exception))
    doc = reference.build(session, "squat")["reference"]
    self.assertEqual(doc["load"], 0)
    self.assertEqual(reference.build(loaded, "squat", allow_load=True)["reference"]["load"], 11.3)
```
`test_cli_reference.py`: the parser accepts `--allow-load` and `cmd_reference` passes it as the fifth argument (follow the existing CLI test's style).

- [ ] **Step 2: Run them to see them fail**

Run: `... -m unittest tests.body.test_reference tests.test_cli_reference -q`. Expected: FAIL.

- [ ] **Step 3: Implement**

Give `synth_session.session(tmp, front=True, side=True, load_kg=None)` the parameter and default. In `reference.build`, after `clips = {...}` (:237), check each clip's `review["load"]["kg"]`. Add `doc["load"]`. In `cli.py` add the flag beside `--allow-warnings` and pass `a.allow_load`.

- [ ] **Step 4: Run the full Python suite**

Expected: OK. Existing reference tests now build from bodyweight synth sessions; if any asserted `source.load_kg == 11.3`, update it to `None` and say so.

- [ ] **Step 5: Commit**

```bash
git add -- reel_engine/body/reference.py reel_engine/cli.py tests/body/synth_session.py tests/body/test_reference.py tests/test_cli_reference.py
git commit -m "Reference: bodyweight model sets only, unless --allow-load"
```

---

### Task 5: The Studio hides the bell at zero load; diff.js gains the centre of mass

**Files:**
- Modify: `tools/anatomy-studio/upper/rig.js` (:150-156), `tools/body-engineer/diff.js`
- Test: `tests/anatomy/upper-region.test.mjs`, `tests/anatomy/engineer-diff.test.mjs`

**Interfaces:**
- Produces: `UpperRig.update(p)` leaves `rig.dyn.held` in place but sets `visible = false` and scale `1e-4` when `(p.uLoad ?? 0) <= 0`; visible with the solve's radius otherwise. `idealReadsFrom(US)` returns an extra key `com_over_midfoot: { value: <cm> }` equal to `((US.lower.comTotal ?? US.lower.com).z - midFootZ) * 100`; `SEGMENT` maps `com_over_midfoot` to `'trunk'`, so `differences` covers it.

- [ ] **Step 1: Write the failing tests**

`upper-region.test.mjs`, beside the test at :327:
```js
test('Goblet rig hides the bell at zero load and shows it with one', () => {
  const rig = new UpperRig(scene);
  rig.update({ ...P, uPosition: 'Goblet', uLoad: 0 });
  assert.ok(rig.dyn.held);
  assert.equal(rig.dyn.held.visible, false);
  rig.update({ ...P, uPosition: 'Goblet', uLoad: 0.25 });
  assert.equal(rig.dyn.held.visible, true);
  assert.ok(Math.abs(rig.dyn.held.scale.x - 0.09) < 1e-6);
});
```
`engineer-diff.test.mjs`:
```js
test('idealReadsFrom gives the centre of mass over the midfoot in cm', () => {
  const US = solveUpper({ ...P, uPosition: 'Goblet', uLoad: 0, uPhase: 1 });
  const r = idealReadsFrom(US);
  assert.ok(Number.isFinite(r.com_over_midfoot.value));
  assert.ok(Math.abs(r.com_over_midfoot.value - US.angles.comFwd * 100) < 0.5);
  const d = differences({ com_over_midfoot: 5.08 }, { com_over_midfoot: { value: r.com_over_midfoot.value + 10 } }, r);
  assert.deepEqual(d.map(x => [x.read, x.segment]), [['com_over_midfoot', 'trunk']]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run both files with the Node command. Expected: FAIL.

- [ ] **Step 3: Implement** (`rig.js` :155-156 gate on `p.uLoad`; `diff.js` add the key and the `SEGMENT` entry)

- [ ] **Step 4: Run the full Node suite**

Expected: 342 pass (the goblet.test.mjs radius assertion at :22 still holds since the solve is untouched).

- [ ] **Step 5: Commit**

```bash
git add -- tools/anatomy-studio/upper/rig.js tools/body-engineer/diff.js tests/anatomy/upper-region.test.mjs tests/anatomy/engineer-diff.test.mjs
git commit -m "Studio: no bell at zero load; the Ideal reads its centre of mass"
```

---

### Task 6: The phone's card list, the load note, and the session shape

**Files:**
- Create: `tools/engineer/cards.js`
- Modify: `tools/engineer/session.js` (drop `FILM`; `newSession`, `reviewPayload`, `sessionDoc`, `typedFields`)
- Test: create `tests/anatomy/engineer-phone-cards.test.mjs`; modify `tests/anatomy/engineer-phone-session.test.mjs`

**Interfaces:**
- Consumes: the Python card module `reel_engine/body/cards/squat.py` (Tasks 1 and 2) and `reel_engine/body/cards/__init__.py`, read as text by the test.
- Produces (`cards.js`):
  - `export const CARDS = { squat: { id: 'squat', name: 'Squat', kind: 'reps-on-feet', film: { front: <copy>, side: <copy> }, studio: { region: 'Lower', exercise: 'Squat', uPosition: 'Goblet' } } }`
  - `export const ALIASES = { 'goblet-squat': 'squat' }`
  - `export const cardFor = id => CARDS[ALIASES[id] ?? id] ?? null`
  - `export const cardList = () => Object.values(CARDS)`
  - `export const filmLines = (card, view) => view === 'auto' ? [card.film.front, card.film.side] : [card.film[view]]`
- Produces (`session.js`):
  - `export const LOAD_KINDS = [['none', 'None'], ['loaded', 'Loaded'], ['assisted', 'Assisted']]`
  - `export function loadNote(typed)` → `{ kind, lb }` with `lb` a positive number for `loaded`, `null` otherwise; throws `Error('Enter the load in pounds.')` for `loaded` with a blank, zero or negative `loadLb`.
  - `newSession({ clientUid, label, typed })`: `exercise: typed.exercise ?? 'squat'`, `load: loadNote(typed)`, `loadKg: null`; `typed` gains `exercise` and `loadKind`.
  - `reviewPayload(session, clipId)`: `exercise: session.exercise`, `loadKg: null`, the rest as today.
  - `sessionDoc(session)` adds `load`.
  - `typedFields(mine)` adds `exercise: mine?.exercise ?? 'squat'`, `loadKind: mine?.loadKind ?? 'none'`.

- [ ] **Step 1: Write the failing tests**

`engineer-phone-cards.test.mjs` (read the two Python files with `readFileSync`, as `engineer-phone-session.test.mjs:12` does today):
```js
test('the phone card list mirrors the engine registry', () => {
  const init = readFileSync(new URL('../../reel_engine/body/cards/__init__.py', import.meta.url), 'utf8');
  const py = readFileSync(new URL('../../reel_engine/body/cards/squat.py', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(CARDS), ['squat']);
  assert.match(init, /ALIASES = \{"goblet-squat": "squat"\}/);
  assert.deepEqual(ALIASES, { 'goblet-squat': 'squat' });
  assert.match(py, /^ID = "squat"$/m); assert.match(py, /^NAME = "Squat"$/m); assert.match(py, /^KIND = "reps-on-feet"$/m);
  for (const v of ['front', 'side']) assert.ok(py.includes(CARDS.squat.film[v]), `film ${v} copy differs from the card`);
  assert.equal(cardFor('goblet-squat'), CARDS.squat);
  assert.equal(cardFor('leg-press'), null);
  assert.deepEqual(filmLines(CARDS.squat, 'auto'), [CARDS.squat.film.front, CARDS.squat.film.side]);
});
```
The Python `FILM` strings are written as adjacent string literals; the test compares against the joined text, so build the expected copy in the test by joining the literals it finds, or write the Python copy as one literal per view. Do the latter (one literal per view) so `py.includes(...)` holds.

`engineer-phone-session.test.mjs`: remove the `FILM` assertions (:12-15); change the `reviewPayload` deep equal at :27 to `exercise: 'squat'` and `loadKg: null`; add:
```js
test('loadNote records the load and never sends it', () => {
  assert.deepEqual(loadNote({ loadKind: 'none', loadLb: '' }), { kind: 'none', lb: null });
  assert.deepEqual(loadNote({ loadKind: 'assisted', loadLb: '40' }), { kind: 'assisted', lb: null });
  assert.deepEqual(loadNote({ loadKind: 'loaded', loadLb: '35' }), { kind: 'loaded', lb: 35 });
  for (const bad of ['', '0', '-5']) assert.throws(() => loadNote({ loadKind: 'loaded', loadLb: bad }), /Enter the load in pounds\./);
  const s = newSession({ clientUid: null, label: 'x', typed: { ft: 5, in: 10, lb: 180, loadKind: 'loaded', loadLb: 35, view: 'side', exercise: 'squat' } });
  assert.equal(s.loadKg, null); assert.deepEqual(s.load, { kind: 'loaded', lb: 35 }); assert.equal(s.exercise, 'squat');
  assert.equal(reviewPayload({ ...s, clips: [clip] }, clip.clipId).loadKg, null);
  assert.deepEqual(sessionDoc(s).load, { kind: 'loaded', lb: 35 });
});
```

- [ ] **Step 2: Run both test files to see them fail**

- [ ] **Step 3: Implement `cards.js` and the `session.js` changes**

- [ ] **Step 4: Run the full Node suite**

Expected: all pass except the regex tests on `capture.js` that still import `FILM` (Task 7 fixes `capture.js`; if `capture.js` fails to import, leave a one line shim `export const FILM = CARDS.squat.film` in `session.js` marked for Task 7 to remove).

- [ ] **Step 5: Commit**

```bash
git add -- tools/engineer/cards.js tools/engineer/session.js tests/anatomy/engineer-phone-cards.test.mjs tests/anatomy/engineer-phone-session.test.mjs
git commit -m "Phone: card list mirrored from the engine, load note recorded and never sent"
```

---

### Task 7: The Film screen: movement picker, load note, the card's filming rules

**Files:**
- Modify: `tools/engineer/capture.js` (`doors` :82-109, `typedForm` :239-279), `tools/engineer/index.html` (CSS for `.cap-pick`, `.cap-load` chips)
- Test: `tests/anatomy/engineer-phone-page.test.mjs` (text checks)

Before writing the markup and CSS, load the `ui-ux-pro-max` skill and follow its mobile rules for pickers, segmented controls and 44 px targets; keep the page's existing `--tap` variable.

**Interfaces:**
- Consumes: `cardFor`, `cardList`, `filmLines` from `./cards.js`; `LOAD_KINDS`, `loadNote`, `newSession`, `typedFields` from `./session.js`.
- Produces: `typedForm` renders, above Height: a `<select id="exercise" aria-label="Movement">` filled from `cardList()` (value `id`, text `name`), and a `Load` row of three chips (`LOAD_KINDS`) with the pounds input shown only for `loaded`. `go()` builds `typed = { ft, in, lb, loadKind, loadLb, view, exercise }` and reports `loadNote`'s error through the existing `err` line. `doors()` draws `filmLines(cardFor(draft.exercise ?? 'squat'), view)` instead of `FILM`. `capture.js` no longer imports `FILM`; remove the Task 6 shim if it exists. The "Earlier sessions" list stays in `capture.js` for this task (Task 8 moves it).

- [ ] **Step 1: Write the failing text checks in `engineer-phone-page.test.mjs`**

```js
test('the Film screen has a movement picker and a load note', () => {
  const cap = readFileSync(new URL('../../tools/engineer/capture.js', import.meta.url), 'utf8');
  assert.match(cap, /import \{[^}]*cardList[^}]*\} from '\.\/cards\.js'/);
  assert.match(cap, /id: 'exercise'/); assert.match(cap, /LOAD_KINDS/); assert.match(cap, /loadNote\(/);
  assert.doesNotMatch(cap, /\bFILM\b/);
  const session = readFileSync(new URL('../../tools/engineer/session.js', import.meta.url), 'utf8');
  assert.doesNotMatch(session, /export const FILM/);
});
```

- [ ] **Step 2: Run it to see it fail**

- [ ] **Step 3: Implement**, then `await import('../../tools/engineer/capture.js')` in the existing import smoke test still passes.

- [ ] **Step 4: Run the full Node suite.** Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add -- tools/engineer/capture.js tools/engineer/session.js tools/engineer/index.html tests/anatomy/engineer-phone-page.test.mjs
git commit -m "Film screen: movement picker, load note, the card's filming rules"
```

---

### Task 8: The home and the Sets screen

**Files:**
- Create: `tools/engineer/home-logic.js`, `tools/engineer/home.js`, `tools/engineer/sets.js`
- Modify: `tools/engineer/index.html`, `tools/engineer/main.js`, `tools/engineer/capture.js` (remove the "Earlier sessions" list and `askDelete`, moved to `sets.js`)
- Test: create `tests/anatomy/engineer-phone-home.test.mjs`; modify `tests/anatomy/engineer-phone-page.test.mjs` (its regexes on `capture.js` and the header)

Load the `ui-ux-pro-max` skill before the markup and CSS; doors at least 64 px tall, the whole row tappable, one line of plain text under each door name.

**Interfaces:**
- Produces (`home-logic.js`, pure):
  - `export const isStudioHash = hash => boolean`: true when the hash, without `#`, URL decodes and JSON parses to an object with a string `region`.
  - `export const startScreen = hash => isStudioHash(hash) ? 'studio' : 'home'`
  - `export function rowText(session, now = Date.now())` → `{ name, when, movement, pattern, saved }`: `name` the label or `Athlete` when it has a `clientUid` and no label; `when` the date as `Dec 18` style (same year) or `Dec 18, 2025`; `movement` from `cardFor(session.exercise)?.name ?? session.exercise`; `pattern` the pattern name with `(confirmed)` when `patternConfirmed`, `Not reviewed yet` when `session.pattern` is null; `saved` `'On the account'` when `remoteId`, else `'On this phone'`.
  - `export const openTarget = session => session.pattern ? 'breakdown' : 'capture'`
- Produces (`home.js`): `mount(root, { who, onFilm, onSets, onStudio })` renders three doors with ids `door-film`, `door-sets`, `door-studio`, the signed in coach (`who.email`) and a Sign out button that calls `who.signOut()`.
- Produces (`sets.js`): `mount(root, { onOpen, onClose, toast })` lists `store.allSessions()` newest first using `rowText`, a tap calls `onOpen(session)`, Delete uses the moved `askDelete` flow and `deleteCopy`; Save to account and Save video per clip move here with it.
- Produces (`index.html`): `<section id="home">`, `<section id="sets" hidden>`, and the figure page wrapped in `<section id="studio" hidden>`; the header's back control becomes `<button id="back" class="back" aria-label="Back">`.
- Produces (`main.js`): `run(who)` mounts the home, shows `startScreen(location.hash)`; `openStudio()` runs the existing figure setup once (move the body of today's `run` after the `P` line into `initStudio(P)`, called on first `openStudio`); `show(id)` hides the other sections; `#back` goes to the home from any screen, and to `../` from the home. `onOpen` from Sets calls `openBreakdown(session)` when `openTarget(session) === 'breakdown'`, else `openCapture()` followed by `capture.open(session)`.

- [ ] **Step 1: Write the failing tests in `engineer-phone-home.test.mjs`**

```js
test('startScreen opens the Studio only for a Studio hash', () => {
  assert.equal(startScreen(''), 'home'); assert.equal(startScreen('#'), 'home'); assert.equal(startScreen('#nonsense'), 'home');
  assert.equal(startScreen('#' + encodeURIComponent(JSON.stringify({ region: 'Lower', preset: 'Ideal' }))), 'studio');
});
test('rowText describes a session for the Sets list', () => {
  const dec18 = new Date(2026, 11, 18, 9).getTime();
  const r = rowText({ label: '', clientUid: 'u1', createdAt: dec18, exercise: 'goblet-squat', pattern: { name: 'Knees caving' }, patternConfirmed: true, remoteId: 'r1' }, dec18);
  assert.deepEqual(r, { name: 'Athlete', when: 'Dec 18', movement: 'Squat', pattern: 'Knees caving (confirmed)', saved: 'On the account' });
  const u = rowText({ label: 'Tall guy', clientUid: null, createdAt: dec18, exercise: 'squat', pattern: null, patternConfirmed: false, remoteId: null }, dec18);
  assert.equal(u.pattern, 'Not reviewed yet'); assert.equal(u.saved, 'On this phone'); assert.equal(u.name, 'Tall guy');
  assert.equal(openTarget(u), 'capture'); assert.equal(openTarget({ pattern: { name: 'Ideal' } }), 'breakdown');
});
test('index.html has the three doors and the three screens', () => {
  const html = readFileSync(new URL('../../tools/engineer/index.html', import.meta.url), 'utf8');
  for (const id of ['home', 'sets', 'studio', 'capture', 'breakdown']) assert.match(html, new RegExp(`<section id="${id}"`));
  assert.match(html, /id="back"/);
  assert.match(html, /#home \.door\s*\{[^}]*min-height:\s*64px/);
});
test('main.js mounts the home and builds the Studio lazily', () => {
  const main = readFileSync(new URL('../../tools/engineer/main.js', import.meta.url), 'utf8');
  assert.match(main, /import \{[^}]*startScreen[^}]*\} from '\.\/home-logic\.js'/);
  assert.match(main, /function openStudio\(/); assert.match(main, /function initStudio\(/);
  assert.match(main, /mountHome\(\$\('home'\)/); assert.match(main, /mountSets\(\$\('sets'\)/);
});
```
In `engineer-phone-page.test.mjs`, update the regexes that look for `href="../"`, `Earlier sessions` or `askDelete` in `capture.js` to point at `sets.js`; keep the `mountCapture($('capture')`, `fitFromJson(P.fit)`, `closeBreakdown ... resetFit()` and `P.yaw` checks passing.

- [ ] **Step 2: Run both test files to see them fail**

- [ ] **Step 3: Implement** `home-logic.js`, `home.js`, `sets.js`, the `index.html` sections and CSS, the `main.js` restructure, and move the list out of `capture.js`.

- [ ] **Step 4: Run the full Node suite.** Expected: all pass. Then serve the page and look at it: temporarily add to the training app's `.claude/launch.json` the entry `{"name": "engine-static", "runtimeExecutable": "bash", "runtimeArgs": ["-c", "cd /Users/joshgangaware/Documents/reel-studio-engine/.worktrees/round-two && python3 -m http.server 8765 --bind 127.0.0.1"], "port": 8765}`, open `http://localhost:8765/tools/engineer/` in the browser pane at the mobile preset, tap each door and Back, and revert the launch.json change before committing.

- [ ] **Step 5: Commit**

```bash
git add -- tools/engineer/home-logic.js tools/engineer/home.js tools/engineer/sets.js tools/engineer/index.html tools/engineer/main.js tools/engineer/capture.js tests/anatomy/engineer-phone-home.test.mjs tests/anatomy/engineer-phone-page.test.mjs
git commit -m "Phone: a home with Film, Sets and Studio; the figure opens on demand"
```

---

### Task 9: The breakdown brings the Mac page's readout whole

**Files:**
- Create: `tools/engineer/readout.js`
- Modify: `tools/engineer/breakdown.js`, `tools/engineer/units.js` (`diffText`), `tools/engineer/index.html` (CSS `.bd-readout` table, `.bd-readout .over` red)
- Test: create `tests/anatomy/engineer-phone-readout.test.mjs`; modify `tests/anatomy/engineer-phone-breakdown.test.mjs` (text checks)

**Interfaces:**
- Consumes: `idealReadsFrom` from `../body-engineer/diff.js` (Task 5), `solveUpper` from `../anatomy-studio/upper/model.js`, `READ_LABELS` from `./breakdown-logic.js`, `readValue` from `./units.js`, the review document shape in `tests/body/fixtures/goblet-side.review.json` (`reads.per_rep[i][id]` is `{ value, unit, tag }` or `{ left: {...}, right: {...} }`; `reads.summary[id]` has `mean`, `worst`, `unit`, `tag`; `thresholds`; `reps`; `suggestion.pattern`, `suggestion.evidence` may be absent).
- Produces (`readout.js`, pure):
  - `export function readOrder(review)` → the read ids present in `review.reads.summary`, those in `review.suggestion?.evidence ?? []` first in that order, the rest in the summary's order.
  - `export function readoutRows(review, repIdx, idealReads)` → `[{ id, side, label, client, ideal, diff, red, segment }]`, one row per read and per side for `{left,right}` reads. `client` is `readValue(v, unit, tag)` of the rep's `value` when `repIdx != null`, else of the summary `mean`. `ideal` is `readValue(idealValue, unit, 'measured')` when `idealReads[id]` (or `[id][side]`) has a finite value, else the string `'no figure value'`. `diff` is `diffText(v - idealValue, unit)` when both exist, else `''`. `red` is `review.thresholds[id] != null && Math.abs(v) > review.thresholds[id]`. `segment` as `SEGMENT_OF` in the card: trunk reads `'trunk'`, `knee_vs_toe_line` `shin-${side}`, `heel_lift` `foot-${side}`, `shin_angle` `'shin-left'`, else `'trunk'`.
  - `export function worstRep(review, id, side)` → the index of the rep whose value has the largest magnitude for that read, or `null`.
  - `export function seekTime(review, repIdx)` → the midpoint of that rep's hold in seconds (read the rep fields from `phaseAt` in `tools/body-engineer/phase.js`).
- Produces (`units.js`): `export const diffText = (delta, unit)` → for `deg`: `'+3°'` / `'−2°'` (U+2212); for `cm`: `'+1.2 in'` / `'−0.4 in'`; `'0'` style never: a zero delta reads `'same'`.
- Produces (`breakdown.js`): the skeleton draws from the first frame (`skeletonAlpha` returns 1; the schedule import goes); the timeline draws reps, holds and the cursor only; the reads block becomes a table from `readoutRows(review, repIdx, idealReads)` where `repIdx` is the rep under the cursor while playing or scrubbing and `null` otherwise, and `idealReads = idealReadsFrom(solveUpper({ ...ideal.P, uPhase: 1 }))` recomputed when the pattern changes; a row's `over` class when `red`; tapping a row seeks to `seekTime(review, worstRep(...))`, sets `lit = [segment]`, and passes it to `draw(...)` as `highlight`, to `ideal.highlight(lit)` and (Task 10) to the anatomy pane. The header line says `Rep N` or `Whole set`.

- [ ] **Step 1: Write the failing tests in `engineer-phone-readout.test.mjs`** (load `goblet-side.review.json` with the `fx` helper used by the other phone tests)

```js
test('readOrder puts the evidence first and copes without it', () => {
  const rv = fx('goblet-side');
  const withEv = { ...rv, suggestion: { ...rv.suggestion, evidence: ['rib_tilt'] } };
  assert.equal(readOrder(withEv)[0], 'rib_tilt');
  const { evidence, ...rest } = withEv.suggestion;
  assert.deepEqual(readOrder({ ...rv, suggestion: rest }), Object.keys(rv.reads.summary));
});
test('readoutRows: client, Ideal, difference, red by the card threshold', () => {
  const rv = fx('goblet-side');
  const ideal = { trunk_angle: { value: 20 }, knee_vs_toe_line: { left: { value: 1 }, right: { value: 1 } } };
  const rows = readoutRows(rv, null, ideal);
  const trunk = rows.find(r => r.id === 'trunk_angle');
  assert.match(trunk.client, /^\d+°$/); assert.equal(trunk.ideal, '20°'); assert.match(trunk.diff, /^(\+|−)\d+°$|^same$/);
  const com = rows.find(r => r.id === 'com_over_midfoot');
  assert.equal(com.ideal, 'no figure value'); assert.equal(com.diff, '');
  assert.equal(com.red, Math.abs(rv.reads.summary.com_over_midfoot.mean) > rv.thresholds.com_over_midfoot);
  assert.ok(rows.some(r => r.id === 'load_over_midfoot'), 'an old review with a load keeps its load row');
  assert.ok(rows.find(r => r.id === 'knee_vs_toe_line' && r.side === 'left').segment === 'shin-left');
  const rep0 = readoutRows(rv, 0, ideal).find(r => r.id === 'trunk_angle');
  assert.match(rep0.client, /^\d+°$/);
});
test('worstRep and seekTime point at the worst moment', () => {
  const rv = fx('goblet-side');
  const i = worstRep(rv, 'trunk_angle', null);
  assert.ok(Number.isInteger(i));
  const t = seekTime(rv, i);
  assert.ok(t > 0 && t < rv.duration);
  if (i > 0) assert.ok(t > seekTime(rv, i - 1));   // the rep fields are the ones phaseAt reads
});
test('diffText', () => {
  assert.equal(diffText(3.2, 'deg'), '+3°'); assert.equal(diffText(-2.4, 'deg'), '−2°');
  assert.equal(diffText(2.54, 'cm'), '+1.0 in'); assert.equal(diffText(0, 'cm'), 'same');
});
```
In `engineer-phone-breakdown.test.mjs` add text checks: `breakdown.js` imports `readoutRows` from `./readout.js` and `idealReadsFrom` from `../body-engineer/diff.js`, no longer imports `schedule.js`, and contains `uPhase: 1`.

- [ ] **Step 2: Run the two test files to see them fail**

- [ ] **Step 3: Implement `readout.js`, `diffText`, and the `breakdown.js` changes**

- [ ] **Step 4: Run the full Node suite**, then serve the page (as in Task 8 Step 4) and open a saved session's breakdown if one exists on the dev page; otherwise check the table renders by loading a fixture through `window.__engineer.openBreakdown` with a fixture review and a short local clip of your own, never a client's.

- [ ] **Step 5: Commit**

```bash
git add -- tools/engineer/readout.js tools/engineer/breakdown.js tools/engineer/units.js tools/engineer/index.html tests/anatomy/engineer-phone-readout.test.mjs tests/anatomy/engineer-phone-breakdown.test.mjs
git commit -m "Breakdown: the readout with Ideal and difference, skeleton from frame one, tap a row to see it"
```

---

### Task 10: The Anatomy view

**Files:**
- Create: `tools/engineer/anatomy-pane.js`
- Modify: `tools/engineer/breakdown-logic.js` (`LAYOUT_LABELS`, `startLayout`, `partsFor`), `tools/engineer/breakdown.js` (`applyLayout`, the pane, the caption), `tools/engineer/index.html` (CSS `.bd-anatomy`)
- Test: `tests/anatomy/engineer-phone-breakdown.test.mjs`, create `tests/anatomy/engineer-phone-anatomy.test.mjs`

**Interfaces:**
- Consumes: `createStage` from `../anatomy-studio/core/stage.js`, `LowerRig` from `../anatomy-studio/lower/rig.js`, `DEFAULTS as LOWER_DEFAULTS` and `idealDepth` from `../anatomy-studio/lower/model.js`, `SHARED_DEFAULTS` from `../anatomy-studio/core/state.js`, `studioFor` from `./breakdown-logic.js`, `cardFor` from `./cards.js`.
- Produces (`breakdown-logic.js`):
  - `LAYOUT_LABELS = { beside: 'Beside', overlay: 'Over', anatomy: 'Anatomy' }`
  - `startLayout(saved, hasStudio = true)` → `'overlay'` for `'overlay'`; `'anatomy'` for `'anatomy'` when `hasStudio`; `'beside'` otherwise.
  - `export const partsFor = segments => [...new Set(segments.map(s => s.startsWith('shin') ? 'tibia' : s.startsWith('foot') ? 'foot' : 'spine'))]`
  - `export const anatomyCaption = pattern => pattern === 'Ideal' ? 'Both figures show the Ideal.' : \`Left: ${pattern}. Right: the Ideal.\``
- Produces (`anatomy-pane.js`): `export class AnatomyPane { constructor(host, settings, yawDeg); setSettings(partial); update(phase); highlight(parts); resize(); render(); dispose(); }`. It owns one `createStage(host, { width, height, clear: 0x111214, alpha: true })` and one `LowerRig`; `P = { ...SHARED_DEFAULTS, ...LOWER_DEFAULTS, exercise: 'Squat', bones: true, muscles: true, colorBy: 'Activity', loads: false, ...settings }`; `update(phase)` sets `P.depth = (P.uDepthMax ?? idealDepth()) * phase` and calls `rig.update({ ...P, highlight })` only when phase or settings changed; the camera starts at the Side camera from `lower/region.js` CAMS rotated to `yawDeg` about the y axis; `controls.enablePan = false`, one finger rotates, a double tap resets the camera (copy the pattern at `main.js:53-62`).
- Produces (`breakdown.js`): the layout chips come from `LAYOUT_LABELS`, Anatomy offered only when `cardFor(review.exercise)?.studio`; `applyLayout('anatomy')` hides the video and skeleton canvases, shows two panes side by side (`.bd-anatomy` left, the Ideal right in beside mode: `ideal.setMode('beside')`), creates the `AnatomyPane` on first use with `studioFor(review, pattern)` and the Ideal's render yaw, and shows `anatomyCaption(pattern)` under the stage; `render(t)` calls `pane.update(phaseNow(t)); pane.render()` when the layout is anatomy; `choose(name)` calls `pane.setSettings({ ...LOWER_DEFAULTS, ...studioFor(review, name) })`; the lit segments from Task 9 reach `pane.highlight(partsFor(lit))`.

- [ ] **Step 1: Write the failing tests**

`engineer-phone-breakdown.test.mjs`: extend the `startLayout` test (:111-114):
```js
assert.equal(startLayout('anatomy'), 'anatomy'); assert.equal(startLayout('anatomy', false), 'beside');
assert.deepEqual(Object.keys(LAYOUT_LABELS), ['beside', 'overlay', 'anatomy']);
assert.deepEqual(partsFor(['shin-left', 'foot-right', 'trunk', 'shin-right']), ['tibia', 'foot', 'spine']);
assert.equal(anatomyCaption('Ideal'), 'Both figures show the Ideal.');
assert.equal(anatomyCaption('Knees caving'), 'Left: Knees caving. Right: the Ideal.');
```
and text checks: `breakdown.js` imports `AnatomyPane` from `./anatomy-pane.js` and contains `partsFor(` and `anatomyCaption(`.

`engineer-phone-anatomy.test.mjs` (headless, the way `engineer-phone-highlight.test.mjs` shims `document` and registers the scene stub): construct `new LowerRig(scene)` with the pane's parameter recipe for the `'Knees caving'` preset at `depth` 0.85 and assert the rig solved (`rig.S.legs.length === 2`) and that `applyHighlight(['tibia'])` leaves the tibia bones on `MAT.bone` while the femur goes dim. The `AnatomyPane` class itself needs WebGL and is not constructed in Node; the test covers the recipe it uses.

- [ ] **Step 2: Run the two files to see them fail**

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the full Node suite**, then serve the page and switch a breakdown to Anatomy at the mobile preset: both figures move with the clock, the caption reads, a double tap resets the camera.

- [ ] **Step 5: Commit**

```bash
git add -- tools/engineer/anatomy-pane.js tools/engineer/breakdown-logic.js tools/engineer/breakdown.js tools/engineer/index.html tests/anatomy/engineer-phone-breakdown.test.mjs tests/anatomy/engineer-phone-anatomy.test.mjs
git commit -m "Breakdown: an Anatomy layout, the client's pattern and the Ideal as the Studio's figure"
```

---

### Task 11: Docs, the model set guide, and the version

**Files:**
- Create: `docs/model-sets.md`
- Modify: `tools/anatomy-studio/README.md` ("Shipping the coach's reference": bodyweight, `--allow-load`, a pointer to the guide), `tools/engineer/README.md` (the three screens, the picker, the load note, the readout, Anatomy, the alias), `README.md` (the `reference` row: `--allow-load`; the card id `squat`), `CHANGELOG.md` (`## 1.20.0 (unreleased)` with one line per task above), `reel_engine/__init__.py` (`__version__ = "1.20.0"`), `pyproject.toml` (`version = "1.20.0"`)
- Test: `tests/test_version.py` if it exists, else none (the existing suite must stay green)

`docs/model-sets.md` contents: one filming session, all ten movements in Josh's order (squat, hinge, split squat, static posture, push-up, inverted row, pull-up, side plank, knee raise, sit-up), front and side for each, bodyweight, a second of standing still before each set, five reps with a one second pause at the bottom where a rep has one, the hold length for holds (side plank, static posture: 20 seconds), the camera rules per kind (reps on the feet and holds: phone at hip height, square on; hanging: phone at chest height; floor: phone at floor level, square to the long side of the body), the three filming rules, and a line that only the squat section feeds the builder this round. Plain words, no dashes, no hype.

- [ ] **Step 1: Write the files**
- [ ] **Step 2: Run both full suites.** Expected: green.
- [ ] **Step 3: Commit**

```bash
git add -- docs/model-sets.md tools/anatomy-studio/README.md tools/engineer/README.md README.md CHANGELOG.md reel_engine/__init__.py pyproject.toml
git commit -m "Docs: the model set guide, round two notes, version 1.20.0"
```

---

### Task 12: Design critique of the built screens

**Files:**
- Modify: `tools/engineer/index.html` (CSS), and only the phone modules the critique names
- Test: the existing Node suite

- [ ] **Step 1: Serve the page** (Task 8 Step 4 recipe) and screenshot the home, the Film screen, the Sets list, and the breakdown in Beside and Anatomy at 375 px and 430 px wide (the browser pane's mobile preset, then a custom 430 by 932).
- [ ] **Step 2: Run the `design:design-critique` skill** on those screenshots with the spec's section 3 as the brief.
- [ ] **Step 3: Fix every finding the critique marks important** that is CSS or copy; log the rest in the report for Josh.
- [ ] **Step 4: Run the full Node suite; revert the launch.json entry.** Expected: green, app tree clean.
- [ ] **Step 5: Commit**

```bash
git add -- tools/engineer/index.html tools/engineer
git commit -m "Phone: design critique fixes"
```

---

### Task 13: The training app side (runs in `/Users/joshgangaware/iron-gang-training`, after the engine merge and tag)

This task runs only after the engine branch is merged and tagged `v2026.12.2` on Josh's word. It follows the app's own sync pattern: `git worktree add .claude/worktrees/engineer-round-two -b engineer-round-two origin/main`, symlink `node_modules`, then:

**Files:**
- Modify: `functions-engine/validate.py` (:1 docstring, :10), `functions-engine/requirements.txt` (:2 pin `@v2026.12.2`), `functions-engine/tests/test_validate.py`
- Run: `node scripts/sync-engineer.mjs /Users/joshgangaware/Documents/reel-studio-engine <merged engine commit>`

**Interfaces:**
- Produces: `validate.py` `from reel_engine.body.cards import ALIASES, CARDS` and `EXERCISES = tuple(CARDS) + tuple(ALIASES)`; the refusal message becomes `"Only the squat is reviewed so far"`; the docstring no longer claims the module imports nothing from the engine.

- [ ] **Step 1: Write the failing test** in `test_validate.py`: `payload(exercise="squat")` passes, `payload(exercise="goblet-squat")` passes, `payload(exercise="deadlift")` fails with `"Only the squat is reviewed so far"`.
- [ ] **Step 2: Run** `cd functions-engine && venv/bin/python -m unittest discover tests -v` with `REEL_ENGINE_DIR` pointing at the engine checkout on the tag. Expected: FAIL.
- [ ] **Step 3: Implement**, then re-run. Expected: OK.
- [ ] **Step 4: Sync the page** with `scripts/sync-engineer.mjs`, run `npm run test:engineer`. Expected: pass.
- [ ] **Step 5: Commit, push the branch, open the PR; Josh merges, runs `npm run build`, `npx firebase deploy` (hosting and the function).**

---

## Rulings the plan makes (the spec is the authority; these fill its gaps)

1. The Python card module is renamed `squat.py`; `goblet-squat` lives on only as a registry alias and in old documents and fixtures.
2. The Ideal column reads the figure at phase 1 (its bottom), as the Mac panel does; the client value is the rep's bottom value or the set's mean.
3. The side off square warning fires from 20° off for any clip resolved or declared as a side view, including an oblique clip auto resolved to side, which then carries both warnings.
4. `suggestion.evidence` is added to the review document so the phone need not mirror `EVIDENCE`; old documents fall back to summary order.
5. In Anatomy the pane and the Ideal pane both follow the clip's hip phase; the pane's depth is `uDepthMax * phase`, so with a reference it reaches the coach's depth as the Ideal does.
6. The breakdown no longer reads the schedule; the schedule stays on the review document for the exported video, unchanged.
7. The difference column uses a true minus sign; the breakdown is the coach's table, and the exported client video does not show it.
