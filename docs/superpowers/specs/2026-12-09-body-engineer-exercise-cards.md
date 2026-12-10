# Human Body Engineer: exercise cards (draft, 2026-12-09)

Design material for the Human Body Engineer (client movement review + reels teaching). One card per exercise.
Each view lists what the tool reads from that angle, what Ideal looks like, the faults it flags, and the analysis it
offers (the "why", in the coach's model). Confidence tags on every read:

- **measured**: a number read straight from MediaPipe landmarks in that view (shoulders, elbows, wrists, hands,
  hips, knees, ankles, heels, toes, nose, ears).
- **inferred**: derived from landmark geometry with an assumption (e.g. low-back shape from the shoulder-hip-knee
  line; the tracker has no spine or shoulder-blade landmarks).
- **eye**: not visible to the tracker. The card tells the coach to look.

Common to every card: rep detection signal, load input (a number per set, plus bar detection for barbells and a
marked pulley position for cables), the Studio Ideal rescaled to the client's segment lengths, and the first 3-5
reps shown clean before the overlay arrives.

---

## 1. Goblet squat
Film: front and side (two sets). Rep signal: hip height. Load: dumbbell/kettlebell weight entered.

**Front**
- Reads: knee against the big-toe line through the rep, both sides (measured); pelvis level / hip drop (measured, hip
  line tilt); lateral shift (measured, hip midline vs foot midline); stance width and toe-out at setup (measured); foot
  pronation (inferred: ankle drifting medial of the knee-foot line); load drifting to one side (measured, wrists).
- Ideal: knees track over the big-toe line with controlled pronation and the thigh turning in a little at the bottom;
  pelvis level; hips centred between the feet; load centred.
- Faults: knees caving; knees shoved out; weight shifted to one side; hip drop on one side.
- Analysis: inside the big-toe line, the foot collapses and the inner knee takes the load; outside it, the ankle is
  blocked, the foot rolls onto its outside edge and the outer knee and ankle take it. A shift or drop is a strength
  or control gap on the side the pelvis falls toward (glute medius, foot).

**Side**
- Reads: depth (measured, hip vs knee); trunk angle vs shin angle (measured; in a goblet they stay close to parallel);
  load position over mid-foot (measured, wrist/elbow x vs ankle x); heel lift (measured, heel vs toe height); forward
  knee travel / ankle dorsiflexion (inferred from shin angle); low-back shape and bottom tuck (inferred, weak).
- Ideal: hips below knee crease or to the client's available depth; trunk and shin angles close; load over mid-foot;
  heels down; shins travel forward freely.
- Faults: weight on the toes (heel rise, steep shin, load forward); trunk collapsing (trunk angle far past shin angle);
  shallow depth; bottom-of-rep pelvis tuck.
- Analysis: load forward moves the ground-force line ahead of the knee, so the knee and quads carry more and the hips
  less; heel rise is either an ankle limit or the load pulling forward. Trunk collapse hands the work to the low back.

## 2. Deadlift (conventional, barbell)
Film: side primary, front secondary. Rep signal: bar height (bar detection) or wrist height. Load: bar weight entered.

**Side**
- Reads: setup: bar over mid-foot (measured), shoulders over or just ahead of the bar (measured), hip height relative to
  knee (measured), shin angle (measured); lift: hip rise vs shoulder rise in the first phase (measured ratio), bar path
  vertical vs drifting (measured), trunk angle change (measured), low-back shape (inferred from shoulder-hip-knee
  line and the neck-shoulder-hip line); lockout: shoulder over hip, no hyperextension (inferred: shoulders behind hips).
- Ideal: bar leaves mid-foot, hips and shoulders rise together, bar travels straight up along the shin, trunk angle
  holds until the bar passes the knee, finish tall with ribs over pelvis.
- Faults: hips shoot up first; bar drifts forward off the shin; rounding at the break; hyperextended finish; bar
  looped around the knees.
- Analysis: hips first turns the pull into a stiff-leg lift, lengthening the low-back moment arm; bar forward adds hip
  and spine moment arm; rounding shifts load from hip extensors to passive spinal tissue; hyperextension finishes with
  the low back instead of the glutes.

**Front**
- Reads: stance and toe angle (measured); bar tilt (measured, wrist heights unequal); hip shift to one side (measured);
  knee cave at the break (measured, knee vs big-toe line); grip width and symmetry (measured).
- Ideal: feet even, bar level through the whole rep, hips centred, knees over the big-toe line as the bar breaks.
- Faults: bar tilt (one side leading); hip shift; knees caving off the floor; uneven lockout.
- Analysis: a tilted bar means one side is producing or accepting more force; knee cave at the break points at foot and
  glute medius control under the heaviest moment.

## 3. Seated lat pulldown
Film: side or behind, chosen by the question. Rep signal: wrist height. Load: stack weight entered; pulley marked.

**Side**
- Reads: torso angle at start and finish, and its change through the set (measured); low-back overextension at the
  finish (inferred: shoulders travel behind hips, hip angle opens); elbow direction and angle through the pull
  (measured); bar/wrist path (measured); head position (measured, nose vs shoulder); rib flare (inferred, from trunk
  angle increasing with the chest rising).
- Ideal: slight fixed lean, held for the whole set; elbows travel down and a little back; finish with the ribs down
  and the bar at the upper chest; return under control (pull and return tempo similar).
- Faults: leaning back to finish; elbows drifting forward of the shoulder; low-back overextension; momentum (fast
  pull, dropped return); chasing the bar with the chin.
- Analysis: leaning back turns the pull into a row and loads the low back; elbows forward hands the work to pecs and
  biceps; momentum removes the tension the lats are there for.

**Behind** (frontal plane)
- Reads: shoulder elevation (measured, shoulder height vs ear); left/right shoulder and wrist height symmetry
  (measured); humeral rotation (inferred, forearm orientation under the elbow); elbow path width (measured, elbow x vs
  shoulder x); shoulder-blade travel (eye, shirt dependent); head poke (eye).
- Ideal: shoulders stay down and level through start and finish; wrists stacked under elbows; both sides arrive
  together; blades rotate down and in as the elbows come down.
- Faults: shrugging into the start or the finish; one side leading; elbows flaring wide with wrists turning in; blades
  pinned or winging.
- Analysis: elevation means upper traps are taking what lower traps and lats should; wrists inside elbows shows limited
  humeral external rotation being made up at the forearm; a leading side is the stronger lat or the freer blade.

## 4. Leg press
Film: side primary. Front is partly blocked by the sled. Rep signal: knee angle. Load: sled weight entered.

**Side**
- Reads: knee angle through the rep (measured); depth (measured); hips lifting off the pad at the bottom (measured, hip
  moves away from the back pad); pelvis tuck at depth (inferred); heel lift (measured, heel vs toe); knee lockout
  (measured, knee angle reaching straight).
- Ideal: hips stay on the pad, heels down, knees travel toward the toes, stop just short of locked at the top, depth to
  where the pelvis stays still.
- Faults: hips rising off the pad (depth beyond hip range); heels rising; locking the knees; bouncing out of the bottom.
- Analysis: hips lifting means lumbar flexion under load, the sled's force now going through a rounded low back; heels
  up pushes the load to the toes and raises knee shear; locking hands the sled to the joint instead of the muscle.

**Front** (through the sled, phone raised)
- Reads: foot stance and toe angle (measured when visible); knee against the big-toe line (measured); asymmetric knee
  extension, angle and timing (measured); hip shift on the pad (measured).
- Ideal: knees over the big-toe line, both legs extend together, hips centred.
- Faults: knees caving; one leg finishing first; hip shift.
- Analysis: same knee and foot story as the squat, on a fixed path, so a cave here is a control gap not a balance one.

## 5. Cable biceps curl (standing)
Film: side primary, front secondary. Rep signal: elbow angle. Load: stack weight entered; pulley marked.

**Side**
- Reads: elbow position relative to the shoulder through the rep (measured); shoulder flexion at the top (measured);
  torso lean and sway (measured, trunk angle change); range at the bottom (measured, elbow angle); wrist flexion
  (inferred from hand landmarks); tempo (measured).
- Ideal: elbow stays under or just ahead of the shoulder; torso still; full extension at the bottom; wrist neutral.
- Faults: elbows swinging forward (front delt takes over); leaning back / sway (momentum); partial range; wrist
  curling.
- Analysis: forward elbow drift turns the curl into a front raise; momentum lowers biceps tension exactly where the
  cable keeps it constant; wrist curl recruits forearm flexors.

**Front**
- Reads: elbow flare (measured, elbow x vs shoulder x); left/right timing and height (measured, wrists); shoulder
  elevation (measured, shoulder vs ear); forearm supination (inferred from thumb, index and pinky landmarks).
- Ideal: elbows tucked, both arms together, shoulders down, full supination at the top.
- Faults: elbows out; one arm leading; shrugging; pronated or neutral finish.
- Analysis: flare brings the shoulder in; shrug is upper trap compensation; incomplete supination leaves the biceps'
  second job undone.

## 6. Overhead press (standing, barbell or dumbbells)
Film: side and front. Rep signal: wrist height. Load: weight entered; bar detection for barbell.

**Side**
- Reads: bar/wrist path vs the shoulder and mid-foot (measured); rib flare / low-back arch (inferred, trunk tilting
  back and hip angle opening); head movement (measured, nose x); lockout stack: wrist over shoulder over hip over
  ankle (measured); elbow position at the start (measured, elbow vs wrist).
- Ideal: bar travels straight up to a stacked lockout; ribs stay over the pelvis; elbows under or just ahead of the
  wrists at the start; head moves out of the way then back under.
- Faults: leaning back / arching; bar path forward then back (pressing around the face); incomplete lockout; elbows
  dropped behind the bar.
- Analysis: the arch is the low back supplying the extension the shoulder and upper back don't have overhead (lats,
  pec minor, thoracic extension; the Studio's overhead reach already models this); a looped bar path adds shoulder
  moment arm at the hardest point.

**Front**
- Reads: shoulder elevation and symmetry (measured, shoulder vs ear, left vs right); elbow under wrist (measured);
  bar tilt (measured, wrist heights); lateral lean (measured, shoulder-hip midline vs feet).
- Ideal: shoulders level, wrists stacked over elbows, bar level, trunk upright.
- Faults: shrug at lockout; one side leading / bar tilt; elbows flaring; side lean.
- Analysis: a side lean usually compensates for the worse side's overhead range; flared elbows load the front of the
  shoulder; a shrug at the top is upper trap finishing what the lower trap and serratus should.

## 7. Cable rotational chop (high to low)
Transverse-plane movement: one camera sees it worst of all. Film: front (facing the client) for the hips and knee;
side (from the cable stack) for the hinge. Rotation reads are inferred and labelled low confidence. Rep signal: lead
wrist path across the body. Load: stack weight entered; pulley marked.

**Front**
- Reads: hip rotation leading (inferred, from apparent hip width change and hip depth); shoulder-hip separation
  (inferred); weight shift to the lead leg (measured, hip midline over the lead foot); lead knee stable over the foot
  (measured); arm path across the body (measured, wrists); head still (measured, nose).
- Ideal: pelvis turns over a planted lead foot, shoulders follow, hands follow the shoulders, lead knee over the big-toe
  line, head quiet.
- Faults: arms-only chop (hands move, hips don't); lead knee caving as weight shifts; side-bending instead of
  rotating (shoulder line tilts); head chasing the hands.
- Analysis: rotation comes from the hips over a fixed foot and travels through the trunk; the lumbar spine only turns
  10-15 degrees, so an arms-only chop loads shoulders and low back instead of hips and obliques.

**Side**
- Reads: hinge angle held through the chop (measured); low-back rounding or extending (inferred); path high to low
  (measured, wrist height); hinge vs squat (measured, hip vs knee angle change); head (measured).
- Ideal: hinge set and held, chop travels diagonally down past the lead hip, knees soft, spine shape unchanged.
- Faults: losing the hinge (standing up through the chop); squatting the chop; rounding at the finish.
- Analysis: losing the hinge means the hips stopped driving and the trunk took over.

## 8. Rear-foot elevated split squat
Film: front and side. Rep signal: hip height. Load: dumbbell/kettlebell weight entered.

**Side**
- Reads: front shin angle and knee travel (measured); depth (measured, front knee angle / hip height); trunk angle
  (measured, slight forward lean acceptable); pelvis tilt / low-back arch (inferred, rear hip flexors pulling into
  anterior tilt); front heel down (measured); hip position between the feet (measured, how much drifts to the rear
  foot).
- Ideal: front shin travels forward freely, heel down, trunk leaning slightly with the shin, pelvis neutral, weight
  staying over the front foot.
- Faults: trunk collapsing forward; front heel rising; low-back arching (tight rear hip flexor); shallow depth;
  pushing back onto the rear foot.
- Analysis: the rear leg's hip flexors pull the pelvis forward as the hip extends, and the low back arches to make up
  for it; weight on the rear foot means the front leg is not doing the single-leg work.

**Front**
- Reads: front knee against the big-toe line (measured); pelvis level / drop (measured, hip line tilt); lateral hip
  shift (measured, hip midline vs front foot); trunk side-bend (measured, shoulder line tilt); front foot pronation
  (inferred).
- Ideal: knee over the big-toe line, pelvis level, hips over the front foot, trunk upright in the frontal plane.
- Faults: knee caving; hip drop; lateral shift; trunk leaning away from the working leg.
- Analysis: single-leg stance, so this is the glute medius and foot story the Studio already tells in the single-leg
  squat.

## 9. Kneeling cable crunch
Film: side primary; behind for symmetry only. Rep signal: shoulder-to-hip distance (or shoulder height). Load: stack
weight entered; pulley marked.

**Side**
- Reads: spinal flexion vs hip flexion (inferred: shoulders travel down and toward the knees while the hip angle holds
  for a crunch; the hip angle closing with a straight trunk is a hinge); hips fixed (measured, hip x and height);
  elbows fixed to the head (measured, elbow-to-ear distance); pelvis posterior tilt at the bottom (eye / inferred);
  range (measured).
- Ideal: ribs pull toward the pelvis with the hips still, elbows ride with the head, pelvis tucks slightly at the
  bottom, controlled return without overextending.
- Faults: hinging at the hip instead of crunching; pulling with the arms (elbow-ear distance changes); sitting back /
  hips dropping; overextending at the top.
- Analysis: rectus abdominis shortens by bringing the ribs to the pelvis; a hinge shifts it to the hip flexors and
  low back; arm pulling hands it to the lats.

**Behind**
- Reads: shoulder level and elbow height symmetry (measured); lateral trunk shift (measured, shoulder midline vs hip
  midline); rotation (inferred).
- Ideal: symmetrical, straight down.
- Faults: one-sided crunch; rotating; shifting. Low value beyond symmetry.

---

## Build notes falling out of the cards
- The tracker should keep the hand landmarks (thumb, index, pinky) for supination and wrist reads; today's KEEP list
  drops them.
- Every card needs a rep detector; today only hip-height (squat) exists.
- Cable exercises need a pulley position marked once on the frame so the force line can be drawn from pulley to wrist.
- Behind-view and transverse-plane reads must display their confidence tag; inferred and eye reads are never shown as
  bare numbers.
- A view check (shoulder/hip width ratio against the card's expected view) should warn before any readout.
