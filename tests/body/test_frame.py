# tests/body/test_frame.py
import math
import unittest
from reel_engine.body import fit, frame, reads
from reel_engine import reps
from tests.body import synth, degrade

SIZE = (1080, 1920)

def make(d, view):
    r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
    return frame.FootFrame(d, SIZE, view, w, f["px_per_m"], f["scale_from"]), r

def feet_cut_with_a_few_toes():
    """A front clip with the feet cropped off, but a toe pair still detected on every 8th frame: at the
    filmed place while standing, and 0.05 of the frame width to the side once the set starts (toes at the
    frame edge, read here and there). Heels stay hidden, so the fit's scale comes from the hips and head."""
    d = synth.squat("front"); c = degrade.crop_feet(d, 0.84)
    t_set = reps.find_reps(d)[0]["start"]
    for k in range(0, len(d["frames"]), 8):
        src, out = d["frames"][k], c["frames"][k]
        if not (src and out):
            continue
        dx = 0.05 if d["start"] + k / d["fps"] >= t_set else 0.0
        for name in degrade.TOES:
            out[name] = (src[name][0] + dx, *src[name][1:])
    return c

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
        self.assertEqual(ff.roll_at(t), 0.0); self.assertFalse(ff.corrected)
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

    def test_side_view_applies_the_standing_scale_only(self):
        d = degrade.zoom(synth.squat("side"), 1.0, 1.15, SIZE)
        w = fit.standing_window(d, reps.find_reps(d)); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        self.assertFalse(ff.per_frame)
        for t in ff.times:
            self.assertEqual(ff.ratio_at(t), 1.0)
            self.assertEqual(ff.ppm_at(t), f["px_per_m"])
            self.assertEqual(ff.anchor_at(t), ff.standing_anchor)
        self.assertGreater(ff.drift(ff.times[0], ff.times[-1])["scale"], 0.10)   # still measured, so the warning fires
        e = synth.squat("front"); w2 = fit.standing_window(e, reps.find_reps(e)); g2 = fit.estimate_fit(e, SIZE, window=w2)
        self.assertTrue(frame.FootFrame(e, SIZE, "front", w2, g2["px_per_m"], g2["scale_from"]).per_frame)

    def test_side_span_steady_when_the_far_foot_flickers(self):
        d = degrade.lose(synth.squat("side"), ("rHeel", "rFoot"), 0.4, seed=3)
        ff, r = make(d, "side")
        ts = [r[0]["start"] + k / 15 for k in range(int((r[-1]["end"] - r[0]["start"]) * 15))]
        ppms = [ff.ppm_at(t) for t in ts]
        self.assertLess(max(ppms) / min(ppms), 1.02)

    def test_drift_reports_the_anchor_move_in_inches(self):
        d = synth.squat("front"); s = degrade.drift(d, 0.03, 0.0)
        ff, r = make(s, "front")
        expected_in = 0.03 * 1080 / ff.px_per_m * frame.M_TO_IN
        self.assertAlmostEqual(ff.drift(r[0]["start"], r[-1]["end"])["anchor_in"], expected_in, delta=0.3)

    def test_no_feet_reference_when_the_fit_scale_is_not_from_the_feet(self):
        d = feet_cut_with_a_few_toes()
        r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
        self.assertEqual(f["scale_from"], "hips-head")
        ff = frame.FootFrame(d, SIZE, "front", w, f["px_per_m"], "hips-head")
        t0, t1 = r[0]["start"], r[-1]["end"]
        for t in (t0, (t0 + t1) / 2, t1):
            self.assertEqual(ff.ratio_at(t), 1.0); self.assertEqual(ff.ppm_at(t), ff.px_per_m)
            self.assertIsNone(ff.anchor_at(t)); self.assertEqual(ff.roll_at(t), 0.0)
        self.assertIsNone(ff.standing_span); self.assertIsNone(ff.standing_anchor)
        self.assertEqual(ff.standing_roll, 0.0); self.assertFalse(ff.corrected)
        self.assertEqual(ff.drift(t0, t1), {"anchor_in": 0.0, "scale": 0.0, "roll_deg": 0.0})
        lm = d["frames"][int(round((t1 - d["start"]) * d["fps"]))]
        x, y = reads.pt(lm, "lHip")[:2]
        self.assertEqual(ff.xy(lm, "lHip", t1), (x * SIZE[0], y * SIZE[1]))    # left as filmed

    def test_near_side_is_the_side_facing_the_camera(self):
        ff, _ = make(synth.squat("side"), "side")                      # camera on the client's left
        self.assertEqual(ff.near_side, "l")
        ff, _ = make(synth.squat("side", side="right"), "side")
        self.assertEqual(ff.near_side, "r")
        ff, _ = make(synth.squat("front"), "front")
        self.assertIsNone(ff.near_side); self.assertIsNone(ff.standing_lean)

    def test_near_side_follows_visibility_before_depth(self):
        # the left (depth-near) foot dimmed to 0.3 in every frame: the right foot is the one the camera sees
        d = synth.squat("side")
        for fr in d["frames"]:
            if fr:
                for name in ("lHeel", "lFoot", "lAnkle"):
                    fr[name] = (fr[name][0], fr[name][1], 0.3) + tuple(fr[name][3:])
        # fit.estimate_fit drops to a hips-head scale with one foot dimmed, so the frame is built on the clean clip's fit
        clean = synth.squat("side")
        r = reps.find_reps(clean); w = fit.standing_window(clean, r); f = fit.estimate_fit(clean, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], "feet")
        self.assertEqual(ff.near_side, "r")

    def test_near_side_ties_go_to_the_smaller_depth(self):
        # equal visibility (the synth's 1.0 everywhere): depth decides, and the mirrored synth flips it
        ff, _ = make(synth.squat("side"), "side"); self.assertEqual(ff.near_side, "l")
        ff, _ = make(synth.squat("side", side="right"), "side"); self.assertEqual(ff.near_side, "r")

    def test_standing_lean_is_level_clean_and_reads_a_roll(self):
        ff, _ = make(synth.squat("side", balanced=False), "side")
        self.assertAlmostEqual(ff.standing_lean, 0.0, delta=1.0)
        ff, _ = make(degrade.roll(synth.squat("side", balanced=False), 5.0, SIZE), "side")
        self.assertAlmostEqual(abs(ff.standing_lean), 5.0, delta=0.5)
        # the balanced synth stands its hips about 6 cm back of the ankles: that is its stance, not a camera roll
        ff, _ = make(synth.squat("side"), "side")
        self.assertAlmostEqual(ff.standing_lean, -6.5, delta=0.5)

    def test_no_feet_reference_has_no_near_side_or_lean(self):
        d = synth.squat("side"); e = degrade.crop_feet(d, 0.84)
        ff, _ = make(e, "side")
        self.assertIsNone(ff.near_side); self.assertIsNone(ff.standing_lean)

    def test_ramp_between_two_and_three_degrees(self):
        for deg, want in ((1.9, 0.0), (2.5, 1.25), (3.0, 3.0), (6.0, 6.0)):
            ff, r = make(degrade.roll(synth.squat("front"), deg, SIZE), "front")
            self.assertAlmostEqual(abs(ff.applied_roll()), want, delta=0.05, msg=deg)
            self.assertEqual(ff.corrected, want > 0, msg=deg)
            self.assertEqual(ff.roll_at(r[0]["start"]), ff.applied_roll())

    def test_a_staggered_stance_is_not_levelled(self):
        ff, _ = make(degrade.stagger(synth.squat("front"), "l", 4.0, 600, SIZE), "front")
        self.assertGreater(abs(ff.standing_roll), frame.DEAD_ZONE_DEG)      # the toe line alone says tilted
        self.assertTrue(ff.staggered); self.assertFalse(ff.corrected); self.assertEqual(ff.applied_roll(), 0.0)
        self.assertAlmostEqual(ff.standing_hip_roll, 0.0, delta=0.5); self.assertAlmostEqual(ff.standing_shoulder_roll, 0.0, delta=0.5)
        ff, _ = make(degrade.stagger(synth.squat("front"), "l", 1.0, 600, SIZE), "front")
        self.assertFalse(ff.staggered); self.assertFalse(ff.corrected)      # under the ramp: nothing

    def test_a_rolled_phone_still_corrects_with_the_guard_in_place(self):
        ff, _ = make(degrade.roll(synth.squat("front"), 5.0, SIZE), "front")
        self.assertFalse(ff.staggered); self.assertTrue(ff.corrected)
        self.assertAlmostEqual(abs(ff.standing_hip_roll), 5.0, delta=0.5); self.assertAlmostEqual(abs(ff.standing_shoulder_roll), 5.0, delta=0.5)

    def test_a_hiked_hip_alone_does_not_trip_the_guard(self):
        d = degrade.offset(degrade.roll(synth.squat("front"), 5.0, SIZE), ("lHip",), 1.1, 600, SIZE)   # about 3 deg of hip line
        ff, _ = make(d, "front")
        self.assertFalse(ff.staggered); self.assertTrue(ff.corrected)

    def test_an_off_square_camera_is_not_a_stagger(self):
        # Past OFF_SQUARE_DEG a toe line with level hips and shoulders is the camera, not the feet (2026-12-16 clips)
        ff, _ = make(degrade.off_square(synth.squat("front"), 12.0, SIZE), "front")
        self.assertGreater(abs(ff.standing_roll), frame.OFF_SQUARE_DEG)
        self.assertTrue(ff.off_square); self.assertFalse(ff.staggered)
        self.assertFalse(ff.corrected); self.assertEqual(ff.applied_roll(), 0.0)
        ff, _ = make(degrade.off_square(synth.squat("front"), 5.0, SIZE), "front")
        self.assertTrue(ff.staggered); self.assertFalse(ff.off_square); self.assertEqual(ff.applied_roll(), 0.0)
        ff, _ = make(degrade.roll(synth.squat("front"), 12.0, SIZE), "front")   # a rolled phone tilts every line
        self.assertFalse(ff.off_square); self.assertFalse(ff.staggered); self.assertTrue(ff.corrected)

    def test_side_view_is_never_staggered(self):
        ff, _ = make(degrade.stagger(synth.squat("side"), "l", 4.0, 600, SIZE), "side")
        self.assertFalse(ff.staggered); self.assertFalse(ff.off_square); self.assertIsNone(ff.standing_hip_roll)
