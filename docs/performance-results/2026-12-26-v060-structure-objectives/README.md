# v0.60 named structure objectives

Expanded Desert Fine generator 1.69.0 and rules 1.30.0 keep the two installation operations and one field assignment. A seed can select an existing aircraft, ground, convoy or sector assignment, or a nearby authored structure. The terrain, installations, supplies and countermeasures derive from the published Expanded Desert Fine profile. Standard and Veteran bridge sorties launch with six rockets to cover the breach and the installation defenses. Earlier saves and links keep their original generator and rules identities.

| Seed | Required structure | Completion |
| --- | --- | --- |
| 16 | River bridge | Breach the deck by removing the required owned voxels |
| 17 | Fuel tank | Remove the full owned structure, including through its secondary explosion |
| 18 | Communications post | Reach its authored voxel damage threshold |
| 19 | Radar installation | Reach its authored voxel damage threshold |

The mission checks the registered owner’s remaining voxel count after each combat step. Direct impacts, support collapse, deferred collapse and chain blasts all update the same count. The HUD shows progress toward the required removal and drops the objective marker on completion. The map, waypoint and world marker use the same authored target. Save records reconstruct damage by replaying the recorded commands.

## Verification

The runtime checks authored ownership and initial voxel count before stepping. A terrain integration test collapses the selected owner after a support blast, preserves an adjacent owner, and records the one-time objective event. The reference pilot uses normal flight and weapon commands and retargets a surviving visible voxel after a hole opens. A Standard command-post test saves partial damage and reproduces the remaining operation through extraction.

Isolated Chromium showed all four structure briefings and aligned the map, world marker and waypoint with the selected owner. In seed 17, the cannon exposed partial progress and the rocket disabled the marked fuel tank. The marker cleared, extraction stayed locked for the unfinished installation objectives, and reload restored the completed target.

## Reference sorties

All 42 cases reached extraction across 14 seeds and three difficulty presets. They include 27 structure assignments and 15 actor assignments. The longest sortie took 7,599 ticks. The lowest remaining armor was 27, and the lowest remaining fuel was 3,201 ticks. The two Veteran bridge sorties reached their 48-voxel breach thresholds and extracted with 77 and 56 armor. The sweep used Node 24.24.0 in a Linux arm64 container. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.69.0 --rules 1.30.0 --seeds 4,5,8,11,16,17,18,19,20,21,22,23,42,4294967295 --output /workspace/artifacts/v0.60.0-reference-sorties.json
```
