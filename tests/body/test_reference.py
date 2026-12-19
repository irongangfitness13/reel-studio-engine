import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from reel_engine.body import reference, review
from reel_engine.body.cards import squat as goblet_squat
from tests.body import synth
from tests.body.synth_session import session as _session

RAMP = [i * 10 for i in range(11)]
REF = json.loads((Path(__file__).parent / "fixtures" / "goblet-reference.json").read_text())
NOTE = "Judged against the built-in figure, not the coach's reference."


class CurveTests(unittest.TestCase):
    def test_at_matches_the_js_rule(self):
        self.assertEqual(reference.BINS, 11)
        self.assertEqual(reference.D_MAX, 1.25)
        self.assertEqual(reference.at(RAMP, 0), 0)
        self.assertEqual(reference.at(RAMP, -1), 0)
        self.assertEqual(reference.at(RAMP, 0.25), 25)
        self.assertEqual(reference.at(RAMP, 1), 100)
        self.assertEqual(reference.at(RAMP, 1.1), 110)
        self.assertEqual(reference.at(RAMP, 2), 125)
        self.assertEqual(reference.at([5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 3], 1.25), 3 - 4 * 2.5)

    def test_load_is_none_without_a_file(self):
        self.assertIsNone(reference.load("no-such-card"))

    def test_an_old_card_id_writes_and_reads_the_card_s_own_file(self):
        self.assertEqual(reference.package_json_path("goblet-squat"), reference.package_json_path("squat"))
        self.assertEqual(reference.package_json_path("squat").name, "squat.json")
        self.assertEqual(reference.repo_paths("/r", "goblet-squat"), reference.repo_paths("/r", "squat"))

    def test_fallbacks_without_a_reference(self):
        self.assertEqual(reference.trunk_lean_deg(0.5, None), 27)
        self.assertAlmostEqual(reference.hip_drop_m(1.0, 0.491 * 1.78, None), 0.47, places=9)

    def test_with_a_reference(self):
        ref = {"curves": {"trunk_lean_deg": RAMP, "hip_drop": [i / 20 for i in range(11)]}}
        self.assertEqual(reference.trunk_lean_deg(0.25, ref), 25)
        self.assertAlmostEqual(reference.hip_drop_m(1.0, 0.9, ref), 0.45, places=9)


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_build_recovers_the_synthetic_curves(self):
        with mock.patch.object(reference, "load", return_value=None):      # the synth's built-in figure
            out = reference.build(_session(self.tmp.name))
        doc, c = out["reference"], out["reference"]["curves"]
        for name, v in c.items():
            self.assertEqual(len(v), 11, name)
        self.assertEqual(c["hip_drop"][0], 0.0)
        self.assertEqual(c["hip_drop"], sorted(c["hip_drop"]))
        self.assertAlmostEqual(c["trunk_lean_deg"][10], 8 + 38 * 0.65, delta=3)
        self.assertLess(abs(c["knee_line"][10]), 0.02)
        self.assertAlmostEqual(c["hip_drop"][10], 0.4 * 0.65 / 0.491, delta=0.03)   # synth drop 0.40 H x depth, in leg lengths
        self.assertGreater(c["hip_back"][10], 0.1)        # hips behind the ankles, positive, as a fraction of the leg
        self.assertLess(c["hip_back"][10], 0.4)
        self.assertGreater(c["shin_deg"][10], 20)         # knees ahead of the ankles lean the shin toward the toes
        self.assertLess(c["shin_deg"][10], 45)
        self.assertIsInstance(out["report"]["skipped"], list)
        self.assertEqual(doc["coach_bottom"], c["hip_drop"][10])
        self.assertEqual(doc["source"]["reps_used"], {"front": [1, 2, 3, 4, 5], "side": [1, 2, 3, 4, 5]})
        self.assertEqual((doc["schema"], doc["exercise"], doc["bins"]), (1, "squat", 11))
        self.assertEqual((doc["source"]["front"], doc["source"]["side"]), ("goblet-front", "goblet-side"))
        self.assertAlmostEqual(doc["legs"]["thigh"], 0.245, delta=0.03)
        self.assertEqual(sorted(out["report"]["samples_per_bin"]), sorted(c))

    def test_build_seeds_standing_from_the_standing_window(self):
        # Bin 0 is the clip's standing window (the rep window holds almost no standing samples): the synthetic
        # figure stands with an upright trunk and shin, whatever the deeper bins hold.
        with mock.patch.object(reference, "load", return_value=None):
            out = reference.build(_session(self.tmp.name))
        c, counts = out["reference"]["curves"], out["report"]["samples_per_bin"]
        self.assertLess(abs(c["trunk_lean_deg"][0]), 2)
        self.assertLess(abs(c["shin_deg"][0]), 3)
        self.assertLess(abs(c["hip_back"][0]), 0.03)        # the unbalanced synth stands its hips over the ankles
        self.assertNotEqual(c["trunk_lean_deg"][0], c["trunk_lean_deg"][2])
        # Standing, the synth's knees sit over the ankles, outside the big-toe line by its shift toward the midline.
        self.assertAlmostEqual(c["knee_line"][0], synth.TOE_LINE_SHIFT * synth.FOOT_LEN, delta=0.003)
        self.assertEqual(c["hip_drop"][0], 0.0)
        for name in c:
            self.assertGreaterEqual(counts[name][0], reference.MIN_SAMPLES, name)

    def test_build_names_the_clips_and_refuses_two_of_a_view(self):
        session = _session(self.tmp.name)
        self.assertEqual(reference.build(session)["report"]["clips"], {"front": "goblet-front", "side": "goblet-side"})
        fit = json.loads((session / "fit.json").read_text())
        fit["videos"].append("goblet-front-2")
        fit["cameras"]["goblet-front-2"] = dict(fit["cameras"]["goblet-front"])
        (session / "fit.json").write_text(json.dumps(fit))
        with self.assertRaises(reference.ReferenceError) as cm:
            reference.build(session)
        self.assertIn("goblet-front-2", str(cm.exception))

    def test_build_uses_the_reps_asked_for(self):
        out = reference.build(_session(self.tmp.name), reps=[2, 3])
        self.assertEqual(out["reference"]["source"]["reps_used"], {"front": [2, 3], "side": [2, 3]})

    def test_build_refuses_reps_that_do_not_exist(self):
        with self.assertRaises(reference.ReferenceError) as cm:
            reference.build(_session(self.tmp.name), reps=[2, 9])
        self.assertIn("9", str(cm.exception))

    def test_refuses_a_loaded_session_unless_allowed(self):
        session = _session(self.tmp.name)
        with tempfile.TemporaryDirectory() as tmp2:
            loaded = _session(tmp2, load_kg=11.3)
            with self.assertRaises(reference.ReferenceError) as cm:
                reference.build(loaded, "squat")
            self.assertIn("the reference is bodyweight", str(cm.exception))
            self.assertIn("11.3 kg", str(cm.exception))
            self.assertEqual(reference.build(loaded, "squat", allow_load=True)["reference"]["load"], 11.3)
        doc = reference.build(session, "squat")["reference"]
        self.assertEqual(doc["load"], 0)
        self.assertIsNone(doc["source"]["load_kg"])

    def test_build_refuses_a_warned_clip(self):
        session = _session(self.tmp.name)
        path = session / "goblet-front.review.json"
        doc = json.loads(path.read_text())
        doc["footage"]["warnings"] = ["Filmed from too far away"]
        path.write_text(json.dumps(doc))
        with self.assertRaises(reference.ReferenceError) as cm:
            reference.build(session)
        self.assertIn("too far away", str(cm.exception))
        self.assertEqual(len(reference.build(session, allow_warnings=True)["reference"]["curves"]["knee_line"]), 11)

    def test_build_fills_empty_bins(self):
        counts = [5, 1, 0, 5, 5, 5, 5, 5, 5, 5, 0]
        values = [0, 9.0, None, 3, 4, 5, 6, 7, 8, 9, None]
        self.assertEqual(reference._fill(values, counts), [0, 1.0, 2.0, 3, 4, 5, 6, 7, 8, 9, 9])
        self.assertEqual(reference._fill([None, 2, 3], [0, 4, 4]), [2, 2, 3])
        with self.assertRaises(reference.ReferenceError):
            reference._fill([None, None], [0, 1])

    def test_build_needs_both_views(self):
        with self.assertRaises(reference.ReferenceError) as cm:
            reference.build(_session(self.tmp.name, side=False))
        self.assertIn("front and one side", str(cm.exception))


