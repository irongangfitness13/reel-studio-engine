"""The footage check: what the filming cost, in plain words the coach can act on.

  body_found(data) -> bool
  check(data, size, window, found_reps, view, fit, frame) -> dict

body_found is the one refusal: under MIN_BODY_FRAMES of the pose frames hold a visible hip, and the
review stops with NO_BODY. Everything else reviews, and check() names what went wrong:

  roll_deg         the front view's standing roll from the feet frame (frame.FootFrame.standing_roll), whole
                   degrees; a side view's is 0 and never warns (its foot line slopes by perspective, 2026-12-13)
  body_frac        the standing body height in pixels (fit px_per_m * height_m) over the frame height
  scale_drift      the largest change of the toe span against standing over the set (a ratio); side view: over the
                   standing moments between reps (else the whole set, with fewer than 2 reps or no usable gap)
  anchor_drift_in  the largest move of the toe anchor against standing over the set, in inches
                   (the moved warning quotes the larger of this and scale_drift times the standing toe span,
                   in inches, so a phone that moves straight toward the client never reads "about 0 inches");
                   a side view is measured by moved(): the toe anchor only in the standing moments between reps
                   (the toes sink at the bottom of every rep), and its warning is MOVED_SIDE: the hip drop and heel
                   lift reads are dropped, the other reads are kept but less exact (a side view is never corrected, Josh
                   2026-12-13)
  lost_frac        the share of the set's pose frames missing any NEEDED landmark (front view); a side view's
                   reads take whichever leg is seen, so there a frame is lost only when neither side's
                   hip, knee, ankle and shoulder (SIDE_CHAIN) are all seen
  staggered        the front view's toe line disagrees with both the hip and shoulder lines (one foot ahead of the
                   other): the roll is not applied and STAGGERED warns in place of the tilt warnings
  off_square       the same disagreement with the toe line past frame.OFF_SQUARE_DEG: a level phone that is not
                   square to the client, not the feet (2026-12-16 clips); the roll is not applied and OFF_SQUARE
                   warns in place of STAGGERED and the tilt warnings
  lean_deg         the side view's standing lean: the near side's ankle to hip line off the image vertical, whole
                   signed degrees (frame.FootFrame.standing_lean); None for a front view or when unreadable
  standing_still   the fit's standing window held the hips still (fit._spread under fit.STABLE)
  scale_from       where the fit's scale came from: "feet", "hips-head" or "hips-ankle"
  warnings         one sentence per check that fired, in the order of the spec's table

"The set" is from the first rep's start to the last rep's end (the whole clip with no reps). Warning
text is inches, whole degrees and whole percents, with no dashes: it is coach copy and never reaches
the lesson.
"""
import math

from . import fit as fit_mod
from . import geometry as g
from .frame import M_TO_IN, _median, _median_xy

MIN_BODY_FRAMES = 0.5        # share of frames with a body (a visible hip) below which the review refuses
TOO_FAR = 0.35               # standing body height under this share of the frame height
TILT_DEG = 3.0               # standing roll from here to TILT_A_LOT_DEG: tilted (corrected)
TILT_A_LOT_DEG = 10.0        # over this: tilted a lot
SIDE_LEAN_DEG = 4.0          # side view: the near side's standing ankle to hip line past this many degrees off vertical
MOVED_IN = 1.0               # toe anchor moved more than this many inches over the set
MOVED_SCALE = 0.10           # or the toe span changed by more than this share
MOMENT_MIN_FRAMES = 3        # a side view's standing moment (a gap between reps) needs this many readable anchors
LOST = 0.25                  # needed landmarks unseen in more than this share of the set's frames
NEEDED = ("lHip", "rHip", "lKnee", "rKnee", "lAnkle", "rAnkle", "lShoulder", "rShoulder")
SIDE_CHAIN = ("Hip", "Knee", "Ankle", "Shoulder")    # side view: one side's chain, "l" or "r", is enough

NO_BODY = "No body found in most of the clip; film the whole body with the phone still."
FEET_CUT = ("The feet are cut off or hidden while standing. Scale comes from the hips and head, which is less "
            "exact, and the foot and heel reads are off.")
