"""The table tests' angle series, on synthetic lying figures at known angles."""
import json, math, unittest
from reel_engine.body import table, cards
from reel_engine.body.geometry import angle_deg
from tests.body import synth_table


class SeriesTests(unittest.TestCase):
    def test_leg_raise_series_peaks_near_the_synth_angle(self):
        data = synth_table.leg_raise(62, side="left")
        s = table.smooth(table.series(data, cards.get_card("slr"), "slr", "left"), 15)
        self.assertAlmostEqual(max(v for v in s if not math.isnan(v)), 62, delta=2)
        ex = table.excursions(s)
        self.assertEqual(len(ex), 3)
        for e in ex: self.assertAlmostEqual(e["value"], 62, delta=2); self.assertLess(e["start"], e["peak"]); self.assertLess(e["peak"], e["end"])

    def test_moving_side_is_the_leg_that_lifts(self):
        self.assertEqual(table.moving_side(synth_table.leg_raise(50, side="right"), cards.get_card("slr"), "slr"), "right")
        self.assertEqual(table.moving_side(synth_table.side_leg_lift(40, side="left"), cards.get_card("hip-abduction"), "hip_abduction"), "left")
        still = synth_table.leg_raise(0)
        self.assertIsNone(table.moving_side(still, cards.get_card("slr"), "slr"))

    def test_moving_side_of_a_leg_raise_with_no_shoulder_seen(self):
        for side in ("left", "right"):
            data = synth_table.dim(synth_table.leg_raise(60, side=side), ["lShoulder", "rShoulder"], 1.0)
            self.assertEqual(table.moving_side(data, cards.get_card("slr"), "slr"), side)

    def test_moving_side_is_the_tested_arm_while_the_other_hand_moves(self):
        card = cards.get_card("shoulder-rotation")
        for side in ("left", "right"):
            for ir, er in ((70, 85), (50, None), (None, 50)):
                data = synth_table.forearm_drop(ir, er, side=side, other_hand_moves=True)
                self.assertEqual(table.moving_side(data, card, "shoulder_ir"), side, (side, ir, er))

    def test_a_still_wrist_just_below_its_elbow_is_not_a_movement(self):
        card = cards.get_card("shoulder-rotation")
        for side, other in (("left", "r"), ("right", "l")):
            for peak, expected in ((70, side), (0, None)):
                data = synth_table.forearm_drop(peak, None, side=side)
                for i, fr in enumerate(data["frames"]):         # crosses straight down, where the angle wraps
                    x, y = fr[other + "Elbow"][:2]
                    fr[other + "Wrist"] = (x + (0.002 if i % 2 else -0.002), y + 0.02, 1.0, 0.0)
                self.assertEqual(table.moving_side(data, card, "shoulder_ir"), expected, (side, peak))

    def test_an_arm_that_does_not_start_upright_is_not_the_tested_one(self):
        data = synth_table.forearm_drop(None, None, other_hand_moves=True)
        self.assertIsNone(table.moving_side(data, cards.get_card("shoulder-rotation"), "shoulder_ir"))

    def test_side_leg_lift_angle(self):
        s = table.smooth(table.series(synth_table.side_leg_lift(45, side="right"), cards.get_card("hip-abduction"), "hip_abduction", "right"), 15)
        self.assertAlmostEqual(max(v for v in s if not math.isnan(v)), 45, delta=2)

    def test_forearm_drop_splits_into_ir_and_er(self):
        data = synth_table.forearm_drop(70, 85, side="left")
        card = cards.get_card("shoulder-rotation")
        ir = table.smooth(table.series(data, card, "shoulder_ir", "left"), 15); er = table.smooth(table.series(data, card, "shoulder_er", "left"), 15)
        self.assertAlmostEqual(max(v for v in ir if not math.isnan(v)), 70, delta=2); self.assertAlmostEqual(max(v for v in er if not math.isnan(v)), 85, delta=2)
        self.assertEqual(len(table.excursions(ir)), 3); self.assertEqual(len(table.excursions(er)), 3)

    def test_missing_landmarks_read_nan(self):
        data = synth_table.dim(synth_table.leg_raise(60), ["lAnkle"], 1.0)
        s = table.series(data, cards.get_card("slr"), "slr", "left")
        self.assertTrue(all(math.isnan(v) for v in s))

    def test_hip_abduction_is_not_biased_by_shoulders_wider_than_hips(self):
        for side, c in (("left", "l"), ("right", "r")):
            data = synth_table.side_leg_lift(45, side=side)
            first = data["frames"][0]
            self.assertGreater(abs(first["lShoulder"][1] - first["rShoulder"][1]), 1.5 * abs(first["lHip"][1] - first["rHip"][1]))
            s = table.series(data, cards.get_card("hip-abduction"), "hip_abduction", side)
            self.assertAlmostEqual(s[0], 0, delta=0.5)              # the leg lies along the trunk line
            self.assertAlmostEqual(max(s), 45, delta=0.5)

    def test_hip_abduction_follows_a_tipped_trunk(self):
        s = table.series(synth_table.side_leg_lift(40, roll_deg=25), cards.get_card("hip-abduction"), "hip_abduction", "left")
        self.assertAlmostEqual(max(s), 40, delta=0.5)

    def test_a_hidden_resting_ankle_reads_against_the_floor(self):
        for side, resting in (("left", "rAnkle"), ("right", "lAnkle")):     # the feet point opposite ways in the two clips
            data = synth_table.dim(synth_table.leg_raise(62, side=side), [resting], 1.0)
            s = table.series(data, cards.get_card("slr"), "slr", side)
            self.assertAlmostEqual(min(s), 0, delta=0.5)
            self.assertAlmostEqual(max(s), 62, delta=0.5)

    def test_the_angle_does_not_depend_on_the_frame_shape(self):
        card = cards.get_card("slr")
        for size in ((1920, 1080), (1080, 1920)):
            data = synth_table.leg_raise(62, size=size)
            self.assertAlmostEqual(max(table.series(data, card, "slr", "left")), 62, delta=0.5)
            del data["width"], data["height"]                               # the phone sends the size beside the landmarks
            self.assertAlmostEqual(max(table.series(data, card, "slr", "left", size=size)), 62, delta=0.5)
            with self.assertRaises(ValueError):
                table.series(data, card, "slr", "left")

    def test_a_frame_with_no_body_reads_nan(self):
        data = synth_table.forearm_drop(70, None)
        data["frames"][3] = None
        s = table.series(data, cards.get_card("shoulder-rotation"), "shoulder_ir", "left")
        self.assertEqual([i for i, v in enumerate(s) if math.isnan(v)], [3])

    def test_a_read_the_card_does_not_have_is_an_error(self):
        with self.assertRaises(ValueError):
            table.series(synth_table.leg_raise(60), cards.get_card("slr"), "shoulder_ir", "left")


