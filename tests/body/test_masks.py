"""Person masks tracked with MediaPipe over the stretches a lesson uses.

    BODY_ENGINEER_FOOTAGE=<folder with goblet-side.mov> python -m unittest tests.body.test_masks
"""
import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import numpy as np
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


class NoPersonTests(unittest.TestCase):       # a stubbed landmarker: no footage needed
    def test_a_dropout_holds_the_earlier_mask_and_the_first_is_white(self):
        try:                              # a headless Linux without libEGL: MediaPipe's images and vision tasks cannot load
            import mediapipe as mp
            from mediapipe.tasks.python import vision
            mp.Image(image_format=mp.ImageFormat.SRGB, data=np.zeros((2, 2, 3), np.uint8))
        except OSError as e:
            self.skipTest(f"MediaPipe cannot load here ({e})")
        left = np.zeros((4, 6), np.float32); left[:, :3] = 1.0
        found = iter([None, left, None])         # no person, a person, a dropout
        result = lambda m: SimpleNamespace(segmentation_masks=[] if m is None else [SimpleNamespace(numpy_view=lambda: m)])
        lm = mock.MagicMock()
        lm.__enter__.return_value = lm
        lm.detect_for_video.side_effect = lambda img, ms: result(next(found))
        frames = [(i / 15, np.zeros((4, 6, 3), np.uint8)) for i in range(3)]
        tmp = Path(tempfile.mkdtemp())
        with mock.patch.object(vision.PoseLandmarker, "create_from_options", return_value=lm), \
                mock.patch.object(masks.media, "frames_rgb", return_value=iter(frames)):
            z = masks.track("clip.mp4", "model.task", [(0.0, 0.2)], tmp / "m.zip")
        s = masks.load(z, tmp / "a")
        self.assertEqual(len(s), 3)
        first, person, dropout = (np.asarray(Image.open(p)) for _, p in s)
        self.assertTrue((first == 255).all())
        self.assertEqual(person[:, :3].min(), 255); self.assertEqual(person[:, 3:].max(), 0)
        self.assertTrue((dropout == person).all())


if __name__ == "__main__":
    unittest.main()
