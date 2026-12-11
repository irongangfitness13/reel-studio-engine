# tests/body/test_units.py
import unittest
from reel_engine.body import units


class UnitTests(unittest.TestCase):
    def test_metric_in_us_out(self):
        f = units.format_value
        self.assertEqual(f(28.851, "cm"), "11.5 in")
        self.assertEqual(f(2.54, "cm"), "1 in")
        self.assertEqual(f(-3.931, "cm"), "-1.5 in")
        self.assertEqual(f(0.2, "cm"), "0 in")
        self.assertEqual(f(0.545, "m"), "21.5 in")
        self.assertEqual(f(1.88, "m"), "6 ft 2 in")
        self.assertEqual(f(29.587, "deg"), "30°")
        self.assertEqual(f(-7.838, "deg"), "-8°")
        self.assertEqual(f(11.3, "kg"), "25 lb")
        self.assertEqual(f(86.2, "kg"), "190 lb")
        self.assertEqual(f(0.4, ""), "")

    def test_fill(self):
        self.assertEqual(
            units.fill("Centre of mass is {value} ahead of midfoot.", 28.851, "cm"),
            "Centre of mass is 11.5 in ahead of midfoot.")
        self.assertEqual(
            units.fill("The arches drop {value} on the way down.", 0.4, ""),
            "The arches drop on the way down.")

    def test_none_is_empty_for_every_unit(self):
        for u in ("cm", "m", "deg", "kg", ""):
            self.assertEqual(units.format_value(None, u), "")
        self.assertEqual(
            units.fill("The arches drop {value} on the way down.", None, "cm"),
            "The arches drop on the way down.")

    def test_feet_boundary(self):
        f = units.format_value
        self.assertEqual(f(35.9 * 0.0254, "m"), "3 ft 0 in")
        self.assertEqual(f(35.7 * 0.0254, "m"), "35.5 in")
        self.assertEqual(f(36 * 0.0254, "m"), "3 ft 0 in")

    def test_negative_feet(self):
        self.assertEqual(units.format_value(-1.0, "m"), "-3 ft 3 in")

    def test_unknown_unit_raises(self):
        for u in ("CM", "in", "lb"):
            with self.assertRaises(ValueError):
                units.format_value(1.0, u)


if __name__ == "__main__":
    unittest.main()