class SynthTests(unittest.TestCase):
    """The options the flags are read from, measured in pixels on the synth itself."""

    def points(self, data, i, *names):
        return [(data["frames"][i][n][0] * data["width"], data["frames"][i][n][1] * data["height"]) for n in names]

    def test_knee_bend_bends_the_lifted_knee_at_the_peak(self):
        data = synth_table.leg_raise(60, side="right", knee_bend_deg=20)
        s = table.series(data, cards.get_card("slr"), "slr", "right")
        peak = s.index(max(s))
        self.assertAlmostEqual(s[peak], 60, delta=0.5)
        self.assertAlmostEqual(angle_deg(*self.points(data, peak, "rHip", "rKnee", "rAnkle")), 160, delta=0.5)
        self.assertAlmostEqual(angle_deg(*self.points(data, 0, "rHip", "rKnee", "rAnkle")), 180, delta=0.5)
        self.assertAlmostEqual(angle_deg(*self.points(data, peak, "lHip", "lKnee", "lAnkle")), 180, delta=0.5)

    def test_shoulder_lift_raises_the_tested_shoulder_at_the_peak(self):
        data = synth_table.forearm_drop(60, None, shoulder_lift=0.2)
        s = table.series(data, cards.get_card("shoulder-rotation"), "shoulder_ir", "left")
        peak = s.index(max(s))
        self.assertAlmostEqual(s[peak], 60, delta=0.5)                      # the elbow stays down, so the read does too
        rise = {n: self.points(data, 0, n)[0][1] - self.points(data, peak, n)[0][1] for n in ("lShoulder", "rShoulder")}
        elbow, wrist = self.points(data, 0, "lElbow", "lWrist")
        upper_arm = math.dist(elbow, wrist) * synth_table.UPPER / synth_table.FORE
        self.assertAlmostEqual(rise["lShoulder"], 0.2 * upper_arm, delta=0.5)
        self.assertEqual(rise["rShoulder"], 0)

    def test_forearm_drop_on_the_right_mirrors_the_left(self):
        card = cards.get_card("shoulder-rotation")
        left, right = (synth_table.forearm_drop(70, 85, side=side) for side in ("left", "right"))
        self.assertLess(left["frames"][0]["lHip"][0], left["frames"][0]["lShoulder"][0])
        self.assertGreater(right["frames"][0]["rHip"][0], right["frames"][0]["rShoulder"][0])
        for read_id, peak in (("shoulder_ir", 70), ("shoulder_er", 85)):
            s = table.series(right, card, read_id, "right")
            self.assertAlmostEqual(max(s), peak, delta=0.5)
            self.assertEqual(len(table.excursions(table.smooth(s, 15))), 3)


class SmoothTests(unittest.TestCase):
    def test_centred_mean_keeps_gaps(self):
        s = table.smooth([0, 3, 6, math.nan, 9], 15)
        self.assertEqual(s[:3], [1.5, 3, 4.5])
        self.assertTrue(math.isnan(s[3]))
        self.assertEqual(s[4], 9)


