import json, tempfile, unittest
from unittest import mock
from pathlib import Path
from reel_engine.body import review
from reel_engine import cli
from tests.body import synth

class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); self.session = self.tmp / "client-a"
        self.front = self.tmp / "front.mov"; self.side = self.tmp / "side.mov"
        self.front.write_bytes(b""); self.side.write_bytes(b"")
        self.data = {"front.mov": synth.squat("front", knee_cm=-3), "side.mov": synth.squat("side")}
        self.src = lambda p: self.data[Path(p).name]

    def test_writes_fit_and_review(self):
        out = review.run_review([self.front], "goblet-squat", "front", self.session, height_m=1.75, weight_kg=80,
                                load_kg=16, pose_source=self.src, log=lambda *a: None)
        fit = json.loads(out["fit"].read_text()); rv = json.loads(out["reviews"][0].read_text())
        self.assertEqual(fit["schema"], 1); self.assertEqual(fit["height_m"], 1.75); self.assertEqual(fit["videos"], ["front"])
        self.assertEqual(rv["video"], "front.mov"); self.assertEqual(rv["view"], "front"); self.assertEqual(rv["clean_reps"], 3)
        self.assertEqual(rv["suggestion"]["pattern"], "Knees caving")
        self.assertEqual(len(rv["reps"]), 5); self.assertEqual(len(rv["reads"]["per_rep"]), 5)
        self.assertEqual(rv["load"], {"kg": 16, "kind": "goblet"})
        self.assertAlmostEqual(rv["suggestion"]["studio"]["uLoad"], 0.2)
        self.assertIn("skeleton_in", rv["schedule"])
        self.assertEqual(rv["thresholds"]["knee_vs_toe_line"], 1.5)
        pose_file = json.loads((self.session / "front.pose.json").read_text())
        self.assertEqual(pose_file["fps"], 15); self.assertEqual(len(pose_file["frames"]), len(self.data["front.mov"]["frames"]))

    def test_height_typed_is_recorded(self):
        d = synth.squat("front")
        run = lambda **kw: review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=lambda p: d, log=lambda *a: None, **kw)
        typed = lambda: json.loads((self.session / "fit.json").read_text())["height_typed"]
        run(); self.assertFalse(typed())
        run(height_m=1.88); self.assertTrue(typed())
        run(); self.assertTrue(typed())                              # a later run without --height keeps the typed height

    def test_second_video_merges_the_fit(self):
        review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        review.run_review([self.side], "goblet-squat", "auto", self.session, pose_source=self.src, log=lambda *a: None)
        fit = json.loads((self.session / "fit.json").read_text())
        self.assertEqual(fit["videos"], ["front", "side"]); self.assertEqual(fit["sources"]["thigh"], "side")
        rv = json.loads((self.session / "side.review.json").read_text())
        self.assertEqual(rv["view"], "side")

    def test_review_json_carries_camera_warnings(self):
        self.data["front.mov"] = synth.squat("front", yaw_deg=40)
        out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        rv = json.loads(out["reviews"][0].read_text())
        self.assertTrue(rv["camera"]["warnings"]); self.assertTrue(any("front" in w for w in rv["warnings"]))

    def test_cli_parses_review(self):
        called = {}
        cli_run = review.run_review
        try:
            review.run_review = lambda *a, **k: called.update(k) or {"fit": None, "reviews": []}
            cli.main(["review", str(self.front), "--exercise", "goblet-squat", "--session", str(self.session),
                      "--weight", "80", "--load", "16", "--clean-reps", "4"])
        finally:
            review.run_review = cli_run
        self.assertEqual(called["weight_kg"], 80.0); self.assertEqual(called["load_kg"], 16.0); self.assertEqual(called["clean_reps"], 4)

    def test_probes_size_when_data_lacks_it(self):
        self.front.write_bytes(b"x")
        with mock.patch("reel_engine.media.probe", return_value={"width": 1920, "height": 1080}) as pr:
            out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        pr.assert_called_once()
        self.assertEqual(json.loads(out["reviews"][0].read_text())["size"], [1920, 1080])

    def test_empty_file_uses_default_size_without_probe(self):
        with mock.patch("reel_engine.media.probe") as pr:
            out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        pr.assert_not_called()
        self.assertEqual(json.loads(out["reviews"][0].read_text())["size"], [1080, 1920])

    def test_bad_fit_json_names_the_file(self):
        self.session.mkdir(parents=True); (self.session / "fit.json").write_text('{"schema": 2}')
        with self.assertRaises(ValueError) as cm:
            review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        self.assertIn("fit.json", str(cm.exception)); self.assertIn("schema 1", str(cm.exception))

    def test_failed_video_leaves_fit_json_alone(self):
        def boom(p): raise ValueError("no pose")
        with self.assertRaises(RuntimeError) as cm:
            review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=boom, log=lambda *a: None)
        self.assertIn("front.mov", str(cm.exception)); self.assertFalse((self.session / "fit.json").exists())

    def test_hip_levels_are_written(self):
        d = synth.squat("front")
        out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=lambda p: d, log=lambda *a: None)
        rv = json.loads(out["reviews"][0].read_text()); lv = rv["hip_levels"]
        self.assertLess(lv["standing_y"], lv["deepest_y"])
        self.assertAlmostEqual(lv["deepest_y"] - lv["standing_y"], 0.40 * 0.85 * 1.78 * 600 / 1920, delta=0.01)   # synth drop in frame units

    def test_no_reps(self):
        d = synth.squat("front"); d["frames"] = d["frames"][:30]
        out = review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=lambda p: d, log=lambda *a: None)
        rv = json.loads(out["reviews"][0].read_text())
        self.assertEqual(rv["reps"], []); self.assertIn("Fewer than 2 reps found", rv["warnings"])
        self.assertEqual(rv["schedule"]["mode"], "live"); self.assertIsNone(rv["schedule"]["skeleton_in"])