class WriterTests(unittest.TestCase):
    DOC = {"schema": 1, "exercise": "goblet-squat", "curves": {"hip_drop": RAMP, "knee_line": [0.0] * 11}}

    def test_js_module_round_trips(self):
        text = reference.js_module_text(self.DOC)
        self.assertTrue(text.startswith(
            "// Written by reel-engine reference --write. Do not edit: run the command again.\n"))
        self.assertEqual(reference.parse_js_module(text), self.DOC)
        self.assertIn('"hip_drop": [0, 10, 20', text)           # one key per line, every array on one line
        self.assertEqual(reference.js_module_text(None).splitlines()[1], "export const GOBLET_REFERENCE = null;")
        self.assertIsNone(reference.parse_js_module(reference.js_module_text(None)))

    def test_shipped_reference_matches_the_js_module(self):
        root = Path(__file__).resolve().parents[2]
        shipped = reference.parse_js_module((root / "tools/anatomy-studio/lower/reference.js").read_text())
        self.assertEqual(reference.load(), shipped)

    def test_write_json_and_js(self):
        with tempfile.TemporaryDirectory() as tmp:
            reference.write_json(self.DOC, Path(tmp) / "a" / "r.json")
            reference.write_js(self.DOC, Path(tmp) / "r.js")
            self.assertEqual(json.loads((Path(tmp) / "a" / "r.json").read_text()), self.DOC)
            self.assertEqual(reference.parse_js_module((Path(tmp) / "r.js").read_text()), self.DOC)


