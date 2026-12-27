# Sortie objectives

Each seeded sortie draws a small set of complementary objectives and ends with extraction. The briefing names the targets and shows what completion requires. The map and cockpit use that same objective state. Standard sorties can combine a primary action and a recovery. Longer operations can chain objectives across several locations.

| Objective | Current coverage | Planned gameplay |
| --- | --- | --- |
| Destroy aircraft | Expanded Desert Fine can assign a named hostile helicopter or a two-aircraft squadron. | Extend aircraft assignments to more profiles after flight and resource tuning. VS-041 |
| Destroy ground targets | Expanded Desert Fine can assign a named ground target or every vehicle in a moving road convoy. | Extend named ground assignments to more profiles after route and resource tuning. VS-041 |
| Destroy structures | Expanded Desert Fine can assign a specific bridge, fuel tank, communications post or radar. Direct hits, support collapse and secondary explosions count when they remove owned voxels. | Extend structure assignments to other battlefield profiles after testing objective pacing and resource pressure. VS-042 |
| Rescue personnel | Expanded Desert Fine can assign a prisoner of war or a downed pilot to an installation recovery site. | Calibrate rescue pacing and consider threats to waiting personnel after playtesting. VS-043 |
| Clear an area | Expanded Desert Fine can assign a roster of defenders to a marked sector. An assigned actor remains on the roster after moving outside the sector. | Extend sector assignments to more biomes and layouts after playtesting. VS-041 |
| Protect a target | Expanded Desert Fine can assign defense of Allied Relay Cedar against three waves of ground raiders. The briefing shows relay health, time remaining and the next wave. | Revisit wave pressure after playtesting across difficulty presets. VS-045 |
| Salvage equipment | Expanded Desert Fine can assign a crash-site black box. The briefing confirms recovery after a stable hover at the pickup marker. | Consider threats to recoverable equipment after playtesting. VS-043 |
| Photo and area reconnaissance | Expanded Desert Fine can assign a photograph of named infrastructure or three marked area observations. Frame each marker and hold the interact control to capture it. | Extend assignments to additional profiles after flight and objective pacing checks. VS-044 |

Mission completion is driven by fixed-tick state. The same seed, rules and input stream must reproduce the same targets, progress and extraction outcome. Every required objective needs a generated path to completion with ordinary flight and controls. [Implementation plan](../../tasks/plan.md#10-supply-combat-feedback-and-sortie-objectives) · [Backlog](../../BACKLOG.md)

## Field assignments

Select **Expanded · Desert · Fine** for generator 1.72.0 and rules 1.33.0. Each seed selects a field assignment alongside the two installation operations. The 1.70.0 generator and 1.31.0 rules remain available for the original actor, structure and recovery assignments below. Actor assignments show the target count. The tactical map rings living targets, and the cockpit waypoint follows the closest one. The marked sector identifies the assigned defenders at deployment. Defeating all assigned actors completes the objective.

With rules **1.31.0**, try seed **8** for a single helicopter, **4** for a squadron, **5** for a ground target, **42** for a convoy or **11** for sector clearance. Where a layout cannot support the complete selected convoy or sector, it assigns a ground target instead.

With rules **1.31.0**, try seed **16** for a bridge, **17** for a fuel tank, **18** for a communications post or **19** for a radar. An amber marker identifies the assigned structure. The briefing percentage tracks progress toward disabling it. A tank completes after its owned voxels are removed, which can happen when its fuel detonates. Bridge, communications and radar objectives complete at their authored damage thresholds. Adjacent structures have their own voxel ownership. Start with six rockets on Standard or Veteran when the bridge is assigned.

## Personnel and equipment recovery

One of the two installation pickups is a named recovery. With rules **1.31.0**, try seed **42** to rescue a prisoner of war, **16** to evacuate a downed pilot, or **17** to recover a black box. Clear the associated defenses, center over the pickup marker, and hold **Space + E** in a stable low hover. The briefing confirms the recovery. Finish the other installation and the field assignment, then hold **Space + E** at extraction. Saves reconstruct the same targets, actor positions, voxel damage, and pickup progress from the recorded commands.

## Reconnaissance

Try seed **0** for an infrastructure photo or **32** for three area observations with rules **1.32.0**. Find the scan markers on the tactical map and use the cockpit waypoint to approach. Slow down within 36 world units, aim at a marker, and hold **E** or the gamepad **west face button** for two seconds of clear, steady framing. If terrain blocks the view, change position and reacquire. The mission list shows acquisition progress and confirms each captured observation.

Losing the photo subject before capture ends the sortie. A finished capture stays recorded if the subject is destroyed later. An interrupted scan keeps the progress already earned. A save restores that progress, and you can continue by framing the marker and holding the interact control again after loading. Complete all required observations and installation operations to unlock extraction.

## Timed defense

Try seed **41** with rules **1.33.0**. Follow the cockpit waypoint to Allied Relay Cedar, marked by a cyan diamond on the tactical map. Approaching the relay starts the 30-second countdown. Intercept the raiders with the usual weapons before they reach the relay. The briefing shows its remaining health, defense time and the next arrival.

The relay must survive through the final tick of the countdown. Losing the relay ends the sortie. After a successful defense, complete both installation operations and return to extraction. A save resumes the relay's health and timer, the wave schedule and the positions of raiders already on the ground.
