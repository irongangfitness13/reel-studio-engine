import json
import unittest
from reel_engine.body import SCHEMA_VERSION
from reel_engine import reps
from reel_engine.body import cards
from reel_engine.body.cards import CARDS, get_card, kinds

class CardTests(unittest.TestCase):
    def test_schema_version(self):
        self.assertEqual(SCHEMA_VERSION, 2)

    def test_goblet_card_views(self):
        card = get_card("goblet-squat")
        self.assertEqual(card.NAME, "Squat")
        self.assertEqual(set(card.VIEWS), {"front", "side"})
        for v in card.VIEWS.values():
            self.assertIn("phone at hip height", v["film"])
            self.assertEqual(v["rep_signal"], "hip_height")
            self.assertTrue(v["reads"])
            for r in v["reads"]:
                self.assertIn(r["tag"], ("measured", "inferred", "eye"))
                self.assertTrue(r["id"] and r["label"] and "unit" in r)

    def test_film_rules_name_the_three_rules(self):
        squat = get_card("squat")
        for v in ("front", "side"):
            self.assertIs(squat.VIEWS[v]["film"], squat.FILM[v])
            for rule in ("Film from the", "Stand still for a second", "does not move"):
                self.assertIn(rule, squat.FILM[v])
        self.assertEqual(squat.LOAD, {"kind": "hands", "entry": "lb", "optional": True})
        self.assertEqual(squat.STUDIO, {"region": "Lower", "exercise": "Squat", "uPosition": "Goblet"})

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
        self.assertEqual(tags["com_over_midfoot"], "inferred"); self.assertEqual(tags["knee_vs_toe_line"], "measured")
        per_side = {r["id"] for v in card.VIEWS.values() for r in v["reads"] if r["per_side"]}
        self.assertEqual(per_side, {"knee_vs_toe_line", "pronation", "heel_lift"})

    def test_patterns_name_a_driver_and_carry_cues(self):
        c = get_card("goblet-squat")
        self.assertEqual(c.PATTERNS[:2], ["Ideal", "Centre of mass drifts forward"]); self.assertEqual(len(c.PATTERNS), 9)
        for p in c.PATTERNS:
            self.assertIn(p, c.CUES); self.assertEqual(len(c.CUES[p]["fix"]), 2); self.assertTrue(c.CUES[p]["draft"])
            self.assertIn("feel", c.CUES[p])
            self.assertIsInstance(c.CUES[p]["also"], str); self.assertTrue(c.CUES[p]["also"].strip(), p)   # the near-tie line
            self.assertIn(c.STUDIO_PRESET_OF[p], c.STUDIO_PRESETS)
            for word in ("measured", "inferred", "eye"):
                self.assertNotIn(word, json.dumps(c.CUES[p]).lower())
        self.assertEqual(c.DRIVER["Knees caving"], "pelvis"); self.assertEqual(c.DRIVER["Rib cage tips forward"], "ribs")
        self.assertEqual(c.freeze_line("com_over_midfoot"), "Your weight is {value} ahead of midfoot. Knees and low back are carrying what the hips should.")

    def test_studio_presets_and_cave_rows_match_the_studio_model(self):
        """Python does not read JS, so parse lower/model.js and fail when the copy drifts."""
        import re
        from pathlib import Path
        c = get_card("goblet-squat")
        js = (Path(__file__).resolve().parents[2] / "tools/anatomy-studio/lower/model.js").read_text()
        block = js[js.index("export const PRESETS = {"):]
        block = block[:block.index("\n};")]
        studio = {m.group(1): {k: float(v) for k, v in re.findall(r"(\w+):\s*(-?\d+(?:\.\d+)?)", m.group(2))}
                  for m in re.finditer(r"'([^']+)':\s*\{([^}]*)\}", block)}
        for name, want in c.STUDIO_PRESETS.items():
            self.assertEqual({k: float(v) for k, v in want.items()}, studio[name], name)
        rows = js[js.index("export const CAVE_ROWS"):]
        rows = rows[:rows.index("];")]
        parsed = [(float(m.group(1)), {k: float(v) for k, v in re.findall(r"(\w+):\s*(-?\d+(?:\.\d+)?)", m.group(2))})
                  for m in re.finditer(r"\[\s*(-?\d+(?:\.\d+)?)\s*,\s*\{([^}]*)\}\s*\]", rows)]
        self.assertEqual([(cv, {k: float(v) for k, v in row.items()}) for cv, row in c.CAVE_ROWS], parsed)

    def test_cave_sliders_and_the_knee_line_backwards(self):
        c = get_card("goblet-squat")
        self.assertEqual(c.cave_sliders(0.3), {"knee": -0.2, "pronation": 0.05, "gluteMed": 0.3, "heel": 0.30, "big": 0.25, "little": 0.45})
        self.assertEqual(c.cave_sliders(1.0), {"knee": -0.5, "pronation": 0.9, "gluteMed": 0.6, "heel": 0.25, "big": 0.55, "little": 0.10})
        self.assertAlmostEqual(c.cave_sliders(0.5)["knee"], -0.3)
        self.assertEqual(c.cave_sliders(0.0), {k: c.STUDIO_PRESETS["Ideal"][k] for k in ("knee", "pronation", "gluteMed", "heel", "big", "little")})
        self.assertEqual(c.STUDIO_PRESETS["Knees caving"], {**c.cave_sliders(0.7), "lean": 0, "hipShift": 0, "hipDrop": 0, "pelvisTilt": 12, "femurBias": 15, "cave": 0.7})
        for name, v in c.STUDIO_PRESETS.items():
            self.assertEqual(set(v), {"pronation", "gluteMed", "knee", "heel", "big", "little", "lean", "hipShift", "hipDrop", "pelvisTilt", "femurBias", "cave"}, name)
        self.assertEqual(c.cave_from_knee(0.0), 0.3); self.assertEqual(c.cave_from_knee(-0.2), 0.3)
        self.assertAlmostEqual(c.cave_from_knee(-0.3), 0.5); self.assertAlmostEqual(c.cave_from_knee(-0.45), 0.85)
        self.assertEqual(c.cave_from_knee(-0.5), 1.0); self.assertEqual(c.cave_from_knee(-1.0), 1.0)

    def test_cues_follow_the_client_copy_rules(self):
        c = get_card("goblet-squat")
        units = {r["id"]: r["unit"] for v in c.VIEWS.values() for r in v["reads"]}   # a read with unit "" has no {value} slot
        for p, block in c.CUES.items():
            strings = [block["headline"], block["cost"], block["also"], block["feel"], *block["fix"], *block["freeze"].values()]
            for s in strings:
                for dash in ("-", "\u2013", "\u2014"):
                    self.assertNotIn(dash, s, (p, s))
                for word in ("measured", "inferred", "confirmed"):
                    self.assertNotIn(word, s.lower(), (p, s))
            self.assertEqual(len(block["fix"]), 2, p)
            feel = block["feel"]
            self.assertIsInstance(feel, str, p)
            if p == "Ideal":
                self.assertEqual(feel, "")
            else:
                self.assertTrue(feel.strip(), p)
                self.assertIn("feel", feel.lower(), p)
                self.assertIn(feel[-1], ".!?", (p, feel))
                self.assertLess(len(feel), 160, (p, feel))
            for rid, line in block["freeze"].items():
                if units[rid]:
                    self.assertEqual(line.count("{value}"), 1, (p, rid))
            also = block["also"]
            if p != "Ideal":   # Ideal's approved line is two sentences; it is never used as a runner-up
                self.assertEqual(sum(also.count(ch) for ch in ".!?"), 1, (p, also))
            self.assertIn(also[-1], ".!?", (p, also))

    def test_every_evidence_read_that_freezes_has_a_line(self):
        c = get_card("goblet-squat")
        freezable = c.DRIVER_READS | {"knee_vs_toe_line", "heel_lift", "bottom_tuck"}
        units = {r["id"]: r["unit"] for v in c.VIEWS.values() for r in v["reads"]}
        for p in c.PATTERNS:
            want = {r for r in c.EVIDENCE[p] if r in freezable}
            self.assertEqual(set(c.CUES[p]["freeze"]), want, p)
            for rid, line in c.CUES[p]["freeze"].items():
                # a {value} slot when the read has a unit to show; none when it has no unit (bottom_tuck)
                (self.assertIn if units[rid] else self.assertNotIn)("{value}", line, rid)
            self.assertNotIn("confirmed", json.dumps(c.CUES[p]).lower())
        self.assertEqual(c.CUES["Ideal"]["cost"], ""); self.assertEqual(c.CUES["Ideal"]["freeze"], {})
        self.assertIsNone(c.freeze_line("trunk_angle"))
        self.assertIsNone(c.freeze_line("pelvis_tilt"))          # a coach hint: no client line
        self.assertNotIn("pelvis_tilt", {r for rs in c.EVIDENCE.values() for r in rs})
        self.assertEqual(c.EVIDENCE["Pelvis tucks at the bottom"], ["bottom_tuck"]); self.assertEqual(c.SEGMENT_OF["bottom_tuck"], "trunk")
        self.assertIn("inside", c.freeze_line("knee_vs_toe_line", "Knees caving"))
        self.assertEqual(get_card("goblet-squat").STUDIO["uPosition"], "Goblet")

    def test_freeze_line_fallback_pairs_rib_tilt_with_the_tips_forward_line(self):
        card = get_card("goblet-squat")
        self.assertIn("forward", card.freeze_line("rib_tilt", "Centre of mass drifts forward"))

    def test_registry_lists_the_squat_and_aliases_the_old_id(self):
        self.assertEqual(list(cards.CARDS), ["squat"])
        self.assertIs(cards.get_card("goblet-squat"), cards.get_card("squat"))
        self.assertEqual(cards.get_card("squat").ID, "squat")
        self.assertEqual(cards.get_card("squat").NAME, "Squat")
        with self.assertRaises(KeyError):
            cards.get_card("leg-press")

    def test_every_card_has_a_known_kind(self):
        for card in cards.CARDS.values():
            self.assertIn(card.KIND, kinds.KINDS)

    def test_rep_finder_by_kind(self):
        self.assertIs(kinds.rep_finder("reps-on-feet"), reps.find_reps)
        for k in ("hold", "hang", "floor"):
            with self.assertRaises(kinds.KindNotReady) as cm:
                kinds.rep_finder(k)
            self.assertEqual(str(cm.exception), f"The engine does not review {k} sets yet.")
        with self.assertRaises(KeyError):
            kinds.rep_finder("swim")
