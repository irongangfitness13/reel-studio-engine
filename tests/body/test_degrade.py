import math, unittest
from tests.body import synth, degrade

SIZE = (1080, 1920)

class DegradeTests(unittest.TestCase):
    def setUp(self):
        self.d = synth.squat("front")

    def test_roll_tilts_the_toe_line_by_the_angle(self):
        r = degrade.roll(self.d, 5.0, SIZE)
        f = r["frames"][0]
        (lx, ly), (rx, ry) = (f["lFoot"][0] * 1080, f["lFoot"][1] * 1920), (f["rFoot"][0] * 1080, f["rFoot"][1] * 1920)
        self.assertAlmostEqual(abs(math.degrees(math.atan2(ly - ry, lx - rx))) % 180, 5.0, delta=0.05)
        self.assertEqual(len(r["frames"]), len(self.d["frames"])); self.assertEqual(f["lFoot"][2], 1.0)

    def test_zoom_scales_the_toe_span_linearly(self):
        z = degrade.zoom(self.d, 1.0, 1.2, SIZE)
        span = lambda f: abs(f["lFoot"][0] - f["rFoot"][0])
        self.assertAlmostEqual(span(z["frames"][0]) / span(self.d["frames"][0]), 1.0, delta=1e-6)
        self.assertAlmostEqual(span(z["frames"][-1]) / span(self.d["frames"][-1]), 1.2, delta=1e-6)

    def test_drift_moves_everything_by_the_end(self):
        s = degrade.drift(self.d, 0.03, -0.02)
        self.assertAlmostEqual(s["frames"][-1]["lHip"][0] - self.d["frames"][-1]["lHip"][0], 0.03, delta=1e-9)
        self.assertAlmostEqual(s["frames"][-1]["lHip"][1] - self.d["frames"][-1]["lHip"][1], -0.02, delta=1e-9)
        self.assertEqual(s["frames"][0]["lHip"], self.d["frames"][0]["lHip"])

    def test_crop_feet_and_head_zero_visibility_only_there(self):
        c = degrade.crop_feet(self.d, 0.85)
        self.assertEqual(c["frames"][0]["lHeel"][2], 0.0); self.assertEqual(c["frames"][0]["lHip"][2], 1.0)
        h = degrade.crop_head(self.d, 0.45)
        self.assertEqual(h["frames"][0]["nose"][2], 0.0); self.assertEqual(h["frames"][0]["lHip"][2], 1.0)

    def test_lose_hits_the_share_of_frames_named(self):
        l = degrade.lose(self.d, degrade.LEGS, 0.3, seed=1)
        hit = sum(1 for f in l["frames"] if f["lKnee"][2] == 0.0)
        self.assertAlmostEqual(hit / len(l["frames"]), 0.3, delta=0.02)
        self.assertTrue(all(f["lShoulder"][2] == 1.0 for f in l["frames"]))

    def test_shrink_keeps_the_toes_put(self):
        s = degrade.shrink(self.d, 0.5, SIZE)
        toes = lambda d: ((d["frames"][0]["lFoot"][0] + d["frames"][0]["rFoot"][0]) / 2, (d["frames"][0]["lFoot"][1] + d["frames"][0]["rFoot"][1]) / 2)
        self.assertAlmostEqual(toes(s)[1], toes(self.d)[1], delta=1e-9)
        self.assertAlmostEqual((toes(s)[1] - s["frames"][0]["nose"][1]) / (toes(self.d)[1] - self.d["frames"][0]["nose"][1]), 0.5, delta=1e-6)

    def test_wobble_moves_only_the_named_landmarks_within_the_band(self):
        d = synth.squat("side"); w = degrade.wobble(d, ("lHeel",), 2.0, 7, 600, SIZE)
        band = 2.0 / 100.0 * 600 / SIZE[1]
        moved = 0
        for a, b in zip(d["frames"], w["frames"]):
            if not a:
                continue
            self.assertEqual(a["rHeel"], b["rHeel"]); self.assertEqual(a["lFoot"], b["lFoot"])
            self.assertLessEqual(abs(b["lHeel"][1] - a["lHeel"][1]), band + 1e-9)
            moved += b["lHeel"][1] != a["lHeel"][1]
        self.assertGreater(moved, len(d["frames"]) // 2)

    def test_offset_moves_the_named_landmarks_down_by_cm(self):
        d = synth.squat("front"); o = degrade.offset(d, ("lHip",), 1.1, 600, SIZE)
        dy = 1.1 / 100.0 * 600 / SIZE[1]
        for a, b in zip(d["frames"], o["frames"]):
            if a:
                self.assertAlmostEqual(b["lHip"][1] - a["lHip"][1], dy, places=9); self.assertEqual(a["rHip"], b["rHip"])

    def test_stagger_lowers_one_foot_and_nothing_else(self):
        d = synth.squat("front"); s = degrade.stagger(d, "l", 4.0, 600, SIZE)
        dy = 4.0 * 0.3 / 39.3701 * 600 / SIZE[1]
        for a, b in zip(d["frames"], s["frames"]):
            if a:
                for name in ("lHeel", "lFoot", "lAnkle"):
                    self.assertAlmostEqual(b[name][1] - a[name][1], dy, places=7)
                for name in ("rFoot", "lHip", "lShoulder", "lKnee"):
                    self.assertEqual(a[name], b[name])
