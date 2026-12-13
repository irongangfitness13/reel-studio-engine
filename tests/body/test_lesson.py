import json, os, unittest, copy, tempfile, zipfile
from pathlib import Path
from unittest import mock
from reel_engine import media, pose as pose_mod
from reel_engine.render import Job
from reel_engine.body import lesson
from tests.body import synth
FIX = Path(__file__).parent / "fixtures"
side = lambda: json.loads((FIX / "goblet-side.review.json").read_text())
front = lambda: json.loads((FIX / "goblet-front.review.json").read_text())
FIT = {"height_m": 1.88, "weight_kg": 86.2, "height_typed": True, "px_per_m": {"goblet-side": 600, "goblet-front": 600}}
OPTS = {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"}

class RepPlanTests(unittest.TestCase):
    def test_six_or_eight_reps_always(self):
        self.assertEqual(lesson.rep_plan(3), {"clean": [0, 1], "speed": [2, 0, 1], "slow": ["worst"]})
        self.assertEqual(lesson.rep_plan(5), {"clean": [0, 1], "speed": [2, 3, 4], "slow": ["worst"]})
        self.assertEqual(lesson.rep_plan(6), {"clean": [0, 1, 2], "speed": [3, 4, 5], "slow": ["worst", 5]})
        self.assertEqual(lesson.rep_plan(8)["speed"], [3, 4, 5]); self.assertEqual(lesson.rep_plan(8)["slow"], ["worst", 7])
        self.assertEqual(lesson.rep_plan(2), {"clean": [0, 1], "speed": [0, 1, 0], "slow": ["worst"]})
        self.assertEqual(lesson.rep_plan(5, slow=2)["slow"], ["worst", 4]); self.assertEqual(lesson.rep_plan(8, slow=1)["slow"], ["worst"])
        with self.assertRaises(ValueError): lesson.rep_plan(1)

class BuildTests(unittest.TestCase):
    def test_side_fixture_builds_a_45_to_60_s_lesson(self):
        p = lesson.build(side(), FIT, "goblet-side.mov", {"name": "Josh", "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        kinds = [s["kind"] for s in p["stretches"]]
        # near foot, standing-moment drift (2026-12-13): the clean side clip no longer reads a heel lift past 1 cm, so both freezes are
        # rib_tilt (reps 3 and 5) and the two of them need two slow reps (they cannot share one) to reach 45 s
        self.assertEqual(kinds, ["clean", "clean", "speed", "speed", "speed", "slow", "slow"])
        self.assertEqual(p["stretches"][5]["rep"], 3)             # rep 3 flares furthest back (15 deg)
        self.assertEqual(p["stretches"][-1]["rep"], 5)            # the second slow rep (near foot, 2026-12-13: the heel freeze is gone, so a second rib_tilt freeze takes rep 5)
        self.assertEqual([s["speed"] for s in p["stretches"]][-1], 0.5); self.assertEqual(p["stretches"][-1]["fps"], 60)
        self.assertFalse(p["stretches"][0]["overlay"]); self.assertTrue(p["stretches"][2]["overlay"])
        self.assertEqual([f["read"] for f in p["freezes"]], ["rib_tilt", "rib_tilt"])   # the headline's flare-back first; the heel freeze went with the left heel (near foot, 2026-12-13)
        f0, rv = p["freezes"][0], side(); rep3 = rv["reps"][2]
        self.assertEqual((f0["read"], f0["rep"]), ("rib_tilt", 3)); self.assertTrue(rep3["start"] <= f0["t"] <= rep3["end"])
        self.assertEqual(f0["value"], abs(rv["reads"]["per_rep"][2]["rib_tilt"]["worst_back"]))   # rep 3's worst_back
        for f in p["freezes"]:
            slow = p["stretches"][f["stretch"]]; self.assertEqual(slow["kind"], "slow")
            self.assertTrue(slow["in"] <= f["t"] <= slow["out"]); self.assertNotIn("inferred", f["text"]); self.assertNotIn("measured", f["text"])
            if f["unit"] == "cm": self.assertIn(" in", f["text"])
        self.assertEqual(p["spec"]["clips"][0]["freeze"][0], {"at": p["stretches"][0]["in"], "duration": 2})
        self.assertEqual(p["spec"]["clips"][-1]["freeze"][-1]["duration"], 8)
        self.assertTrue(all(c["muted"] for c in p["spec"]["clips"])); self.assertIs(p["spec"]["captions"], False)
        title = [o for o in p["spec"]["overlays"] if o["type"] == "title"][0]
        self.assertEqual(title["text"], "Josh · Goblet squat · Side view"); self.assertEqual((title["start"], title["end"]), (0, 2))
        verdict = [o for o in p["spec"]["overlays"] if abs(o["end"] - o["start"] - 8) < 1e-6]
        self.assertEqual(len(verdict), 4); self.assertEqual(p["verdict"]["headline"], verdict[0]["text"])   # 3 when the pattern's cost is ""
        self.assertEqual((verdict[0]["y"], verdict[0]["max_h"]), (0.19, 0.20))   # ends above the cost box, starts below the logo
        self.assertTrue(43.5 <= lesson.total(p) <= 58.5)          # 45 to 60 s with the 1.5 s end card
        self.assertEqual(len(p["id"]), 12)
    def test_front_fixture_builds_a_45_to_60_s_lesson(self):
        p = lesson.build(front(), FIT, "goblet-front.mov", OPTS)
        self.assertEqual(p["title"], "Goblet squat · Front view"); self.assertEqual(p["pattern"], "Pelvis drops to one side")
        self.assertEqual(p["stretches"][-1]["rep"], 4)            # rep 4 has the largest pelvis drop
        self.assertEqual(len(p["freezes"]), 2)
        self.assertEqual(p["freezes"][0]["read"], "pelvis_lateral_tilt")   # the headline's primary read is freeze 1
        self.assertTrue(43.5 <= lesson.total(p) <= 58.5)
    def test_freezes_option_and_no_name(self):
        p = lesson.build(front(), FIT, "goblet-front.mov", {"name": None, "slow": None, "freezes": 1, "show": "ideal", "size": "1080x1920"})
        self.assertEqual(len(p["freezes"]), 1); self.assertEqual(p["title"], "Goblet squat · Front view")
    def test_clean_set_has_no_freezes_and_an_ideal_verdict(self):
        rv = side(); rv["suggestion"]["pattern"] = "Ideal"
        for row in rv["reads"]["per_rep"]:
            for r in row.values():
                for x in ([r["left"], r["right"]] if "left" in r else [r]): x["worst"] = 0.0
        p = lesson.build(rv, FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        slow = [s for s in p["stretches"] if s["kind"] == "slow"]          # no freezes: the length fallback adds rep 4 after the worst
        self.assertEqual(p["freezes"], []); self.assertEqual(slow[0]["rep"], 5); self.assertEqual(p["verdict"]["cost"], "")
    def test_none_reads_are_skipped(self):
        rv = side()
        for row in rv["reads"]["per_rep"]: row["com_over_midfoot"]["worst"] = None; row["com_over_midfoot"]["value"] = None
        p = lesson.build(rv, FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertTrue(all(f["read"] != "com_over_midfoot" for f in p["freezes"]))
    def test_pelvis_tilt_never_freezes_alone(self):
        rv = side()
        for row in rv["reads"]["per_rep"]:
            for rid, r in row.items():
                if rid in ("com_over_midfoot", "rib_tilt"): r.update(worst=0.0, worst_back=0.0)
            for r in row["heel_lift"].values(): r["worst"] = 0.0
            row["pelvis_tilt"]["worst"] = 30.0
        p = lesson.build(rv, FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 2, "show": "ideal", "size": "1080x1920"})
        self.assertEqual(p["freezes"], [])
    def test_out_time_arithmetic(self):
        st = [{"in": 0, "out": 4, "speed": 1.0}, {"in": 10, "out": 14, "speed": 0.5}]
        fz = [{"stretch": 1, "t": 12.0}]
        self.assertAlmostEqual(lesson.out_time(st, fz, 0, 1.0), 2 + 1.0)                 # after the 2 s title freeze
        self.assertAlmostEqual(lesson.out_time(st, fz, 1, 11.0), 2 + 4 + 2.0)             # slow: 1 s of source is 2 s out
        self.assertAlmostEqual(lesson.out_time(st, fz, 1, 13.0), 2 + 4 + 6.0 + 3)         # past the freeze at 12 s
    def test_freeze_line_y_follows_the_head_in_the_pose(self):
        # The front fixture freezes the pelvis (a trunk read: its box goes above the head) and then the knee (on the head).
        lines = lambda p: [o for o in p["spec"]["overlays"] if o["type"] == "headline" and o.get("anim") == "fade"]
        bare = lines(lesson.build(front(), FIT, "goblet-front.mov", OPTS))
        self.assertEqual([o["y"] for o in bare], [0.30, 0.12])
        self.assertTrue(all(o["max_h"] == 0.20 for o in bare))
        data = synth.squat("side", lead_in_s=24.0)
        for fr in data["frames"]:                   # up 0.1, so the head at the front freeze is clear of the 0.45 clamp
            for k, q in fr.items(): fr[k] = (q[0], q[1] - 0.1, *q[2:])
        p = lesson.build(front(), FIT, "goblet-front.mov", OPTS, pose=data)
        self.assertEqual([f["segments"][0] for f in p["freezes"]][:2], ["trunk", "shin-left"])
        lm = pose_mod.at(data, p["freezes"][1]["t"] - 0.10)
        head = min(lm[k][1] for k in ("lEar", "rEar", "lShoulder", "rShoulder"))
        self.assertAlmostEqual(lines(p)[1]["y"], max(0.06, min(0.45, head)), places=3)
        lm = pose_mod.at(data, p["freezes"][0]["t"] - 0.10)
        top = min(lm[k][1] for k in ("lEar", "rEar", "lShoulder", "rShoulder"))
        self.assertAlmostEqual(lines(p)[0]["y"], max(0.20, min(0.60, top - 0.11)), places=3)
        self.assertLess(lines(p)[0]["y"], top)                         # above the head, never over the trunk
        higher = copy.deepcopy(data)
        for fr in higher["frames"]:
            for k, q in fr.items(): fr[k] = (q[0], q[1] - 0.05, *q[2:])
        self.assertAlmostEqual(lines(lesson.build(front(), FIT, "goblet-front.mov", OPTS, pose=higher))[1]["y"], lines(p)[1]["y"] - 0.05, places=3)
    def test_spec_shape(self):
        p = lesson.build(front(), FIT, "goblet-front.mov", OPTS)
        s = p["spec"]
        self.assertEqual({k: s[k] for k in ("size", "brand", "captions", "endcard", "sequences", "dim")},
                         {"size": "1080x1920", "brand": "brand/iron-gang", "captions": False, "endcard": True, "sequences": [], "dim": None})
        self.assertEqual(len(s["clips"]), len(p["stretches"]))
        for c, st in zip(s["clips"], p["stretches"]):
            self.assertEqual((c["source"], c["in"], c["out"]), ("goblet-front.mov", st["in"], st["out"]))
            self.assertEqual(c.get("speed", 1.0), st["speed"]); self.assertNotIn("fit", c)     # portrait source: no blur
        slow = s["clips"][-1]["freeze"]
        self.assertEqual([f for f in slow if f["duration"] == 3], sorted(({"at": f["t"], "duration": 3} for f in p["freezes"]), key=lambda f: f["at"]))
        self.assertEqual(p["stretches"][-1]["glow"], sorted({g for f in p["freezes"] for g in f["segments"]}))
        self.assertTrue(all(st["glow"] == [] for st in p["stretches"][:-1]))
        rv = front(); rv["size"] = [3840, 2160]
        self.assertTrue(all(c["fit"] == "blur" for c in lesson.build(rv, FIT, "x.mov", OPTS)["spec"]["clips"]))
    def test_a_heel_below_standing_never_freezes(self):
        # reps 4 and 5 with the left heel 1.4 and 2.2 cm below standing (over the 1 cm band): no freeze; a heel freeze
        # the plans do pick is always a rise. The schema 3 side fixture reads every heel as a rise (heel against its
        # own toe), so reps 4 and 5 carry the schema 2 fixture's heels, the ones that went below standing.
        rv = side()
        for i, (left, right) in ((3, (-1.391, -0.325)), (4, (-2.203, 0.587))):
            rv["reads"]["per_rep"][i]["heel_lift"]["left"]["worst"] = left
            rv["reads"]["per_rep"][i]["heel_lift"]["right"]["worst"] = right
        self.assertTrue(all(f["read"] != "heel_lift" for f in lesson.pick_freezes(rv, [3, 4], 4)))
        for slow in (None, 1, 2):
            p = lesson.build(rv, FIT, "goblet-side.mov", dict(OPTS, slow=slow))
            for f in p["freezes"]:
                if f["read"] == "heel_lift":
                    self.assertGreater(rv["reads"]["per_rep"][f["rep"] - 1]["heel_lift"][f["side"]]["worst"], 0)
    def test_knee_line_freezes_only_in_the_headline_direction(self):
        def knees(cm):
            rv = front(); rv["suggestion"]["pattern"] = "Knees caving"
            for row in rv["reads"]["per_rep"]:
                for x in row["knee_vs_toe_line"].values(): x["worst"] = cm
            return [f["read"] for f in lesson.build(rv, FIT, "goblet-front.mov", OPTS)["freezes"]]
        self.assertNotIn("knee_vs_toe_line", knees(4.0))          # shoved direction under a caving headline
        self.assertEqual(knees(-4.0)[0], "knee_vs_toe_line")
    def test_a_flared_back_rib_cage_never_freezes(self):
        rv = side(); rv["suggestion"]["pattern"] = "Rib cage tips forward"
        for row in rv["reads"]["per_rep"]:
            for rid, r in row.items():
                for x in ([r["left"], r["right"]] if "left" in r else [r]): x["worst"] = 0.0
            row["rib_tilt"]["worst"] = -15.0
        for slow in (1, 2):
            self.assertEqual(lesson.build(rv, FIT, "goblet-side.mov", dict(OPTS, slow=slow))["freezes"], [])
        self.assertEqual(lesson.pick_freezes(rv, range(len(rv["reps"])), 2), [])
    def test_freezes_sit_inside_their_rep_in_both_fixtures(self):
        # never on a standing client: every freeze the lesson picks (one, two or the default slow reps) sits strictly
        # inside its rep's movement, in both fixtures
        for name, rv in (("side", side()), ("front", front())):
            reps = rv["reps"]
            picks = [f for slow in (None, 1, 2) for f in lesson.build(rv, FIT, "x.mov", dict(OPTS, slow=slow))["freezes"]]
            if name == "side":
                # the side set headlines "Rib cage flares back": every default plan freezes on rib_tilt first
                self.assertTrue(picks); self.assertEqual(lesson.build(rv, FIT, "x.mov", OPTS)["freezes"][0]["read"], "rib_tilt")
            for f in picks:
                rep = reps[f["rep"] - 1]
                with self.subTest(fixture=name, rep=f["rep"], read=f["read"]):
                    self.assertTrue(rep["start"] + 0.15 < f["t"] < rep["end"] - 0.15, (f["t"], rep["start"], rep["end"]))
    def test_worst_rep_follows_the_fault_direction(self):
        # under "Knees caving" a shoved knee (+9 cm, the biggest |worst|) is not the worst rep: the caving one (-3) is
        rv = front(); rv["suggestion"]["pattern"] = "Knees caving"
        for i, row in enumerate(rv["reads"]["per_rep"]):
            for x in row["knee_vs_toe_line"].values(): x["worst"] = {1: 9.0, 3: -3.0}.get(i, 0.0)
        self.assertEqual(lesson.worst_rep(rv), 3)
        p = lesson.build(rv, FIT, "goblet-front.mov", OPTS)
        self.assertEqual([s["rep"] for s in p["stretches"] if s["kind"] == "slow"][0], 4)
        self.assertEqual(p["freezes"][0]["read"], "knee_vs_toe_line")
    def flare_back(self, reps):
        # the side review under "Rib cage flares back"; reps maps a 0-based rep to rib_tilt's (worst, worst_t, worst_back, worst_back_t)
        rv = side(); rv["suggestion"]["pattern"] = "Rib cage flares back"
        for row in rv["reads"]["per_rep"]:         # the fixture's own flare-back (12 to 15 deg) out of the way
            row["rib_tilt"].update(worst=0.0, worst_back=0.0)
        for i, (w, wt, b, bt) in reps.items():
            rv["reads"]["per_rep"][i]["rib_tilt"].update(worst=w, worst_t=wt, worst_back=b, worst_back_t=bt)
        return rv
    def test_flare_back_headline_freezes_on_the_backward_moment(self):
        # rep 2 tips 9 deg forward at 5.0 but flares 11 deg back at 5.6: the slow rep and freeze 1 follow the backward extreme
        rv = self.flare_back({1: (9.0, 5.0, -11.0, 5.6), 2: (3.0, 5.0, -4.0, 5.6)})
        plan = lesson.build(rv, FIT, "x.mov", {"slow": 1, "freezes": 2})
        self.assertEqual(lesson.worst_rep(rv), 1)
        f = plan["freezes"][0]
        self.assertEqual((f["read"], f["rep"], f["t"], f["value"]), ("rib_tilt", 2, 5.6, 11.0))
        self.assertIn("11°", f["text"]); self.assertNotIn("-", f["text"])
    def test_flare_back_uses_its_own_threshold(self):
        # 7 deg back is over the pattern's 6 deg (and under rib_tilt's 8): a rib_tilt freeze; 5 deg back: none.
        # Rep 2's heels stay near the floor in the fixture (read against the standing frame), so no heel freeze joins.
        rv = self.flare_back({1: (3.0, 5.0, -7.0, 5.6)})
        freezes = lesson.pick_freezes(rv, [1])
        self.assertEqual([(f["read"], f["t"], f["value"]) for f in freezes], [("rib_tilt", 5.6, 7.0)])
        self.assertEqual([(f["read"], f["side"]) for f in lesson.pick_freezes(self.flare_back({1: (3.0, 5.0, -5.0, 5.6)}), [1])],
                         [])
    def test_a_near_tie_adds_an_also_line_and_three_seconds(self):
        rv = front(); rv["suggestion"]["pattern"] = "Pelvis drops to one side"; rv["suggestion"]["also"] = "Knees shoved out"
        bare = front(); bare["suggestion"]["also"] = None
        plan = lesson.build(rv, FIT, "x.mov", OPTS)
        plan_without_also = lesson.build(bare, FIT, "x.mov", OPTS)
        self.assertIsNone(plan_without_also["verdict"]["also"])
        self.assertEqual(plan["verdict"]["also"]["pattern"], "Knees shoved out")
        from reel_engine.body.cards import get_card
        self.assertEqual(plan["verdict"]["also"]["text"], get_card("goblet-squat").CUES["Knees shoved out"]["also"])
        also = [o for o in plan["spec"]["overlays"] if o["text"] == plan["verdict"]["also"]["text"]][0]
        self.assertEqual((also["type"], also["y"], also["max_h"]), ("explanation", 0.80, 0.10))
        self.assertAlmostEqual(also["end"] - also["start"], 11, places=3)
        verdict = [o for o in plan["spec"]["overlays"] if abs(o["end"] - o["start"] - 11) < 1e-6]
        self.assertEqual(len(verdict), 5)                          # headline, cost, two fixes, also: one span
        self.assertEqual(plan["spec"]["clips"][-1]["freeze"][-1]["duration"], 11)
        self.assertEqual(plan_without_also["spec"]["clips"][-1]["freeze"][-1]["duration"], 8)
        self.assertEqual((lesson.verdict_s(plan), lesson.verdict_s(plan["verdict"]), lesson.verdict_s(plan_without_also)), (11, 11, 8))
        self.assertAlmostEqual(lesson.total(plan), lesson.total(plan_without_also) + 3, places=2)
        self.assertEqual(lesson.VERDICT_S, 8)
    def test_a_review_without_the_also_key_has_none(self):
        rv = front(); rv["suggestion"].pop("also", None)
        self.assertIsNone(lesson.build(rv, FIT, "x.mov", OPTS)["verdict"]["also"])
    def test_front_fixture_carries_the_knee_also_line(self):
        self.assertEqual(front()["suggestion"]["also"], "Knees shoved out")      # 0.455 vs 0.454
        self.assertIsNone(side()["suggestion"]["also"])                         # 0.992 vs 0.5
        plan = lesson.build(front(), FIT, "x.mov", OPTS)
        self.assertEqual(plan["verdict"]["also"]["pattern"], "Knees shoved out")
        self.assertTrue(43.5 <= lesson.total(plan) <= 58.5)
    def test_negative_freezes_count_is_none(self):
        self.assertEqual(lesson.pick_freezes(front(), [3], -1), [])
        self.assertEqual(lesson.build(front(), FIT, "goblet-front.mov", dict(OPTS, freezes=-1))["freezes"], [])
    def test_a_short_lesson_gets_a_second_slow_rep(self):
        one = lesson.build(side(), FIT, "goblet-side.mov", dict(OPTS, slow=1, freezes=0))
        self.assertLess(lesson.total(one), 43.5)                  # 38.9 s: one slow rep, no freeze
        p = lesson.build(side(), FIT, "goblet-side.mov", dict(OPTS, freezes=0))
        self.assertEqual([s["rep"] for s in p["stretches"] if s["kind"] == "slow"], [3, 5])
        self.assertGreaterEqual(lesson.total(p), 43.5)
    def test_two_slow_reps_skip_the_worst_when_it_is_last(self):
        rv = side(); rv["reads"]["per_rep"][4]["rib_tilt"]["worst_back"] = -20.0     # rep 5, the last, flares furthest back
        p = lesson.build(rv, FIT, "goblet-side.mov", dict(OPTS, slow=2))
        self.assertEqual([s["rep"] for s in p["stretches"] if s["kind"] == "slow"], [5, 4])

    def test_schema_2_review_still_builds_a_lesson(self):
        rv = json.loads((FIX / "goblet-side.review.json").read_text()); rv["schema"] = 2; rv.pop("footage", None)
        plan = lesson.build(rv, FIT, "side.mov", OPTS)
        self.assertNotIn("footage", json.dumps(plan))

    def test_lesson_spec_never_carries_warnings(self):
        rv = json.loads((FIX / "goblet-side.review.json").read_text())
        rv["warnings"] = ["Phone tilted about 9 degrees; angles are corrected from the feet."]
        rv.setdefault("footage", {})["warnings"] = list(rv["warnings"])
        plan = lesson.build(rv, FIT, "side.mov", OPTS)
        dumped = json.dumps(plan)
        self.assertNotIn("Phone tilted", dumped); self.assertNotIn('"footage"', dumped); self.assertNotIn('"warnings"', dumped)


class StageTests(unittest.TestCase):
    """plan_stage / compose_stage with no video and no model: they validate and build before touching either."""
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.video = self.tmp / "goblet-side.mov"; self.video.write_bytes(b"")
        assets = self.tmp / "assets"; (assets / "models").mkdir(parents=True)
        (assets / "models" / "pose_landmarker_full.task").write_bytes(b"")
        self.logs = []
        self.job = Job({}, None, os.devnull, assets, cache=self.tmp / "cache", log=lambda *a: self.logs.append(" ".join(map(str, a))))
        self.opts = dict(OPTS)
    def session_from_fixture(self, stem, height_typed, schema=2):
        session = Path(tempfile.mkdtemp(dir=self.tmp))
        rv = json.loads((FIX / f"{stem}.review.json").read_text()); rv["schema"] = schema
        (session / f"{stem}.review.json").write_text(json.dumps(rv))
        (session / f"{stem}.pose.json").write_text(json.dumps(synth.squat("side", lead_in_s=24.0)))
        (session / "fit.json").write_text(json.dumps({"height_m": 1.88, "weight_kg": 86.2, "height_typed": height_typed,
                                                       "px_per_m": {stem: 600}}))
        return session
    def overlay_zip(self, plan_id, show="ideal", n=0):
        path = self.tmp / f"overlay-{plan_id}-{show}.zip"
        with zipfile.ZipFile(path, "w") as z:
            z.writestr("manifest.json", json.dumps({"kind": "lesson-overlay", "plan_id": plan_id, "show": show, "stretches": [{}] * n}))
        return path
    def test_plan_refuses_an_untyped_height_and_an_old_review(self):
        session = self.session_from_fixture("goblet-side", height_typed=False)
        with self.assertRaisesRegex(ValueError, "--height"): lesson.plan_stage(self.video, session, self.opts, self.job)
        session = self.session_from_fixture("goblet-side", height_typed=True, schema=1)
        with self.assertRaisesRegex(ValueError, "older version"): lesson.plan_stage(self.video, session, self.opts, self.job)
    def test_plan_warns_past_60_s(self):
        # eight 6 s pause squats: two slow reps run well past 60 s; the plan is still written, with a --slow 1 hint
        session = self.session_from_fixture("goblet-side", height_typed=True)
        rv = json.loads((session / "goblet-side.review.json").read_text())
        rv["reps"] = [{"start": 6.0 + 7 * k, "hold": [9.0 + 7 * k, 10.0 + 7 * k], "end": 12.0 + 7 * k} for k in range(8)]
        rv["reads"]["per_rep"] = [copy.deepcopy(rv["reads"]["per_rep"][0]) for _ in range(8)]
        rv["duration"] = 70.0
        (session / "goblet-side.review.json").write_text(json.dumps(rv))
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]):
            out = lesson.plan_stage(self.video, session, self.opts, self.job)
        total = lesson.total(json.loads(out["plan"].read_text()))
        self.assertGreater(total + 1.5, 60)
        warn = [line for line in self.logs if "--slow 1" in line]
        self.assertEqual(len(warn), 1); self.assertIn(f"{total + 1.5:.0f} s", warn[0])
    def test_plan_warns_past_60_s_with_the_also_line(self):
        # six 4.6 s reps, one slow rep: 57.7 s with the 8 s verdict, 60.7 s with the 11 s one
        session = self.session_from_fixture("goblet-side", height_typed=True)
        rv = json.loads((session / "goblet-side.review.json").read_text())
        rv["reps"] = [{"start": 6.0 + 5.6 * k, "hold": [7.8 + 5.6 * k, 8.8 + 5.6 * k], "end": 10.6 + 5.6 * k} for k in range(6)]
        rv["reads"]["per_rep"] = [copy.deepcopy(rv["reads"]["per_rep"][0]) for _ in range(6)]
        rv["duration"] = 6.0 + 5.6 * 6 + 2
        opts = dict(self.opts, slow=1)
        rv["suggestion"]["also"] = None
        self.assertLessEqual(lesson.total(lesson.build(rv, FIT, "x.mov", opts)) + 1.5, 60)
        rv["suggestion"]["also"] = "Centre of mass drifts forward"
        (session / "goblet-side.review.json").write_text(json.dumps(rv))
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]):
            out = lesson.plan_stage(self.video, session, opts, self.job)
        total = lesson.total(json.loads(out["plan"].read_text()))
        self.assertGreater(total + 1.5, 60)
        warn = [line for line in self.logs if "--slow 1" in line]
        self.assertEqual(len(warn), 1); self.assertIn(f"{total + 1.5:.0f} s", warn[0])
    def test_plan_does_not_warn_inside_the_band(self):
        session = self.session_from_fixture("goblet-side", height_typed=True)
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]):
            lesson.plan_stage(self.video, session, self.opts, self.job)
        self.assertFalse(any("--slow 1" in line for line in self.logs))
    def test_plan_needs_the_review(self):
        with self.assertRaisesRegex(FileNotFoundError, "review the video first"):
            lesson.plan_stage(self.video, Path(tempfile.mkdtemp(dir=self.tmp)), self.opts, self.job)
    def test_compose_refuses_a_foreign_overlay(self):
        session = self.session_from_fixture("goblet-side", height_typed=True)
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]): lesson.plan_stage(self.video, session, self.opts, self.job)
        zip_path = self.overlay_zip(plan_id="000000000000")
        with self.assertRaisesRegex(ValueError, "another plan"): lesson.compose_stage(self.video, session, zip_path, None, self.job)
    def test_compose_refuses_a_stale_overlay(self):
        session = self.session_from_fixture("goblet-side", height_typed=True)
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]): lesson.plan_stage(self.video, session, self.opts, self.job)
        plan = json.loads((session / "goblet-side.lesson.json").read_text())
        zip_path = self.overlay_zip(plan_id=plan["id"], n=len(plan["stretches"]) - 1)
        with self.assertRaisesRegex(ValueError, "export again"): lesson.compose_stage(self.video, session, zip_path, None, self.job)
    def test_plan_writes_the_plan_with_the_dim_and_tracks_the_stretches(self):
        session = self.session_from_fixture("goblet-side", height_typed=True)
        calls = []
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: calls.append(a) or a[3]):
            out = lesson.plan_stage(self.video, session, self.opts, self.job)
        plan = json.loads(out["plan"].read_text())
        self.assertEqual(out["plan"], session / "goblet-side.lesson.json")
        self.assertEqual(plan["spec"]["dim"], {"masks": str(out["masks"]), "level": 0.45, "saturation": 0.3, "feather": 6})
        self.assertEqual(out["masks"], lesson.masks.cache_path(self.job, self.video))
        self.assertEqual(calls[0][2], [[s["in"], s["out"]] for s in plan["stretches"]])
    def test_compose_with_an_overlay_lays_it_under_the_skeleton_and_writes_the_spec(self):
        session = self.session_from_fixture("goblet-side", height_typed=True)
        with mock.patch.object(lesson.masks, "track", lambda *a, **k: a[3]):
            plan = json.loads(lesson.plan_stage(self.video, session, self.opts, self.job)["plan"].read_text())
        jobs = []
        class FakeJob:
            def __init__(s, spec, inp, out, assets, spec_dir=".", cache=None, log=print): jobs.append((spec, inp, out, assets, spec_dir, cache))
            def run(s): return jobs[-1][2]
        skel = self.tmp / "skel"; skel.mkdir()
        (skel / "manifest.json").write_text(json.dumps({"kind": "skeleton", "stretches": [{"from": 0.0, "fps": 30, "frames": ["k.png"]}]}))
        (skel / "k.png").write_bytes(b"png")
        name = "goblet-side_lesson_skeleton.zip"
        with mock.patch.object(lesson, "skeleton_sequence", lambda *a: skel), mock.patch("reel_engine.render.Job", FakeJob):
            out = lesson.compose_stage(self.video, session, self.overlay_zip(plan["id"], n=len(plan["stretches"])), None, self.job)
            self.assertEqual(out, session / "goblet-side.lesson.mp4")
            spec, inp, _, assets, spec_dir, cache = jobs[-1]
            self.assertEqual(spec["sequences"], [{"frames": str(self.overlay_zip(plan["id"], n=len(plan["stretches"]))), "z": "under"}, {"frames": name, "z": "under"}])
            with zipfile.ZipFile(session / name) as z:          # the skeleton is kept in the session, so the spec re-renders
                self.assertEqual(sorted(z.namelist()), ["k.png", "manifest.json"])
            self.assertFalse((session / ".work").exists())
            self.assertEqual((inp, assets, Path(spec_dir), cache), (None, self.job.assets, session, self.job.cache))
            self.assertEqual(json.loads((session / "goblet-side.lesson.spec.json").read_text()), spec)
            self.assertFalse(any("show" in line for line in self.logs))
            lesson.compose_stage(self.video, session, None, self.tmp / "x.mp4", self.job)      # skeleton only
            # outside the session the spec names the skeleton by its absolute path, so it still re-renders
            self.assertEqual(jobs[-1][0]["sequences"], [{"frames": str((session / name).absolute()), "z": "under"}])
            self.assertTrue((self.tmp / "goblet-side.lesson.spec.json").exists())      # beside the output
            self.assertEqual(json.loads((self.tmp / "goblet-side.lesson.spec.json").read_text()), jobs[-1][0])
            lesson.compose_stage(self.video, session, self.overlay_zip(plan["id"], show="fault", n=len(plan["stretches"])), None, self.job)
            self.assertTrue(any("fault" in line and "ideal" in line for line in self.logs))   # the page showed another figure
        self.assertTrue(any("Ideal" in line for line in self.logs))
    def test_skeleton_sequence_covers_every_stretch_at_its_fps(self):
        rv = side(); rv["size"] = [270, 480]
        data = synth.squat("side", lead_in_s=24.0, size=(270, 480))
        st = [{"kind": "clean", "rep": 1, "in": 26.0, "out": 26.2, "speed": 1.0, "fps": 30, "overlay": False, "glow": []},
              {"kind": "slow", "rep": 5, "in": 27.0, "out": 27.1, "speed": 0.5, "fps": 60, "overlay": True, "glow": ["trunk"]}]
        folder = lesson.skeleton_sequence(self.tmp / "work", rv, data, {"px_per_m": 150, "height_m": 1.88}, {"stretches": st})
        m = json.loads((folder / "manifest.json").read_text())
        self.assertEqual(m["kind"], "skeleton")
        self.assertEqual([(s["from"], s["fps"], len(s["frames"])) for s in m["stretches"]], [(26.0, 30, 6), (27.0, 60, 6)])
        self.assertTrue(all((folder / f).exists() for s in m["stretches"] for f in s["frames"]))

    def test_skeleton_sequence_passes_a_freeze_to_the_frame_it_holds(self):
        from reel_engine.body import draw
        rv = side(); rv["size"] = [270, 480]
        data = synth.squat("side", lead_in_s=24.0, size=(270, 480))
        st = [{"kind": "clean", "rep": 1, "in": 26.0, "out": 26.2, "speed": 1.0, "fps": 30, "overlay": False, "glow": []},
              {"kind": "slow", "rep": 5, "in": 27.0, "out": 27.1, "speed": 0.5, "fps": 60, "overlay": True, "glow": ["foot-left"]}]
        fz = {"rep": 5, "stretch": 1, "t": 27.04, "read": "heel_lift", "side": "left", "value": 2.961, "unit": "cm",
              "text": "Heels come up 1 in. You ran out of foot.", "segments": ["foot-left"]}
        seen = []
        with mock.patch.object(draw, "skeleton", side_effect=lambda img, lm, px, reads, opts: seen.append(opts.get("freeze")) or True):
            lesson.skeleton_sequence(self.tmp / "work", rv, data, {"px_per_m": 150, "height_m": 1.88}, {"stretches": st, "freezes": [fz]})
        want = {"read": "heel_lift", "side": "left", "value": 2.961, "unit": "cm"}
        self.assertEqual(seen, [None] * 6 + [None, None, want, None, None, None])   # 27.04 falls in frame 2's hold at 60 fps

