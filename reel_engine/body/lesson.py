"""The lesson: a 45 to 60 s client video built from one review.

Every lesson plays 6 to 8 reps: the clean reps at full speed with no overlay, a speed block of 3 reps with the
overlay, then the worst rep (and, with 6 or more reps, a second one) at half speed with freezes. Each freeze holds
3 s under one coach line in US units; the video opens on a 2 s title freeze and ends on an 8 s verdict freeze
(headline, cost, two cues). Everything here is pure: a review, a fit and options in, a plan and its reel spec out.
"""
import hashlib
import json

from .. import pose as pose_mod
from . import units
from .cards import get_card

TITLE_S, FREEZE_S, VERDICT_S = 2, 3, 8
PAD_S = 0.4                 # each stretch starts this long before its rep and ends this long after
MIN_GAP_S = 0.5             # two freezes keep at least this far apart in source time
SLOW_SPEED = 0.5
LINE_Y, HEAD_LEAD_S = 0.12, 0.10
HEAD = ("lEar", "rEar", "lShoulder", "rShoulder")
TUCK_THRESHOLD = 0.5        # bottom_tuck (0..1) when the card has no threshold for it
MIN_TOTAL_S = 43.5          # 45 s with the 1.5 s end card: a shorter one-slow-rep lesson gets a second slow rep


def rep_plan(n, slow=None):
    """Which 0-based reps play where. "worst" in `slow` is resolved by the caller (see _slow_reps)."""
    if n < 2:
        raise ValueError(f"a lesson needs at least 2 reps, found {n}")
    clean = [0, 1] if n <= 5 else [0, 1, 2]
    speed = [(len(clean) + k) % n for k in range(3)]
    count = slow if slow in (1, 2) else (2 if n >= 6 else 1)
    return {"clean": clean, "speed": speed, "slow": ["worst"] + ([n - 1] if count == 2 else [])}


def _slow_reps(plan, worst, n):
    """The slow reps as 0-based indices: "worst" is the worst rep; the second is n - 1, or n - 2 when the worst
    is the last rep."""
    out = [worst]
    if len(plan["slow"]) > 1:
        out.append(n - 2 if worst == n - 1 else n - 1)
    return out


def _rows(r):
    """(side, read) pairs: one per side for a per-side read, else one with side None."""
    return [("left", r["left"]), ("right", r["right"])] if "left" in r else [(None, r)]


def _size(card, rid, worst):
    """How far a worst is from fine: the signed value for directional and 0..1 reads, else |worst|."""
    return worst if rid in card.FORWARD_WORST | card.UNSIGNED else abs(worst)


def worst_rep(review):
    """The 0-based rep with the largest worst of the headline pattern's primary read; the last rep when the
    pattern is Ideal or every value is None."""
    card = get_card(review["exercise"])
    per_rep = review["reads"]["per_rep"]
    evidence = card.EVIDENCE.get(review["suggestion"]["pattern"]) or []
    best, best_i = None, len(per_rep) - 1
    for i, row in enumerate(per_rep):
        r = row.get(evidence[0]) if evidence else None
        for _, x in _rows(r) if r else []:
            if x.get("worst") is None:
                continue
            v = _size(card, evidence[0], x["worst"])
            if best is None or v > best:
                best, best_i = v, i
    return best_i


def _thresholds(card, review):
    th = {**card.THRESHOLDS, **review.get("thresholds", {})}
    th.setdefault("bottom_tuck", TUCK_THRESHOLD)
    return th


def _greedy(ranked, n):
    chosen = []
    for c in ranked:
        if len(chosen) == n:
            break
        if all(abs(c["t"] - k["t"]) >= MIN_GAP_S for k in chosen):
            chosen.append(c)
    return chosen


def _fault_way(card, rid, pattern, w):
    """True when worst `w` points the way read `rid` faults: one-way reads (FAULT_SIGN) in their sign only, the
    knee line in the headline's direction under a knee headline (KNEE_SIGN), any other read either way."""
    sign = card.FAULT_SIGN.get(rid)
    if rid == "knee_vs_toe_line":
        sign = card.KNEE_SIGN.get(pattern)
    return sign is None or w * sign > 0