HEAD_CUT = "The head is cut off while standing. Scale comes from the hips and ankles, which is less exact."
TOO_FAR_TEXT = ("Filmed from too far away: the body fills {n}% of the frame. Move the phone closer or zoom in; "
                "small shifts will be missed.")
NOT_STILL = ("No still standing moment before the first rep. Stand still for a second before the set; scale and "
             "posture are taken from the stillest second instead.")
TILTED = "Phone tilted about {n} degrees; angles are corrected from the feet."
STAGGERED = ("One foot is ahead of the other while standing, so the phone's level could not be read from the "
             "feet. Angles are not corrected. Line the toes up before the set.")
OFF_SQUARE = ("The phone is off to one side, not straight in front, so the phone's level could not be read from "
              "the feet. Angles are not corrected. Film straight on next time.")
SIDE_OFF_SQUARE_DEG = 20.0      # a side view this many degrees or more off square gets the warning below
SIDE_OFF_SQUARE = ("The phone was about {deg} degrees off square. The side reads are less exact. Film straight from "
                   "the side next time.")
NO_CAMERA_YAW = "Could not see the feet, head and shoulders clearly"    # the camera estimate's no pairs fallback
TILTED_A_LOT = "Phone tilted about {n} degrees. Angles are corrected from the feet, but level the phone next time."
SIDE_TILTED = ("The phone may be tilted about {n} degrees (or the body leans while standing). A side view's angles "
               "are not corrected; level the phone next time.")
MOVED = ("The phone (or the feet) moved during the set by about {n} {inches}. Distances are rescaled frame by frame. "
         "Angles are not levelled again.")
MOVED_SIDE = ("The phone (or the feet) moved during the set by about {n} {inches}. The hip drop and heel lift reads "
              "are dropped. The other reads are less exact. Keep both still next time.")
TRACKING_LOST = ("Tracking lost the body for {n}% of the set. Dark room, baggy clothes or something in front of the "
                 "legs; the affected reads are dropped.")


def _seen(fr, name):
    q = (fr or {}).get(name)
    return bool(q) and q[2] > g.VISIBLE


def body_found(data):
    """At least MIN_BODY_FRAMES of the pose frames are there and show a hip."""
    frames = data["frames"]
    found = sum(1 for fr in frames if fr and (_seen(fr, "lHip") or _seen(fr, "rHip")))
    return bool(frames) and found >= MIN_BODY_FRAMES * len(frames)


def _set_span(data, found_reps):
    if found_reps:
        return found_reps[0]["start"], found_reps[-1]["end"]
    return data["start"], data["start"] + (len(data["frames"]) - 1) / data["fps"]


def _tracked(fr, view):
    """Front view: every NEEDED landmark seen. Side view: one side's whole SIDE_CHAIN seen (the far leg hides
    behind the near one, and the side reads take whichever of a pair is seen)."""
    if not fr:
        return False
    if view == "side":
        return any(all(_seen(fr, s + name) for name in SIDE_CHAIN) for s in ("l", "r"))
    return all(_seen(fr, name) for name in NEEDED)


def _lost_frac(data, t0, t1, view="front"):
    """Share of the pose frames in [t0, t1] that are not _tracked for the view (an empty frame counts as lost)."""
    n = lost = 0
    for k, fr in enumerate(data["frames"]):
        t = data["start"] + k / data["fps"]
        if t0 - 1e-9 <= t <= t1 + 1e-9:
            n += 1
            lost += not _tracked(fr, view)
    return lost / n if n else 0.0


def moved_text(n, view):
    """The moved warning for n whole inches: "about 1 inch", else "about n inches". MOVED_SIDE for a side view
    (it tells the coach the hip drop and heel lift reads are dropped and the others less exact), else MOVED."""
    text = MOVED_SIDE if view == "side" else MOVED
    return text.format(n=n, inches="inch" if n == 1 else "inches")


