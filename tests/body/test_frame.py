# tests/body/test_frame.py
import math
import unittest
from reel_engine.body import fit, frame, reads
from reel_engine import reps
from tests.body import synth, degrade

SIZE = (1080, 1920)

def make(d, view):
    r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
    return frame.FootFrame(d, SIZE, view, w, f["px_per_m"]), r

class FootFrameTests(unittest.TestCase):
    def test_clean_front_is_level_uncorrected_and_unit_scale(self):
        ff, r = make(synth.squat("front"), "front")
        self.assertAlmostEqual(ff.standing_roll, 0.0, delta=0.5); self.assertFalse(ff.corrected)
        t = (r[2]["hold"][0] + r[2]["hold"][1]) / 2
        self.assertAlmostEqual(ff.ratio_at(t), 1.0, delta=0.01); self.assertEqual(ff.roll_at(t), 0.0)

    def test_rolled_front_reads_the_roll_and_corrects(self):
        ff, _ = make(degrade.roll(synth.squat("front"), 6.0, SIZE), "front")
        self.assertAlmostEqual(abs(ff.standing_roll), 6.0, delta=0.3); self.assertTrue(ff.corrected)

    def test_small_roll_stays_in_the_dead_zone(self):
        ff, r = make(degrade.roll(synth.squat("front"), 2.0, SIZE), "front")
        self.assertFalse(ff.corrected); self.assertEqual(ff.roll_at(r[0]["start"]), 0.0)

    def test_a_stepping_foot_before_the_set_does_not_switch_the_correction_on(self):
        # a level clip (2 deg, inside the dead zone) whose first 0.5 s has a stepping foot: a toe line near 70 deg
        d = degrade.roll(synth.squat("front"), 2.0, SIZE)
        W, H = SIZE
        for fr in d["frames"][:int(0.5 * d["fps"])]:
            lx, ly = fr["lFoot"][0] * W, fr["lFoot"][1] * H
            rx = lx - 100; ry = ly - 100 * math.tan(math.radians(70))
            fr["rFoot"] = (rx / W, ry / H, *fr["rFoot"][2:])
        ff, r = make(d, "front")
        t = (r[2]["hold"][0] + r[2]["hold"][1]) / 2
        self.assertGreater(max(abs(x) for x in ff._roll if x is not None), 60)    # the stepping frames do read far
        self.assertEqual(ff.roll_at(t), 0.0)                    # corrected is still True: the stepping frames themselves are past the dead zone
        lm = d["frames"][int(round((t - d["start"]) * d["fps"]))]
        x, y = reads.pt(lm, "lHip")[:2]
        self.assertEqual(ff.xy(lm, "lHip", t), (x * W, y * H))   # left as filmed

    def test_zoom_moves_the_scale_with_the_toes(self):
        d = synth.squat("front"); z = degrade.zoom(d, 1.0, 1.2, SIZE)
        ff, r = make(z, "front")
        last = r[-1]["end"]
        self.assertAlmostEqual(ff.ratio_at(last), 1.2, delta=0.03)
        self.assertAlmostEqual(ff.ppm_at(last) / ff.ppm_at(r[0]["start"]), 1.2 / ff.ratio_at(r[0]["start"]), delta=0.03)

    def test_span_outside_the_clamp_uses_standing_scale(self):
        ff, r = make(degrade.zoom(synth.squat("front"), 1.0, 1.8, SIZE), "front")
        last = r[-1]["end"]
        self.assertAlmostEqual(ff.ppm_at(last), ff.px_per_m, delta=1e-6)
        self.assertGreater(ff.drift(r[0]["start"], last)["scale"], 0.10)

    def test_side_view_never_corrects_roll(self):          # amended 2026-12-13: the side foot line is perspective, not level
        d = degrade.roll(synth.squat("side"), 5.0, SIZE)
        ff, r = make(d, "side")
        self.assertEqual(ff.standing_roll, 0.0); self.assertFalse(ff.corrected)
        t = (r[1]["hold"][0] + r[1]["hold"][1]) / 2
        self.assertEqual(ff.roll_at(t), 0.0); self.assertEqual(ff.drift(r[0]["start"], r[-1]["end"])["roll_deg"], 0.0)
        lm = d["frames"][int(round((t - d["start"]) * d["fps"]))]
        x, y = reads.pt(lm, "lHip")[:2]
        self.assertEqual(ff.xy(lm, "lHip", t), (x * SIZE[0], y * SIZE[1]))   # left as filmed

    def test_side_span_steady_when_the_far_foot_flickers(self):
        d = degrade.lose(synth.squat("side"), ("rHeel", "rFoot"), 0.4, seed=3)
        ff, r = make(d, "side")
        ts = [r[0]["start"] + k / 15 for k in range(int((r[-1]["end"] - r[0]["start"]) * 15))]
        ppms = [ff.ppm_at(t) for t in ts]
        self.assertLess(max(ppms) / min(ppms), 1.02)

    def test_drift_reports_the_anchor_move_in_inches(self):
        d = synth.squat("front"); s = degrade.drift(d, 0.03, 0.0)
        ff, r = make(s, "front")
        expected_in = 0.03 * 1080 / ff.px_per_m * 39.37
        self.assertAlmostEqual(ff.drift(r[0]["start"], r[-1]["end"])["anchor_in"], expected_in, delta=0.3)
