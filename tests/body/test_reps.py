import unittest
from reel_engine import reps
from tests.body import synth

class RepTests(unittest.TestCase):
    def test_default_signal_finds_every_rep(self):
        d = synth.squat("front", reps=5)
        found = reps.find_reps(d)
        self.assertEqual([r["index"] for r in found], [1, 2, 3, 4, 5])
        for k, r in enumerate(found):
            self.assertAlmostEqual(r["bottom"], 2.0 + 3 * k + 1.5, delta=0.25)
            self.assertGreaterEqual(r["confidence"], 0.5)

    def test_explicit_hip_signal_matches_default(self):
        d = synth.squat("side", reps=4)
        self.assertEqual(reps.find_reps(d), reps.find_reps(d, signal="hip_height"))

    def test_other_signals_exist_and_run(self):
        d = synth.squat("side", reps=3)
        for name in ("wrist_height", "knee_angle", "elbow_angle", "shoulder_hip_distance", "wrist_x"):
            self.assertIn(name, reps.SIGNALS)
            reps.find_reps(d, signal=name)          # no exception; may find 0 reps on a squat
        self.assertEqual(len(reps.find_reps(d, signal="knee_angle")), 3)

    def test_unknown_signal(self):
        with self.assertRaises(ValueError):
            reps.find_reps(synth.squat("front"), signal="bar_height")

    def test_phase_at(self):
        r = reps.find_reps(synth.squat("front", reps=1))[0]
        self.assertEqual(reps.phase_at(r, r["start"] - 1), 0.0)
        self.assertEqual(reps.phase_at(r, r["start"]), 0.0)
        self.assertAlmostEqual(reps.phase_at(r, (r["start"] + r["hold"][0]) / 2), 0.5, delta=0.02)
        self.assertEqual(reps.phase_at(r, r["hold"][0]), 1.0)
        self.assertEqual(reps.phase_at(r, r["hold"][1]), 1.0)
        self.assertEqual(reps.phase_at(r, r["end"]), 0.0)
        self.assertEqual(reps.phase_at(r, r["end"] + 1), 0.0)
