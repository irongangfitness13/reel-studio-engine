# tests/body/test_suggest.py
import json
import types
import unittest
from pathlib import Path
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
    def test_suggestion_carries_the_pattern_evidence(self):
        s, f = summary("front")
        out = suggest.suggest(card, s, f)
        self.assertEqual(out["evidence"], card.EVIDENCE[out["pattern"]])

    def test_runner_up_within_five_hundredths_and_not_ideal(self):
        self.assertEqual(suggest.runner_up([("Pelvis drops to one side", 0.463), ("Knees shoved out", 0.462)]), "Knees shoved out")
        self.assertIsNone(suggest.runner_up([("Centre of mass drifts forward", 0.5), ("Ideal", 0.5)]))
        self.assertIsNone(suggest.runner_up([("Knees caving", 0.6), ("Pelvis drops to one side", 0.5)]))
        self.assertIsNone(suggest.runner_up([("Ideal", 0.9)]))
        self.assertEqual(suggest.runner_up([("Knees caving", 0.55), ("Knees shoved out", 0.5)]), "Knees shoved out")   # exactly 0.05 counts

    def test_suggest_carries_the_runner_up_as_also(self):
        s, f = summary("front")
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertIn("also", out); self.assertEqual(out["also"], suggest.runner_up(out["ranked"]))
        self.assertTrue(all("also" in card.CUES[p] for p in card.PATTERNS))

    def test_ideal(self):
        s, f = summary("front")
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertEqual(out["pattern"], "Ideal")
        self.assertEqual(out["ranked"][0][0], "Ideal")
        self.assertEqual(out["studio"]["uPosition"], "Goblet")
        self.assertEqual(out["studio"]["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])   # the preset's, not measured

    def test_rib_tips_scores_forward_only(self):
        # rib_tilt is one-way (FAULT_SIGN): a rib cage flared back does not score "Rib cage tips forward"
        rule = dict(card.RULES)["Rib cage tips forward"]
        self.assertEqual(card.FAULT_SIGN["rib_tilt"], +1)
        self.assertEqual(rule({"rib_tilt": {"mean": -15.0, "worst": -15.0}}), 0.0)
        self.assertGreater(rule({"rib_tilt": {"mean": 15.0, "worst": 15.0}}), 0.5)

    def test_rib_flares_scores_the_backward_extreme_only(self):
        rule = dict(card.RULES)["Rib cage flares back"]
        self.assertEqual(card.PATTERN_SIGN[("Rib cage flares back", "rib_tilt")], -1)
        self.assertEqual(rule({"rib_tilt": {"mean": 10.0, "worst": 10.0, "worst_back": 2.0}}), 0.0)   # forward only
        self.assertEqual(rule({"rib_tilt": {"mean": -12.0, "worst": -5.0, "worst_back": -12.0}}), 0.8)   # 12/15
        self.assertEqual(rule({"rib_tilt": {"mean": -5.0, "worst": -5.0, "worst_back": -5.0}}), 0.0)   # under 6 deg
        self.assertEqual(rule({"rib_tilt": {"mean": None, "worst": None, "worst_back": None}}), 0.0)
        self.assertEqual(rule({}), 0.0)

    def test_flare_back_is_a_driver_pattern_with_a_cue(self):
        self.assertEqual(card.DRIVER["Rib cage flares back"], "ribs")
        self.assertEqual(card.EVIDENCE["Rib cage flares back"], ["rib_tilt"])
        self.assertEqual(card.STUDIO_PRESET_OF["Rib cage flares back"], "Ideal")
        self.assertEqual(card.PATTERNS.index("Rib cage flares back"), card.PATTERNS.index("Rib cage tips forward") + 1)
        self.assertEqual([p for p, _ in card.RULES].index("Rib cage flares back"),
                         [p for p, _ in card.RULES].index("Rib cage tips forward") + 1)
        self.assertIn("{value}", card.CUES["Rib cage flares back"]["freeze"]["rib_tilt"])
        self.assertTrue(card.CUES["Rib cage flares back"]["draft"])
        self.assertEqual(card.PATTERN_THRESHOLDS[("Rib cage flares back", "rib_tilt")], 6.0)
        self.assertEqual(card.WORST_KEY_OF[("Rib cage flares back", "rib_tilt")], "worst_back")
        # the knee signs fold into PATTERN_SIGN; KNEE_SIGN stays as an alias keyed by headline
        self.assertEqual(card.PATTERN_SIGN[("Knees caving", "knee_vs_toe_line")], -1)
        self.assertEqual(card.PATTERN_SIGN[("Knees shoved out", "knee_vs_toe_line")], +1)
        self.assertEqual(card.KNEE_SIGN, {"Knees caving": -1, "Knees shoved out": +1})

    def test_pelvis_tilt_alone_does_not_score_the_tuck(self):
        # pelvis_tilt is a coach hint, not evidence: the pattern scores on bottom_tuck only
        rule = dict(card.RULES)["Pelvis tucks at the bottom"]
        s = {"pelvis_tilt": {"mean": 30.0, "worst": 30.0}, "bottom_tuck": {"mean": 0.0, "worst": 0.0}}
        self.assertEqual(rule(s), 0.0)
        s["bottom_tuck"] = {"mean": 0.6, "worst": 0.6}
        self.assertAlmostEqual(rule(s), 0.6)

    def test_caving(self):
        s, f = summary("front", knee_cm=-4)
        out = suggest.suggest(card, s, f)
        self.assertEqual(out["pattern"], "Knees caving")
        self.assertLessEqual(out["studio"]["knee"], -0.4); self.assertGreaterEqual(out["studio"]["cave"], 0.7)
        self.assertEqual(out["studio"]["uLoad"], 0)

    def test_weight_on_toes_from_side(self):
        s, f = summary("side", heel_cm=2.5, trunk_deg=55, com_cm=8)   # drivers first: the heels alone are evidence, not the pattern
        out = suggest.suggest(card, s, f, load_kg=20)
        self.assertEqual(out["pattern"], "Centre of mass drifts forward")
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
        self.assertEqual(card.studio_settings("Centre of mass drifts forward", s, f, None)["lean"], -6)

    def test_ideal_keeps_its_preset_knee_and_lean_for_a_leaning_client(self):
        s, f = summary("side", trunk_deg=55)
        self.assertGreater(card.studio_settings("Centre of mass drifts forward", s, f, None)["lean"], 5)   # a fault shows the degree
        ideal = card.studio_settings("Ideal", s, f, None)
        self.assertEqual(ideal["lean"], card.STUDIO_PRESETS["Ideal"]["lean"])
        self.assertEqual(ideal["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])
        caving, _ = summary("front", knee_cm=-4)
        self.assertEqual(card.studio_settings("Ideal", caving, f, None)["knee"], card.STUDIO_PRESETS["Ideal"]["knee"])
        cav = card.studio_settings("Knees caving", caving, f, None)
        self.assertLessEqual(cav["knee"], -0.4); self.assertGreaterEqual(cav["cave"], 0.7)

    def test_caving_maps_the_knee_line_to_cave_and_sets_the_chain(self):
        s, f = summary("front", knee_cm=-2.5)                       # a mean knee between the 0.3 and 1.0 rows
        out = card.studio_settings("Knees caving", s, f, None)
        self.assertTrue(0.3 < out["cave"] < 1.0, out["cave"])
        self.assertAlmostEqual(out["knee"], card.cave_sliders(out["cave"])["knee"], places=3)
        self.assertAlmostEqual(out["pronation"], card.cave_sliders(out["cave"])["pronation"], places=3)
        self.assertEqual(out["pelvisTilt"], 12); self.assertEqual(out["femurBias"], 15)
        ideal = card.studio_settings("Ideal", s, f, None)
        self.assertEqual((ideal["cave"], ideal["pelvisTilt"], ideal["femurBias"]), (0, 0, 0))
        mild = card.studio_settings("Knees caving", summary("front", knee_cm=-0.5)[0], f, None)
        self.assertEqual(mild["cave"], 0.3); self.assertEqual(mild["knee"], -0.2)   # the floor

    def test_caving_without_a_knee_read_keeps_the_preset_cave(self):
        s, f = summary("side")
        out = card.studio_settings("Knees caving", s, f, None)
        self.assertEqual(out["cave"], 0.7); self.assertEqual(out["knee"], card.STUDIO_PRESETS["Knees caving"]["knee"])

    def test_caving_pelvis_tilt_from_a_side_read_is_clamped_and_none_keeps_twelve(self):
        s, f = summary("side")
        self.assertEqual(card.THRESHOLDS["pelvis_tilt"], 10.0)
        s["pelvis_tilt"] = {**s["pelvis_tilt"], "mean": 28.0}
        self.assertEqual(card.studio_settings("Knees caving", s, f, None)["pelvisTilt"], 20)
        s["pelvis_tilt"] = {**s["pelvis_tilt"], "mean": 12.0}
        self.assertEqual(card.studio_settings("Knees caving", s, f, None)["pelvisTilt"], 12.0)
        s["pelvis_tilt"] = {**s["pelvis_tilt"], "mean": 10.0}   # at the threshold: the read stands
        self.assertEqual(card.studio_settings("Knees caving", s, f, None)["pelvisTilt"], 10.0)
        s["pelvis_tilt"] = {**s["pelvis_tilt"], "mean": 6.0}   # below the card's threshold: noise, the 12 stands
        self.assertEqual(card.studio_settings("Knees caving", s, f, None)["pelvisTilt"], 12)
        s["pelvis_tilt"] = {k: None for k in s["pelvis_tilt"]} | {"unit": "deg", "tag": "inferred"}
        self.assertEqual(card.studio_settings("Knees caving", s, f, None)["pelvisTilt"], 12)

    def test_pelvis_patterns_draw_a_tilt_and_a_drop(self):
        s, f = summary("front")
        self.assertEqual(card.studio_settings("Pelvis tucks at the bottom", s, f, None)["pelvisTilt"], -10)
        s["pelvis_lateral_tilt"] = {**s["pelvis_lateral_tilt"], "mean": -6.0}
        self.assertAlmostEqual(card.studio_settings("Pelvis drops to one side", s, f, None)["hipDrop"], 0.6)
        self.assertEqual(card.studio_settings("Knees shoved out", s, f, None)["cave"], 0)

    def test_knees_caving_is_a_driver_and_is_not_capped(self):
        self.assertEqual(card.DRIVER["Knees caving"], "pelvis"); self.assertIsNone(card.DRIVER["Knees shoved out"])
        s = {"knee_vs_toe_line": {"left": {"worst": -8.0, "mean": -8.0}, "right": {"worst": -8.0, "mean": -8.0}}}
        ranked = suggest.rank(card, s)
        self.assertEqual(ranked[0][0], "Knees caving"); self.assertEqual(dict(ranked)["Knees caving"], dict(card.RULES)["Knees caving"](s))

    def test_one_sided_cave_with_a_pelvis_drop_headlines_the_pelvis_and_flags_the_cave(self):
        # The coach's ruling (2026-12-17): the cave is the symptom, the hip is closer to the root, so flag both and
        # lead with the hip. One knee 5 cm inside (cave 1.0 on its own) with a 6 deg lateral pelvis tilt.
        self.assertEqual(card.SYMPTOM, {"Knees caving": "pelvis"})
        s = {"knee_vs_toe_line": {"left": {"worst": -5.0, "mean": -5.0}, "right": {"worst": 0.0, "mean": 0.0}},
             "pelvis_lateral_tilt": {"worst": 6.0, "mean": 6.0}}
        ranked = suggest.rank(card, s); d = dict(ranked)
        self.assertEqual(ranked[0][0], "Pelvis drops to one side")
        self.assertEqual(ranked[1][0], "Knees caving")
        self.assertAlmostEqual(d["Knees caving"], d["Pelvis drops to one side"] - 0.001, places=3)
        self.assertEqual(suggest.runner_up(ranked), "Knees caving")

    def test_both_knees_caving_with_a_rib_lean_still_headlines_knees_caving(self):
        # The rib cage is not the cave's driver group, so it does not cap the cave.
        s = {"knee_vs_toe_line": {"left": {"worst": -8.0, "mean": -8.0}, "right": {"worst": -8.0, "mean": -8.0}},
             "rib_lateral_tilt": {"worst": 7.0, "mean": 7.0}}
        ranked = suggest.rank(card, s)
        self.assertEqual(ranked[0][0], "Knees caving"); self.assertEqual(dict(ranked)["Knees caving"], 1.0)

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
        self.assertLessEqual(out["studio_fault"]["knee"], -0.4); self.assertGreaterEqual(out["studio_fault"]["cave"], 0.7)
        self.assertEqual(out["studio_ideal"]["uDepthMax"], out["studio_fault"]["uDepthMax"])   # the client's depth either way
        self.assertEqual(out["studio"], out["studio_fault"])

    def test_suggestion_carries_measured_settings_for_every_pattern(self):
        s, f = summary("front", knee_cm=-4)
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertEqual(list(out["studios"]), card.PATTERNS)
        self.assertEqual(out["studios"]["Ideal"], out["studio_ideal"])
        self.assertEqual(out["studios"][out["pattern"]], out["studio_fault"])
        for p, st in out["studios"].items():
            self.assertEqual(st["preset"], p)
            self.assertEqual(st["stance"], out["studio_ideal"]["stance"])   # the client's stance under every pattern

    def test_every_fixture_summary_yields_settings_for_every_pattern(self):
        fit_ = {"height_m": 1.88, "segments_m": {"thigh": 0.46, "shank": 0.46}, "stance_half_m": 0.2, "toe_out_deg": 12}
        for f in sorted((Path(__file__).parent / "fixtures").glob("*.review.json")):
            rv = json.loads(f.read_text())
            out = suggest.suggest(get_card(rv["exercise"]), rv["reads"]["summary"], fit_, rv["load"]["kg"])
            self.assertEqual(set(out["studios"]), set(get_card(rv["exercise"]).PATTERNS), f.name)
            for st in out["studios"].values():
                self.assertIn("uDepthMax", st, f.name)

    def test_com_drift_outranks_the_knees(self):
        s, f = summary("side", com_cm=12, heel_cm=2.5)
        out = suggest.suggest(card, s, f, load_kg=16)
        self.assertEqual(out["pattern"], "Centre of mass drifts forward")
        self.assertEqual(out["studio_fault"]["preset"], "Centre of mass drifts forward")
        self.assertEqual(out["presets"]["Centre of mass drifts forward"], "Weight on the toes")
        self.assertIn("{value}", out["cue"]["freeze"]["com_over_midfoot"]); self.assertNotIn("draft", out["cue"])

    def test_knee_pattern_ranks_under_a_flagged_driver(self):
        s, f = summary("front", knee_cm=+6, twist_deg=25)
        ranked = dict(suggest.rank(card, s))
        self.assertGreater(ranked["Rib cage leans or turns"], ranked["Knees shoved out"])
        self.assertEqual(suggest.rank(card, summary("front", knee_cm=+6)[0])[0][0], "Knees shoved out")   # no driver flagged: the knees lead

    def test_fault_settings_take_the_mapped_studio_preset(self):
        s, f = summary("front")
        out = card.studio_settings("Rib cage tips forward", s, f, None)
        self.assertEqual(out["preset"], "Rib cage tips forward")
        self.assertEqual(out["heel"], card.STUDIO_PRESETS["Ideal"]["heel"])

    def test_rules_skip_none_reads(self):
        s, _ = summary("front")
        for rid in ("rib_twist", "hip_twist", "rib_lateral_tilt"):
            s[rid] = {k: None for k in s[rid]} | {"unit": "deg", "tag": "inferred"}
        scores = dict(suggest.rank(card, s))                       # no crash on None reads
        self.assertEqual(scores["Rib cage leans or turns"], 0.0)

    # ---- fix round 1: the cap, its floor, ties and the heel-only toes term
    def test_cap_holds_a_knee_pattern_just_under_the_driver(self):
        s = {"knee_vs_toe_line": {"left": {"worst": 8.0, "mean": 8.0}, "right": {"worst": 8.0, "mean": 8.0}},
             "rib_twist": {"worst": 16.0, "mean": 16.0}}
        uncapped = dict((n, fn(s)) for n, fn in card.RULES)
        self.assertGreater(uncapped["Knees shoved out"], uncapped["Rib cage leans or turns"])   # the knees win uncapped
        ranked = dict(suggest.rank(card, s))
        self.assertAlmostEqual(ranked["Knees shoved out"], round(uncapped["Rib cage leans or turns"] - 0.001, 3))
        self.assertEqual(suggest.rank(card, s)[0][0], "Rib cage leans or turns")

    def test_cap_never_goes_below_zero(self):
        fake = types.SimpleNamespace(RULES=[("D", lambda s: 0.0005), ("K", lambda s: 0.9)], DRIVER={"D": "ribs", "K": None})
        self.assertEqual(dict(suggest.rank(fake, {}))["K"], 0.0)

    def test_a_tie_with_ideal_goes_to_the_fault(self):
        s = {"heel_lift": {"left": {"worst": 3.0, "mean": 3.0}, "right": {"worst": 3.0, "mean": 3.0}},
             "com_over_midfoot": {"worst": 0.0, "mean": 0.0}}
        ranked = suggest.rank(card, s)
        self.assertEqual(dict(ranked)["Ideal"], 0.5); self.assertEqual(dict(ranked)["Centre of mass drifts forward"], 0.5)
        self.assertEqual(ranked[0][0], "Centre of mass drifts forward")

    def test_clean_side_scores_com_zero(self):
        s, f = summary("side")
        ranked = dict(suggest.rank(card, s))
        self.assertEqual(ranked["Centre of mass drifts forward"], 0.0)
        self.assertEqual(suggest.suggest(card, s, f)["pattern"], "Ideal")
