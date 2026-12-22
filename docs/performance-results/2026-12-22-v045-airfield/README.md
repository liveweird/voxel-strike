# v0.45 airfield scramble acceptance

The four Expanded response generators 1.53–1.56 use rules 1.17. They preserve the corresponding cargo-enabled world, terrain, structures, objectives and starting resources. One existing optional enemy helicopter can start parked at its airfield, with the same aircraft armor, weapon, route behavior after activation, and actor count. A valid initial pad lies on a dry graded paved surface within the actual installation, its vertical hull path and entire local patrol corridor are clear using the aircraft's swept AABB, and it avoids required hover pads, defenders, ordinary supplies, explosive blast envelopes and the entire convoy route. If no valid pad and route can be found, the sortie retains its original optional aircraft unchanged. The experimental Large profile 1.48/1.15 remains separate.

## Authoritative lifecycle

First armor loss of the parked aircraft or any of the three required airfield defenders starts a one-shot warning of 360 fixed ticks (six seconds). The deadline tick transitions to takeoff while the aircraft remains parked. First upward motion occurs on the following tick using the normal swept flight solver. Before actual lift, aircraft destruction or catastrophic pad/support loss cancels the response permanently. After real liftoff, the ordinary aerial occupancy and weapon rules apply; the aircraft becomes active after reaching actual normal terrain clearance and can fire on subsequent ticks. Ready/warning/takeoff states suppress its ordinary movement or fire as appropriate. The internal detached response phase, countdown and authoritative lifted state reconstruct from seed and recorded commands. Existing serialized snapshots, events and save format remain unchanged.

Independent simulation review initially identified deadline phase timing, missing swept vertical authoring validation and an oversized accepted pad radius. The corrections move phase transition to end-of-tick resolution, validate the ordinary hull through the parked and vertical corridor, and cap radius at eight units (generated pad radius three). Re-review approved all three. Generation review identified a circular clearance check missing diagonal obstacles overlapping the box hull; the corrected complete swept AABB includes every patrol segment and closure. An explicit corner regression and repeat geometry checks passed. The fixed generator provided a valid response for eight of eight representative Desert Fine seeds and seed 42 in all four density/biome identities.

Independent presentation review identified early lifted kills being misclassified as grounded by an approximate height comparison. The internal `lifted` boolean now reflects the authoritative upward motion state and persists through active/airborne destruction; the rendering path uses it to distinguish grounded wrecks and normal crash animation. Focused early-liftoff, active-kill, grounded and restored-wreck regressions passed. The HUD displays phase and the authoritative warning seconds, with phase-only accessible announcements and distinct tactical cues.

Actual generated seed 42 ordinary-command runtime acceptance triggered the warning through cannon damage, verified the parked deadline and next-tick ascent, restored ready/warning/takeoff/active states with exact subsequent snapshots and response views, and preemptively destroyed the aircraft on its launch pad with ordinary cannon rounds. Both tests passed. The immutable public save format did not change.

## Final reference sweep and browser acceptance

The reference pilot gives immediate visible mandatory defenders precedence, then responds to a warning, taking-off or active response helicopter when it has cannon ammunition and a clear shot within weapon range. It retains the earlier supply and convoy decisions. An independent review approved the additional priority after eliminating a duplicated line-of-sight query.

All 96 final sorties succeeded across the three difficulty levels and eight seeds (0, 5, 8, 11, 42, 43, 67, 4294967295). All 96 reference cases preemptively disabled the response aircraft before actual liftoff. Four recovered optional convoy cargo. The separate ordinary-command lifecycle test and browser warning-and-launch scenario verify that the aircraft can progress to active flight if the pilot allows it to launch.

| Generator | Successful | Completion ticks min / median / max | Minimum armor | Minimum fuel ticks | Cargo recovered |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1.53.0](reference-sweeps/1.53.0-24.json) | 24/24 | 1,707 / 2,396 / 2,988 | 43 | 5,798 | 1 |
| [1.54.0](reference-sweeps/1.54.0-24.json) | 24/24 | 1,684 / 2,301 / 3,064 | 43 | 5,757 | 1 |
| [1.55.0](reference-sweeps/1.55.0-24.json) | 24/24 | 1,708 / 2,427 / 3,061 | 59 | 5,777 | 1 |
| [1.56.0](reference-sweeps/1.56.0-24.json) | 24/24 | 1,685 / 2,298 / 3,077 | 50 | 5,496 | 1 |

Chromium played seed 42 through ordinary keyboard and mouse controls. The warning-and-launch test verifies the exact parked position, visible countdown, mission panel separation from the tactical map at 1280×720 and 1024×600, warning reload, takeoff, active altitude and active-state reload. The preemptive scenario disables the aircraft on its pad without letting it lift and restores the grounded wreck. Both scenarios passed in approximately 1.4 minutes each after the compact HUD correction. [Warning](airfield-warning-1280.png), [airborne](airfield-airborne.png), and [grounded wreck](airfield-grounded-wreck.png).

The initial browser test detected an overlap between the phase strip and tactical map. The fix hides the redundant mission overview where the vertical area is constrained and reduces the mission panel's vertical spacing at compact heights. All objective rows, response status and waypoint navigation remain visible.
