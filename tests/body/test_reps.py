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

    def test_walk_to_and_from_the_phone_is_not_a_rep(self):
        """Josh's 2026-12-16 front clips open and close with him close to the lens, tapping the phone: the hip
        midpoint sits up to 0.2 of the frame below standing there (deeper than any rep bottom) with the body
        half out of frame. Those two edge dips have no standing level on their open side, so their prominence
        is 0 and the artifact filter drops them: only the real reps count, at the same times."""
        clean = synth.squat("front", reps=3, lead_in_s=2.0)
        fps = clean["fps"]
        standing = clean["frames"][0]
        def edge(k, n):
            drop = 0.2 * (1 - k / n)                           # 0.2 of the frame low at the lens, back to standing in n frames
            return {name: (p[0], p[1] + drop, 0.8 if drop > 0.05 else 1.0, p[3]) for name, p in standing.items()}
        n = fps
        head = [edge(k, n) for k in range(n)]
        tail = [edge(n - 1 - k, n) for k in range(n)]
        d = dict(clean, frames=head + clean["frames"] + tail)
        want = reps.find_reps(clean)
        found = reps.find_reps(d)
        self.assertEqual(len(want), 3)
        self.assertEqual([r["index"] for r in found], [1, 2, 3])
        for a, b in zip(found, want):
            self.assertAlmostEqual(a["bottom"], b["bottom"] + n / fps, delta=0.1)
            self.assertGreaterEqual(a["confidence"], 0.5)
