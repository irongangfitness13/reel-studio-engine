import json, tempfile, unittest
from unittest import mock
from pathlib import Path
from reel_engine.body import review, footage
from reel_engine import cli
from tests.body import synth, synth_table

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
        self.assertEqual(rv["exercise"], "squat")
        self.assertEqual(rv["video"], "front.mov"); self.assertEqual(rv["view"], "front"); self.assertEqual(rv["clean_reps"], 3)
        self.assertEqual(rv["suggestion"]["pattern"], "Knees caving")
        self.assertEqual(len(rv["reps"]), 5); self.assertEqual(len(rv["reads"]["per_rep"]), 5)
        self.assertEqual(rv["load"], {"kg": 16, "kind": "hands"})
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


    def test_review_doc_carries_footage_and_schema_3(self):
        review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        rv = json.loads((self.session / "front.review.json").read_text())
        self.assertEqual(rv["schema"], 3); self.assertIn("footage", rv)
        for k in ("roll_deg", "body_frac", "scale_drift", "anchor_drift_in", "lost_frac", "standing_still", "staggered", "off_square", "lean_deg", "scale_from", "warnings"):
            self.assertIn(k, rv["footage"])
        self.assertTrue(set(rv["footage"]["warnings"]) <= set(rv["warnings"]))

    def test_no_body_refuses_with_the_footage_message(self):
        from reel_engine.body import footage
        self.data["front.mov"] = dict(self.data["front.mov"], frames=[None] * len(self.data["front.mov"]["frames"]))
        with self.assertRaises(RuntimeError) as cm:
            review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lambda *a: None)
        self.assertIn(footage.NO_BODY, str(cm.exception))

    def test_run_review_logs_each_warning(self):
        from tests.body import degrade
        self.data["front.mov"] = degrade.roll(self.data["front.mov"], 6.0, (1080, 1920))
        lines = []
        review.run_review([self.front], "goblet-squat", "front", self.session, pose_source=self.src, log=lines.append)
        self.assertTrue(any("warning: Phone tilted about 6 degrees" in l for l in lines))


