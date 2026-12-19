"""Registry of exercise cards, keyed by card id."""

from . import squat

CARDS = {m.ID: m for m in (squat,)}
# Ids that older reviews and sessions carry, mapped to the card that took their place.
ALIASES = {"goblet-squat": "squat"}


def get_card(card_id: str):
    try:
        return CARDS[ALIASES.get(card_id, card_id)]
    except KeyError:
        raise KeyError(f"unknown card {card_id!r}; known: {', '.join(CARDS)}") from None
