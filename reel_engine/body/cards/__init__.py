"""Registry of exercise cards, keyed by card id."""

from . import hip_abduction, shoulder_rotation, slr, squat

CARDS = {m.ID: m for m in (squat, slr, hip_abduction, shoulder_rotation)}
TABLE_CARDS = {k: m for k, m in CARDS.items() if m.KIND == "table"}
# Ids that older reviews and sessions carry, mapped to the card that took their place.
ALIASES = {"goblet-squat": "squat"}


def get_card(card_id: str):
    try:
        return CARDS[ALIASES.get(card_id, card_id)]
    except KeyError:
        raise KeyError(f"unknown card {card_id!r}; known: {', '.join(CARDS)}") from None


def is_table(card) -> bool:
    """A table test: static angles read by reel_engine.body.table, not reps."""
    return card.KIND == "table"
