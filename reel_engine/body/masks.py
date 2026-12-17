"""Person masks for the lesson's background dim.

MediaPipe PoseLandmarker, with segmentation masks on, runs at 15 samples a second over the stretches of
source video a lesson uses. Each sample is an 8-bit greyscale PNG (255 = person), 640 pixels wide, kept
with a manifest in one zip: {"fps": 15, "samples": [{"t": source seconds, "png": name}]}.
"""
import io
import json
import tempfile
import zipfile
from pathlib import Path

from PIL import Image

from .. import media


def cache_path(job, video):
    """Where the masks for a video are cached."""
    return job.cache_file("masks", video, "v1").with_suffix(".zip")


def merge_ranges(ranges):
    """Sorted [a, b] ranges with the overlapping ones joined."""
    out = []
    for a, b in sorted((float(a), float(b)) for a, b in ranges):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def _read(zip_path):
    """{round(t, 4): (t, png bytes)} of a mask zip, or {} when there is none."""
    if not Path(zip_path).exists():
        return {}
    with zipfile.ZipFile(zip_path) as z:
        m = json.loads(z.read("manifest.json"))
        return {round(float(s["t"]), 4): (float(s["t"]), z.read(s["png"])) for s in m["samples"]}


def track(video, model_path, ranges, out_zip, fps=15, width=640):
    """Track person masks over each range of the video and write them to out_zip. Samples already in the
    zip are kept and not tracked again; the new ones are added. A sample where no person is found reuses the
    mask of the nearest earlier sample (one already in the zip counts), so a brief detection dropout does not
    flicker; with no earlier sample it is all white, which dims nothing. Returns out_zip."""
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    out_zip = Path(out_zip)
    have = _read(out_zip)
    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path)),
        running_mode=vision.RunningMode.VIDEO, num_poses=1, output_segmentation_masks=True,
        min_pose_detection_confidence=0.5, min_tracking_confidence=0.5)
    for a, b in merge_ranges(ranges):
        if all(round(a + i / fps, 4) in have for i in range(int((b - a) * fps))):
            continue                                   # every sample of this stretch is already tracked
        with media.quiet_native_logs(), vision.PoseLandmarker.create_from_options(opts) as lm:
            for i, (t, rgb) in enumerate(media.frames_rgb(video, fps, width, a, b)):
                r = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb.copy()),
                                        round(i * 1000 / fps) + 1)
                if round(t, 4) in have:
                    continue
                if r.segmentation_masks:
                    m = r.segmentation_masks[0].numpy_view().squeeze()
                    buf = io.BytesIO()
                    Image.fromarray((m * 255).astype("uint8")).save(buf, "PNG")
                    png = buf.getvalue()
                else:                                  # no person found: hold the nearest earlier mask
                    earlier = [k for k in have if k < round(t, 4)]
                    if earlier:
                        png = have[max(earlier)][1]
                    else:
                        buf = io.BytesIO()
                        Image.new("L", (rgb.shape[1], rgb.shape[0]), 255).save(buf, "PNG")
                        png = buf.getvalue()
                have[round(t, 4)] = (t, png)
    samples = sorted(have.values(), key=lambda s: s[0])
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_zip.with_suffix(".part")
    with zipfile.ZipFile(tmp, "w") as z:
        for i, (_, png) in enumerate(samples):
            z.writestr(f"m{i:05d}.png", png)
        z.writestr("manifest.json", json.dumps({"fps": fps, "samples": [{"t": t, "png": f"m{i:05d}.png"}
                                                                         for i, (t, _) in enumerate(samples)]}))
    tmp.replace(out_zip)
    return out_zip


def load(zip_path, work):
    """A mask zip -> [(t, png path)] sorted by source time, the PNGs extracted into a new folder under work."""
    Path(work).mkdir(parents=True, exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="masks-", dir=work))
    with zipfile.ZipFile(zip_path) as z:
        z.extractall(folder)
        m = json.loads(z.read("manifest.json"))
    return sorted(((float(s["t"]), folder / s["png"]) for s in m["samples"]), key=lambda s: s[0])