class FixtureReviewTests(unittest.TestCase):
    FIXTURES = Path(__file__).parent / "fixtures"
    KEYS = ("schema", "video", "exercise", "view", "fps", "duration", "size", "camera", "load", "clean_reps",
            "reps", "reads", "suggestion", "schedule", "thresholds", "warnings", "footage", "reference")

    DEGRADED = ("roll5", "zoomin", "feetcut", "far")
    EXPECT = {"roll5": "Phone tilted about", "zoomin": "moved during the set", "feetcut": "The feet are cut off",
              "far": "Filmed from too far away"}
    HELD = {("front", "roll5"), ("front", "zoomin")}   # the engine corrects these: the reads must hold (the headline only with
                                                     # a clear clean margin); the side view applies no correction, so side
                                                     # zoomin is warning only (2026-12-13)
    DEPTH_READS = {"rib_twist", "hip_twist"}    # from the pose model's depth guess; a rotated image moves them and no 2D levelling holds them
    CLEAR_MARGIN = 0.1    # the headline is pinned on a HELD copy only when the clean clip's top pattern leads its second by this much:
                          # the front clip is a coin flip (0.455 vs 0.454) with two reads sitting at their 4 and 15 degree scoring starts,
                          # so a nudge inside the read tolerance moves its label; the reads are the robust claim there (ruled 2026-12-13)

    def _flat(self, summary):
        out = {}
        for rid, s in summary.items():
            for side, row in (s.items() if "left" in s else ((None, s),)):
                out[(rid, side)] = (row["worst"], row["unit"])
        return out

    def test_degraded_fixtures_warn_and_the_corrected_ones_hold(self):
        for view in ("front", "side"):
            clean = json.loads((self.FIXTURES / f"goblet-{view}.review.json").read_text())
            for kind in self.DEGRADED:
                with self.subTest(view=view, kind=kind):
                    rv = json.loads((self.FIXTURES / f"goblet-{view}-{kind}.review.json").read_text())
                    self.assertEqual(rv["schema"], 3)
                    if (view, kind) == ("side", "roll5"):       # no side roll correction (2026-12-13): the engine must not claim one
                        self.assertFalse(any("Phone tilted" in w for w in rv["warnings"]), rv["warnings"])
                    else:
                        self.assertTrue(any(self.EXPECT[kind] in w for w in rv["warnings"]), rv["warnings"])
                    if (view, kind) not in self.HELD:
                        continue                          # feet cut, too far and a tilted side view: the warning says the reads are off
                    ranked = clean["suggestion"]["ranked"]
                    if len(ranked) < 2 or ranked[0][1] - ranked[1][1] >= self.CLEAR_MARGIN:
                        self.assertEqual(rv["suggestion"]["pattern"], clean["suggestion"]["pattern"])
                    a, b = self._flat(clean["reads"]["summary"]), self._flat(rv["reads"]["summary"])
                    for key, (va, unit) in a.items():
                        if key[0] in self.DEPTH_READS:
                            continue
                        vb = b.get(key, (None, unit))[0]
                        if va is None:
                            continue                      # nothing to hold: the clean clip has no read here
                        self.assertIsNotNone(vb, key)     # a corrected copy keeps every read the clean clip has
                        tol = {"deg": 2.0, "cm": 2.0, "m": 0.02}.get(unit, 0.2)
                        self.assertAlmostEqual(abs(vb), abs(va), delta=tol, msg=key)   # the size of the worst read; a near tie between sides may swap its sign

    def test_no_fixture_is_staggered_or_off_square(self):
        # the 2026-12-10 tripod clips are square to Josh with his toes lined up; both keys are on every file
        names = [f"goblet-{v}{k}.review.json" for v in ("front", "side") for k in ("",) + tuple("-" + d for d in self.DEGRADED)]
        for name in names:
            p = self.FIXTURES / name
            if not p.exists():
                self.skipTest(f"no {name} yet")
            f = json.loads(p.read_text())["footage"]
            self.assertFalse(f["staggered"], name); self.assertFalse(f["off_square"], name)

    def test_side_fixtures_never_warn_tilt(self):
        for f in sorted(self.FIXTURES.glob("goblet-side*.review.json")):
            with self.subTest(fixture=f.name):
                rv = json.loads(f.read_text())
                self.assertEqual(rv["footage"]["roll_deg"], 0)
                # the front copy only; the side copy is "The phone may be tilted" (SIDE_TILTED), pinned in the test below
                self.assertFalse(any(w.startswith("Phone tilted about") for w in rv["warnings"]), rv["warnings"])

    def test_side_zoomin_drops_the_standing_relative_reads_and_the_others_keep_them(self):
        for kind, kept in (("zoomin", False), ("roll5", True), ("far", True), ("", True)):
            name = f"goblet-side-{kind}.review.json" if kind else "goblet-side.review.json"
            rv = json.loads((self.FIXTURES / name).read_text())
            with self.subTest(fixture=name):
                for row in rv["reads"]["per_rep"]:
                    self.assertEqual(row["hip_drop"]["value"] is not None, kept)
                    self.assertEqual(row["heel_lift"]["right"]["value"] is not None, kept)   # the near foot (camera on Josh's right)
                    self.assertIsNone(row["heel_lift"]["left"]["value"])                    # the far foot is never read
                self.assertEqual(any("moved during the set" in w for w in rv["warnings"]), not kept, rv["warnings"])

    def test_clean_side_fixture_has_no_warnings_and_roll5_warns_a_side_tilt(self):
        clean = json.loads((self.FIXTURES / "goblet-side.review.json").read_text())
        self.assertEqual(clean["footage"]["warnings"], [])
        roll5 = json.loads((self.FIXTURES / "goblet-side-roll5.review.json").read_text())
        self.assertTrue(any(w.startswith("The phone may be tilted about") for w in roll5["warnings"]), roll5["warnings"])
        for kind in ("", "-zoomin", "-far", "-feetcut"):
            rv = json.loads((self.FIXTURES / f"goblet-side{kind}.review.json").read_text())
            self.assertFalse(any("may be tilted" in w for w in rv["warnings"]), (kind, rv["warnings"]))

    def test_feetcut_fixture_has_no_heel_read(self):
        rv = json.loads((self.FIXTURES / "goblet-side-feetcut.review.json").read_text())
        for row in rv["reads"]["per_rep"]:
            for side in ("left", "right"):
                self.assertIsNone(row["heel_lift"][side]["value"])

    def test_fixture_reviews_still_validate(self):
        from reel_engine.body.cards import squat as goblet_squat
        files = sorted(self.FIXTURES.glob("goblet-*.review.json"))
        if not files:
            self.skipTest("no goblet-*.review.json in tests/body/fixtures/ yet (needs real footage; see its README.md)")
        for f in files:
            with self.subTest(fixture=f.name):
                rv = json.loads(f.read_text())
                self.assertEqual(rv["schema"], 3)
                for k in self.KEYS:
                    self.assertIn(k, rv)
                self.assertEqual(rv["exercise"], "goblet-squat")
                self.assertIn(rv["view"], ("front", "side"))
                self.assertIn(rv["suggestion"]["pattern"], goblet_squat.PATTERNS)
                self.assertEqual(len(rv["reads"]["per_rep"]), len(rv["reps"]))
                if f.name in ("goblet-front.review.json", "goblet-side.review.json"):   # the clean tripod clips
                    self.assertEqual(rv["size"], [2160, 3840])
                for i, row in enumerate(rv["reads"]["per_rep"]):          # directional reads keep their backward extreme
                    for rid in goblet_squat.FORWARD_WORST & set(row):
                        with self.subTest(rep=i + 1, read=rid):
                            self.assertIn("worst_back", row[rid]); self.assertIn("worst_back_t", row[rid])

    # On the 2026-12-10 footage the side set flares back (rib_tilt worst_back 12 to 15 deg every rep) and the front
    # set's pelvis drops to one side.
    def test_fixture_headlines_follow_the_drivers(self):
        from reel_engine.body.cards import squat as goblet_squat
        side = json.loads((self.FIXTURES / "goblet-side.review.json").read_text())
        front = json.loads((self.FIXTURES / "goblet-front.review.json").read_text())
        self.assertEqual(side["schema"], 3); self.assertEqual(front["schema"], 3)
        self.assertEqual(side["suggestion"]["pattern"], "Rib cage flares back")
        self.assertEqual(side["suggestion"]["ranked"][0][0], "Rib cage flares back")
        self.assertEqual(front["suggestion"]["pattern"], "Pelvis drops to one side")
        for rv in (side, front):
            pattern = rv["suggestion"]["pattern"]; rid = goblet_squat.EVIDENCE[pattern][0]
            key = goblet_squat.WORST_KEY_OF.get((pattern, rid), "worst")
            s = rv["reads"]["summary"][rid]; s = s["left"] if "left" in s else s
            rep = rv["reps"][s[key + "_rep"] - 1]
            self.assertTrue(rep["start"] <= s[key + "_t"] <= rep["end"])
            self.assertIn("hip_levels", rv); self.assertIn("studio_ideal", rv["suggestion"])

    def test_fixture_headline_evidence_peaks_inside_a_rep(self):
        # the headline-independent half of the test above, so it runs whatever the coach decides
        from reel_engine.body.cards import squat as goblet_squat
        for name in ("goblet-side.review.json", "goblet-front.review.json"):
            with self.subTest(fixture=name):
                rv = json.loads((self.FIXTURES / name).read_text())
                self.assertEqual(rv["schema"], 3)
                pattern = rv["suggestion"]["pattern"]; rid = goblet_squat.EVIDENCE[pattern][0]
                key = goblet_squat.WORST_KEY_OF.get((pattern, rid), "worst")
                s = rv["reads"]["summary"][rid]; s = s["left"] if "left" in s else s
                rep = rv["reps"][s[key + "_rep"] - 1]
                self.assertTrue(rep["start"] <= s[key + "_t"] <= rep["end"])
                self.assertIn("hip_levels", rv); self.assertIn("studio_ideal", rv["suggestion"])


