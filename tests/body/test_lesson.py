import json, unittest, copy
from pathlib import Path
from reel_engine import pose as pose_mod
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
        self.assertEqual(kinds, ["clean", "clean", "speed", "speed", "speed", "slow", "slow"])   # one rib freeze is too short: the length fallback adds a second slow rep
        self.assertEqual([s["speed"] for s in p["stretches"]][-1], 0.5); self.assertEqual(p["stretches"][-1]["fps"], 60)
        self.assertFalse(p["stretches"][0]["overlay"]); self.assertTrue(p["stretches"][2]["overlay"])
        self.assertIn(len(p["freezes"]), (1, 2))             # 2 when the fixture flags a second driver read in the slow rep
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
        self.assertTrue(43.5 <= lesson.total(p) <= 58.5)          # 45 to 60 s with the 1.5 s end card
        self.assertEqual(len(p["id"]), 12)
    def test_front_fixture_builds_a_45_to_60_s_lesson(self):
        p = lesson.build(front(), FIT, "goblet-front.mov", OPTS)
        self.assertEqual(p["title"], "Goblet squat · Front view"); self.assertEqual(p["pattern"], "Pelvis drops to one side")
        self.assertEqual(p["stretches"][-1]["rep"], 3)            # rep 3 has the largest pelvis drop
        self.assertEqual(len(p["freezes"]), 2)
        self.assertEqual(p["freezes"][0]["read"], "pelvis_lateral_tilt")   # the headline's primary read is freeze 1
        self.assertTrue(43.5 <= lesson.total(p) <= 58.5)
    def test_freezes_option_and_no_name(self):
        p = lesson.build(side(), FIT, "goblet-side.mov", {"name": None, "slow": None, "freezes": 1, "show": "ideal", "size": "1080x1920"})
        self.assertEqual(len(p["freezes"]), 1); self.assertEqual(p["title"], "Goblet squat · Side view")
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
                if rid in ("com_over_midfoot", "rib_tilt"): r["worst"] = 0.0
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
        lines = lambda p: [o for o in p["spec"]["overlays"] if o["type"] == "headline" and o.get("anim") == "fade"]
        self.assertTrue(all(o["y"] == 0.12 for o in lines(lesson.build(side(), FIT, "goblet-side.mov", OPTS))))
        data = synth.squat("side", lead_in_s=24.0)
        p = lesson.build(side(), FIT, "goblet-side.mov", OPTS, pose=data)
        lm = pose_mod.at(data, p["freezes"][0]["t"] - 0.10)
        head = min(lm[k][1] for k in ("lEar", "rEar", "lShoulder", "rShoulder"))
        self.assertAlmostEqual(lines(p)[0]["y"], max(0.06, min(0.45, head)), places=3)
        higher = copy.deepcopy(data)
        for fr in higher["frames"]:
            for k, q in fr.items(): fr[k] = (q[0], q[1] - 0.05, *q[2:])
        self.assertAlmostEqual(lines(lesson.build(side(), FIT, "goblet-side.mov", OPTS, pose=higher))[0]["y"], lines(p)[0]["y"] - 0.05, places=3)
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
        for slow in (None, 1, 2):
            p = lesson.build(side(), FIT, "goblet-side.mov", dict(OPTS, slow=slow))
            self.assertTrue(all(f["read"] != "heel_lift" for f in p["freezes"]))
    def test_knee_line_freezes_only_in_the_headline_direction(self):
        def knees(cm):
            rv = front(); rv["suggestion"]["pattern"] = "Knees caving"
            for row in rv["reads"]["per_rep"]:
                for x in row["knee_vs_toe_line"].values(): x["worst"] = cm
            return [f["read"] for f in lesson.build(rv, FIT, "goblet-front.mov", OPTS)["freezes"]]
        self.assertNotIn("knee_vs_toe_line", knees(4.0))          # shoved direction under a caving headline
        self.assertEqual(knees(-4.0)[0], "knee_vs_toe_line")
    def test_a_short_lesson_gets_a_second_slow_rep(self):
        one = lesson.build(side(), FIT, "goblet-side.mov", dict(OPTS, slow=1))
        self.assertLess(lesson.total(one), 43.5)                  # 42.1 s: one slow rep, one rib freeze
        p = lesson.build(side(), FIT, "goblet-side.mov", OPTS)
        self.assertEqual([s["rep"] for s in p["stretches"] if s["kind"] == "slow"], [5, 4])
        self.assertEqual([f["rep"] for f in p["freezes"]], [5, 4]); self.assertGreaterEqual(lesson.total(p), 43.5)
    def test_two_slow_reps_skip_the_worst_when_it_is_last(self):
        rv = side()      # the side fixture's worst rib tilt is rep 5, the last
        p = lesson.build(rv, FIT, "goblet-side.mov", dict(OPTS, slow=2))
        self.assertEqual([s["rep"] for s in p["stretches"] if s["kind"] == "slow"], [5, 4])

if __name__ == "__main__":
    unittest.main()
