"""Person masks tracked with MediaPipe over the stretches a lesson uses.

    BODY_ENGINEER_FOOTAGE=<folder with goblet-side.mov> python -m unittest tests.body.test_masks
"""
import os
import tempfile
import unittest
from pathlib import Path

from PIL import Image

from reel_engine.body import masks


@unittest.skipUnless(os.environ.get("BODY_ENGINEER_FOOTAGE") and Path("assets/models/pose_landmarker_full.task").exists(), "needs footage and the pose model")
class MaskTrackTests(unittest.TestCase):     # a synthetic clip holds no person, so this runs on the coach's footage only
    def test_masks_cover_the_person_and_merge(self):
        src = Path(os.environ["BODY_ENGINEER_FOOTAGE"]) / "goblet-side.mov"; model = Path("assets/models/pose_landmarker_full.task"); tmp = Path(tempfile.mkdtemp())
        z = masks.track(src, model, [(7.0, 7.5)], tmp / "m.zip"); s1 = masks.load(z, tmp / "a")
        self.assertIn(len(s1), (7, 8)); self.assertAlmostEqual(s1[0][0], 7.0, delta=1e-6)      # 15 per second over 0.5 s
        im = Image.open(s1[0][1]); self.assertEqual(im.mode, "L"); self.assertEqual(im.size[0], 640)
        self.assertGreater(sum(1 for px in im.getdata() if px > 128), 2000)
        masks.track(src, model, [(7.0, 7.5), (8.0, 8.2)], z); s2 = masks.load(z, tmp / "b")
        self.assertEqual([t for t, _ in s2 if t < 7.9], [t for t, _ in s1]); self.assertTrue(any(t >= 8.0 for t, _ in s2))


if __name__ == "__main__":
    unittest.main()
