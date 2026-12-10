"""body_box framing: the hand landmarks (added for the Body Engineer) do not move existing reels' boxes."""
import unittest

from reel_engine import pose


def _frame():
    return {"nose": (0.50, 0.20, 0.9), "lEar": (0.53, 0.19, 0.9), "rEar": (0.47, 0.19, 0.9),
            "lShoulder": (0.58, 0.30, 0.9), "rShoulder": (0.42, 0.30, 0.9),
            "lElbow": (0.62, 0.42, 0.9), "rElbow": (0.38, 0.42, 0.9),
            "lWrist": (0.64, 0.52, 0.9), "rWrist": (0.36, 0.52, 0.9),
            "lHip": (0.55, 0.55, 0.9), "rHip": (0.45, 0.55, 0.9), "lKnee": (0.56, 0.72, 0.9),
            "rKnee": (0.44, 0.72, 0.9), "lAnkle": (0.56, 0.88, 0.9), "rAnkle": (0.44, 0.88, 0.9),
            "lHeel": (0.55, 0.90, 0.9), "rHeel": (0.45, 0.90, 0.9), "lFoot": (0.58, 0.91, 0.9),
            "rFoot": (0.42, 0.91, 0.9)}


class BodyBoxHands(unittest.TestCase):
    def test_hands_out_give_the_same_box(self):
        plain = _frame()
        hands = dict(plain, lPinky=(0.95, 0.05, 0.9), rPinky=(0.02, 0.99, 0.9), lIndex=(0.97, 0.60, 0.9),
                     rIndex=(0.01, 0.60, 0.9), lThumb=(0.90, 0.01, 0.9), rThumb=(0.05, 0.02, 0.9))
        for aspect in (None, 9 / 16):
            self.assertEqual(pose.body_box(hands, aspect), pose.body_box(plain, aspect))

    def test_hands_do_not_count_toward_the_visible_minimum(self):
        few = {k: v for k, v in _frame().items() if k in ("lShoulder", "rShoulder", "lHip", "rHip", "nose")}
        self.assertIsNone(pose.body_box(few))
        self.assertIsNone(pose.body_box(dict(few, lPinky=(0.6, 0.5, 0.9), lThumb=(0.6, 0.5, 0.9))))


if __name__ == "__main__":
    unittest.main()
