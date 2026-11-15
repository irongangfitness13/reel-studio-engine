"""Split-screen geometry and timeline tests (no video files or models needed).

    python -m unittest discover tests
"""
import unittest

from reel_engine.render import Job, split_boxes


class SplitBoxes(unittest.TestCase):
    def check(self, layout, n, W, H, d):
        boxes = split_boxes(layout, n, W, H, d)
        for x, y, w, h in boxes:
            self.assertTrue(x % 2 == 0 and y % 2 == 0 and w % 2 == 0 and h % 2 == 0, boxes)
            self.assertTrue(0 <= x and x + w <= W and 0 <= y and y + h <= H, boxes)
        return boxes

    def test_side_by_side_fills_the_width(self):
        b = self.check("side_by_side", 2, 1080, 1920, 6)
        self.assertEqual(b[0][:2], (0, 0))
        self.assertEqual(b[1][0], b[0][2] + 6)
        self.assertEqual(b[1][0] + b[1][2], 1080)
        self.assertTrue(all(h == 1920 for *_, h in b))

    def test_three_panes(self):
        b = self.check("side_by_side", 3, 1080, 1920, 6)
        self.assertEqual([w for _, _, w, _ in b], [356, 356, 356])
        b = self.check("stacked", 3, 1080, 1920, 6)
        self.assertEqual(b[-1][1] + b[-1][3], 1920)

    def test_grid(self):
        b = self.check("grid", 4, 2160, 3840, 12)
        self.assertEqual(len({(x, y) for x, y, _, _ in b}), 4)
        self.assertEqual(b[3][0] + b[3][2], 2160)
        self.assertEqual(b[3][1] + b[3][3], 3840)

    def test_no_divider(self):
        b = self.check("side_by_side", 2, 1080, 1920, 0)
        self.assertEqual(b[1][0], b[0][2])


class Timeline(unittest.TestCase):
    def test_insert_freezes(self):
        p = Job.insert_freezes([["play", 8.4, 11.4]], [(10.4, 3.0)], 8.4, 11.4)
        self.assertEqual(p, [["play", 8.4, 10.4], ["freeze", 10.4, 3.0], ["play", 10.4, 11.4]])

    def test_pane_at_holds_the_last_frame(self):
        pane = {"pieces": [{"kind": "play", "a": 8.4, "b": 10.4, "dur": 2.0, "lstart": 0.0},
                           {"kind": "freeze", "a": 10.4, "b": 10.4, "dur": 3.0, "lstart": 2.0},
                           {"kind": "play", "a": 10.4, "b": 11.4, "dur": 1.0, "lstart": 5.0}]}
        self.assertAlmostEqual(Job.pane_at(pane, 1.0), 9.4)
        self.assertAlmostEqual(Job.pane_at(pane, 3.5), 10.4)
        self.assertAlmostEqual(Job.pane_at(pane, 5.5), 10.9)
        self.assertAlmostEqual(Job.pane_at(pane, 9.0), 11.4 - 1 / 30)


if __name__ == "__main__":
    unittest.main()
