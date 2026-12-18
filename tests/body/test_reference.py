import json
import tempfile
import unittest
from pathlib import Path

from reel_engine.body import reference, review
from tests.body import synth

RAMP = [i * 10 for i in range(11)]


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
        self.assertIsNone(reference.load())
        self.assertIsNone(reference.load("no-such-card"))

    def test_fallbacks_without_a_reference(self):
        self.assertEqual(reference.trunk_lean_deg(0.5, None), 27)
        self.assertAlmostEqual(reference.hip_drop_m(1.0, 0.491 * 1.78, None), 0.47, places=9)

    def test_with_a_reference(self):
        ref = {"curves": {"trunk_lean_deg": RAMP, "hip_drop": [i / 20 for i in range(11)]}}
        self.assertEqual(reference.trunk_lean_deg(0.25, ref), 25)
        self.assertAlmostEqual(reference.hip_drop_m(1.0, 0.9, ref), 0.45, places=9)


def _session(tmp, front=True, side=True):
    """A reviewed session of two synthetic clips (depth 0.65, 5 reps, height 1.80 m, 11.3 kg)."""
    data = {"goblet-front": synth.squat("front", depth=0.65, height_m=1.80),
            "goblet-side": synth.squat("side", depth=0.65, height_m=1.80, balanced=False)}
    videos = []
    for stem, wanted in (("goblet-front", front), ("goblet-side", side)):
        if wanted:
            path = Path(tmp) / f"{stem}.mov"
            path.write_bytes(b"")
            videos.append(path)
    session = Path(tmp) / "session"
    for video in videos:
        review.run_review([video], "goblet-squat", "auto", session, height_m=1.80, load_kg=11.3,
                          pose_source=lambda p: data[Path(p).stem], log=lambda *a: None)
    return session


class BuildTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_build_recovers_the_synthetic_curves(self):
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
        self.assertEqual((doc["schema"], doc["exercise"], doc["bins"]), (1, "goblet-squat", 11))
        self.assertEqual((doc["source"]["front"], doc["source"]["side"]), ("goblet-front", "goblet-side"))
        self.assertAlmostEqual(doc["legs"]["thigh"], 0.245, delta=0.03)
        self.assertEqual(sorted(out["report"]["samples_per_bin"]), sorted(c))

    def test_build_uses_the_reps_asked_for(self):
        out = reference.build(_session(self.tmp.name), reps=[2, 3])
        self.assertEqual(out["reference"]["source"]["reps_used"], {"front": [2, 3], "side": [2, 3]})

    def test_build_refuses_reps_that_do_not_exist(self):
        with self.assertRaises(reference.ReferenceError) as cm:
            reference.build(_session(self.tmp.name), reps=[2, 9])
        self.assertIn("9", str(cm.exception))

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


if __name__ == "__main__":
    unittest.main()
