# tests/body/test_fit.py
import unittest
from reel_engine import reps
from reel_engine.body import fit
from tests.body import synth

SIZE = (1080, 1920)

class FitTests(unittest.TestCase):
    def test_front_scale_and_segments(self):
        d = synth.squat("front", height_m=1.70, px_per_m=600)
        f = fit.estimate_fit(d, SIZE, height_m=1.70, weight_kg=72)
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)
        self.assertAlmostEqual(f["segments_m"]["thigh"], 0.245 * 1.70, delta=0.02)
        self.assertAlmostEqual(f["segments_m"]["torso"], 0.30 * 1.70, delta=0.02)
        self.assertAlmostEqual(f["stance_half_m"], 0.17 * 1.70 / 2, delta=0.02)
        self.assertEqual(f["camera"]["view"], "front")
        self.assertLess(abs(f["camera"]["yaw_deg"]), 10)
        self.assertEqual(f["weight_kg"], 72)

    def test_side_view_detects_which_side(self):
        left = fit.estimate_camera(synth.squat("side", side="left"), (0.5, 1.5), SIZE)
        right = fit.estimate_camera(synth.squat("side", side="right"), (0.5, 1.5), SIZE)
        self.assertEqual(left["view"], "side"); self.assertEqual(right["view"], "side")
        self.assertGreater(left["yaw_deg"], 65); self.assertLess(right["yaw_deg"], -65)
        self.assertIsNone(fit.estimate_fit(synth.squat("side"), SIZE)["toe_out_deg"])

    def test_view_check_warns_off_axis(self):
        cam = fit.estimate_camera(synth.squat("front", yaw_deg=40), (0.5, 1.5), SIZE)
        self.assertEqual(cam["view"], "oblique")
        w = fit.view_check(cam, "front")
        self.assertEqual(len(w), 1); self.assertIn("front", w[0]); self.assertIn("°", w[0])
        self.assertEqual(fit.view_check(fit.estimate_camera(synth.squat("front"), (0.5, 1.5), SIZE), "front"), [])

    def test_fit_uses_standing_frames_before_rep_one(self):
        d = synth.squat("front", walk_in=True, lead_in_s=2.0)
        found = reps.find_reps(d)
        t0, t1 = fit.standing_window(d, found)
        self.assertGreaterEqual(t0, 1.5)                 # after the walk-in
        self.assertLessEqual(t1, found[0]["start"] + 1e-6)
        self.assertAlmostEqual(t1 - t0, 1.0, delta=0.1)
        f = fit.estimate_fit(d, SIZE, window=(t0, t1))
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)

    def test_merge_prefers_side_for_lengths_and_front_for_stance(self):
        front = fit.estimate_fit(synth.squat("front"), SIZE)
        side = fit.estimate_fit(synth.squat("side"), SIZE)
        m = fit.merge_fits([front, side])
        self.assertEqual(m["sources"]["thigh"], "side")
        self.assertEqual(m["sources"]["stance_half_m"], "front")
        self.assertEqual(m["segments_m"]["thigh"], side["segments_m"]["thigh"])
