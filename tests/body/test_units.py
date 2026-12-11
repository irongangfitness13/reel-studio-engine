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


if __name__ == "__main__":
    unittest.main()
