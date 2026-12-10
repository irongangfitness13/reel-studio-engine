import unittest
from reel_engine import pose
from tests.body import synth

class SynthTests(unittest.TestCase):
    def test_keep_has_hands_and_version_3(self):
        for k in ("lPinky", "rPinky", "lIndex", "rIndex", "lThumb", "rThumb"):
            self.assertIn(k, pose.KEEP)
        self.assertEqual(pose.VERSION, 3)

    def test_front_squat_shape(self):
        d = synth.squat("front", reps=5)
        self.assertEqual(d["fps"], 15)
        self.assertEqual(len(d["frames"]), 15 * (2 + 5 * 3))
        fr = d["frames"][0]
        self.assertEqual(set(fr), set(pose.KEEP))
        self.assertLess(fr["lShoulder"][1], fr["lHip"][1] < fr["lKnee"][1] < fr["lAnkle"][1])
        lm = pose.at(d, 2.0 + 1.5)           # bottom of rep 1
        self.assertGreater(lm["lHip"][1], fr["lHip"][1] + 0.1)

    def test_knee_offset_and_heel_lift(self):
        caving = synth.squat("front", knee_cm=-3)
        ideal = synth.squat("front")
        b = pose.at(caving, 3.5); i = pose.at(ideal, 3.5)
        self.assertNotAlmostEqual(b["lKnee"][0], i["lKnee"][0])
        lifted = synth.squat("side", heel_cm=2.5)
        self.assertLess(pose.at(lifted, 3.5)["lHeel"][1], pose.at(lifted, 0.5)["lHeel"][1])

    def test_knee_sits_on_the_big_toe_line(self):
        W, ppm, H = 1080, 600, 1.78
        for cm in (0.0, 3.0, -3.0):
            lm = pose.at(synth.squat("front", knee_cm=cm, px_per_m=ppm, height_m=H), 3.5)   # bottom of rep 1
            mid = (lm["lHip"][0] + lm["rHip"][0]) / 2
            for c in "lr":
                foot = lm[c + "Foot"][0]
                out = 1 if foot > mid else -1                      # away from the body midline
                line = foot - out * synth.TOE_LINE_SHIFT * synth.FOOT_LEN * H * ppm / W
                outside_cm = out * (lm[c + "Knee"][0] - line) * W / ppm * 100
                self.assertAlmostEqual(outside_cm, cm, delta=0.3, msg=f"{c} knee_cm={cm}")

    def test_side_left_faces_image_left(self):
        # Camera on the subject's left sees the subject facing image-left; "right" mirrors it.
        left = pose.at(synth.squat("side", side="left"), 0.5)
        right = pose.at(synth.squat("side", side="right"), 0.5)
        self.assertLess(left["nose"][0], left["lShoulder"][0])
        self.assertGreater(right["nose"][0], right["lShoulder"][0])