class FixtureTests(unittest.TestCase):
    """The test reference built from the 12/10 session: numbers only, and sane."""
    PATH = Path(__file__).parent / "fixtures" / "goblet-reference.json"

    def setUp(self):
        self.ref = json.loads(self.PATH.read_text())

    CURVES = {"trunk_lean_deg", "shin_deg", "hip_drop", "hip_back", "knee_line"}

    def test_fixture_is_numbers_only(self):
        # Exact key sets: a new field, identifying or not, fails here until it is looked at.
        r = self.ref
        self.assertEqual(set(r), {"schema", "exercise", "made", "source", "bins", "coach_bottom", "legs", "curves"})
        self.assertEqual(set(r["source"]), {"front", "side", "height_m", "load_kg", "reps_used"})
        self.assertEqual(set(r["source"]["reps_used"]), {"front", "side"})
        self.assertEqual(set(r["legs"]), {"thigh", "shank"})
        self.assertEqual(set(r["curves"]), self.CURVES)
        self.assertEqual(r["exercise"], "goblet-squat")
        self.assertRegex(r["made"], r"^\d{4}-\d{2}-\d{2}$")
        self.assertEqual(r["source"]["front"], "goblet-front")
        self.assertEqual(r["source"]["side"], "goblet-side")
        for k, v in r["source"].items():
            if k not in ("front", "side", "reps_used"):
                self.assertIsInstance(v, (int, float), k)
                self.assertNotIsInstance(v, bool, k)
        for k in ("front", "side"):
            self.assertTrue(all(isinstance(n, int) for n in r["source"]["reps_used"][k]))
        for v in list(r["legs"].values()) + [r["coach_bottom"], r["bins"], r["schema"]]:
            self.assertIsInstance(v, (int, float))
        for name, curve in r["curves"].items():
            self.assertTrue(all(isinstance(n, (int, float)) and not isinstance(n, bool) for n in curve), name)

    def test_fixture_curves_are_sane(self):
        r = self.ref
        c = r["curves"]
        self.assertEqual(r["bins"], 11)
        for name in self.CURVES:
            self.assertEqual(len(c[name]), 11, name)
        hd, shin = c["hip_drop"], c["shin_deg"]
        self.assertEqual(hd[0], 0)
        self.assertTrue(all(b >= a for a, b in zip(hd, hd[1:])))
        self.assertTrue(0.4 < hd[10] < 0.8)
        # The shin rises as the knees travel and may ease back a little near the bottom, so: no step falls
        # more than 3 deg, and it climbs overall.
        self.assertTrue(all(b >= a - 3 for a, b in zip(shin[1:], shin[2:])))
        self.assertGreater(max(shin), shin[1] + 8)
        self.assertTrue(25 < shin[10] < 45)
        self.assertTrue(20 < c["trunk_lean_deg"][10] < 40)
        self.assertTrue(all(abs(v) < 0.08 for v in c["knee_line"]))
        self.assertGreater(c["knee_line"][10], 0)            # outside the line, the documented +0.03
        self.assertTrue(0 < c["hip_back"][10] < 0.5)
        self.assertEqual(r["coach_bottom"], hd[10])
        self.assertTrue(0.2 < r["legs"]["thigh"] < 0.3)
        self.assertTrue(0.2 < r["legs"]["shank"] < 0.3)



