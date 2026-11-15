"""Auto-caption fallback: below the chin, never in the bottom 20 % of a vertical frame."""
import unittest

from reel_engine.render import CAPTION_FALLBACK, CAPTION_LIMIT, TEXT_GAP, Job


def job(chin):
    j = Job.__new__(Job)
    j.W, j.H, j._placed, j._failed = 1080, 1920, [], []
    j.chin = lambda t0, t1: chin
    return j


class BelowChin(unittest.TestCase):
    up = down = 70.0

    def place(self, chin, texts=()):
        j = job(chin)
        lo, hi = 210.0, min(1500.0, CAPTION_LIMIT * 1920)
        return j.below_chin(self.up, self.down, 0, 1, list(texts), lo, hi, "caption") * 1920

    def test_top_edge_just_below_the_chin(self):
        c = self.place(1100.0)
        self.assertAlmostEqual(c - self.up, 1100.0 + TEXT_GAP * 1920, delta=1)

    def test_never_in_the_bottom_20_percent(self):
        for chin in (1400.0, 1700.0, 1900.0):
            self.assertLessEqual(self.place(chin) + self.down, CAPTION_LIMIT * 1920 + 0.5)

    def test_no_face_uses_the_fixed_height(self):
        self.assertAlmostEqual(self.place(None), CAPTION_FALLBACK * 1920, delta=1)

    def test_moves_off_other_text(self):
        c = self.place(1100.0, texts=[(1100.0, 1300.0)])
        self.assertTrue(c + self.down + TEXT_GAP * 1920 <= 1100.0 or c - self.up - TEXT_GAP * 1920 >= 1300.0)
        self.assertLessEqual(c + self.down, CAPTION_LIMIT * 1920 + 0.5)


if __name__ == "__main__":
    unittest.main()