class ReviewPoseTests(unittest.TestCase):
    def setUp(self):
        self.front = synth.squat("front", knee_cm=-3); self.side = synth.squat("side")
        self.size = (1080, 1920)

    def test_matches_run_review_for_one_clip(self):
        tmp = Path(tempfile.mkdtemp()); v = tmp / "front.mov"; v.write_bytes(b"")
        out = review.run_review([v], "goblet-squat", "front", tmp / "s", height_m=1.75, weight_kg=80, load_kg=16,
                                pose_source=lambda p: self.front, log=lambda *a: None)
        written = json.loads(out["reviews"][0].read_text()); written_fit = json.loads(out["fit"].read_text())
        doc, fit = review.review_pose(self.front, self.size, "goblet-squat", "front", 1.75, 80, 16, 3, "front", [])
        self.assertEqual(doc["video"], "front"); doc["video"] = "front.mov"
        self.assertEqual(json.loads(json.dumps(doc)), written)       # the file is JSON: tuples read back as lists
        written_fit.pop("height_typed"); self.assertEqual(json.loads(json.dumps(fit)), written_fit)

    def test_second_clip_merges_through_session_fits(self):
        _, fit1 = review.review_pose(self.front, self.size, "goblet-squat", "front", 1.75, 80, 16, 3, "front", [])
        fits = review.session_fits(fit1)
        self.assertEqual([f["stem"] for f in fits], ["front"])
        doc, fit2 = review.review_pose(self.side, self.size, "goblet-squat", "auto", 1.75, 80, 16, 3, "side", fits)
        self.assertEqual(doc["view"], "side"); self.assertEqual(fit2["videos"], ["front", "side"])
        self.assertEqual(fit2["sources"]["thigh"], "side"); self.assertEqual(fit2["sources"]["stance_half_m"], "front")
        self.assertEqual(set(fit2["px_per_m"]), {"front", "side"}); self.assertEqual(set(fit2["cameras"]), {"front", "side"})
        self.assertEqual(fit2["parts"], {"length": "side", "stance": "front"})

    def test_session_fits_rejects_a_bad_doc_and_accepts_none(self):
        self.assertEqual(review.session_fits(None), [])
        with self.assertRaises(ValueError): review.session_fits({"schema": 2})

    def test_no_body_raises_the_footage_message(self):
        data = dict(self.front, frames=[None] * len(self.front["frames"]))
        with self.assertRaises(ValueError) as cm:
            review.review_pose(data, self.size, "goblet-squat", "front", None, None, None, 3, "x", [])
        self.assertEqual(str(cm.exception), footage.NO_BODY)

    def test_clean_reps_is_clamped_and_height_defaults(self):
        doc, fit = review.review_pose(self.front, self.size, "goblet-squat", "front", None, None, None, 9, "front", [])
        self.assertEqual(doc["clean_reps"], 5); self.assertEqual(fit["height_m"], review.DEFAULT_HEIGHT_M)

