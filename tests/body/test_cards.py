import unittest
from reel_engine.body import SCHEMA_VERSION
from reel_engine.body.cards import CARDS, get_card

class CardTests(unittest.TestCase):
    def test_schema_version(self):
        self.assertEqual(SCHEMA_VERSION, 2)

    def test_goblet_card_views(self):
        card = get_card("goblet-squat")
        self.assertEqual(card.NAME, "Goblet squat")
        self.assertEqual(set(card.VIEWS), {"front", "side"})
        for v in card.VIEWS.values():
            self.assertIn("phone at hip height", v["film"])
            self.assertEqual(v["rep_signal"], "hip_height")
            self.assertTrue(v["reads"])
            for r in v["reads"]:
                self.assertIn(r["tag"], ("measured", "inferred", "eye"))
                self.assertTrue(r["id"] and r["label"] and "unit" in r)

    def test_goblet_read_ids(self):
        card = get_card("goblet-squat")
        front = {r["id"] for r in card.VIEWS["front"]["reads"]}
        side = {r["id"] for r in card.VIEWS["side"]["reads"]}
        self.assertEqual(front, {"knee_vs_toe_line", "pelvis_lateral_tilt", "rib_lateral_tilt", "rib_twist", "hip_twist", "lateral_shift", "stance_half", "toe_out",
                                 "pronation", "load_drift"})
        self.assertEqual(side, {"com_over_midfoot", "rib_tilt", "pelvis_tilt", "hip_drop", "hip_below_knee", "trunk_angle", "shin_angle", "trunk_minus_shin",
                                "load_over_midfoot", "heel_lift", "knee_travel", "bottom_tuck"})
        tags = {r["id"]: r["tag"] for v in card.VIEWS.values() for r in v["reads"]}
        self.assertEqual(tags["pronation"], "inferred"); self.assertEqual(tags["knee_travel"], "inferred")
        self.assertEqual(tags["bottom_tuck"], "inferred");
        self.assertEqual(tags["rib_twist"], "inferred"); self.assertEqual(tags["hip_twist"], "inferred")
        self.assertEqual(tags["rib_lateral_tilt"], "measured"); self.assertEqual(tags["pelvis_lateral_tilt"], "measured")
        self.assertEqual(tags["pelvis_tilt"], "inferred"); self.assertEqual(tags["rib_tilt"], "measured")
        self.assertEqual(tags["com_over_midfoot"], "measured"); self.assertEqual(tags["knee_vs_toe_line"], "measured")
        per_side = {r["id"] for v in card.VIEWS.values() for r in v["reads"] if r["per_side"]}
        self.assertEqual(per_side, {"knee_vs_toe_line", "pronation", "heel_lift"})

    def test_patterns_are_the_studio_lower_presets(self):
        self.assertEqual(get_card("goblet-squat").PATTERNS,
                         ["Ideal", "Knees caving", "Knees shoved out", "Weight on the toes", "Weak glute medius"])
        self.assertEqual(get_card("goblet-squat").STUDIO["uPosition"], "Goblet")

    def test_unknown_card(self):
        with self.assertRaises(KeyError):
            get_card("leg-press")
        self.assertEqual(list(CARDS), ["goblet-squat"])
