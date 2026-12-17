import math, unittest
from reel_engine import pose
from tests.body import synth

class SynthTests(unittest.TestCase):
    def test_keep_has_hands_and_version_4(self):
        for k in ("lPinky", "rPinky", "lIndex", "rIndex", "lThumb", "rThumb"):
            self.assertIn(k, pose.KEEP)
        self.assertEqual(pose.VERSION, 4)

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

    def test_frames_carry_depth(self):
        d = synth.squat("front")
        lm = pose.at(d, 3.5)
        self.assertEqual(len(lm["lKnee"]), 4)
        self.assertLess(lm["lKnee"][3], lm["lHip"][3])            # at the bottom the knees are nearer the camera than the hips

    def test_old_three_tuple_data_still_loads(self):
        d = synth.squat("front")
        d["frames"] = [{k: v[:3] for k, v in f.items()} for f in d["frames"]]
        self.assertEqual(len(pose.at(d, 3.5)["lKnee"]), 3)

    def test_twist_turns_the_shoulders_not_the_hips(self):
        d = synth.squat("front", twist_deg=20); lm = pose.at(d, 3.5)
        dz = (lm["lShoulder"][3] - lm["rShoulder"][3]); dx = lm["lShoulder"][0] - lm["rShoulder"][0]
        self.assertAlmostEqual(math.degrees(math.atan2(-dz, dx)), 20, delta=2)
        self.assertAlmostEqual(lm["lHip"][3], lm["rHip"][3], delta=1e-3)

    def test_hip_twist_turns_the_hips_and_legs(self):
        lm = pose.at(synth.squat("front", hip_twist_deg=15), 3.5)
        self.assertLess(lm["lKnee"][3], lm["rKnee"][3])           # left knee forward = nearer the camera
        self.assertAlmostEqual(lm["lShoulder"][3], lm["rShoulder"][3], delta=1e-3)

    def test_com_shift_moves_the_hips_toward_the_toes(self):
        a = pose.at(synth.squat("side"), 3.5); b = pose.at(synth.squat("side", com_cm=8), 3.5)
        self.assertAlmostEqual((b["lHip"][0] - a["lHip"][0]) * 1080 / 600 * 100, -8, delta=1.0)   # side="left": toes point to image -x
        self.assertAlmostEqual(b["lFoot"][0], a["lFoot"][0], delta=1e-6)

    def test_rib_turns_the_head_forward_and_tuck_shortens_the_trunk(self):
        a = pose.at(synth.squat("side"), 3.5); b = pose.at(synth.squat("side", rib_deg=20), 3.5)
        self.assertLess(b["nose"][0], a["nose"][0])               # further toward the toes (image -x)
        self.assertAlmostEqual(b["lShoulder"][0], a["lShoulder"][0], delta=1e-9)
        c = pose.at(synth.squat("side", tuck_cm=6), 3.5)
        self.assertLess(c["lHip"][1], a["lHip"][1])               # higher in the image (smaller y)

    def test_clean_figure_is_balanced_over_midfoot(self):
        for phase in (0.0, 0.5, 1.0):
            lm = synth._body(1.78, phase, 0.85, 0.0, 8 + 38 * 0.85, 2.0)
            com, mid = synth._com_z(lm, 1.78)
            self.assertAlmostEqual(com, mid, delta=0.002)

    def test_knobs_do_nothing_standing(self):
        a = synth.standing_frame("front")
        b = synth.standing_frame("front", rib_deg=20, tuck_cm=5, com_cm=8, twist_deg=20, hip_twist_deg=10)
        self.assertEqual(a, b)
