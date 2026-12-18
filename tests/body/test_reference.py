import unittest

from reel_engine.body import reference

RAMP = [i * 10 for i in range(11)]


class CurveTests(unittest.TestCase):
    def test_at_matches_the_js_rule(self):
        self.assertEqual(reference.BINS, 11)
        self.assertEqual(reference.D_MAX, 1.25)
        self.assertEqual(reference.at(RAMP, 0), 0)
        self.assertEqual(reference.at(RAMP, -1), 0)
        self.assertEqual(reference.at(RAMP, 0.25), 25)
        self.assertEqual(reference.at(RAMP, 1), 100)
        self.assertEqual(reference.at(RAMP, 1.1), 110)
        self.assertEqual(reference.at(RAMP, 2), 125)
        self.assertEqual(reference.at([5, 7, 7, 7, 7, 7, 7, 7, 7, 7, 3], 1.25), 3 - 4 * 2.5)

    def test_load_is_none_without_a_file(self):
        self.assertIsNone(reference.load())
        self.assertIsNone(reference.load("no-such-card"))

    def test_fallbacks_without_a_reference(self):
        self.assertEqual(reference.trunk_lean_deg(0.5, None), 27)
        self.assertAlmostEqual(reference.hip_drop_m(1.0, 0.491 * 1.78, None), 0.47, places=9)

    def test_with_a_reference(self):
        ref = {"curves": {"trunk_lean_deg": RAMP, "hip_drop": [i / 20 for i in range(11)]}}
        self.assertEqual(reference.trunk_lean_deg(0.25, ref), 25)
        self.assertAlmostEqual(reference.hip_drop_m(1.0, 0.9, ref), 0.45, places=9)


if __name__ == "__main__":
    unittest.main()
