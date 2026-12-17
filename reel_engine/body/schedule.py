"""When the review overlay appears: live (skeleton and ideal over the set) or a replay of it."""


def overlay_schedule(reps, clean_reps, duration, mode="auto"):
    """{"skeleton_in", "ideal_in", "replay": {"from", "to"}|None, "mode": "live"|"replay"} for `reps`
    (find_reps output) in a clip `duration` seconds long.

    "auto": at least clean_reps + 3 reps -> live (skeleton in at the start of rep clean_reps + 1, ideal
    one second later), else replay (the whole set, half a second either side). "live" forces live when
    there are more than clean_reps reps (else replay); "replay" forces replay. No reps: live, nothing set."""
    n = len(reps)
    if n == 0:
        return {"skeleton_in": None, "ideal_in": None, "replay": None, "mode": "live"}
    live = (n >= clean_reps + 3) if mode == "auto" else (mode == "live" and n > clean_reps)
    if live:
        skeleton_in = reps[clean_reps]["start"]
        return {"skeleton_in": skeleton_in, "ideal_in": skeleton_in + 1.0, "replay": None, "mode": "live"}
    return {"skeleton_in": None, "ideal_in": None, "mode": "replay",
            "replay": {"from": max(0, reps[0]["start"] - 0.5), "to": min(duration, reps[-1]["end"] + 0.5)}}
