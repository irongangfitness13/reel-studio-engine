import unittest
from reel_engine import reps
from reel_engine.body import fit, footage, frame
from tests.body import synth, degrade
from tests.body.test_frame import feet_cut_with_a_few_toes

SIZE = (1080, 1920)

def run(d, view="front"):
    r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
    ff = frame.FootFrame(d, SIZE, view, w, f["px_per_m"], f["scale_from"])
    return footage.check(d, SIZE, w, r, view, f, ff)

class FootageCheckTests(unittest.TestCase):
    def test_clean_clip_has_no_warnings(self):
        c = run(synth.squat("front"))
        self.assertEqual(c["warnings"], []); self.assertTrue(c["standing_still"]); self.assertEqual(c["scale_from"], "feet")
        self.assertEqual(c["roll_deg"], 0); self.assertGreater(c["body_frac"], 0.5)

    def test_tilt_warnings(self):
        w = run(degrade.roll(synth.squat("front"), 5.0, SIZE))["warnings"]
        self.assertEqual(len(w), 1); self.assertIn("Phone tilted about 5 degrees; angles are corrected from the feet.", w)
        w = run(degrade.roll(synth.squat("front"), 12.0, SIZE))["warnings"]
        self.assertTrue(any(x.startswith("Phone tilted about 12 degrees. Angles are corrected from the feet, but level the phone next time.") for x in w))
        self.assertEqual(run(degrade.roll(synth.squat("front"), 2.0, SIZE))["warnings"], [])

    def test_staggered_stance_warns_and_is_not_corrected(self):
        c = run(degrade.stagger(synth.squat("front"), "l", 4.0, 600, SIZE))
        self.assertTrue(c["staggered"])
        self.assertIn(footage.STAGGERED, c["warnings"])
        self.assertFalse(any(w.startswith("Phone tilted") for w in c["warnings"]), c["warnings"])
        self.assertGreater(abs(c["roll_deg"]), 3)                        # the toe line as read, still reported
        self.assertFalse(run(synth.squat("front"))["staggered"])

    def test_off_square_camera_warns_the_phone_not_the_feet(self):
        c = run(degrade.off_square(synth.squat("front"), 12.0, SIZE))
        self.assertTrue(c["off_square"]); self.assertFalse(c["staggered"])
        self.assertIn(footage.OFF_SQUARE, c["warnings"])
        self.assertNotIn(footage.STAGGERED, c["warnings"])
        self.assertFalse(any(w.startswith("Phone tilted") for w in c["warnings"]), c["warnings"])
        self.assertGreater(abs(c["roll_deg"]), 8)                        # the toe line as read, still reported
        self.assertFalse(run(synth.squat("front"))["off_square"])
        self.assertFalse(run(degrade.stagger(synth.squat("front"), "l", 4.0, 600, SIZE))["off_square"])

    def test_side_view_has_no_tilt_warning(self):           # the side foot line is perspective, not level (2026-12-13)
        # balanced=False: the balanced synth stands its hips back of the ankles, which reads as a 6 degree lean
        c = run(degrade.roll(synth.squat("side", balanced=False), 5.0, SIZE), view="side")
        self.assertEqual(c["roll_deg"], 0)
        self.assertFalse(any("Phone tilted" in w for w in c["warnings"]), c["warnings"])
        self.assertTrue(any(w.startswith("The phone may be tilted") for w in c["warnings"]), c["warnings"])

    def test_side_tilt_warns_from_the_standing_lean(self):
        # balanced=False: hips over the ankles like a real client; the balanced synth reads a 6 degree lean on its own
        c = run(degrade.roll(synth.squat("side", balanced=False), 5.0, SIZE), view="side")
        self.assertEqual(c["roll_deg"], 0)
        self.assertEqual(abs(c["lean_deg"]), 5)
        self.assertIn(footage.SIDE_TILTED.format(n=5), c["warnings"])
        self.assertFalse(any(w.startswith("Phone tilted") for w in c["warnings"]), c["warnings"])
        clean = run(synth.squat("side", balanced=False), view="side")
        self.assertFalse(any("tilted" in w for w in clean["warnings"]), clean["warnings"]); self.assertEqual(clean["lean_deg"], 0)
        self.assertIsNone(run(synth.squat("front"))["lean_deg"])

    def test_side_lean_with_no_reps(self):
        d = synth.squat("side", reps=0); w = fit.standing_window(d, []); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        c = footage.check(d, SIZE, w, [], "side", f, ff)
        self.assertIn("lean_deg", c)

    def test_phone_moved_warning(self):
        c = run(degrade.drift(synth.squat("front"), 0.06, 0.0))
        self.assertTrue(any(x.startswith("The phone (or the feet) moved during the set by about") for x in c["warnings"]))
        self.assertGreater(c["anchor_drift_in"], 1.0)
        c = run(degrade.zoom(synth.squat("front"), 1.0, 1.8, SIZE))
        self.assertGreater(c["scale_drift"], 0.10)
        self.assertTrue(any("moved during the set" in x for x in c["warnings"]))

    def test_moved_by_scale_quotes_whole_inches(self):
        import re
        c = run(degrade.zoom(synth.squat("front"), 1.0, 1.2, SIZE))
        w = [x for x in c["warnings"] if "moved during the set" in x]
        self.assertEqual(len(w), 1)
        self.assertGreaterEqual(int(re.search(r"about (\d+) ", w[0]).group(1)), 1)
        n = int(re.search(r"about (\d+) ", w[0]).group(1))
        self.assertEqual(w[0], f"The phone (or the feet) moved during the set by about {n} inches. "
                               "Distances are rescaled frame by frame. Angles are not levelled again.")

    def test_moved_by_one_inch_says_inch(self):
        d = synth.squat("front"); r = reps.find_reps(d); win = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=win)
        ff = frame.FootFrame(d, SIZE, "front", win, f["px_per_m"], f["scale_from"])
        ff.drift = lambda t0, t1: {"anchor_in": 1.2, "scale": 0.0, "roll_deg": 0.0}      # rounds to 1 inch
        w = [x for x in footage.check(d, SIZE, win, r, "front", f, ff)["warnings"] if "moved during the set" in x]
        self.assertEqual(w, ["The phone (or the feet) moved during the set by about 1 inch. "
                             "Distances are rescaled frame by frame. Angles are not levelled again."])
        ff.drift = lambda t0, t1: {"anchor_in": 2.4, "scale": 0.0, "roll_deg": 0.0}      # rounds to 2 inches
        w = [x for x in footage.check(d, SIZE, win, r, "front", f, ff)["warnings"] if "moved during the set" in x]
        self.assertEqual(w, ["The phone (or the feet) moved during the set by about 2 inches. "
                             "Distances are rescaled frame by frame. Angles are not levelled again."])

    def test_side_moved_copy_quotes_inches(self):
        self.assertEqual(footage.moved_text(1, "side"),
                         "The phone (or the feet) moved during the set by about 1 inch. "
                         "The hip drop and heel lift reads are dropped. The other reads are less exact. "
                         "Keep both still next time.")
        self.assertIn("2 inches", footage.moved_text(2, "side"))

    def test_side_moved_ignores_a_toe_that_sinks_at_the_bottom(self):
        d = synth.squat("side"); r = reps.find_reps(d)
        s = degrade.sink_toes(d, [x["hold"] for x in r], 6.0, 600, SIZE)   # 6 cm: the whole-set drift reads ~2 in here, so it would fire
        w = fit.standing_window(s, r); f = fit.estimate_fit(s, SIZE, window=w)
        ff = frame.FootFrame(s, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        self.assertGreater(ff.drift(*footage._set_span(s, r))["anchor_in"], footage.MOVED_IN)
        c = run(s, view="side")
        self.assertFalse(any("moved during the set" in w for w in c["warnings"]), c["warnings"])
        self.assertLess(c["anchor_drift_in"], 1.0)

    def test_side_moved_fires_on_a_drift_between_standing_moments(self):
        s = degrade.drift(synth.squat("side"), 0.0, 0.03)
        c = run(s, view="side")
        self.assertTrue(any(w.startswith("The phone (or the feet) moved during the set by about") and
                            "hip drop and heel lift reads are dropped" in w for w in c["warnings"]), c["warnings"])
        self.assertGreater(c["anchor_drift_in"], 1.0)

    def test_side_moved_fires_just_past_the_threshold(self):
        # drift moves landmarks linearly over the clip, so the last gap between reps (rep 4 to rep 5) sees less
        # than the full drift: measured footage.moved anchor_in there is 1.486 in at dy 0.016, 0.743 in at 0.008
        dy = 0.016
        c = run(degrade.drift(synth.squat("side"), 0.0, dy), view="side")
        self.assertTrue(any("hip drop and heel lift reads are dropped" in w for w in c["warnings"]), c["warnings"])
        self.assertGreater(c["anchor_drift_in"], 1.0)
        self.assertLess(c["anchor_drift_in"], 2.0)
        h = run(degrade.drift(synth.squat("side"), 0.0, dy / 2), view="side")
        self.assertFalse(any("moved during the set" in w for w in h["warnings"]), h["warnings"])
        self.assertLess(h["anchor_drift_in"], 1.0)

    def test_side_moved_falls_back_to_the_whole_set_without_standing_moments(self):
        d = synth.squat("side"); r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        # reps that touch: every gap is empty, so the detector reads the whole set, where the toes sit still
        touching = [dict(x, end=r[i + 1]["start"]) if i + 1 < len(r) else x for i, x in enumerate(r)]
        m = footage.moved(ff, d, touching)
        self.assertFalse(m["fired"])
        s = degrade.drift(d, 0.0, 0.03)
        ff2 = frame.FootFrame(s, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        self.assertTrue(footage.moved(ff2, s, touching)["fired"])

    def test_side_moved_with_no_reps_reads_the_whole_clip(self):
        d = synth.squat("side", reps=0); w = fit.standing_window(d, []); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "side", w, f["px_per_m"], f["scale_from"])
        self.assertFalse(footage.moved(ff, d, [])["fired"])

    def test_front_moved_is_unchanged(self):
        d = degrade.drift(synth.squat("front"), 0.06, 0.0); r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
        ff = frame.FootFrame(d, SIZE, "front", w, f["px_per_m"], f["scale_from"])
        m = footage.moved(ff, d, r); t0, t1 = footage._set_span(d, r); drift = ff.drift(t0, t1)
        self.assertTrue(m["fired"]); self.assertEqual(m["anchor_in"], drift["anchor_in"]); self.assertEqual(m["scale"], drift["scale"])

    def test_scale_only_drift_quotes_the_span_change(self):
        import re
        d = synth.squat("front"); r = reps.find_reps(d); win = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=win)
        ff = frame.FootFrame(d, SIZE, "front", win, f["px_per_m"], f["scale_from"])
        ff.drift = lambda t0, t1: {"anchor_in": 0.0, "scale": 0.2, "roll_deg": 0.0}     # the toes stay put, the span grows
        w = [x for x in footage.check(d, SIZE, win, r, "front", f, ff)["warnings"] if "moved during the set" in x]
        n = round(0.2 * ff.standing_span / ff.px_per_m * frame.M_TO_IN)
        self.assertGreaterEqual(n, 1); self.assertEqual(int(re.search(r"about (\d+) ", w[0]).group(1)), n)

    def test_feet_and_head_cut_warnings(self):
        w = run(degrade.crop_feet(synth.squat("front"), 0.84))["warnings"]
        self.assertTrue(any(x.startswith("The feet are cut off or hidden while standing.") for x in w))
        w = run(degrade.crop_head(synth.squat("side"), 0.43), "side")["warnings"]
        self.assertTrue(any(x.startswith("The head is cut off while standing.") for x in w))

    def test_feet_cut_with_a_few_toes_left_has_no_moved_warning(self):
        c = run(feet_cut_with_a_few_toes())
        self.assertEqual(c["scale_from"], "hips-head")
        self.assertEqual(c["scale_drift"], 0.0); self.assertEqual(c["anchor_drift_in"], 0.0)
        self.assertFalse(any("moved during the set" in x for x in c["warnings"]), c["warnings"])
        self.assertTrue(any(x.startswith("The feet are cut off or hidden while standing.") for x in c["warnings"]))

    def test_too_far_warning(self):
        c = run(degrade.shrink(synth.squat("front"), 0.5, SIZE))
        self.assertLess(c["body_frac"], 0.35)
        self.assertTrue(any(x.startswith("Filmed from too far away: the body fills") and x.endswith("small shifts will be missed.") for x in c["warnings"]))

    def test_side_view_far_leg_unseen_is_not_lost(self):
        far = ("rHip", "rKnee", "rAnkle", "rShoulder", "rHeel", "rFoot")
        d = degrade.lose(synth.squat("side"), far, 1.0, seed=3)
        self.assertEqual(footage._lost_frac(d, d["start"], d["start"] + (len(d["frames"]) - 1) / d["fps"], "side"), 0.0)
        c = run(degrade.lose(synth.squat("side"), ("rKnee", "rAnkle", "rHeel"), 1.0, seed=3), view="side")
        self.assertEqual(c["lost_frac"], 0.0)
        self.assertFalse(any(x.startswith("Tracking lost") for x in c["warnings"]))

    def test_side_view_lost_when_neither_side_chain_is_seen(self):
        d = degrade.lose(degrade.lose(synth.squat("side"), ("rKnee",), 1.0, seed=3), ("lAnkle",), 1.0, seed=4)
        self.assertEqual(footage._lost_frac(d, d["start"], d["start"] + (len(d["frames"]) - 1) / d["fps"], "side"), 1.0)

    def test_front_view_missing_one_knee_is_lost(self):
        d = degrade.lose(synth.squat("front"), ("lKnee",), 1.0, seed=3)
        self.assertEqual(footage._lost_frac(d, d["start"], d["start"] + (len(d["frames"]) - 1) / d["fps"], "front"), 1.0)
        self.assertEqual(run(d)["lost_frac"], 1.0)

    def test_tracking_lost_warning(self):
        c = run(degrade.lose(synth.squat("front"), degrade.LEGS, 0.35, seed=5))
        self.assertGreater(c["lost_frac"], 0.25)
        self.assertTrue(any(x.startswith("Tracking lost the body for") and x.endswith("the affected reads are dropped.") for x in c["warnings"]))

    def test_no_still_standing_moment_warns_and_reviews(self):
        from reel_engine.body.cards import squat as card
        d = synth.squat("front", lead_in_s=0.3, walk_in=True)
        c = run(d)
        self.assertFalse(c["standing_still"])
        self.assertTrue(any(x.startswith("No still standing moment before the first rep.") for x in c["warnings"]))
        # and the review still reads every rep: every read the card defines, on every rep and in the summary
        r = reps.find_reps(d); w = fit.standing_window(d, r); f = fit.estimate_fit(d, SIZE, window=w)
        per = card.reads_front(d, f, r, SIZE, frame=frame.FootFrame(d, SIZE, "front", w, f["px_per_m"], f["scale_from"]))
        specs = {x["id"]: x for x in card.VIEWS["front"]["reads"]}
        self.assertEqual(len(per), len(r)); self.assertGreaterEqual(len(r), 2)
        self.assertEqual(c["lost_frac"], 0.0)      # tracked throughout, so the coverage rule keeps every value
        for row in per:
            self.assertEqual(set(row), set(specs))
            for rid, read in row.items():
                for side in (read.values() if specs[rid]["per_side"] else (read,)):
                    self.assertIsNotNone(side["value"], rid)
        self.assertEqual(set(card.summarise(per)), set(specs))

    def test_body_found(self):
        d = synth.squat("front")
        self.assertTrue(footage.body_found(d))
        gone = dict(d, frames=[None] * (len(d["frames"]) * 2 // 3) + d["frames"][: len(d["frames"]) // 3])
        self.assertFalse(footage.body_found(gone))

    def test_side_off_square_warns_and_front_does_not(self):
        off = run(synth.squat("side", yaw_deg=22), view="side")
        self.assertTrue(any(w.startswith("The phone was about") and "off square" in w for w in off["warnings"]))
        self.assertIsNotNone(off["side_off_square_deg"])
        square = run(synth.squat("side"), view="side")
        self.assertFalse(any("off square" in w and "side reads" in w for w in square["warnings"]))
        self.assertIsNone(square["side_off_square_deg"])
        front = run(synth.squat("front", yaw_deg=22), view="front")
        self.assertFalse(any("side reads" in w for w in front["warnings"]))

    def test_warnings_use_no_dashes(self):
        for d in (degrade.roll(synth.squat("front"), 12.0, SIZE), degrade.shrink(synth.squat("front"), 0.5, SIZE)):
            for w in run(d)["warnings"]:
                self.assertNotIn("-", w); self.assertNotIn("—", w)
        # every warning template (the module's upper case str constants): no hyphen at all, since none of them has
        # a hyphenated word today, so any "-" would be a dash used as punctuation
        templates = {k: v for k, v in vars(footage).items() if k.isupper() and isinstance(v, str)}
        self.assertGreaterEqual(len(templates), 9)
        for name, text in templates.items():
            self.assertNotIn("-", text, name); self.assertNotIn("—", text, name)
