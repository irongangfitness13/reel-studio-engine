import unittest
from reel_engine.body import cards
from reel_engine.body.cards import kinds, table_copy

TABLE_IDS = ["slr", "hip-abduction", "shoulder-rotation"]
BANNED = ["-", "\u2013", "\u2014", "measured", "inferred", "confirmed", "fixed", "cured", "healed", "pain free", "tripod"]

# Client lines stay under 140 characters. The coach approved this longer wording, and the client screen scrolls.
LONGER = {("shoulder_er", "gate_not_met"): 170}


class TableCardTests(unittest.TestCase):
    def test_registry_lists_the_three_table_cards(self):
        self.assertEqual(sorted(cards.TABLE_CARDS), sorted(TABLE_IDS))
        for i in TABLE_IDS:
            self.assertIs(cards.get_card(i), cards.TABLE_CARDS[i])
            self.assertTrue(cards.is_table(cards.get_card(i)))
        self.assertFalse(cards.is_table(cards.get_card("squat")))

    def test_table_kind_has_no_rep_finder(self):
        self.assertIn("table", kinds.KINDS)
        with self.assertRaises(kinds.KindNotReady):
            kinds.rep_finder("table")

    def test_workbook_bands(self):
        slr = cards.get_card("slr").READS[0]
        self.assertEqual((slr["id"], slr["goal"]), ("slr", 90))
        self.assertEqual(slr["client_label"], "Straight leg raise")
        self.assertEqual(slr["bands"], [(0, "tertiary", "tertiary"), (45, "secondary", "secondary"), (70, "gate", "secondary exit"), (90, "goal", None)])
        hip = cards.get_card("hip-abduction").READS[0]
        self.assertEqual((hip["goal"], hip["client_label"]), (45, "Side leg lift"))
        self.assertEqual(hip["bands"], [(0, "secondary", "secondary"), (45, "goal", None)])
        ir, er = cards.get_card("shoulder-rotation").READS
        self.assertEqual((ir["id"], er["id"]), ("shoulder_ir", "shoulder_er"))
        self.assertEqual((ir["goal"], er["goal"]), (90, 90))
        self.assertEqual(ir["bands"], [(0, "tertiary", "tertiary"), (50, "secondary", "secondary"), (70, "gate", "secondary exit"), (90, "goal", None)])
        self.assertEqual(er["bands"], [(0, "gate_not_met", "secondary"), (90, "goal", None)])
        self.assertEqual((ir["client_label"], er["client_label"]), ("Forearm toward feet", "Forearm toward head"))

    def test_card_shape_and_film(self):
        for i in TABLE_IDS:
            c = cards.get_card(i)
            self.assertEqual(c.ID, i)
            self.assertEqual(c.KIND, "table")
            self.assertIsNone(c.STUDIO)
            self.assertTrue(c.NAME)
            self.assertTrue(c.CLIENT_NAME)
            self.assertTrue(c.AT)
            self.assertEqual(len(c.FILM), 1)
        self.assertEqual(list(cards.get_card("slr").FILM), ["side"])
        self.assertEqual(list(cards.get_card("hip-abduction").FILM), ["front"])
        self.assertEqual(list(cards.get_card("shoulder-rotation").FILM), ["side"])
        self.assertEqual(cards.get_card("slr").AT, ("AT-16",))
        self.assertEqual(cards.get_card("hip-abduction").AT, ("AT-17",))
        self.assertEqual(cards.get_card("shoulder-rotation").AT, ("AT-18", "AT-19"))

    def test_every_band_has_a_client_line_that_follows_the_rules(self):
        for i in TABLE_IDS:
            c = cards.get_card(i)
            for r in c.READS:
                block = c.CUES[r["id"]]
                self.assertTrue(block["draft"])
                self.assertEqual(set(block) - {"draft"}, {band for _, band, _ in r["bands"]})
                for _, band, _ in r["bands"]:
                    line = block[band]
                    self.assertIn("About N degrees", line)
                    self.assertLess(len(line.replace("N", "88")), LONGER.get((r["id"], band), 140), (i, band))
                    for b in BANNED:
                        self.assertNotIn(b, line.lower(), (i, band, b))
        self.assertLess(len(table_copy.VIDEO_NOTE), 140)
        for b in BANNED:
            self.assertNotIn(b, table_copy.VIDEO_NOTE.lower())

    def test_the_external_rotation_line_does_not_compare_it_with_internal(self):
        """The band only knows external rotation is under 90. Internal rotation can be the lower of the two."""
        line = cards.get_card("shoulder-rotation").CUES["shoulder_er"]["gate_not_met"]
        self.assertEqual(line, "About N degrees. Goal is 90. Your shoulder doesn't turn out all the way yet. We get your rib cage in position first, then build the rest before we load overhead.")
        for word in ("turns in", "better than", "balance"):
            self.assertNotIn(word, line.lower())

    def test_coach_notes(self):
        self.assertIn("over_90_both", cards.get_card("slr").COACH_NOTES)
        self.assertIn("ir_cheat", cards.get_card("shoulder-rotation").COACH_NOTES)
        self.assertEqual(cards.get_card("hip-abduction").COACH_NOTES, {})