def moved(frame, data, found_reps):
    """Did the phone (or the feet) move: {"fired", "anchor_in", "scale"}. Front view: frame.drift over the set.
    Side view with 2 or more reps: the standing moments (each gap between reps, nothing after the last rep; the
    standing window is the reference, not a moment); each moment's median smoothed anchor and span, against
    standing, over the moments holding at least MOMENT_MIN_FRAMES readable anchors. No such moment (fewer than 2
    reps, or reps that touch): the whole set, as the front does."""
    t0, t1 = _set_span(data, found_reps)
    anchor_in = scale = 0.0
    sa = frame.standing_anchor
    if sa is None:
        return {"fired": False, "anchor_in": 0.0, "scale": 0.0}
    seen = False
    if frame.view == "side":
        for i in range(len(found_reps) - 1):
            a, b = found_reps[i]["end"], found_reps[i + 1]["start"]
            ks = [k for k, t in enumerate(frame.times) if a - 1e-9 <= t <= b + 1e-9 and frame._anchor[k] is not None]
            if len(ks) < MOMENT_MIN_FRAMES:
                continue
            seen = True
            med = _median_xy([frame._anchor[k] for k in ks])
            if frame.px_per_m:
                anchor_in = max(anchor_in, math.dist(med, sa) / frame.px_per_m * M_TO_IN)
            span = _median([frame._span[k] for k in ks])
            if span is not None and frame.standing_span:
                scale = max(scale, abs(span / frame.standing_span - 1))
    if not seen:
        d = frame.drift(t0, t1)
        anchor_in, scale = d["anchor_in"], d["scale"]
    return {"fired": bool(anchor_in > MOVED_IN or scale > MOVED_SCALE), "anchor_in": anchor_in, "scale": scale}


def check(data, size, window, found_reps, view, fit, frame):
    """The footage block of the review doc (see the module docstring)."""
    H = size[1]
    roll = frame.standing_roll
    lean = frame.standing_lean
    body_frac = fit["px_per_m"] * fit["height_m"] / H
    t0, t1 = _set_span(data, found_reps)
    drift = moved(frame, data, found_reps)
    lost = _lost_frac(data, t0, t1, view)
    still = max(fit_mod._spread(data, *window)) < fit_mod.STABLE
    scale_from = fit.get("scale_from")

    warnings = []
    if scale_from == "hips-head":
        warnings.append(FEET_CUT)
    if scale_from == "hips-ankle":
        warnings.append(HEAD_CUT)
    if body_frac < TOO_FAR:
        warnings.append(TOO_FAR_TEXT.format(n=round(body_frac * 100)))
    if not still:
        warnings.append(NOT_STILL)
    if frame.off_square:
        warnings.append(OFF_SQUARE)
    elif frame.staggered:
        warnings.append(STAGGERED)
    elif abs(roll) > TILT_A_LOT_DEG:
        warnings.append(TILTED_A_LOT.format(n=round(abs(roll))))
    elif abs(roll) >= TILT_DEG:
        warnings.append(TILTED.format(n=round(abs(roll))))
    if view == "side" and lean is not None and abs(lean) > SIDE_LEAN_DEG:
        warnings.append(SIDE_TILTED.format(n=round(abs(lean))))
    side_off = None
    cam = fit.get("camera") or {}
    if (view == "side" and cam.get("yaw_deg") is not None
            and not any(w.startswith(NO_CAMERA_YAW) for w in cam.get("warnings", []))):
        off_deg = 90.0 - abs(cam["yaw_deg"])
        if off_deg >= SIDE_OFF_SQUARE_DEG:
            side_off = 5 * round(off_deg / 5)
            warnings.append(SIDE_OFF_SQUARE.format(deg=side_off))
    if drift["fired"]:
        span_in = 0.0
        if frame.standing_span and frame.px_per_m:      # the toe span change at the body's scale, in inches
            span_in = drift["scale"] * frame.standing_span / frame.px_per_m * M_TO_IN
        warnings.append(moved_text(round(max(drift["anchor_in"], span_in)), view))
    if lost > LOST:
        warnings.append(TRACKING_LOST.format(n=round(lost * 100)))
    return {"roll_deg": int(round(roll)), "body_frac": round(body_frac, 3), "scale_drift": round(drift["scale"], 3),
            "anchor_drift_in": round(drift["anchor_in"], 1), "lost_frac": round(lost, 3),
            "standing_still": bool(still), "staggered": bool(frame.staggered), "off_square": bool(frame.off_square), "side_off_square_deg": side_off, "lean_deg": None if lean is None else int(round(lean)),
            "scale_from": scale_from, "warnings": warnings}