@unittest.skipUnless(os.environ.get("REEL_ENGINE_E2E") and os.environ.get("BODY_ENGINEER_FOOTAGE"), "needs footage")
class LessonE2E(unittest.TestCase):
    def test_side_lesson_renders(self):
        from reel_engine.body import review
        from reel_engine.cli import default_assets
        src = Path(os.environ["BODY_ENGINEER_FOOTAGE"]) / "goblet-side.mov"
        session = Path(tempfile.mkdtemp())
        job = Job({}, src, os.devnull, default_assets(), log=lambda *a: None)
        review.run_review([src], "goblet-squat", "side", session, height_m=1.88, weight_kg=86.2, load_kg=11.3,
                          pose_source=lambda p: job.source_pose(p), log=lambda *a: None)
        plan = json.loads(lesson.plan_stage(src, session, OPTS, job)["plan"].read_text())
        out = lesson.compose_stage(src, session, None, None, job)
        endcard_s = media.probe(job.brand.asset("endcard"))["duration"]
        info = media.probe(out)
        self.assertEqual((info["width"], info["height"]), (1080, 1920))
        self.assertAlmostEqual(info["duration"], lesson.total(plan) + endcard_s, delta=0.6)
        self.assertTrue(45 <= info["duration"] <= 60)

if __name__ == "__main__":
    unittest.main()