class ExcursionTests(unittest.TestCase):
    def test_a_small_rise_is_not_an_excursion(self):
        self.assertEqual(table.excursions([5.0] * 8 + [14.0] * 5 + [5.0] * 5), [])

    def test_a_slow_return_is_one_excursion(self):
        up, down = [6.0 * i for i in range(11)], [60.0 - 3 * i for i in range(21)]
        ex = table.excursions([0.0] * 8 + up + down + [0.0] * 8)
        self.assertEqual([(e["start"], e["peak"], e["value"]) for e in ex], [(8, 18, 60.0)])

    def test_reps_that_rest_above_the_baseline_still_count(self):
        rep = [15.0, 30.0, 60.0, 30.0, 15.0]
        self.assertEqual(len(table.excursions([0.0] * 8 + rep * 3)), 3)

    def test_a_rise_that_never_comes_back_is_not_counted(self):
        self.assertEqual(table.excursions([0.0] * 8 + [30.0, 60.0, 60.0]), [])

    def test_gaps_and_no_values(self):
        self.assertEqual(table.excursions([math.nan] * 5), [])
        ex = table.excursions([math.nan] * 5 + [0.0] * 8 + [30.0, math.nan, 60.0, math.nan, 0.0])
        self.assertEqual(ex, [{"start": 12, "peak": 15, "end": 17, "value": 60.0}])