def pick_freezes(review, slow_reps, n=2):
    """Up to n freezes in the slow reps (0-based `slow_reps`), freeze 1 first. A candidate is a read with a freeze
    line and a threshold whose worst in a slow rep points its fault way and passes the threshold (per side for
    per-side reads). The headline's primary read, when it qualifies, is freeze 1; the rest rank by
    |worst| / threshold, two freezes at least 0.5 s apart. A read not in FREEZE_ALONE, other than the primary
    read, never freezes alone. "rep" is 1-based, as in stretches."""
    card = get_card(review["exercise"])
    pattern = review["suggestion"]["pattern"]
    evidence = card.EVIDENCE.get(pattern) or []
    primary = evidence[0] if evidence else None
    th = _thresholds(card, review)
    cands = []
    for i in slow_reps:
        for rid, r in review["reads"]["per_rep"][i].items():
            line = card.freeze_line(rid, pattern)
            if line is None or rid not in th:
                continue
            for side, x in _rows(r):
                w = x.get("worst")
                if w is None or x.get("worst_t") is None or abs(w) <= th[rid] or not _fault_way(card, rid, pattern, w):
                    continue
                seg = card.SEGMENT_OF[rid]
                cands.append({"rep": i + 1, "t": x["worst_t"], "read": rid, "side": side, "value": w,
                              "unit": x["unit"], "text": units.fill(line, abs(w), x["unit"]),
                              "segments": [seg.format(side=side) if side else seg], "_rank": abs(w) / th[rid]})
    ranked = sorted(cands, key=lambda c: -c["_rank"])
    first = [c for c in ranked if c["read"] == primary][:1]
    ranked = first + [c for c in ranked if c not in first]
    chosen = _greedy(ranked, n)
    if len(chosen) == 1 and chosen[0]["read"] not in card.FREEZE_ALONE | {primary}:
        chosen = _greedy([c for c in ranked if c["read"] in card.FREEZE_ALONE], n)
    for c in chosen:
        del c["_rank"]
    return chosen


def stretches(review, plan_ids, worst, freezes=()):
    """The stretches in play order. `plan_ids` is rep_plan's output, `worst` the 0-based worst rep; a slow
    stretch glows the segments of the freezes in its rep."""
    reps, dur = review["reps"], review["duration"]
    out = []
    for kind, ids in (("clean", plan_ids["clean"]), ("speed", plan_ids["speed"]),
                      ("slow", _slow_reps(plan_ids, worst, len(reps)))):
        for i in ids:
            slow = kind == "slow"
            glow = sorted({g for f in freezes if f["rep"] == i + 1 for g in f["segments"]}) if slow else []
            out.append({"kind": kind, "rep": i + 1, "in": round(max(0.0, reps[i]["start"] - PAD_S), 3),
                        "out": round(min(dur, reps[i]["end"] + PAD_S), 3), "speed": SLOW_SPEED if slow else 1.0,
                        "fps": 60 if slow else 30, "overlay": kind != "clean", "glow": glow})
    return out


def _length(stretches, freezes, j):
    s = stretches[j]
    extra = FREEZE_S * sum(1 for f in freezes if f["stretch"] == j)
    extra += (TITLE_S if j == 0 else 0) + (VERDICT_S if j == len(stretches) - 1 else 0)
    return (s["out"] - s["in"]) / s["speed"] + extra


def out_time(stretches, freezes, i, t):
    """Output seconds of source time t in stretch i: the earlier stretches' output lengths (freezes, the title
    and the verdict included), then t's place in stretch i, plus the freezes in stretch i before t."""
    s = stretches[i]
    base = sum(_length(stretches, freezes, j) for j in range(i))
    base += (t - s["in"]) / s["speed"] + (TITLE_S if i == 0 else 0)
    return base + FREEZE_S * sum(1 for f in freezes if f["stretch"] == i and f["t"] < t)


def total(plan):
    """The output length in seconds before the end card."""
    st = plan["stretches"]
    return sum(_length(st, plan["freezes"], j) for j in range(len(st)))


