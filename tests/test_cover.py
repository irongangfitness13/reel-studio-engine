"""Cover layout rules (no video or models needed)."""
import unittest

from PIL import Image

from reel_engine import cover


class Zone(unittest.TestCase):
    def test_vertical_cover_text_stays_in_the_profile_grid_crop(self):
        lo, hi = cover.text_zone(1080, 1920)
        self.assertEqual(lo, 240)              # 3:4 grid crop starts 240 px down (below the 210 px top bar)
        self.assertEqual(hi, 1500)             # above the 420 px bottom caption block

    def test_landscape(self):
        lo, hi = cover.text_zone(1920, 1080)
        self.assertAlmostEqual(lo, 64.8)
        self.assertAlmostEqual(hi, 972.0)


class Stack(unittest.TestCase):
    def test_above_the_head(self):
        top, how = cover.place_stack([150, 90], 1080, 1920, {"head": 700, "chin": 900, "feet": 1700})
        self.assertEqual(how, "above the head")
        self.assertAlmostEqual(top + 150 + 0.015 * 1920 + 90, 700 - 0.03 * 1920)

    def test_below_the_chin_when_no_room_above(self):
        top, how = cover.place_stack([150, 90], 1080, 1920, {"head": 300, "chin": 520, "feet": 1800})
        self.assertEqual(how, "below the chin")
        self.assertAlmostEqual(top, 520 + 0.015 * 1920)

    def test_under_a_logo_and_fixed(self):
        self.assertEqual(cover.place_stack([100], 1080, 1920, under=900)[1], "under the logo")
        top, how = cover.place_stack([100], 1080, 1920, y=0.5)
        self.assertEqual((top, how), (910.0, "fixed"))

    def test_nothing_clear(self):
        _, how = cover.place_stack([400, 200], 1080, 1920, {"head": 300, "chin": None, "feet": 1480})
        self.assertTrue(how.startswith("top of the safe area"))


class Person(unittest.TestCase):
    def test_head_and_chin_from_the_ears(self):
        lm = {k: (0.5, y, 1.0) for k, y in (("lShoulder", 0.4), ("rShoulder", 0.4), ("lHip", 0.6), ("rHip", 0.6),
                                            ("lAnkle", 0.95), ("rAnkle", 0.95))}
        lm.update(nose=(0.5, 0.3, 1.0), lEar=(0.53, 0.29, 1.0), rEar=(0.47, 0.29, 1.0))
        p = cover.person_lines(lm, 9 / 16)
        self.assertAlmostEqual(p["head"], 0.29 - 1.6 * 0.06 * 9 / 16)
        self.assertAlmostEqual(p["chin"], 0.3 + 0.55 * 0.06 * 9 / 16)
        self.assertAlmostEqual(p["feet"], 0.95)

    def test_no_body(self):
        self.assertIsNone(cover.person_lines(None, 1))


class Fill(unittest.TestCase):
    def test_fills_and_crops(self):
        out = cover.fill(Image.new("RGB", (4000, 3000), "red"), 1080, 1920)
        self.assertEqual(out.size, (1080, 1920))


if __name__ == "__main__":
    unittest.main()