class TableReviewDispatchTests(unittest.TestCase):
    def test_a_table_test_with_no_body_is_refused_as_a_squat_is(self):
        for card in ("slr", "hip-abduction", "shoulder-rotation"):
            for frames in ([None] * 60, []):
                with self.assertRaises(ValueError) as cm:
                    review.review_pose({"fps": 15, "start": 0, "frames": frames}, (1920, 1080), card, "side",
                                       None, None, None, 3, "side", [])
                self.assertEqual(str(cm.exception), footage.NO_BODY)

    def test_review_pose_returns_a_table_doc_and_no_fit(self):
        doc, fit = review.review_pose(synth_table.leg_raise(60, side="right"), (1920, 1080), "slr", "side", None, None, None, 3, "side", [])
        self.assertEqual((doc["kind"], doc["exercise"], doc["side"]), ("table", "slr", "right")); self.assertIsNone(fit)
        self.assertNotIn("suggestion", doc); self.assertNotIn("reps", doc)

    def test_run_review_writes_the_review_and_leaves_fit_alone(self):
        tmp = Path(tempfile.mkdtemp()); session = tmp / "s"; clip = tmp / "side.mov"; clip.write_bytes(b"")
        data = synth_table.forearm_drop(70, 80)
        out = review.run_review([clip], "shoulder-rotation", "side", session, pose_source=lambda p: data, log=lambda *a: None)
        rv = json.loads(out["reviews"][0].read_text())
        self.assertEqual(rv["kind"], "table"); self.assertEqual([r["id"] for r in rv["reads"]], ["shoulder_ir", "shoulder_er"])
        self.assertFalse((session / "fit.json").exists()); self.assertTrue((session / "side.pose.json").exists())

    def test_a_table_review_leaves_an_earlier_fit_unchanged_and_logs_its_line(self):
        tmp = Path(tempfile.mkdtemp()); session = tmp / "s"
        front = tmp / "front.mov"; front.write_bytes(b""); clip = tmp / "side.mov"; clip.write_bytes(b"")
        review.run_review([front], "goblet-squat", "front", session, height_m=1.75, weight_kg=80,
                          pose_source=lambda p: synth.squat("front"), log=lambda *a: None)
        before = (session / "fit.json").read_bytes(); lines = []
        review.run_review([clip], "slr", "side", session, pose_source=lambda p: synth_table.leg_raise(60, side="right"),
                          log=lines.append)
        self.assertEqual((session / "fit.json").read_bytes(), before)
        self.assertEqual(lines[0], "  side.mov: table test slr, side right, 1 reads")
