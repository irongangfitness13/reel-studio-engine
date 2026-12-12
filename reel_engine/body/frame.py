"""The feet as the reference frame: per-frame scale, roll and anchor from the feet.

  FootFrame(data, size, view, window, px_per_m)

A phone that tilts, zooms or drifts moves every landmark together; the feet stay planted on the
floor, so they tell us what the camera did. Every pose frame (data["start"] + k / fps) is sampled
once and stores, in pixels (x * width, y * height with size = (width_px, height_px)):

  front: span = lFoot to rFoot distance; roll = the toe line's angle off the image horizontal,
         atan2(lFoot.y - rFoot.y, lFoot.x - rFoot.x) in degrees (the client's left foot is on the
         image right, so a level line reads 0), folded into (-90, 90];
  side:  span = heel to foot index of each seen side (heel and foot index both visible), averaged;
         roll = the foot line's angle off the image horizontal (heel to foot index of each seen side,
         folded into (-90, 90], averaged), used over the standing window only: the foot is flat on the
         floor while standing (the shank is not vertical, so it cannot be the reference);
  both:  anchor = the foot index midpoint of the seen sides (front: both toes).

Roll sign: positive is clockwise on screen (y down), as tests/body/degrade.roll; xy undoes it by
rotating each landmark about the anchor by -roll. Each raw series is smoothed by a centred median
over WINDOW_S; a frame whose window holds no readable value takes the nearest median within
WINDOW_S, else None. A roll under DEAD_ZONE_DEG is left alone (camera levels are not that exact and
a small rotation would only add noise). The span ratio is clamped to CLAMP; past it the reads fall
back to the standing scale and drift() still reports the raw ratio, so the moved warning can fire.
"""
import math
import statistics

from .. import pose
from . import geometry as g
from .reads import pt

DEAD_ZONE_DEG = 3.0          # rolls smaller than this are not corrected
WINDOW_S = 0.5               # centred median window for span, roll and anchor
CLAMP = (0.6, 1.6)           # span / standing span outside this falls back to the standing scale
M_TO_IN = 39.37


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
    def __init__(self, data, size, view, window, px_per_m):
        self.size, self.view, self.window, self.px_per_m = size, view, window, px_per_m
        self.start, self.fps = data["start"], data["fps"]
        n = len(data["frames"])
        self.times = [self.start + k / self.fps for k in range(n)]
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
        if view == "front":
            self.corrected = any(r is not None and abs(r) >= DEAD_ZONE_DEG for r in self._roll)
        else:
            self.corrected = abs(self.standing_roll) >= DEAD_ZONE_DEG

    def _raw(self, lm):
        """(span px, roll deg, anchor (x, y) px) for one frame, each None when it cannot be read."""
        W, H = self.size
        px = lambda q: (q[0] * W, q[1] * H)
        if self.view == "front":
            l, r = _seen(lm, "lFoot"), _seen(lm, "rFoot")
            if not (l and r):
                return None, None, None
            l, r = px(l), px(r)
            roll = _fold(math.degrees(math.atan2(l[1] - r[1], l[0] - r[0])))
            return math.dist(l, r), roll, _mean((l, r))
        spans, rolls, toes = [], [], []
        for c in "lr":
            heel, toe = _seen(lm, c + "Heel"), _seen(lm, c + "Foot")
            if heel and toe:
                (hx, hy), (tx, ty) = px(heel), px(toe)
                spans.append(math.dist((hx, hy), (tx, ty)))
                rolls.append(_fold(math.degrees(math.atan2(ty - hy, tx - hx))))
                toes.append((tx, ty))
        if not spans:
            return None, None, None
        return sum(spans) / len(spans), sum(rolls) / len(rolls), _mean(toes)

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
        """Span over the standing span, clamped to CLAMP; 1.0 when either is unreadable."""
        r = self._raw_ratio(t)
        return 1.0 if r is None else min(max(r, CLAMP[0]), CLAMP[1])

    def ppm_at(self, t):
        """Pixels per metre at t: the standing scale moved with the toe span, or the standing scale
        itself when the span ratio is past the clamp."""
        r = self._raw_ratio(t)
        if r is not None and not CLAMP[0] <= r <= CLAMP[1]:
            return self.px_per_m
        return self.px_per_m * self.ratio_at(t)

    def roll_at(self, t):
        """Degrees to undo at t: 0.0 inside the dead zone; front, the median roll at t; side, the standing roll."""
        if not self.corrected:
            return 0.0
        if self.view != "front":
            return self.standing_roll
        roll = self._roll[self._k(t)] if self.times else None
        return self.standing_roll if roll is None else roll

    def anchor_at(self, t):
        return self._anchor[self._k(t)] if self.times else None

    def xy(self, lm, name, t):
        """The landmark in pixels with the roll undone: rotated about the anchor at t by -roll.
        t None means the standing landmarks (standing roll and anchor; 0 roll inside the dead zone)."""
        W, H = self.size
        q = pt(lm, name)
        x, y = q[0] * W, q[1] * H
        if t is None:
            roll, anchor = (self.standing_roll if self.corrected else 0.0), self.standing_anchor
        else:
            roll, anchor = self.roll_at(t), self.anchor_at(t)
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
        A side view's roll is read standing only, so its roll_deg is 0.0. Zeros when unreadable."""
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
