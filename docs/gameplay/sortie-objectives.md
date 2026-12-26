# Sortie objectives

Each seeded sortie draws a small set of complementary objectives and ends with extraction. The briefing names the targets and shows what completion requires. The map and cockpit use that same objective state. Standard sorties can combine a primary action and a recovery. Longer operations can chain objectives across several locations.

| Objective | Current coverage | Planned gameplay |
| --- | --- | --- |
| Destroy aircraft | Expanded Desert Fine can assign a named hostile helicopter or a two-aircraft squadron. | Extend aircraft assignments to more profiles after flight and resource tuning. VS-041 |
| Destroy ground targets | Expanded Desert Fine can assign a named ground target or every vehicle in a moving road convoy. | Extend named ground assignments to more profiles after route and resource tuning. VS-041 |
| Destroy structures | Expanded Desert Fine can assign a specific bridge, fuel tank, communications post or radar. Direct hits, support collapse and secondary explosions count when they remove owned voxels. | Extend structure assignments to other battlefield profiles after testing objective pacing and resource pressure. VS-042 |
| Rescue personnel | The game already has hover-based pickup and extraction for rescue objectives. | Rescue a prisoner of war or evacuate a downed pilot. Use the existing low-hover interaction, a protected pickup location and extraction. VS-043 |
| Clear an area | Expanded Desert Fine can assign a roster of defenders to a marked sector. An assigned actor remains on the roster after moving outside the sector. | Extend sector assignments to more biomes and layouts after playtesting. VS-041 |
| Protect a target | Airfield response already demonstrates a timed hostile arrival. | Keep an allied target alive for a displayed duration while enemies arrive in waves and pursue it. Show target health, time and the next wave. Succeed when the timer expires with the target alive. VS-045 |
| Salvage equipment | Timed intelligence retrieval and salvageable convoy cargo already exist. | Recover equipment such as a black box from a reachable crash site. The pickup marker identifies what was recovered and extraction closes the sortie. VS-043 |
| Photo reconnaissance | The game already has independent aim and voxel line-of-sight queries. | Aim at the marked infrastructure or sweep the named observation points and hold the scan control. Show valid framing, obstruction and captured progress. The simulation records the observation, independent of screenshots. VS-044 |

Mission completion is driven by fixed-tick state. The same seed, rules and input stream must reproduce the same targets, progress and extraction outcome. Every required objective needs a generated path to completion with ordinary flight and controls. [Implementation plan](../../tasks/plan.md#10-supply-combat-feedback-and-sortie-objectives) · [Backlog](../../BACKLOG.md)

## Field assignments

Select **Expanded · Desert · Fine** for generator 1.69.0 and rules 1.30.0. Each seed selects one required field assignment alongside the two installation operations. Actor assignments show the target count. The tactical map rings living targets, and the cockpit waypoint follows the closest one. The marked sector identifies the assigned defenders at deployment. Defeating all assigned actors completes the objective.

Try seed **8** for a single helicopter, **4** for a squadron, **5** for a ground target, **42** for a convoy or **11** for sector clearance. Where a layout cannot support the complete selected convoy or sector, it assigns a ground target instead.

Try seed **16** for a bridge, **17** for a fuel tank, **18** for a communications post or **19** for a radar. An amber marker identifies the assigned structure. The briefing percentage tracks progress toward disabling it. A tank completes after its owned voxels are removed, which can happen when its fuel detonates. Bridge, communications and radar objectives complete at their authored damage thresholds. Adjacent structures have their own voxel ownership. Start with six rockets on Standard or Veteran when the bridge is assigned.

Recover the airfield crew, retrieve base intelligence, and complete the field assignment. Then hold **Space + E** at extraction. Saves reconstruct the same targets, actor positions, voxel damage and objective progress from the recorded commands.
