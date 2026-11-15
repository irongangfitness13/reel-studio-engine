"""Auto captions: one steady height per clip (above the head if all fit, else just below the chin),
never in the bottom 20 % of a vertical frame. No video or models needed."""
import unittest

from reel_engine.render import CAPTION_FALLBACK, CAPTION_LIMIT, HEAD_MARGIN, TEXT_GAP, Job


class FakeText:
    def extent(self, text, style, scale=1.0, max_w=None):
        lines = 2 if "\n" in text else 1
        return 35.0 * lines, 35.0 * lines


def job(head_top, chin, placed=()):
    j = Job.__new__(Job)
    j.W, j.H = 1080, 1920
    j._placed, j._failed, j.placements = list(placed), [], []
    j._text = FakeText()
    j.body_zones = lambda t0, t1, region=None: None if head_top is None else {"body": (300, head_top, 780, 1900),
                                                                               "face": None}
    j.chin = lambda t0, t1: chin
    return j


def caps(*texts):
    return [{"text": t, "start": k * 1.0, "end": k * 1.0 + 0.9} for k, t in enumerate(texts)]


class OneHeight(unittest.TestCase):
    def test_above_the_head_when_all_fit(self):
        j, g = job(head_top=900, chin=1100), caps("one", "two\nlines", "three")
        j.place_captions(g, 0, {}, 0.6)
        bottoms = {round(c["y"] * 1920 + (70 if "\n" in c["text"] else 35)) for c in g}
        self.assertEqual(bottoms, {round(900 - HEAD_MARGIN * 1920)})
        self.assertEqual(j.placements[0]["band"], "above the head")

    def test_below_the_chin_when_one_does_not_fit(self):
        j, g = job(head_top=330, chin=700), caps("one", "two\nlines", "three")
        j.place_captions(g, 0, {}, 0.6)
        tops = {round(c["y"] * 1920 - (70 if "\n" in c["text"] else 35)) for c in g}
        self.assertEqual(tops, {round(700 + TEXT_GAP * 1920)})
        self.assertEqual(j.placements[0]["band"], "below the chin")
        self.assertEqual(len(j._failed), 1)              # one record per clip, for the zoom-out step

    def test_never_in_the_bottom_20_percent(self):
        for chin in (1400.0, 1700.0, 1900.0):
            j, g = job(head_top=250, chin=chin), caps("a", "b\nc")
            j.place_captions(g, 0, {}, 0.6)
            for c in g:
                down = 70 if "\n" in c["text"] else 35
                self.assertLessEqual(c["y"] * 1920 + down, CAPTION_LIMIT * 1920 + 0.5)

    def test_no_face_uses_the_fixed_height(self):
        j, g = job(head_top=250, chin=None), caps("a", "b")
        j.place_captions(g, 0, {}, 0.6)
        self.assertTrue(all(abs(c["y"] - CAPTION_FALLBACK) < 0.002 for c in g))

    def test_other_text_moves_the_whole_clip_together(self):
        j, g = job(head_top=330, chin=700, placed=[(1.0, 1.9, 720, 860, None)]), caps("a", "b", "c")
        j.place_captions(g, 0, {}, 0.6)
        self.assertEqual(len({c["y"] for c in g}), 1)
        y0 = g[1]["y"] * 1920 - 35
        self.assertTrue(y0 + 70 + TEXT_GAP * 1920 <= 720 or y0 - TEXT_GAP * 1920 >= 860)


if __name__ == "__main__":
    unittest.main()
