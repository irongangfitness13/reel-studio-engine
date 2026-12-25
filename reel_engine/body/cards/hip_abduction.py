"""Side lying hip abduction table test: the top leg against the trunk line."""
from .table_copy import COACH_NOTES_BY_CARD, CUES_BY_CARD

ID = "hip-abduction"
NAME = "Hip abduction"
CLIENT_NAME = "Side leg lift"
KIND = "table"
AT = ("AT-17",)

FILM = {
    "front": "Put the phone on the floor in front of you, about 6 to 8 feet away, head to feet in the frame. Lie on your side with a pillow under your bottom ribs. Bend your bottom hip and knee to right angles and keep your top leg long. Rest your head on your bottom arm and put your top hand on the floor in front of your chest. Roll your top hip slightly forward, then keep the top leg long and lift it. Then switch sides and turn around so you face the phone again. Stop when your foot turns up, the leg drifts forward, your hips roll back or your side crunches. Three slow reps. One side per clip.",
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
