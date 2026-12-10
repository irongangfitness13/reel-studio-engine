# tests/body/test_suggest.py
import unittest
from reel_engine import reps
from reel_engine.body import fit, suggest
from reel_engine.body.cards import get_card
from tests.body import synth

SIZE = (1080, 1920)
card = get_card("goblet-squat")

def summary(view, **kw):
    d = synth.squat(view, **kw); f = fit.estimate_fit(d, SIZE); r = reps.find_reps(d)
    per_rep = (card.reads_front if view == "front" else card.reads_side)(d, f, r, SIZE)
    return card.summarise(per_rep), f

class SuggestTests(unittest.TestCase):
    def test_ideal(self):
        s, f = summary("front")
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertEqual(out["pattern"], "Ideal")
        self.assertEqual(out["ranked"][0][0], "Ideal")
        self.assertEqual(out["studio"]["uPosition"], "Goblet")
        self.assertEqual(out["studio"]["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])   # the preset's, not measured

    def test_caving(self):
        s, f = summary("front", knee_cm=-4)
        out = suggest.suggest(card, s, f)
        self.assertEqual(out["pattern"], "Knees caving")
        self.assertLess(out["studio"]["knee"], -0.5)
        self.assertEqual(out["studio"]["uLoad"], 0)

    def test_weight_on_toes_from_side(self):
        s, f = summary("side", heel_cm=2.5, trunk_deg=55)
        out = suggest.suggest(card, s, f, load_kg=20)
        self.assertEqual(out["pattern"], "Weight on the toes")
        self.assertGreater(out["studio"]["lean"], 5)
        self.assertGreater(out["studio"]["uDepthMax"], 0.5)
        self.assertEqual(out["studio"]["uLoad"], 0)      # no weight_kg in this fit

    def test_load_fraction(self):
        s, f = summary("front")
        f["weight_kg"] = 80
        self.assertAlmostEqual(suggest.suggest(card, s, f, load_kg=16)["studio"]["uLoad"], 0.2)
        self.assertEqual(suggest.suggest(card, s, f, load_kg=80)["studio"]["uLoad"], 0.6)

    def test_lean_falls_back_to_preset_without_side_view(self):
        s, f = summary("front")
        self.assertEqual(card.studio_settings("Weight on the toes", s, f, None)["lean"], -6)

    def test_ideal_keeps_its_preset_knee_and_lean_for_a_leaning_client(self):
        s, f = summary("side", trunk_deg=55)
        self.assertGreater(card.studio_settings("Weight on the toes", s, f, None)["lean"], 5)   # a fault shows the degree
        ideal = card.studio_settings("Ideal", s, f, None)
        self.assertEqual(ideal["lean"], card.STUDIO_PRESETS["Ideal"]["lean"])
        self.assertEqual(ideal["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])
        caving, _ = summary("front", knee_cm=-4)
        self.assertEqual(card.studio_settings("Ideal", caving, f, None)["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])
        self.assertLess(card.studio_settings("Knees caving", caving, f, None)["knee"], -0.5)

    def test_thresholds(self):
        self.assertEqual(card.THRESHOLDS["knee_vs_toe_line"], 1.5)
        self.assertEqual(card.THRESHOLDS["trunk_angle"], 5.0)

    def test_ideal_and_fault_settings_are_split(self):
        s, f = summary("front", knee_cm=-4)
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertEqual(out["pattern"], "Knees caving")
        self.assertEqual(out["studio_ideal"]["preset"], "Ideal")
        self.assertEqual(out["studio_ideal"]["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])
        self.assertEqual(out["studio_fault"]["preset"], "Knees caving")
        self.assertLess(out["studio_fault"]["knee"], -0.5)
        self.assertEqual(out["studio_ideal"]["uDepthMax"], out["studio_fault"]["uDepthMax"])   # the client's depth either way
        self.assertEqual(out["studio"], out["studio_fault"])
