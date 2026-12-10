# Body Engineer review fixtures

Real-footage regression files: `goblet-front.review.json` and `goblet-side.review.json`, from Josh's goblet
sets of 2026-12-10 (1.88 m, 86.2 kg, 11.3 kg bell; 4K 60 fps clips downscaled to 1080p 30 fps for the run).
`test_fixture_reviews_still_validate` (tests/body/test_review.py) loads every `goblet-*.review.json`
in this folder and skips when there are none.

Produce them from two goblet squat sets (front and side, phone at hip height, whole body, 5+ reps):

    reel-engine review "$BODY_ENGINEER_FOOTAGE/goblet-front.mov" --exercise goblet-squat --view front --session /tmp/be-check --height 1.80 --weight 84 --load 16 --render
    reel-engine review "$BODY_ENGINEER_FOOTAGE/goblet-side.mov" --exercise goblet-squat --view auto --session /tmp/be-check --render

Copy only the two `*.review.json` files from `/tmp/be-check` into this folder. Do not commit the
footage, the MP4s, `fit.json` or the `*.pose.json` files.
