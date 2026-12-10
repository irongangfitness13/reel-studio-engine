# tests/body/test_reads.py
import unittest
from reel_engine import reps
from reel_engine.body import fit
from reel_engine.body.cards import get_card
from tests.body import synth

SIZE = (1080, 1920)
card = get_card("goblet-squat")

def front(**kw):
    d = synth.squat("front", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_front(d, f, r, SIZE), r

def side(**kw):
    d = synth.squat("side", **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    return card.reads_side(d, f, r, SIZE), r

class ReadTests(unittest.TestCase):
    def test_front_ideal_reads_near_zero(self):
        per_rep, r = front()
        self.assertEqual(len(per_rep), len(r))
        k = per_rep[0]["knee_vs_toe_line"]
        self.assertAlmostEqual(k["left"]["value"], 0, delta=1.0); self.assertEqual(k["left"]["unit"], "cm")
        self.assertEqual(k["left"]["tag"], "measured")
        self.assertAlmostEqual(per_rep[0]["pelvis_drop"]["value"], 0, delta=1.0)
        self.assertAlmostEqual(per_rep[0]["lateral_shift"]["value"], 0, delta=1.0)

    def test_knee_cave_is_negative_and_sized(self):
        per_rep, _ = front(knee_cm=-3)
        for side_ in ("left", "right"):
            self.assertAlmostEqual(per_rep[1]["knee_vs_toe_line"][side_]["value"], -3, delta=0.8)
        per_rep, _ = front(knee_cm=+4)
        self.assertAlmostEqual(per_rep[1]["knee_vs_toe_line"]["left"]["value"], 4, delta=0.8)

    def test_side_reads(self):
        per_rep, _ = side(trunk_deg=40, heel_cm=2.5)
        b = per_rep[0]
        self.assertAlmostEqual(b["trunk_angle"]["value"], 40, delta=4)
        self.assertAlmostEqual(b["heel_lift"]["left"]["value"], 2.5, delta=0.8)
        self.assertGreater(b["hip_drop"]["value"], 0.3)
        self.assertEqual(b["hip_drop"]["unit"], "m")
        self.assertEqual(b["knee_travel"]["tag"], "inferred"); self.assertEqual(b["bottom_tuck"]["tag"], "inferred")
        self.assertIsNone(per_rep[0].get("knee_vs_toe_line"))

    def test_summary(self):
        per_rep, _ = front(knee_cm=-3)
        s = card.summarise(per_rep)
        self.assertAlmostEqual(s["knee_vs_toe_line"]["left"]["mean"], -3, delta=0.8)
        self.assertLessEqual(s["knee_vs_toe_line"]["left"]["worst"], s["knee_vs_toe_line"]["left"]["mean"] + 1e-9)
        self.assertEqual(s["pelvis_drop"]["tag"], "measured")
        self.assertIn("trend", s["pelvis_drop"])