def _line_y(pose, t):
    """Normalised y of the head and shoulders at t - 0.10 (clamped to 0.06..0.45); 0.12 with no pose."""
    lm = pose_mod.at(pose, t - HEAD_LEAD_S) if pose else None
    ys = [lm[k][1] for k in HEAD if lm and k in lm]
    return round(min(0.45, max(0.06, min(ys))), 4) if ys else LINE_Y


def _assemble(review, n, worst, slow, count):
    """(stretches, freezes) for `slow` slow reps (None, 1 or 2); each freeze gets its slow stretch's index."""
    plan_ids = rep_plan(n, slow)
    freezes = pick_freezes(review, _slow_reps(plan_ids, worst, n), count)
    st = stretches(review, plan_ids, worst, freezes)
    for f in freezes:
        f["stretch"] = next(j for j, s in enumerate(st) if s["kind"] == "slow" and s["rep"] == f["rep"])
    return st, freezes


def build(review, fit, video_path, opts, pose=None):
    """The lesson plan and its reel spec. `fit` is accepted for the renderer's sake and not read here; `pose`
    (the review's pose data) places each freeze line by the head, else at y 0.12. A lesson shorter than
    MIN_TOTAL_S with one slow rep gets a second one, unless opts["slow"] is 1."""
    card = get_card(review["exercise"])
    pattern = review["suggestion"]["pattern"]
    n = len(review["reps"])
    worst = worst_rep(review)
    count = opts.get("freezes", 2)
    st, freezes = _assemble(review, n, worst, opts.get("slow"), count)
    slow_n = sum(1 for s in st if s["kind"] == "slow")
    if opts.get("slow") != 1 and slow_n == 1 and total({"stretches": st, "freezes": freezes}) < MIN_TOTAL_S:
        st, freezes = _assemble(review, n, worst, 2, count)
    view = review["view"]
    title = f"{card.NAME} · {view.capitalize()} view"
    if opts.get("name"):
        title = f"{opts['name']} · {title}"
    cues = card.CUES[pattern]
    verdict = {"headline": cues["headline"], "cost": cues["cost"], "fix": list(cues["fix"])}

    w, h = review["size"]
    last = len(st) - 1
    clips = []
    for j, s in enumerate(st):
        fr = [{"at": s["in"], "duration": TITLE_S}] if j == 0 else []
        fr += sorted(({"at": f["t"], "duration": FREEZE_S} for f in freezes if f["stretch"] == j), key=lambda f: f["at"])
        if j == last:
            fr.append({"at": round(s["out"] - 1 / 30, 3), "duration": VERDICT_S})
        clip = {"source": video_path, "in": s["in"], "out": s["out"], "muted": True}
        if s["speed"] != 1.0:
            clip["speed"] = s["speed"]
        if w > h:
            clip["fit"] = "blur"
        clip["freeze"] = fr
        clips.append(clip)

    r3 = lambda x: round(x, 3)
    overlays = [{"type": "title", "text": title, "start": 0, "end": TITLE_S, "anim": "cut"}]
    for f in freezes:
        a = out_time(st, freezes, f["stretch"], f["t"])
        overlays.append({"type": "headline", "text": f["text"], "start": r3(a), "end": r3(a + FREEZE_S),
                         "anim": "fade", "y": _line_y(pose, f["t"])})
    v = out_time(st, freezes, last, clips[-1]["freeze"][-1]["at"])
    span = {"start": r3(v), "end": r3(v + VERDICT_S)}
    overlays.append({"type": "title", "text": verdict["headline"], **span})
    if verdict["cost"]:
        overlays.append({"type": "headline", "text": verdict["cost"], "y": 0.40, **span})
    overlays += [{"type": "explanation", "text": verdict["fix"][0], "y": 0.56, **span},
                 {"type": "explanation", "text": verdict["fix"][1], "y": 0.66, **span}]

    spec = {"size": opts.get("size", "1080x1920"), "brand": "brand/iron-gang", "captions": False, "endcard": True,
            "clips": clips, "overlays": overlays, "sequences": [], "dim": None}
    return {"schema": 1, "id": hashlib.sha1(json.dumps(st, sort_keys=True).encode()).hexdigest()[:12],
            "video": video_path, "view": view, "pattern": pattern, "show": opts.get("show", "ideal"),
            "stretches": st, "freezes": freezes, "title": title, "verdict": verdict, "spec": spec}
