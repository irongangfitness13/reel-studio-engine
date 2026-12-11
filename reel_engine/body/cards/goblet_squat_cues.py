"""Goblet squat coaching copy, one block per pattern, in the coach's voice. Re-exported by the card as CUES.

Every block is a draft for the coach to edit ("draft": True). `headline` names the driver; `cost` says where the
load goes; `fix` is two short cues; `freeze` is one line per evidence read the video can freeze on, with a
"{value}" slot that reel_engine.body.units.fill formats in US units (inches, whole degrees). A freeze line takes
the read's size: the caller passes the magnitude, the line carries the direction. `also` is one sentence the lesson's
verdict adds when this pattern ties closely for second (suggest.runner_up); Ideal never does, but keeps the key so
every block has the same shape. No line uses a dash.
"""

CUES = {
    "Ideal": {
        "headline": "Ribs stacked over the pelvis, weight over the middle of your foot.",
        "cost": "",
        "fix": ["Point your belly button between your arches the whole way down.",
                "Sit the hips down between your heels and let the knees follow."],
        "freeze": {},
        "also": "Plenty of your reps already look like this.",
        "draft": True,
    },
    "Centre of mass drifts forward": {
        "headline": "Your centre of mass drifts toward your toes.",
        "cost": "The load slides onto your knees and the front of your foot, and your hips stop helping.",
        "fix": ["Push the floor away with your whole foot, heel included.",
                "Pull your hips back as the knees bend. Belly button stays over your arches."],
        "freeze": {
            "com_over_midfoot": "Centre of mass is {value} ahead of midfoot. Knees and low back carry what the hips should.",
            "heel_lift": "Heels come up {value}. Your weight ran out of foot.",
        },
        "also": "Also watch your weight sliding toward your toes.",
        "draft": True,
    },
    "Rib cage tips forward": {
        "headline": "Your rib cage tips forward.",
        "cost": "Your low back holds the bell and the hips sit out of the lift.",
        "fix": ["Keep the bell close and the ribs down over the pelvis.",
                "Breathe out at the top so the ribs stack before you sit."],
        "freeze": {
            "rib_tilt": "Rib cage tips {value} forward. Your low back is holding the bell now.",
        },
        "also": "Also watch your rib cage tipping forward.",
        "draft": True,
    },
    "Rib cage flares back": {
        "headline": "Your rib cage flares back.",
        "cost": "Your low back arches to hold the bell and the front of your trunk lets go.",
        "fix": ["Breathe out and let the ribs drop down over the pelvis.",
                "Hold the bell close to your chest so it pulls you tall, not back."],
        "freeze": {
            "rib_tilt": "Rib cage flares {value} back. Your low back is arching to hold the bell.",
        },
        "also": "Also watch your rib cage flaring back.",
        "draft": True,
    },
    "Pelvis tucks at the bottom": {
        "headline": "Your pelvis tucks at the bottom.",
        "cost": "Your low back rounds under the load right where it should hold still.",
        "fix": ["Stop just above the spot where your tail tucks under.",
                "Reach the tailbone back as you sit. Don't spill the bowl out the back."],
        "freeze": {
            "bottom_tuck": "Pelvis tucks under at the bottom. Sad dog tail. Your low back takes the load.",
        },
        "also": "Also watch your pelvis tucking under at the bottom.",
        "draft": True,
    },
    "Pelvis drops to one side": {
        "headline": "Your pelvis drops to one side.",
        "cost": "One hip does the work for both, and the knee below the other one pays for it.",
        "fix": ["Feel both feet push the floor evenly, big toe and heel.",
                "Keep your belt line level as you sit down."],
        "freeze": {
            "pelvis_lateral_tilt": "Pelvis drops {value} to one side. One hip is doing both jobs.",
            "knee_vs_toe_line": "Knee drifts {value} off the toe line. That's the hip above it letting go.",
            "hip_twist": "Hips turn {value}. One knee runs ahead and the pelvis follows it.",
        },
        "also": "Also watch one side of your pelvis dropping.",
        "draft": True,
    },
    "Rib cage leans or turns": {
        "headline": "Your rib cage leans or turns.",
        "cost": "The bell pulls your trunk around and one side of your back takes the load.",
        "fix": ["Hold the bell in the middle of your chest, both elbows even.",
                "Keep your chest facing straight ahead the whole way down."],
        "freeze": {
            "rib_lateral_tilt": "Rib cage leans {value} to one side. One side of your back is holding the bell.",
            "rib_twist": "Rib cage turns {value}. The bell is pulling you around instead of straight down.",
        },
        "also": "Also watch your rib cage leaning or turning.",
        "draft": True,
    },
    "Knees caving": {
        "headline": "Your knees cave in.",
        "cost": "Your arches and the inside of your knees take the load your hips should.",
        "fix": ["Spread the floor with your feet. Big toe stays down.",
                "Push your knees out over the middle of your feet."],
        "freeze": {
            "knee_vs_toe_line": "Knee caves {value} inside the toe line. Your arch and the inside of the knee take it.",
        },
        "also": "Also watch your knees caving in.",
        "draft": True,
    },
    "Knees shoved out": {
        "headline": "Your knees get shoved out.",
        "cost": "Your weight rolls to the outside of the foot and the big toe comes off the floor.",
        "fix": ["Let your knees track over your second toe, not past it.",
                "Keep the big toe heavy as you sit down."],
        "freeze": {
            "knee_vs_toe_line": "Knee is pushed {value} past the toe line. The big toe comes off the floor.",
        },
        "also": "Also watch your knees getting shoved out past your toes.",
        "draft": True,
    },
}
