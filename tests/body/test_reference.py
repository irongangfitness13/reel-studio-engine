import json
import tempfile
import unittest
from pathlib import Path

from reel_engine.body import reference
from tests.body.synth_session import session as _session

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
        self.assertIsNone(reference.load("no-such-card"))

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

    def _walk(self, node, keys, strings):
        if isinstance(node, dict):
            for k, v in node.items():
                keys.append(k)
                self._walk(v, keys, strings)
        elif isinstance(node, list):
            for v in node:
                self._walk(v, keys, strings)
        elif isinstance(node, str):
            strings.append(node)

    def test_fixture_is_numbers_only(self):
        import re
        keys, strings = [], []
        self._walk(self.ref, keys, strings)
        longest = max(len(re.sub(r"[^A-Za-z]", "", k)) for k in keys)
        allowed = {"goblet-front", "goblet-side", self.ref["exercise"]}
        for s in strings:
            if s in allowed or re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
                continue
            self.assertFalse(re.search(r"[A-Za-z]{%d,}" % (longest + 1), s), s)
        self.assertEqual(self.ref["exercise"], "goblet-squat")
        self.assertRegex(self.ref["made"], r"^\d{4}-\d{2}-\d{2}$")

    def test_fixture_curves_are_sane(self):
        c = self.ref["curves"]
        hd, shin = c["hip_drop"], c["shin_deg"]
        self.assertEqual(hd[0], 0)
        self.assertTrue(all(b >= a for a, b in zip(hd, hd[1:])))
        self.assertTrue(0.4 < hd[10] < 0.8)
        # The shin rises as the knees travel, then eases back a little near the bottom (the coach's own set:
        # peak 39 deg at depth 0.8, 34 at the bottom). So: no step falls more than 3 deg, and it climbs overall.
        self.assertTrue(all(b >= a - 3 for a, b in zip(shin[1:], shin[2:])))
        self.assertGreater(max(shin), shin[1] + 8)
        self.assertTrue(25 < shin[10] < 45)
        self.assertTrue(20 < c["trunk_lean_deg"][10] < 40)
        self.assertTrue(all(abs(v) < 0.08 for v in c["knee_line"]))
        self.assertEqual(self.ref["coach_bottom"], hd[10])
        self.assertTrue(0.2 < self.ref["legs"]["thigh"] < 0.3)
        self.assertTrue(0.2 < self.ref["legs"]["shank"] < 0.3)


if __name__ == "__main__":
    unittest.main()
