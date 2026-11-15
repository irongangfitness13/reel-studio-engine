"""Levelling maths: point mapping and the corner-free crop (no video or models needed)."""
import math
import unittest

import numpy as np

from reel_engine import geometry
from reel_engine.render import _window, level_fill


class Points(unittest.TestCase):
    def test_round_trip(self):
        for tilt in (-12.5, -2, 0.7, 8):
            x, y = geometry.level_point(0.31, 0.77, 2160, 3840, tilt)
            bx, by = geometry.unlevel_point(x, y, 2160, 3840, tilt)
            self.assertAlmostEqual(bx, 0.31, places=9)
            self.assertAlmostEqual(by, 0.77, places=9)

    def test_clockwise_lean_is_turned_back(self):
        # a point above the centre of a picture that leans clockwise sits right of the true vertical;
        # levelling moves it back to the left
        x, _ = geometry.level_point(0.5 + 0.1 * math.sin(math.radians(5)) * 3840 / 2160, 0.4, 2160, 3840, 5)
        self.assertLess(x, 0.5 + 0.1 * math.sin(math.radians(5)) * 3840 / 2160)

    def test_pose_samples_move(self):
        data = {"fps": 15, "start": 0, "frames": [{"nose": (0.5, 0.2, 0.9)}, None]}
        out = geometry.level_pose(data, 1080, 1920, 10)
        self.assertIsNone(out["frames"][1])
        self.assertEqual(out["frames"][0]["nose"][2], 0.9)
        self.assertNotAlmostEqual(out["frames"][0]["nose"][0], 0.5)


class CornerFreeCrop(unittest.TestCase):
    def test_no_tilt_needs_nothing(self):
        self.assertEqual(level_fill(1.0, 0.5, 0.5, 1080, 1920, 1080, 1920, 0.0), (1.0, 0.5, 0.5))

    def test_tilted_crop_has_no_empty_corners(self):
        for tilt in (2.0, -6.0, 12.0):
            z, fx, fy = level_fill(1.0, 0.2, 0.5, 1080, 1920, 1080, 1920, tilt)
            self.assertGreater(z, 1.0)
            self.assertTrue(geometry.window_ok(*_window(z, fx, fy, 1080, 1920, 1080, 1920)[:4], 1080, 1920, tilt))

    def test_zoomed_crop_may_need_no_extra_zoom(self):
        z, _, _ = level_fill(2.1, 0.45, 0.55, 2160, 3840, 1080, 1920, 2.0)
        self.assertEqual(z, 2.1)


class Detector(unittest.TestCase):
    def test_roll_of_synthetic_verticals(self):
        # vertical edges leaning 4 deg clockwise (tops to the right) -> tilt +4
        W, H, t = 720, 1280, math.radians(4)
        segs = []
        for x in (80, 200, 330, 470, 600, 690):
            for y0 in (100, 600):
                segs.append((x + (H / 2 - y0) * math.tan(t), y0, x + (H / 2 - y0 - 400) * math.tan(t), y0 + 400, 400.0))
        tilt, share, n = geometry.roll(segs, W, H)
        self.assertAlmostEqual(tilt, 4.0, places=1)
        self.assertGreater(share, 0.9)


if __name__ == "__main__":
    unittest.main()
