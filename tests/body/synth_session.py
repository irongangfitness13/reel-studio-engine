"""A reviewed session of synthetic clips, shared by the reference builder tests and the CLI test."""
from pathlib import Path

from reel_engine.body import review
from tests.body import synth


def session(tmp, front=True, side=True, load_kg=None):
    """A reviewed session of two synthetic clips (depth 0.65, 5 reps, height 1.80 m, bodyweight unless load_kg)."""
    data = {"goblet-front": synth.squat("front", depth=0.65, height_m=1.80),
            "goblet-side": synth.squat("side", depth=0.65, height_m=1.80, balanced=False)}
    videos = []
    for stem, wanted in (("goblet-front", front), ("goblet-side", side)):
        if wanted:
            path = Path(tmp) / f"{stem}.mov"
            path.write_bytes(b"")
            videos.append(path)
    session = Path(tmp) / "session"
    for video in videos:
        review.run_review([video], "goblet-squat", "auto", session, height_m=1.80, load_kg=load_kg,
                          pose_source=lambda p: data[Path(p).stem], log=lambda *a: None)
    return session
