# tests/body/test_fit.py
import json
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
        self.assertEqual(len(w), 1); self.assertIn("front", w[0]); self.assertIn("40°", w[0])
        self.assertEqual(fit.view_check(fit.estimate_camera(synth.squat("front"), (0.5, 1.5), SIZE), "front"), [])

    def test_front_view_tolerates_narrow_shoulders_and_a_small_turn(self):
        # Pose landmarks sit at the shoulder joints (about 0.20 of height apart); a client 10 % narrower than that,
        # or turned 20 degrees, is still a front view and gets no warning.
        cam = fit.estimate_camera(synth.squat("front", yaw_deg=20), (0.5, 1.5), SIZE)
        self.assertEqual(cam["view"], "front"); self.assertEqual(fit.view_check(cam, "front"), [])
        narrow = synth.squat("front")
        for fr in narrow["frames"]:
            for k in ("lShoulder", "rShoulder"):
                x, y, v, *z = fr[k]; fr[k] = (0.5 + (x - 0.5) * 0.9, y, v, *z)
        cam = fit.estimate_camera(narrow, (0.5, 1.5), SIZE)
        self.assertEqual(cam["view"], "front"); self.assertLess(abs(cam["yaw_deg"]), fit.FRONT_BELOW)

    def test_goblet_hold_does_not_turn_a_front_view(self):
        # Arms held at the chest pull the shoulder landmarks in (a 1.88 m client went from 0.204 to 0.166 of height);
        # the hips still vote, and the more frontal reading wins.
        held = synth.squat("front")
        for fr in held["frames"]:
            for k in ("lShoulder", "rShoulder"):
                x, y, v, *z = fr[k]; fr[k] = (0.5 + (x - 0.5) * 0.8, y, v, *z)
        cam = fit.estimate_camera(held, (0.5, 1.5), SIZE)
        self.assertEqual(cam["view"], "front"); self.assertLess(abs(cam["yaw_deg"]), 12)
        turned = fit.estimate_camera(synth.squat("front", yaw_deg=45), (0.5, 1.5), SIZE)
        self.assertEqual(turned["view"], "oblique"); self.assertAlmostEqual(abs(turned["yaw_deg"]), 45, delta=6)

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


def _mutate(d, fn):
    d["frames"] = [fn(i, fr) for i, fr in enumerate(d["frames"])]
    return d

def _vis(fr, names, v):
    return {k: ((x, y, v, *z) if k in names else (x, y, vv, *z)) for k, (x, y, vv, *z) in fr.items()}

class RobustnessTests(unittest.TestCase):
    def test_side_fit_with_one_ear_hidden(self):
        d = _mutate(synth.squat("side", side="left"), lambda i, fr: _vis(fr, ("rEar",), 0.2))
        f = fit.estimate_fit(d, SIZE)
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)
        self.assertEqual(f["camera"]["view"], "side")

    def test_none_frames_in_window(self):
        d = _mutate(synth.squat("front"), lambda i, fr: None if i % 4 == 1 else fr)
        f = fit.estimate_fit(d, SIZE, window=(0.5, 1.5))
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)

    def test_occluded_feet_in_some_frames(self):
        d = _mutate(synth.squat("front"),
                    lambda i, fr: _vis(fr, ("lHeel", "rHeel", "lFoot", "rFoot"), 0.1) if i % 5 == 2 else fr)
        f = fit.estimate_fit(d, SIZE, window=(0.5, 1.5))
        self.assertAlmostEqual(f["px_per_m"], 600, delta=600 * 0.03)

    def test_empty_rep_list(self):
        self.assertEqual(fit.standing_window(synth.squat("front"), []), (0.0, 1.0))

    def test_merge_single_and_two_sides(self):
        front = fit.estimate_fit(synth.squat("front"), SIZE)
        m = fit.merge_fits([front])
        self.assertTrue(all(v == "front" for v in m["sources"].values()))
        self.assertEqual(m["segments_m"], front["segments_m"])
        a = fit.estimate_fit(synth.squat("side", side="left"), SIZE)
        b = fit.estimate_fit(synth.squat("side", side="right"), SIZE)
        m = fit.merge_fits([a, b])
        self.assertIn(m["segments_m"], (a["segments_m"], b["segments_m"]))
        self.assertIsNone(m["stance_half_m"])

    def test_json_round_trip(self):
        f = fit.estimate_fit(synth.squat("front"), SIZE, weight_kg=70)
        self.assertEqual(json.loads(json.dumps(f)), f)

    def test_toe_out_and_roll_survive_a_tilted_phone(self):
        from tests.body import degrade
        d = synth.squat("front"); f0 = fit.estimate_fit(d, SIZE)
        f1 = fit.estimate_fit(degrade.roll(d, 8.0, SIZE), SIZE)
        self.assertAlmostEqual(f1["toe_out_deg"], f0["toe_out_deg"], delta=1.0)
        self.assertAlmostEqual(f1["stance_half_m"], f0["stance_half_m"], delta=0.01)
        self.assertAlmostEqual(abs(f1["roll_deg"]), 8.0, delta=0.5); self.assertAlmostEqual(f0["roll_deg"], 0.0, delta=0.5)

    def test_scale_from_hips_and_head_when_the_feet_are_cut(self):
        from tests.body import degrade
        d = synth.squat("front"); f0 = fit.estimate_fit(d, SIZE)
        f1 = fit.estimate_fit(degrade.crop_feet(d, 0.84), SIZE)       # heels, toes and ankles gone; knees stay
        self.assertEqual(f0["scale_from"], "feet"); self.assertEqual(f1["scale_from"], "hips-head")
        self.assertAlmostEqual(f1["px_per_m"] / f0["px_per_m"], 1.0, delta=0.05)

    def test_scale_from_hips_and_ankles_when_the_head_is_cut(self):
        from tests.body import degrade
        d = synth.squat("side"); f0 = fit.estimate_fit(d, SIZE)
        f1 = fit.estimate_fit(degrade.crop_head(d, 0.43), SIZE)        # ears and nose gone (about y 0.41); shoulders (about 0.46) stay
        self.assertEqual(f1["scale_from"], "hips-ankle")
        self.assertAlmostEqual(f1["px_per_m"] / f0["px_per_m"], 1.0, delta=0.05)

    def test_no_feet_no_head_no_hips_cannot_fit(self):
        from tests.body import degrade
        d = degrade.lose(synth.squat("front"), ("lHip", "rHip", "lHeel", "rHeel", "lFoot", "rFoot", "lEar", "rEar", "nose"), 1.0, seed=0)
        with self.assertRaises(ValueError) as cm:
            fit.estimate_fit(d, SIZE)
        self.assertIn("cannot fit", str(cm.exception))