class FixtureReviewTests(unittest.TestCase):
    FIXTURES = Path(__file__).parent / "fixtures"
    KEYS = ("schema", "video", "exercise", "view", "fps", "duration", "size", "camera", "load", "clean_reps",
            "reps", "reads", "suggestion", "schedule", "thresholds", "warnings")

    def test_fixture_reviews_still_validate(self):
        from reel_engine.body.cards import goblet_squat
        files = sorted(self.FIXTURES.glob("goblet-*.review.json"))
        if not files:
            self.skipTest("no goblet-*.review.json in tests/body/fixtures/ yet (needs real footage; see its README.md)")
        for f in files:
            with self.subTest(fixture=f.name):
                rv = json.loads(f.read_text())
                self.assertEqual(rv.get("schema"), 2)
                for k in self.KEYS:
                    self.assertIn(k, rv)
                self.assertEqual(rv["exercise"], "goblet-squat")
                self.assertIn(rv["view"], ("front", "side"))
                self.assertIn(rv["suggestion"]["pattern"], goblet_squat.PATTERNS)
                self.assertEqual(len(rv["reads"]["per_rep"]), len(rv["reps"]))

    # The coach's decision on the side headline is pending: on the 2026-12-10 footage the engine ranks
    # "Rib cage tips forward" first on the side set (front: "Pelvis drops to one side").
    @unittest.expectedFailure
    def test_fixture_headlines_follow_the_drivers(self):
        from reel_engine.body.cards import goblet_squat
        side = json.loads((self.FIXTURES / "goblet-side.review.json").read_text())
        front = json.loads((self.FIXTURES / "goblet-front.review.json").read_text())
        self.assertEqual(side["schema"], 2); self.assertEqual(front["schema"], 2)
        self.assertEqual(side["suggestion"]["pattern"], "Centre of mass drifts forward")
        self.assertIn(front["suggestion"]["pattern"], ("Pelvis drops to one side", "Rib cage leans or turns"))
        for rv in (side, front):
            rid = goblet_squat.EVIDENCE[rv["suggestion"]["pattern"]][0]
            s = rv["reads"]["summary"][rid]; s = s["left"] if "left" in s else s
            rep = rv["reps"][s["worst_rep"] - 1]
            self.assertTrue(rep["start"] <= s["worst_t"] <= rep["end"])
            self.assertIn("hip_levels", rv); self.assertIn("studio_ideal", rv["suggestion"])

    def test_fixture_headline_evidence_peaks_inside_a_rep(self):
        # the headline-independent half of the test above, so it runs whatever the coach decides
        from reel_engine.body.cards import goblet_squat
        for name in ("goblet-side.review.json", "goblet-front.review.json"):
            with self.subTest(fixture=name):
                rv = json.loads((self.FIXTURES / name).read_text())
                self.assertEqual(rv["schema"], 2)
                rid = goblet_squat.EVIDENCE[rv["suggestion"]["pattern"]][0]
                s = rv["reads"]["summary"][rid]; s = s["left"] if "left" in s else s
                rep = rv["reps"][s["worst_rep"] - 1]
                self.assertTrue(rep["start"] <= s["worst_t"] <= rep["end"])
                self.assertIn("hip_levels", rv); self.assertIn("studio_ideal", rv["suggestion"])
