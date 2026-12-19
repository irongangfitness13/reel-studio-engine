"""Goblet squat coaching copy, one block per pattern, in the coach's voice. Re-exported by the card as CUES.

Every block is a draft for the coach to edit ("draft": True). `headline` names the driver; `cost` says where the
load goes; `fix` is two short cues; `freeze` is one line per evidence read the video can freeze on, with a
"{value}" slot that reel_engine.body.units.fill formats in US units (inches, whole degrees). A freeze line takes
the read's size: the caller passes the magnitude, the line carries the direction. `also` is one sentence the lesson's
verdict adds when this pattern ties closely for second (suggest.runner_up); Ideal never does, but keeps the key so
every block has the same shape. `feel` is one feel check for the client face, in the cue style.
No line uses a dash.
"""

CUES = {
    "Ideal": {
        "headline": "Ribs stacked over the pelvis. Weight over the middle of your foot.",
        "cost": "",
        "fix": ["Point the laser from your belly button between your arches the whole way down.",
                "Sit the hips down between your heels and let the knees follow."],
        "freeze": {},
        "also": "Your squat is in a good spot. Keep it there.",
        "feel": "",
        "draft": True,
    },
    "Centre of mass drifts forward": {
        "headline": "Your weight drifts toward your toes.",
        "cost": "The load slides onto your knees and the front of your foot, and your hips stop helping.",
        "fix": ["Push the floor away with your whole foot, heel included.",
                "Pull your hips back as the knees bend. Belly button stays over your arches."],
        "freeze": {
            "com_over_midfoot": "Your weight is {value} ahead of midfoot. Knees and low back are carrying what the hips should.",
            "heel_lift": "Heels come up {value}. You ran out of foot.",
        },
        "also": "Your weight also drifts toward your toes.",
        "feel": "You should feel your whole foot on the floor, heel included. Feel your toes gripping? Your weight slid forward again.",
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
        "also": "Your rib cage also tips forward.",
        "feel": "You should feel your abs holding the bell. Feel it in your low back? The ribs tipped forward.",
        "draft": True,
    },
    "Rib cage flares back": {
        "headline": "Your rib cage flares back.",
        "cost": "Your low back arches to hold the bell up, and your abs leave the lift.",
        "fix": ["Breathe out and pull the bottom of your ribs down toward your belt line.",
                "Keep the bell against your chest, not out in front of it."],
        "freeze": {
            "rib_tilt": "Rib cage flares {value} back. Your low back is arching to hold the bell up.",
        },
        "also": "Your rib cage also flares back at the bottom.",
        "feel": "You should feel your ribs sitting down over your belt line. Feel your low back pinch? The ribs flared back.",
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
        "also": "Your pelvis also tucks at the bottom.",
        "feel": "You should feel your hips doing the work all the way down. Feel your low back round at the bottom? You went past the spot where your tail tucks.",
        "draft": True,
    },
    "Pelvis drops to one side": {
        "headline": "Your pelvis drops to one side.",
        "cost": "One hip does the work for both, and the knee under the other one pays for it.",
        "fix": ["Push both feet through the floor evenly, big toe and heel.",
                "Keep your belt line level as you sit down."],
        "freeze": {
            "pelvis_lateral_tilt": "Pelvis drops {value} to one side. One hip is doing both jobs.",
            "knee_vs_toe_line": "Knee drifts {value} off the toe line. That's the hip above it letting go.",
            "hip_twist": "Hips turn {value}. One knee runs ahead and the pelvis follows it.",
        },
        "also": "Your pelvis also drops to one side.",
        "feel": "You should feel both feet pushing the same. Feel one knee working harder than the other? The pelvis dropped on that side.",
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
        "also": "Your rib cage also leans or turns on the way down.",
        "feel": "You should feel the bell sitting in the middle of your chest. Feel one side of your back working more than the other? The ribs leaned or turned.",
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
        "also": "Your knees also cave in at the bottom.",
        "feel": "You should feel this in the outside of your hip. Feel it in the inside of your knee or your arch? The hip let go.",
        "draft": True,
    },
    "Knees shoved out": {
        "headline": "Your knees push out past your feet.",
        "cost": "Your weight rolls to the outside of the foot and the big toe comes off the floor.",
        "fix": ["Let your knees track over your second toe, not past it.",
                "Keep the big toe heavy as you sit down."],
        "freeze": {
            "knee_vs_toe_line": "Knee is pushed {value} past the toe line. The big toe comes off the floor.",
        },
        "also": "Your knees also push out past your feet.",
        "feel": "You should feel the big toe pressed into the floor all the way down. Feel the outside edge of your foot take the weight? The knees pushed out too far.",
        "draft": True,
    },
}
