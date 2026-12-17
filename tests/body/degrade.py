"""Pose-level degradations for tests: fake tilted, zooming, drifting or cropped phone footage.

Every function is pure and returns a new data dict in the pose.analyze shape
({"fps", "start", "frames": [{name: (x, y, v[, z])} | None]}). Landmarks keep their visibility and
z unless the function sets visibility to 0.0; None frames stay None. roll and zoom work in pixel
space (x times W, y times H); the others work in normalised frame units.
"""
import math
import random

TOES = ("lFoot", "rFoot")
LEGS = ("lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle")


def _map(data, fn):
    """Apply fn(name, xyvz, frame_index, n_frames) -> xyvz to every landmark of every non None frame."""
    frames, n = data["frames"], len(data["frames"])
    out = [None if f is None else {k: fn(k, v, i, n) for k, v in f.items()} for i, f in enumerate(frames)]
    return {**data, "frames": out}


def _with(lm, x=None, y=None, v=None):
    return (lm[0] if x is None else x, lm[1] if y is None else y, lm[2] if v is None else v) + tuple(lm[3:])


def _progress(i, n):
    return i / (n - 1) if n > 1 else 0.0


def roll(data, deg, size):
    """Rotate about the frame centre by deg in pixel space, positive clockwise on screen."""
    w, h = size
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))

    def fn(_, lm, i, n):
        x, y = lm[0] * w - w / 2, lm[1] * h - h / 2
        return _with(lm, (x * c - y * s + w / 2) / w, (x * s + y * c + h / 2) / h)
    return _map(data, fn)


def zoom(data, start, end, size):
    """Scale about the frame centre, the factor running linearly from start to end over the frames."""
    w, h = size

    def fn(_, lm, i, n):
        k = start + (end - start) * _progress(i, n)
        return _with(lm, ((lm[0] * w - w / 2) * k + w / 2) / w, ((lm[1] * h - h / 2) * k + h / 2) / h)
    return _map(data, fn)


def drift(data, dx, dy):
    """Translate by (dx * p, dy * p) in frame fractions, p running 0 to 1 over the frames."""
    def fn(_, lm, i, n):
        p = _progress(i, n)
        return _with(lm, lm[0] + dx * p, lm[1] + dy * p)
    return _map(data, fn)


def crop_feet(data, below_y):
    """Visibility 0.0 for any landmark lower than below_y."""
    return _map(data, lambda _, lm, i, n: _with(lm, v=0.0) if lm[1] > below_y else lm)


def crop_head(data, above_y):
    """Visibility 0.0 for any landmark higher than above_y."""
    return _map(data, lambda _, lm, i, n: _with(lm, v=0.0) if lm[1] < above_y else lm)


def lose(data, names, frac, seed):
    """Visibility 0.0 for the named landmarks on a frac share of the frames, chosen by seed."""
    n = len(data["frames"])
    hit = set(random.Random(seed).sample(range(n), round(frac * n)))
    return _map(data, lambda k, lm, i, _n: _with(lm, v=0.0) if i in hit and k in names else lm)


def shrink(data, factor, size):
    """Scale about the first frame's toe midpoint by factor (pixel space)."""
    w, h = size
    first = next(f for f in data["frames"] if f is not None)
    cx = sum(first[k][0] for k in TOES) / 2 * w
    cy = sum(first[k][1] for k in TOES) / 2 * h
    return _map(data, lambda _, lm, i, n: _with(lm, ((lm[0] * w - cx) * factor + cx) / w, ((lm[1] * h - cy) * factor + cy) / h))


def sink_toes(data, windows, cm, px_per_m, size):
    """Move both foot index landmarks down by cm (image space) in every frame whose time falls in one of the
    (t0, t1) windows: the side clip's toe that sinks at the bottom of a rep. Frame time is index / fps."""
    dy = cm / 100.0 * px_per_m / size[1]
    fps = data["fps"]

    def fn(k, lm, i, n):
        t = i / fps
        if k in TOES and any(a <= t <= b for a, b in windows):
            return _with(lm, y=lm[1] + dy)
        return lm
    return _map(data, fn)


def wobble(data, names, cm, seed, px_per_m, size):
    """Offset the image y of the named landmarks by a uniform random amount in [-cm, cm] (centimetres at px_per_m),
    a fresh draw per frame and landmark: a landmark the pose model guesses, like the far heel hidden behind the near leg."""
    band = cm / 100.0 * px_per_m / size[1]
    rng = random.Random(seed)
    return _map(data, lambda k, lm, i, n: _with(lm, y=lm[1] + rng.uniform(-band, band)) if k in names else lm)


def offset(data, names, cm, px_per_m, size):
    """Offset the image y of the named landmarks down by cm centimetres at px_per_m, every frame."""
    dy = cm / 100.0 * px_per_m / size[1]
    return _map(data, lambda k, lm, i, n: _with(lm, y=lm[1] + dy) if k in names else lm)


def stagger(data, side, inches, px_per_m, size, look_down=0.3):
    """One foot ahead of the other: the side's heel, foot index and ankle sit lower in the image by inches * look_down."""
    return offset(data, (side + "Heel", side + "Foot", side + "Ankle"), inches * look_down * 2.54, px_per_m, size)


def off_square(data, deg, size):
    """A level phone that is not square to the client: the near foot projects lower than the far one, so the toe
    line slopes deg degrees while the hip and shoulder lines stay level (as the oblique clip of 2026-12-16 read,
    toe line 25 degrees with the hips at 2). Lowers the left heel, foot index and ankle by the first frame's toe
    span times tan(deg)."""
    first = next(lm for lm in data["frames"] if lm and lm.get("lFoot") and lm.get("rFoot"))
    span = abs(first["lFoot"][0] - first["rFoot"][0]) * size[0]
    dy = span * math.tan(math.radians(deg)) / size[1]
    return _map(data, lambda k, lm, i, n: _with(lm, y=lm[1] + dy) if k in ("lHeel", "lFoot", "lAnkle") else lm)
