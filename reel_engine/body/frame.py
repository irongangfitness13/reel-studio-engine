"""The feet as the reference frame: per-frame scale, roll and anchor from the feet.

  FootFrame(data, size, view, window, px_per_m, scale_from="feet")

A phone that tilts, zooms or drifts moves every landmark together; the feet stay planted on the
floor, so they tell us what the camera did. Every pose frame (data["start"] + k / fps) is sampled
once and stores, in pixels (x * width, y * height with size = (width_px, height_px)):

  front: span = lFoot to rFoot distance; roll = the toe line's angle off the image horizontal,
         atan2(lFoot.y - rFoot.y, lFoot.x - rFoot.x) in degrees (the client's left foot is on the
         image right, so a level line reads 0), folded into (-90, 90]. Only the standing roll (the
         median over the standing window) is applied, the same to every frame: the per-frame toe line
         moves with the squat itself (about 4 degrees between standing and the bottom on a tripod clip,
         2026-12-13), so it cannot tell the camera from the feet once the client moves;
  side:  span = heel to foot index of each seen side (heel and foot index both visible), averaged;
         roll = 0.0 for every readable frame, never read from the image: the side foot line slopes by
         perspective on a level camera (the lens sits above the floor), so it cannot tell a tilted phone
         from a level one (Josh's ruling of 2026-12-13). A side view is never rotated; its tilt warning comes from standing_lean (footage.SIDE_TILTED).
         The span and anchor are measured for drift() only; a side view's scale is the standing scale
         in every frame and its reads are taken against the standing positions (Josh's ruling 2026-12-13: on his
         tripod clip the foot index sinks about 2.5 cm in the image at the bottom of a rep). per_frame is False:
         ratio_at is 1.0, ppm_at is px_per_m and anchor_at is standing_anchor for every t;
         near_side is the side facing the camera over the standing window: the higher mean visibility of its
         heel, foot index and ankle, a tie (under NEAR_VIS_MARGIN) going to the smaller median ankle z, else "r";
         standing_lean is that side's ankle to hip line off the image vertical in degrees over the standing window
         (median, positive when the hip sits to the image right of the ankle). Both are None for a front view and when scale_from != "feet";
  both:  anchor = the foot index midpoint of the seen sides (front: both toes).

Roll sign: positive is clockwise on screen (y down), as tests/body/degrade.roll; xy undoes it by
rotating each landmark about the anchor by -roll. Each raw series is smoothed by a centred median
over WINDOW_S; a frame whose window holds no readable value takes the nearest median within
WINDOW_S, else None. A standing roll under RAMP_FROM_DEG is left alone (camera levels are not that
exact and a small rotation would only add noise); from RAMP_FROM_DEG to DEAD_ZONE_DEG the roll is applied in
proportion (applied_roll: roll * (|roll| - RAMP_FROM_DEG) / (DEAD_ZONE_DEG - RAMP_FROM_DEG)), and at DEAD_ZONE_DEG
and past it in full. A client standing with one foot ahead of the other makes the toe line read as a roll, so
the front view also reads the standing hip and shoulder lines (standing_hip_roll, standing_shoulder_roll); when
both differ from the toe line by more than STAGGER_DEG the toe line is not applied (the hips and shoulders may
veto the toe line, never replace it). How far the toe line is off then says why: a foot a toe length ahead moves
it by a few degrees at most, while a level phone that is not square to the client projects the near toe well below
the far one (25 degrees on the oblique clip of 2026-12-16, hips at 2), so past OFF_SQUARE_DEG the veto is
off_square (the camera), under it staggered (the feet). Frames outside the standing window (a stepping foot
on the walk in) never switch the correction on. The per-frame roll series feeds drift() only. The span
ratio is clamped to CLAMP; past it the reads fall back to the standing scale and drift() still reports
the raw ratio, so the moved warning can fire.

No feet reference: when the fit's scale did not come from the feet (scale_from "hips-head" or "hips-ankle",
fit.estimate_fit), the feet are cut off or hidden while standing, and the toes it does see now and then sit at
the frame edge, so they cannot tell what the camera did. The feet frame is then off: ratio_at is 1.0 and
ppm_at is px_per_m for every t; standing_span, standing_anchor and anchor_at are None; standing_roll is 0.0,
corrected False and roll_at 0.0; drift is all zeros; xy returns the landmark as filmed. The feet-cut warning
(footage.FEET_CUT) stands alone.
"""
import math
import statistics

