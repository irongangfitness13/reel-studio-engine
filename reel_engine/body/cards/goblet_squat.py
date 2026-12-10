"""Goblet squat card: constants only. Read functions and rules are added in later tasks."""

ID = "goblet-squat"
NAME = "Goblet squat"

_FRONT_FILM = ("Film from the front, phone at hip height, whole body in frame including the feet. "
               "Wear something that shows the knees. One set.")
_SIDE_FILM = ("Film from the side, phone at hip height, whole body in frame including the feet. "
              "Either side is fine. One set.")


def _read(id, label, unit, tag, per_side=False):
    return {"id": id, "label": label, "unit": unit, "tag": tag, "per_side": per_side}


VIEWS = {
    "front": {
        "film": _FRONT_FILM,
        "reads": [
            _read("knee_vs_toe_line", "Knee vs toe line", "cm", "measured", per_side=True),
            _read("pelvis_drop", "Pelvis drop", "deg", "measured"),
            _read("lateral_shift", "Lateral shift", "cm", "measured"),
            _read("stance_half", "Stance half-width", "m", "measured"),
            _read("toe_out", "Toe out", "deg", "measured"),
            _read("pronation", "Foot pronation", "", "inferred", per_side=True),
            _read("load_drift", "Load drift", "cm", "measured"),
        ],
        "rep_signal": "hip_height",
    },
    "side": {
        "film": _SIDE_FILM,
        "reads": [
            _read("hip_drop", "Hip drop", "m", "measured"),
            _read("hip_below_knee", "Hip below knee", "cm", "measured"),
            _read("trunk_angle", "Trunk angle", "deg", "measured"),
            _read("shin_angle", "Shin angle", "deg", "measured"),
            _read("trunk_minus_shin", "Trunk minus shin", "deg", "measured"),
            _read("load_over_midfoot", "Load over midfoot", "cm", "measured"),
            _read("heel_lift", "Heel lift", "cm", "measured", per_side=True),
            _read("knee_travel", "Knee travel", "cm", "inferred"),
            _read("bottom_tuck", "Bottom tuck", "", "inferred"),
        ],
        "rep_signal": "hip_height",
    },
}

# The Studio's Lower preset names, in order.
PATTERNS = ["Ideal", "Knees caving", "Knees shoved out", "Weight on the toes", "Weak glute medius"]

LOAD = {"kind": "goblet", "entry": "kg"}

STUDIO = {"uPosition": "Goblet"}
