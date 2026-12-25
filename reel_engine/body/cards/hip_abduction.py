"""Side lying hip abduction table test: the top leg against the trunk line."""
from .table_copy import COACH_NOTES_BY_CARD, CUES_BY_CARD

ID = "hip-abduction"
NAME = "Hip abduction"
CLIENT_NAME = "Side leg lift"
KIND = "table"
AT = ("AT-17",)

FILM = {
    "front": "Phone on the floor in front of you, 6 to 8 feet away, head to feet in frame. Lie on your side with your body in one straight line and the top leg straight. Lift the top leg slowly with the toes pointing forward. Stop when the hips roll, the leg drifts forward, the toes turn up or your waist hikes. Three slow reps. One leg per clip, then turn around for the other.",
}

STUDIO = None

# Workbook AT-17.
# bands: (low in degrees, inclusive; band; workbook layer), rising.
READS = [
    {
        "id": "hip_abduction", "label": "Hip abduction", "client_label": "Side leg lift", "goal": 45,
        "bands": [(0, "secondary", "secondary"), (45, "goal", None)],
    },
]

CUES = CUES_BY_CARD[ID]
COACH_NOTES = COACH_NOTES_BY_CARD[ID]