from .. import pose
from . import geometry as g
from .reads import pt

DEAD_ZONE_DEG = 3.0          # rolls smaller than this are not corrected
RAMP_FROM_DEG = 2.0          # a standing roll under this is not corrected; from here to DEAD_ZONE_DEG it ramps in
STAGGER_DEG = 2.0            # front: the toe line is not applied when the hip and shoulder lines both differ by more
OFF_SQUARE_DEG = 8.0         # front: a vetoed toe line past this is the camera off square, not a staggered stance
WINDOW_S = 0.5               # centred median window for span, roll and anchor
CLAMP = (0.6, 1.6)           # span / standing span outside this falls back to the standing scale
NEAR_VIS_MARGIN = 0.02       # side view: visibility gap under this is a tie, and depth picks the near side
M_TO_IN = 39.3701           # inches per metre


def _seen(lm, name):
    q = (lm or {}).get(name)
    return (q[0], q[1]) if q and q[2] > g.VISIBLE else None


def _fold(deg):
    """A line's angle in (-90, 90]: the same line read from either end."""
    while deg > 90:
        deg -= 180
    while deg <= -90:
        deg += 180
    return deg


def _mean(pts):
    return (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))


def _median(vals):
    vals = [v for v in vals if v is not None]
    return statistics.median(vals) if vals else None


def _median_xy(pts):
    pts = [p for p in pts if p is not None]
    return (statistics.median(p[0] for p in pts), statistics.median(p[1] for p in pts)) if pts else None