class ReviewTableTests(unittest.TestCase):
    def rv(self, data, card_id, stem="side"):
        return table.review_table(data, (1920, 1080), cards.get_card(card_id), stem)

    def test_band_edges_follow_the_workbook(self):
        slr = cards.get_card("slr").READS[0]
        self.assertEqual(table.band_of(slr, 44.9), ("tertiary", "tertiary")); self.assertEqual(table.band_of(slr, 45.0), ("secondary", "secondary"))
        self.assertEqual(table.band_of(slr, 69.9)[0], "secondary"); self.assertEqual(table.band_of(slr, 70.0), ("gate", "secondary exit"))
        self.assertEqual(table.band_of(slr, 89.9)[0], "gate"); self.assertEqual(table.band_of(slr, 90.0), ("goal", None))
        hip = cards.get_card("hip-abduction").READS[0]
        self.assertEqual(table.band_of(hip, 44.9)[0], "secondary"); self.assertEqual(table.band_of(hip, 45.0)[0], "goal")
        ir, er = cards.get_card("shoulder-rotation").READS
        self.assertEqual(table.band_of(ir, 49.9)[0], "tertiary"); self.assertEqual(table.band_of(ir, 50.0)[0], "secondary"); self.assertEqual(table.band_of(ir, 70.0)[0], "gate"); self.assertEqual(table.band_of(ir, 90)[0], "goal")
        self.assertEqual(table.band_of(er, 89.9)[0], "gate_not_met"); self.assertEqual(table.band_of(er, 90.0)[0], "goal")

    def test_slr_review_doc(self):
        doc = self.rv(synth_table.leg_raise(62, side="left"), "slr")
        self.assertEqual((doc["schema"], doc["kind"], doc["exercise"], doc["side"], doc["video"]), (1, "table", "slr", "left", "side"))
        r = doc["reads"][0]
        self.assertEqual((r["id"], r["unit"], r["about"], r["goal"], r["band"], r["layer"]), ("slr", "deg", True, 90, "secondary", "secondary"))
        self.assertAlmostEqual(r["value"], 62, delta=2); self.assertEqual(len(r["excursions"]), 3); self.assertIsInstance(r["peak_frame"], int)
        self.assertEqual(doc["flags"], []); self.assertEqual(doc["coach_notes"], []); self.assertEqual(doc["warnings"], []); self.assertGreaterEqual(doc["coverage"], 0.99)
        self.assertEqual(doc["thresholds"]["slr"], [list(b) for b in cards.get_card("slr").READS[0]["bands"]])

    def test_knee_bend_flag(self):
        doc = self.rv(synth_table.leg_raise(60, knee_bend_deg=20), "slr")
        self.assertEqual([f["id"] for f in doc["flags"]], ["knee_bend"]); self.assertIn("knee bent", doc["flags"][0]["note"])

    def test_hip_roll_flag_and_shoulder_lift_flag(self):
        self.assertEqual([f["id"] for f in self.rv(synth_table.side_leg_lift(40, roll_deg=25), "hip-abduction", "front")["flags"]], ["hip_roll"])
        self.assertEqual([f["id"] for f in self.rv(synth_table.forearm_drop(60, 80, shoulder_lift=0.2), "shoulder-rotation")["flags"]], ["shoulder_lift"])

    def test_shoulder_reads_and_the_cheat_note(self):
        doc = self.rv(synth_table.forearm_drop(75, 50), "shoulder-rotation")
        ir, er = doc["reads"]
        self.assertAlmostEqual(ir["value"], 75, delta=2); self.assertEqual(ir["band"], "gate")
        self.assertAlmostEqual(er["value"], 50, delta=2); self.assertEqual(er["band"], "gate_not_met")
        self.assertEqual(doc["coach_notes"], [cards.get_card("shoulder-rotation").COACH_NOTES["ir_cheat"]])

    def test_only_one_direction_performed(self):
        doc = self.rv(synth_table.forearm_drop(65, None), "shoulder-rotation")
        ir, er = doc["reads"]
        self.assertAlmostEqual(ir["value"], 65, delta=2); self.assertIsNone(er["value"]); self.assertIsNone(er["band"]); self.assertEqual(er["excursions"], [])
        self.assertIn("No Forearm toward head movement was found in the clip", doc["warnings"])

    def test_a_still_clip_has_no_read(self):
        doc = self.rv(synth_table.leg_raise(0), "slr")
        self.assertIsNone(doc["reads"][0]["value"]); self.assertIsNone(doc["side"])
        self.assertEqual(doc["warnings"], ["No Straight leg raise movement was found in the clip"])

    def test_low_coverage_drops_the_read(self):
        doc = self.rv(synth_table.dim(synth_table.leg_raise(60, side="left"), ["lAnkle"], 0.5), "slr")
        self.assertIsNone(doc["reads"][0]["value"]); self.assertLess(doc["coverage"], 0.75)
        self.assertTrue(any("left ankle was seen in under three quarters" in w for w in doc["warnings"]))

    def test_values_are_one_decimal_and_the_over_90_note_is_absent_on_one_clip(self):
        doc = self.rv(synth_table.leg_raise(95), "slr")
        self.assertEqual(doc["reads"][0]["value"], round(doc["reads"][0]["value"], 1)); self.assertEqual(doc["reads"][0]["band"], "goal")
        self.assertEqual(doc["coach_notes"], [])   # over 90 both sides is judged across two clips, by the app

    def test_every_angle_is_a_whole_degree(self):
        doc = self.rv(synth_table.forearm_drop(61.6, 47.3), "shoulder-rotation")
        self.assertEqual([r["value"] for r in doc["reads"]], [62, 47])
        for r in doc["reads"]:
            for v in [r["value"]] + r["excursions"]:
                self.assertIsInstance(v, int)
        flag, = self.rv(synth_table.leg_raise(60, knee_bend_deg=20), "slr")["flags"]
        self.assertEqual((flag["value"], flag["note"]), (20, "The knee bent about 20 degrees at the top"))

    def test_the_band_is_the_one_of_the_degrees_shown(self):
        r = self.rv(synth_table.leg_raise(69.8), "slr")["reads"][0]
        self.assertEqual((r["value"], r["band"], r["layer"]), (70, "gate", "secondary exit"))

    def test_the_doc_is_plain_json_with_the_clip_facts(self):
        data = synth_table.leg_raise(62)
        del data["width"], data["height"]                                   # the phone sends the size beside the landmarks
        doc = self.rv(data, "slr")
        self.assertEqual(json.loads(json.dumps(doc, allow_nan=False)), doc)
        self.assertEqual((doc["test"], doc["fps"], doc["size"]), ("slr", 15, [1920, 1080]))
        self.assertAlmostEqual(doc["duration"], len(data["frames"]) / 15)

    def test_excursions_are_timed_by_the_clip_frame_rate(self):
        doc = self.rv(synth_table.leg_raise(62, fps=30), "slr")
        self.assertEqual(doc["reads"][0]["excursions"], [62, 62, 62])

    def test_a_still_shoulder_clip_gets_one_warning(self):
        doc = self.rv(synth_table.forearm_drop(0, None), "shoulder-rotation")
        self.assertEqual([r["value"] for r in doc["reads"]], [None, None])
        self.assertEqual(doc["warnings"], ["No Shoulder internal and external rotation movement was found in the clip"])

    def test_shoulder_lift_is_judged_against_the_forearm(self):
        # the synth's lift is a share of the upper arm, which the kit's camera hardly sees; the flag's is of the forearm
        share = synth_table.FORE / synth_table.UPPER
        for lift, expected in ((0.09, []), (0.11, ["shoulder_lift"])):
            for ir, er in ((60, None), (None, 60)):
                doc = self.rv(synth_table.forearm_drop(ir, er, shoulder_lift=lift * share), "shoulder-rotation")
                self.assertEqual([f["id"] for f in doc["flags"]], expected, (lift, ir, er))

    def test_hip_roll_is_the_tip_of_the_midline_trunk(self):
        flag, = self.rv(synth_table.side_leg_lift(40, roll_deg=25), "hip-abduction", "front")["flags"]
        self.assertEqual((flag["value"], flag["note"]), (25, "The hips rolled back about 25 degrees at the top"))
        self.assertEqual(self.rv(synth_table.side_leg_lift(40, roll_deg=13), "hip-abduction", "front")["flags"], [])
        # the shoulders turning about their own midpoint tips a one-side line, but not the trunk
        data = synth_table.side_leg_lift(40)
        for fr in data["frames"][15:]:
            (lx, ly, *_), (rx, ry, *_) = fr["lShoulder"], fr["rShoulder"]
            fr["lShoulder"], fr["rShoulder"] = (rx, ry, 1.0, 0.0), (lx, ly, 1.0, 0.0)
        self.assertEqual(self.rv(data, "hip-abduction", "front")["flags"], [])

    def test_coverage_counts_the_trunk_for_hip_abduction(self):
        for name, words in (("lShoulder", "left shoulder"), ("rShoulder", "right shoulder"),
                            ("lHip", "left hip"), ("rHip", "right hip")):   # the left leg is the one that lifts
            doc = self.rv(synth_table.dim(synth_table.side_leg_lift(40), [name], 0.5), "hip-abduction", "front")
            self.assertAlmostEqual(doc["coverage"], 0.5, delta=0.01)
            self.assertIsNone(doc["reads"][0]["value"])
            self.assertEqual(doc["reads"][0]["excursions"], [])
            self.assertEqual(doc["warnings"], [f"{words} was seen in under three quarters of the clip; film the whole body from the front"])

    def test_low_coverage_drops_both_shoulder_reads_with_one_warning(self):
        doc = self.rv(synth_table.dim(synth_table.forearm_drop(70, 85), ["lWrist"], 0.3), "shoulder-rotation")
        self.assertEqual([(r["value"], r["band"], r["peak_frame"]) for r in doc["reads"]], [(None, None, None)] * 2)
        self.assertEqual(doc["warnings"], ["left wrist was seen in under three quarters of the clip; film the whole body from the side"])

    def test_a_hidden_resting_ankle_costs_no_coverage_unless_the_floor_line_is_lost_too(self):
        data = synth_table.dim(synth_table.leg_raise(60), ["rAnkle"], 1.0)
        doc = self.rv(data, "slr")
        self.assertEqual((doc["coverage"], doc["reads"][0]["value"], doc["warnings"]), (1.0, 60, []))
        doc = self.rv(synth_table.dim(data, ["lShoulder", "rShoulder"], 1.0), "slr")
        self.assertIsNone(doc["reads"][0]["value"])
        self.assertEqual(doc["warnings"], ["right ankle was seen in under three quarters of the clip; film the whole body from the side"])

    def test_a_limb_hidden_all_clip_is_named_before_the_no_movement_warning(self):
        still = "No Straight leg raise movement was found in the clip"
        unseen = "left ankle was seen in under three quarters of the clip; film the whole body from the side"
        for names in (["lAnkle"], ["lKnee", "lAnkle", "lHeel", "lFoot"]):
            data = synth_table.dim(synth_table.leg_raise(60, side="left"), names, 1.0)
            doc = self.rv(data, "slr")
            self.assertEqual((doc["side"], doc["reads"][0]["value"], doc["coverage"]), (None, None, 0.0))
            self.assertEqual(doc["warnings"], [unseen, still])
        data = synth_table.dim(synth_table.forearm_drop(70, 85), ["lElbow", "lWrist"], 1.0)
        self.assertEqual([w.split(" was ")[0] for w in self.rv(data, "shoulder-rotation")["warnings"]],
                         ["left elbow", "left wrist", "No Shoulder internal and external rotation movement"])

    def test_a_shoulder_clip_needs_one_hip_and_one_shoulder_in_view(self):
        still = "No Shoulder internal and external rotation movement was found in the clip"
        for joint in ("Hip", "Shoulder"):
            unseen = f"neither {joint.lower()} was seen in three quarters of the clip; film the whole body from the side"
            pair = ["l" + joint, "r" + joint]
            doc = self.rv(synth_table.dim(synth_table.forearm_drop(70, 85), pair, 1.0), "shoulder-rotation")
            self.assertEqual((doc["side"], doc["coverage"], doc["warnings"]), (None, 0.0, [unseen, still]))
            # seen for part of the clip: which way the feet point rests on too little to trust either read
            doc = self.rv(synth_table.dim(synth_table.forearm_drop(70, 85), pair, 0.5), "shoulder-rotation")
            self.assertEqual(([r["value"] for r in doc["reads"]], doc["warnings"]), ([None, None], [unseen]))
            self.assertAlmostEqual(doc["coverage"], 0.5, delta=0.01)
            for one in pair:
                doc = self.rv(synth_table.dim(synth_table.forearm_drop(70, 85), [one], 1.0), "shoulder-rotation")
                self.assertEqual(([r["value"] for r in doc["reads"]], doc["coverage"], doc["warnings"]), ([70, 85], 1.0, []))

    def test_hip_abduction_needs_both_legs_seen_to_know_which_one_lifted(self):
        # the tipping trunk moves the still leg's angle, so with the lifting leg hidden the still one looks like the test
        for side, hidden, words in (("left", "lAnkle", "left ankle"), ("right", "rAnkle", "right ankle")):
            lift = synth_table.side_leg_lift(40, side=side, roll_deg=15)
            doc = self.rv(synth_table.dim(lift, [hidden], 1.0), "hip-abduction", "front")
            self.assertEqual((doc["side"], doc["reads"][0]["value"], doc["coverage"], doc["flags"]), (None, None, 0.0, []))
            self.assertEqual(doc["warnings"], [f"{words} was seen in under three quarters of the clip; film the whole body from the front"])
            doc = self.rv(lift, "hip-abduction", "front")
            self.assertEqual((doc["side"], doc["reads"][0]["value"], doc["coverage"], doc["warnings"]), (side, 40, 1.0, []))

    def test_a_leg_that_rests_below_the_trunk_line_still_gets_its_read(self):
        for side in ("left", "right"):
            for rest, peak in ((15, 20), (10, 15), (15, 24), (0, 20)):
                data = synth_table.side_leg_lift(peak, side=side, rest_deg=rest)
                s = table.series(data, cards.get_card("hip-abduction"), "hip_abduction", side)
                self.assertAlmostEqual(s[0], -rest, delta=0.5)              # below the line is negative
                doc = self.rv(data, "hip-abduction", "front")
                r = doc["reads"][0]
                self.assertEqual((doc["side"], r["value"], r["band"], r["excursions"], doc["warnings"]),
                                 (side, peak, "secondary", [peak] * 3, []), (side, rest, peak))

    def test_a_leg_that_never_passes_the_trunk_line_reads_zero(self):
        r = self.rv(synth_table.side_leg_lift(-3, rest_deg=20), "hip-abduction", "front")["reads"][0]
        self.assertEqual((r["value"], r["band"], r["excursions"]), (0, "secondary", [0, 0, 0]))

    def test_a_leg_that_moved_without_a_whole_rep_says_so(self):
        for lift, card in ((synth_table.leg_raise, "slr"), (synth_table.side_leg_lift, "hip-abduction")):
            for clip in (synth_table.cut(lift(62, reps=1), stop_at_top=True), synth_table.cut(lift(62), start_up=True)):
                doc = self.rv(clip, card)
                self.assertEqual((doc["side"], doc["reads"][0]["value"], doc["reads"][0]["excursions"]), ("left", None, []))
                self.assertEqual(doc["warnings"], ["The leg did not start and finish at rest; film the whole rep"])

    def test_an_unfinished_shoulder_direction_is_told_from_one_never_performed(self):
        unfinished = "The arm did not start and finish at rest; film the whole rep"
        no_feet, no_head = (f"No Forearm toward {way} movement was found in the clip" for way in ("feet", "head"))
        two_reps = round(2 * 6 * 15)                                        # a rep is 6 s: leaves one of the three
        def last_rep_only(data):
            return synth_table.cut({**data, "frames": data["frames"][:15] + data["frames"][15 + two_reps:]}, stop_at_top=True)
        for clip, values, warnings in (
                (last_rep_only(synth_table.forearm_drop(60, None)), [None, None], [unfinished, no_head]),
                (last_rep_only(synth_table.forearm_drop(None, 60)), [None, None], [no_feet, unfinished])):
            doc = self.rv(clip, "shoulder-rotation")
            self.assertEqual(([r["value"] for r in doc["reads"]], doc["warnings"]), (values, warnings))

    def shoulder(self, degs, **kw):
        """A shoulder review of a forearm at these angles: (side, values, excursions, warnings)."""
        doc = self.rv(synth_table.forearm_path(degs, **kw), "shoulder-rotation")
        return doc["side"], [r["value"] for r in doc["reads"]], [r["excursions"] for r in doc["reads"]], doc["warnings"]

    def test_a_reset_past_the_floor_between_the_directions_is_not_a_rep(self):
        ir, er = synth_table.drops(50, 48, 50), synth_table.drops(-80, -78, -80)
        round_under = [(173, 2), (173, 3), (195, 1), (360, 2)]              # down past straight down and up the other side
        resets = {"back the same way": [(173, 2), (173, 3), (0, 2)], "by the head": [(-165, 2), (-165, 3), (0, 2)],
                  "round under": round_under, "round under to the floor": [(173, 2), (195, 4), (270, 2), (360, 1)],
                  "just past the floor": [(120, 2), (120, 3), (0, 2)]}
        for side in ("left", "right"):
            for name, reset in resets.items():
                turned = reset[-1][0]
                degs = synth_table.path((0, 1), *ir, *reset, *[(turned + d, s) for d, s in er])
                self.assertEqual(self.shoulder(degs, side=side), (side, [50, 80], [[50, 48, 50], [80, 78, 80]], []), name)

    def test_a_hand_that_hangs_straight_down_in_a_reset_is_not_a_rep(self):
        # the sign flips from frame to frame there, and smoothing across it would make up angles in between
        hang = [175, -175, -176, 174, 178, -174, -178, 176] * 6
        ir, er = synth_table.drops(50, 50, 50), synth_table.drops(-80, -80, -80)
        degs = (synth_table.path((0, 1), *ir, (170, 2)) + hang + synth_table.path((170, 0), (0, 2), *er))
        self.assertEqual(self.shoulder(degs), ("left", [50, 80], [[50] * 3, [80] * 3], []))

    def test_after_a_reset_nothing_counts_until_the_forearm_is_straight_up_again(self):
        wander = [(173, 2), (173, 2), (30, 2), (60, 1), (30, 1), (60, 1), (0, 2)]
        degs = synth_table.path((0, 1), *synth_table.drops(50, 50), *wander, *synth_table.drops(-80, -80))
        self.assertEqual(self.shoulder(degs), ("left", [50, 80], [[50] * 2, [80] * 2], []))

    def test_no_shoulder_read_is_ever_past_what_a_shoulder_can_do(self):
        past = "The forearm went past the floor on Forearm toward feet, so there is no number; keep the elbow in place and film that way again"
        for peak in (115, 130, 150, 173):
            side, values, excursions, warnings = self.shoulder(synth_table.path((0, 1), *synth_table.drops(peak, peak, peak)))
            self.assertEqual((side, values, excursions), ("left", [None, None], [[], []]), peak)
            self.assertEqual(warnings, [past, "No Forearm toward head movement was found in the clip"], peak)
        # a full range, read a little over the floor by a tilted phone, is still a read
        self.assertEqual(self.shoulder(synth_table.path((0, 1), *synth_table.drops(98, 98, 98, -95, -95)))[1], [98, 95])

    def test_one_rep_far_past_the_others_is_not_scored(self):
        # an arm laid on the floor between the directions reads about 90, which a shoulder can do
        for side in ("left", "right"):
            degs = synth_table.path((0, 1), *synth_table.drops(50, 52, 50), (90, 2), (90, 4), (0, 2), *synth_table.drops(-80, -80))
            self.assertEqual(self.shoulder(degs, side=side), (side, [None, 80], [[], [80, 80]], [
                "One Forearm toward feet rep went much further than the others, so there is no number; film that way again"]))
        self.assertEqual(self.shoulder(synth_table.path((0, 1), *synth_table.drops(45, 60, 75)))[1], [75, None])
        self.assertEqual(self.shoulder(synth_table.path((0, 1), *synth_table.drops(60)))[1], [60, None])

    def test_a_forearm_that_starts_dropped_reads_from_when_it_is_straight_up(self):
        for side in ("left", "right"):
            for start in (30, -30, 50, 70, -70):
                doc = self.rv(synth_table.forearm_drop(70, 80, side=side, start_deg=start), "shoulder-rotation")
                self.assertEqual((doc["side"], [(r["value"], r["excursions"]) for r in doc["reads"]], doc["warnings"]),
                                 (side, [(70, [70] * 3), (80, [80] * 3)], []), (side, start))
            # it only passes through straight up on its way from the head to the first drop toward the feet
            degs = synth_table.path((-60, 1), (55, 2), (55, 1), (0, 2), *synth_table.drops(55, 55, -80, -80))
            self.assertEqual(self.shoulder(degs, side=side), (side, [55, 80], [[55] * 3, [80] * 2], []))
            # and it starts from the floor by the body, past where a shoulder turns
            degs = synth_table.path((170, 2), (0, 2), *synth_table.drops(55, 55, -80, -80))
            self.assertEqual(self.shoulder(degs, side=side), (side, [55, 80], [[55] * 2, [80] * 2], []))

    def test_a_forearm_that_is_never_straight_up_gets_no_read(self):
        ask = "Start with the forearm pointing straight up, then film the whole test."
        for side in ("left", "right"):
            for low, high in ((30, 80), (20, 70), (-30, -80)):
                degs = synth_table.path((low, 1), *[(d, 2) for d in (high, low) * 3])
                self.assertEqual(self.shoulder(degs, side=side), (None, [None, None], [[], []], [ask]), (side, low))
        # the arm away from the camera is often hidden, which does not make the dropped one still
        data = synth_table.forearm_path(synth_table.path((30, 1), *[(d, 2) for d in (80, 30) * 3]))
        doc = self.rv(synth_table.dim(data, ["rWrist"], 1.0), "shoulder-rotation")
        self.assertEqual(doc["warnings"][1:], [ask])
        self.assertIn("right wrist", doc["warnings"][0])

    LOST = "The elbow moved, or the camera lost it, on Forearm toward {}, so there is no number; film that way again or use your own read"
    NO_REP = "No slow Forearm toward {} rep was found in the clip"

    def sliding(self, degs, most, by=80):
        """The elbow's slide for forearm_path: none when straight up, `most` once the forearm is `by` degrees over."""
        return [most * min(1.0, abs(d) / by) for d in degs]

    def test_reps_that_agree_are_not_scored_when_the_elbow_was_lost(self):
        # near the floor the tracked elbow slides down the forearm, and a short forearm's angle runs past the true one
        degs = synth_table.path((0, 1), *synth_table.drops(50, 50, 48, -103, -96, -106))
        for side in ("left", "right"):
            slide = [s if d < 0 else 0.3 * s for s, d in zip(self.sliding(degs, 1.1), degs)]
            self.assertEqual(self.shoulder(degs, side=side, slide=slide),
                             (side, [50, None], [[50, 50, 48], []], [self.LOST.format("head")]))
        # a tracked point wanders a little on every clip
        self.assertEqual(self.shoulder(degs[:len(degs) // 2], slide=self.sliding(degs, 0.5)[:len(degs) // 2])[1][0], 50)

    def test_a_lost_elbow_is_not_covered_by_a_smaller_rep(self):
        degs = synth_table.path((0, 1), *synth_table.drops(47, 88, 90))
        slide = [0.8 if d > 60 else 0.0 for d in degs]
        self.assertEqual(self.shoulder(degs, slide=slide)[1:],
                         ([None, None], [[], []], [self.LOST.format("feet"), "No Forearm toward head movement was found in the clip"]))

    def test_resting_past_straight_up_between_reps_is_not_the_other_direction(self):
        one = [(-82, 2), (-82, 1), (26, 2), (26, 0.5)]
        for sign, values, lists, way in ((1, [None, 82], [[], [82] * 3], "feet"), (-1, [82, None], [[82] * 3, []], "head")):
            degs = synth_table.path((sign * 12, 1), *[(sign * d, s) for d, s in [(26, 1), (38, 1), (24, 1)] + one * 3])
            self.assertEqual(self.shoulder(degs), ("left", values, lists, [self.NO_REP.format(way)]))
        # a small range that was tested is still a read
        self.assertEqual(self.shoulder(synth_table.path((0, 1), *synth_table.drops(25, 25, 25, -80, -80)))[1:3],
                         ([25, 80], [[25] * 3, [80] * 2]))

    def test_a_flick_is_not_a_slow_rep(self):
        flicks = [(-60, 0.2), (0, 0.2), (-85, 0.3), (0, 0.3), (-40, 0.1), (5, 0.3)]
        degs = synth_table.path((0, 1), *synth_table.drops(60, 60, 60), *flicks, (0, 1))
        self.assertEqual(self.shoulder(degs), ("left", [60, None], [[60] * 3, []], [self.NO_REP.format("head")]))

    def test_a_goal_reached_by_lifting_the_shoulder_is_not_scored(self):
        lifted = "The shoulder lifted off the floor on Forearm toward feet, so there is no number; keep it down and film that way again"
        for peak, value, flags, first in ((92, None, [], lifted), (80, 80, ["shoulder_lift"], None)):
            degs = synth_table.path((0, 1), *synth_table.drops(peak, peak))
            data = synth_table.forearm_path(degs, shoulder=[0.2 * d / peak for d in degs])
            doc = self.rv(data, "shoulder-rotation")
            self.assertEqual((doc["reads"][0]["value"], [f["id"] for f in doc["flags"]]), (value, flags))
            self.assertEqual(doc["warnings"][:-1], [first] if first else [])

    def test_a_shoulder_that_settles_before_the_arm_is_in_place_has_not_lifted(self):
        # the forearm is near straight up from the first frame, while the client is still getting into position
        degs = synth_table.path((12, 2), (0, 1), *synth_table.drops(-80, -80))
        doc = self.rv(synth_table.forearm_path(degs, shoulder=[-0.2 if i < 20 else 0.0 for i in range(len(degs))]), "shoulder-rotation")
        self.assertEqual((doc["reads"][1]["value"], doc["flags"]), (80, []))

    def test_the_other_hand_passing_straight_up_is_not_the_test(self):
        # it moves from the ribs to the tested shoulder once, further than the tested arm ever drops
        degs = synth_table.path((40, 1), (0, 2), *synth_table.drops(50, 50, 50, -75, -75))
        other = synth_table.path((60, 20), (-95, 2))
        other += [other[-1]] * (len(degs) - len(other))
        for side in ("left", "right"):
            self.assertEqual(self.shoulder(degs, side=side, other=other), (side, [50, 75], [[50] * 3, [75] * 2], []))

    def test_shoulder_lift_is_judged_from_where_the_test_starts(self):
        # the shoulder is still settling while the arm comes up, before the test
        data = synth_table.forearm_path(synth_table.path((60, 2), (0, 2), *synth_table.drops(60, 60)))
        for fr in data["frames"][:30]:
            x, y, *seen = fr["lShoulder"]
            fr["lShoulder"] = (x, y + 0.1, *seen)
        doc = self.rv(data, "shoulder-rotation")
        self.assertEqual((doc["reads"][0]["value"], doc["flags"]), (60, []))

    def test_a_forearm_that_starts_upright_or_close_to_it_reads_both_ways(self):
        for start, ir, er in ((0, 70, 60), (14, 70, 60), (-14, 70, 60), (14, 70, 20), (-14, 20, 60)):
            doc = self.rv(synth_table.forearm_drop(ir, er, start_deg=start), "shoulder-rotation")
            self.assertEqual(([r["value"] for r in doc["reads"]], [r["excursions"] for r in doc["reads"]], doc["warnings"]),
                             ([ir, er], [[ir] * 3, [er] * 3], []), (start, ir, er))

    def test_a_forearm_resting_off_upright_is_not_an_unfinished_rep(self):
        data = synth_table.forearm_drop(70, None)
        for fr in data["frames"]:                                           # turn the whole forearm 12 degrees toward the head
            (ex, ey), (wx, wy) = ((fr[n][0] * 1920, fr[n][1] * 1080) for n in ("lElbow", "lWrist"))
            a = math.radians(12)
            x, y = wx - ex, wy - ey
            fr["lWrist"] = ((ex + x * math.cos(a) - y * math.sin(a)) / 1920, (ey + x * math.sin(a) + y * math.cos(a)) / 1080, 1.0, 0.0)
        doc = self.rv(data, "shoulder-rotation")
        self.assertEqual([r["value"] for r in doc["reads"]], [58, None])
        self.assertEqual(doc["warnings"], ["No Forearm toward head movement was found in the clip"])

    def test_a_clip_with_no_frames_has_no_read(self):
        doc = self.rv({"fps": 15, "start": 0, "frames": []}, "slr")
        self.assertEqual((doc["side"], doc["coverage"], doc["reads"][0]["value"]), (None, 0.0, None))


if __name__ == "__main__":
    unittest.main()