class EngineTests(unittest.TestCase):
    """The engine reads the coach's reference when one ships. None ships yet, so these patch the card's _ref to
    return the test reference built from the 12/10 session."""
    LEG = {"segments_m": {"thigh": 0.45, "shank": 0.45}}      # a 0.9 m leg

    def settings(self, pattern, summary, fit):
        with mock.patch.object(goblet_squat, "_ref", return_value=REF):
            return goblet_squat.studio_settings(pattern, summary, fit, None)

    def test_depth_is_a_fraction_of_the_coach_bottom(self):
        cb = REF["coach_bottom"]
        # Nine tenths of the coach's bottom, scaled to this client's 0.9 m leg.
        s = self.settings("Ideal", {"hip_drop": {"mean": cb * 0.9 * 0.9}}, self.LEG)
        self.assertAlmostEqual(s["uDepthMax"], 0.9, places=3)
        deeper = self.settings("Ideal", {"hip_drop": {"mean": 1.3 * cb * 0.9}}, self.LEG)
        self.assertEqual(deeper["uDepthMax"], 1.25)            # past the coach, stopped at D_MAX

    def test_depth_without_segments_uses_height(self):
        leg = 0.491 * 1.80
        s = self.settings("Ideal", {"hip_drop": {"mean": 0.5 * REF["coach_bottom"] * leg}}, {"height_m": 1.80})
        self.assertAlmostEqual(s["uDepthMax"], 0.5, places=3)
        # No depth read (a front clip): the Ideal's own bottom, the coach's 1.0 with a reference (idealDepth()),
        # the built-in figure's 0.85 without one.
        self.assertEqual(self.settings("Ideal", {}, {"height_m": 1.80})["uDepthMax"], 1.0)
        with mock.patch.object(goblet_squat, "_ref", return_value=None):
            self.assertEqual(goblet_squat.studio_settings("Ideal", {}, {"height_m": 1.80}, None)["uDepthMax"], 0.85)

    def test_fault_knee_is_against_the_coach_knee_line(self):
        # A client whose knees track the coach's own knee line at their depth draws the Ideal's knee (0); without
        # a reference the same read scales as before (cm / 5).
        fit = {"height_m": 1.80, **self.LEG}
        drop = 0.6 * REF["coach_bottom"] * 0.9
        line_cm = reference.at(REF["curves"]["knee_line"], 0.6) * 180
        side = {"mean": line_cm, "worst": line_cm}
        summary = {"hip_drop": {"mean": drop}, "knee_vs_toe_line": {"left": side, "right": dict(side)}}
        on = self.settings("Knees shoved out", summary, fit)
        self.assertAlmostEqual(on["uDepthMax"], 0.6, places=3)
        self.assertEqual(on["knee"], 0)
        with mock.patch.object(goblet_squat, "_ref", return_value=None):
            off = goblet_squat.studio_settings("Knees shoved out", summary, fit, None)
        self.assertEqual(off["knee"], round(line_cm / 5.0, 3))
        # Front clip (no depth read): the coach's line at his bottom, 1.0.
        front = {"knee_vs_toe_line": summary["knee_vs_toe_line"]}
        edge = reference.at(REF["curves"]["knee_line"], 1.0) * 180
        self.assertAlmostEqual(self.settings("Knees shoved out", front, fit)["knee"],
                               round((line_cm - edge) / 5.0, 3), places=3)

    def test_fault_lean_is_against_the_coach_curve(self):
        summary = {"hip_drop": {"mean": REF["coach_bottom"] * 0.9}, "trunk_angle": {"mean": 40.0}}
        fault = self.settings("Centre of mass drifts forward", summary, self.LEG)     # the Weight on the toes preset
        self.assertEqual(fault["uDepthMax"], 1.0)
        self.assertAlmostEqual(fault["lean"], 40 - REF["curves"]["trunk_lean_deg"][10], places=3)
        self.assertEqual(self.settings("Ideal", summary, self.LEG)["lean"], goblet_squat.STUDIO_PRESETS["Ideal"]["lean"])

    def test_review_doc_carries_the_reference_key(self):
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(reference, "load", return_value=None):
            doc = json.loads((_session(tmp) / "goblet-front.review.json").read_text())
        self.assertEqual(doc["schema"], 3)
        self.assertEqual(doc["reference"], {"source": "built-in", "note": NOTE})
        for dash in ("\u2013", "\u2014", " - "):
            self.assertNotIn(dash, doc["reference"]["note"])
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(goblet_squat, "_ref", return_value=REF):
            doc = json.loads((_session(tmp) / "goblet-side.review.json").read_text())
        self.assertEqual(doc["reference"], {"exercise": "goblet-squat", "made": REF["made"]})


