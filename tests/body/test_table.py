"""The table tests' angle series, on synthetic lying figures at known angles."""
import math, unittest
from reel_engine.body import table, cards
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


if __name__ == "__main__":
    unittest.main()
