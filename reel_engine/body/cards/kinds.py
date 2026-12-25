"""Card kinds: how a card's sets are cut into reps. Only reps-on-feet has a rep finder today; table cards have no reps."""

from ... import reps

KINDS = ("reps-on-feet", "hold", "hang", "floor", "table")


class KindNotReady(ValueError):
    """The card's kind has no rep finder yet."""


def rep_finder(kind: str):
    if kind not in KINDS:
        raise KeyError(f"unknown kind {kind!r}; known: {', '.join(KINDS)}")
    if kind == "reps-on-feet":
        return reps.find_reps
    if kind == "table":
        raise KindNotReady("Table tests are read by reel_engine.body.table, not as reps.")
    raise KindNotReady(f"The engine does not review {kind} sets yet.")