class SynthTests(unittest.TestCase):
    """The synthetic clip's default trunk is the Ideal's lean at the synth's own depth, put on the coach's scale."""

    def test_default_trunk_without_a_reference(self):
        self.assertAlmostEqual(synth.default_trunk_deg(0.65, None), 8 + 38 * 0.65, places=9)

    def test_default_trunk_reads_the_reference_at_coach_depth(self):
        # The synth drops its hips DROP x H x depth: over a leg of THIGH + SHANK, as a share of the coach's bottom.
        coach_d = synth.DROP * 0.65 / ((synth.THIGH + synth.SHANK) * REF["coach_bottom"])
        self.assertAlmostEqual(coach_d, 0.40 * 0.65 / (0.491 * REF["coach_bottom"]), places=9)
        want = reference.trunk_lean_deg(coach_d, REF)
        self.assertAlmostEqual(synth.default_trunk_deg(0.65, REF), want, places=9)
        with mock.patch.object(reference, "load", return_value=REF):
            got = synth.squat("side", depth=0.65)
        self.assertEqual(got, synth.squat("side", depth=0.65, trunk_deg=want))


class LoopTests(unittest.TestCase):
    """The loop closes: the coach's own model sets, reviewed against the reference built from them, read as Ideal.
    Runs only when a reference ships and IGT_MODEL_SESSION names a reviewed session folder (fit.json and each
    clip's pose.json); the footage never enters the repo."""

    def test_model_sets_review_as_ideal(self):
        if reference.load() is None:
            self.skipTest("no reference ships in the package yet (reference.load() is None)")
        folder = os.environ.get("IGT_MODEL_SESSION")
        if not folder or not (Path(folder) / "fit.json").exists():
            self.skipTest("IGT_MODEL_SESSION is not set to a session folder holding fit.json")
        src = Path(folder)
        fit = json.loads((src / "fit.json").read_text())
        stems = fit.get("videos") or ["goblet-front", "goblet-side"]
        old = {s: json.loads((src / f"{s}.review.json").read_text()) for s in stems
               if (src / f"{s}.review.json").exists()}
        load_kg = next((d["load"]["kg"] for d in old.values() if d.get("load")), None)

        def pose_source(video):
            data = json.loads((src / f"{Path(video).stem}.pose.json").read_text())
            if not data.get("width") and Path(video).stem in old:
                data["width"], data["height"] = old[Path(video).stem]["size"]
            return data

        with tempfile.TemporaryDirectory() as tmp:
            out = review.run_review([src / f"{s}.mov" for s in stems], "goblet-squat", "auto", Path(tmp) / "s",
                                    height_m=fit.get("height_m"), weight_kg=fit.get("weight_kg"), load_kg=load_kg,
                                    pose_source=pose_source, log=lambda *a: None)
            for path in out["reviews"]:
                doc = json.loads(path.read_text())
                means = {rid: r.get("mean", {k: r[k].get("mean") for k in ("left", "right") if k in r})
                         for rid, r in doc["reads"]["summary"].items()}
                lines = "\n".join(f"  {rid}: mean {means[rid]} vs threshold {goblet_squat.THRESHOLDS.get(rid)}"
                                   for rid in sorted(means))
                with self.subTest(clip=path.name):
                    self.assertEqual(doc["suggestion"]["pattern"], "Ideal", f"{path.name} reads:\n{lines}")
if __name__ == "__main__":
    unittest.main()