class FootFrame:
    def __init__(self, data, size, view, window, px_per_m, scale_from="feet"):
        self.size, self.view, self.window, self.px_per_m = size, view, window, px_per_m
        self.start, self.fps = data["start"], data["fps"]
        n = len(data["frames"])
        self.times = [self.start + k / self.fps for k in range(n)]
        # Per-frame scale and anchor are applied to the front view with a feet reference only (module docstring).
        self.per_frame = view == "front" and scale_from == "feet"
        if scale_from != "feet":          # no feet reference (module docstring): standing scale, no anchor, no roll
            self._span = self._roll = self._anchor = [None] * n
            self.standing_span = self.standing_anchor = None
            self.standing_roll, self.corrected = 0.0, False
            self.standing_hip_roll = self.standing_shoulder_roll = None
            self.staggered = self.off_square = False
            self.near_side = self.standing_lean = None
            return
        raw = [self._raw(pose.at(data, t)) for t in self.times]
        raw_span = [r[0] for r in raw]
        raw_roll = [r[1] for r in raw]
        raw_anchor = [r[2] for r in raw]
        self._span = self._smooth(raw_span, _median)
        self._roll = self._smooth(raw_roll, _median)
        self._anchor = self._smooth(raw_anchor, _median_xy)
        t0, t1 = window
        inside = [k for k, t in enumerate(self.times) if t0 - 1e-9 <= t <= t1 + 1e-9]
        self.standing_span = _median([raw_span[k] for k in inside])
        roll = _median([raw_roll[k] for k in inside])
        self.standing_roll = 0.0 if roll is None else roll
        self.standing_anchor = _median_xy([raw_anchor[k] for k in inside])
        lms = [pose.at(data, self.times[k]) for k in inside]
        self.standing_hip_roll = self.standing_shoulder_roll = None
        if view == "front":
            self.standing_hip_roll = self._body_roll(lms, "lHip", "rHip")
            self.standing_shoulder_roll = self._body_roll(lms, "lShoulder", "rShoulder")
        h, sh = self.standing_hip_roll, self.standing_shoulder_roll
        vetoed = (view == "front" and abs(self.standing_roll) >= RAMP_FROM_DEG
                  and h is not None and sh is not None
                  and abs(self.standing_roll - h) > STAGGER_DEG and abs(self.standing_roll - sh) > STAGGER_DEG)
        self.off_square = vetoed and abs(self.standing_roll) > OFF_SQUARE_DEG
        self.staggered = vetoed and not self.off_square
        # Only the front view's standing roll is corrected; a side view's roll is never read (see _raw).
        self.corrected = view == "front" and self.applied_roll() != 0.0
        self.near_side = self.standing_lean = None
        if view == "side":
            self.near_side = self._near_side(lms)
            self.standing_lean = self._lean(lms, self.near_side)

    def _body_roll(self, lms, left, right):
        """Median angle (degrees, folded, pixels) of the line from the right to the left landmark over the frames."""
        W, H = self.size
        out = []
        for lm in lms:
            a, b = _seen(lm, left), _seen(lm, right)
            if a and b:
                out.append(_fold(math.degrees(math.atan2((a[1] - b[1]) * H, (a[0] - b[0]) * W))))
        return _median(out)

    def applied_roll(self):
        """Degrees roll_at and xy undo: 0.0 when staggered, off square or under RAMP_FROM_DEG, the full standing
        roll at or past DEAD_ZONE_DEG, a linear ramp between."""
        if self.view != "front" or self.staggered or self.off_square:
            return 0.0
        a = abs(self.standing_roll)
        if a < RAMP_FROM_DEG:
            return 0.0
        if a >= DEAD_ZONE_DEG:
            return self.standing_roll
        return self.standing_roll * (a - RAMP_FROM_DEG) / (DEAD_ZONE_DEG - RAMP_FROM_DEG)

    @staticmethod
    def _near_side(lms):
        """The side facing the camera: higher mean visibility of heel, foot index and ankle over the frames
        (a landmark or frame that is absent counts 0.0), a tie going to the smaller median ankle z, else "r"."""
        vis = {}
        for c in "lr":
            vals = [((lm or {}).get(c + n) or (0, 0, 0.0))[2] for lm in lms for n in ("Heel", "Foot", "Ankle")]
            vis[c] = sum(vals) / len(vals) if vals else 0.0
        if abs(vis["l"] - vis["r"]) >= NEAR_VIS_MARGIN:
            return "l" if vis["l"] > vis["r"] else "r"
        z = {c: _median([q[3] for lm in lms for q in [(lm or {}).get(c + "Ankle")] if q and len(q) > 3])
             for c in "lr"}
        if z["l"] is None or z["r"] is None:
            return "r"
        return "l" if z["l"] < z["r"] else "r"

    def _lean(self, lms, side):
        """Degrees the near ankle to hip line leans off the image vertical, median over the frames where both
        are seen; positive when the hip is to the image right of the ankle. None when nothing is readable."""
        W, H = self.size
        vals = []
        for lm in lms:
            a, h = _seen(lm, side + "Ankle"), _seen(lm, side + "Hip")
            if a and h:
                vals.append(math.degrees(math.atan2((h[0] - a[0]) * W, -(h[1] - a[1]) * H)))
        return _median(vals)

    def _raw(self, lm):
        """(span px, roll deg, anchor (x, y) px) for one frame, each None when it cannot be read.
        A side view's roll is 0.0 whenever the span is readable: its foot line is not read for level."""
        W, H = self.size
        px = lambda q: (q[0] * W, q[1] * H)
        if self.view == "front":
            l, r = _seen(lm, "lFoot"), _seen(lm, "rFoot")
            if not (l and r):
                return None, None, None
            l, r = px(l), px(r)
            roll = _fold(math.degrees(math.atan2(l[1] - r[1], l[0] - r[0])))
            return math.dist(l, r), roll, _mean((l, r))
        spans, toes = [], []
        for c in "lr":
            heel, toe = _seen(lm, c + "Heel"), _seen(lm, c + "Foot")
            if heel and toe:
                (hx, hy), (tx, ty) = px(heel), px(toe)
                spans.append(math.dist((hx, hy), (tx, ty)))
                toes.append((tx, ty))
        if not spans:
            return None, None, None
        return sum(spans) / len(spans), 0.0, _mean(toes)

    def _smooth(self, vals, med):
        """Centred medians over WINDOW_S; an empty window takes the nearest median within WINDOW_S."""
        half = WINDOW_S / 2
        out = []
        for t in self.times:
            out.append(med([v for v, u in zip(vals, self.times) if abs(u - t) <= half + 1e-9]))
        filled = []
        for k, t in enumerate(self.times):
            if out[k] is not None:
                filled.append(out[k]); continue
            near = [(abs(u - t), j) for j, u in enumerate(self.times)
                    if out[j] is not None and abs(u - t) <= WINDOW_S + 1e-9]
            filled.append(out[min(near)[1]] if near else None)
        return filled

    def _k(self, t):
        return max(0, min(len(self.times) - 1, round((t - self.start) * self.fps)))

    def span_at(self, t):
        return self._span[self._k(t)] if self.times else None

    def _raw_ratio(self, t):
        span = self.span_at(t)
        return None if span is None or not self.standing_span else span / self.standing_span

    def ratio_at(self, t):
        """Span over the standing span, clamped to CLAMP; 1.0 when either is unreadable or not per_frame."""
        if not self.per_frame:
            return 1.0
        r = self._raw_ratio(t)
        return 1.0 if r is None else min(max(r, CLAMP[0]), CLAMP[1])

    def ppm_at(self, t):
        """Pixels per metre at t: the standing scale moved with the toe span, or the standing scale
        itself when the span ratio is past the clamp or the frame is not per_frame."""
        if not self.per_frame:
            return self.px_per_m
        r = self._raw_ratio(t)
        if r is not None and not CLAMP[0] <= r <= CLAMP[1]:
            return self.px_per_m
        return self.px_per_m * self.ratio_at(t)

    def roll_at(self, t):
        """Degrees to undo at t: front, applied_roll() for every t; side, always 0.0. The per-frame toe line is
        not applied: it moves with the squat itself."""
        return self.applied_roll()

    def anchor_at(self, t):
        """The toe anchor at t; the standing anchor for every t when not per_frame (side view, or no feet reference)."""
        if not self.per_frame:
            return self.standing_anchor
        return self._anchor[self._k(t)] if self.times else None

    def xy(self, lm, name, t):
        """The landmark in pixels with the roll undone: rotated about the anchor at t by -roll.
        The roll is the standing roll either way (roll_at: 0.0 when not corrected, always for a side view);
        t None means the standing landmarks, about the standing anchor, else about anchor_at(t)."""
        W, H = self.size
        q = pt(lm, name)
        x, y = q[0] * W, q[1] * H
        roll = self.applied_roll()
        anchor = self.standing_anchor if t is None else self.anchor_at(t)
        if not roll:
            return x, y
        cx, cy = anchor or (W / 2, H / 2)
        a = math.radians(-roll)
        c, s = math.cos(a), math.sin(a)
        dx, dy = x - cx, y - cy
        return cx + dx * c - dy * s, cy + dx * s + dy * c

    def drift(self, t0, t1):
        """How far the camera moved against the standing frame over [t0, t1]: the anchor's largest
        distance in inches, the largest raw span ratio change and (front) the largest roll change.
        The front roll change comes from the per-frame toe line, which is reported but never applied (nothing
        warns on it). A side view's roll is never read, so its roll_deg is 0.0. Zeros when unreadable."""
        anchor_in = scale = roll_deg = 0.0
        for k, t in enumerate(self.times):
            if not t0 - 1e-9 <= t <= t1 + 1e-9:
                continue
            a = self._anchor[k]
            if a is not None and self.standing_anchor is not None and self.px_per_m:
                anchor_in = max(anchor_in, math.dist(a, self.standing_anchor) / self.px_per_m * M_TO_IN)
            r = self._raw_ratio(t)
            if r is not None:
                scale = max(scale, abs(r - 1))
            if self.view == "front" and self._roll[k] is not None:
                roll_deg = max(roll_deg, abs(self._roll[k] - self.standing_roll))
        return {"anchor_in": anchor_in, "scale": scale, "roll_deg": roll_deg}
