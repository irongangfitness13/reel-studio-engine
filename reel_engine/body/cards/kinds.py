"""Card kinds: how a card's sets are cut into reps. Only reps-on-feet has an engine today."""

from ... import reps

KINDS = ("reps-on-feet", "hold", "hang", "floor")


class KindNotReady(ValueError):
    """The card's kind has no rep finder yet."""


def rep_finder(kind: str):
    if kind not in KINDS:
        raise KeyError(f"unknown kind {kind!r}; known: {', '.join(KINDS)}")
    if kind == "reps-on-feet":
        return reps.find_reps
    raise KindNotReady(f"The engine does not review {kind} sets yet.")
