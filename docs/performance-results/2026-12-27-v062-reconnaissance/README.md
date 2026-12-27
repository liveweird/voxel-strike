# v0.62 photo and area reconnaissance

Expanded Desert Fine generator 1.71.0 and rules 1.32.0 add a seeded reconnaissance assignment to the field rotation. The two installation operations and named recovery stay in the sortie. One in eight seeds selects reconnaissance. The generator assigns either a photograph of an authored installation structure or three separated observations. The other seeds retain their actor or structure assignments.

| Seed | Required observations |
| --- | --- |
| 0 | Photograph the base radar |
| 32 | Observe the base radar, base command post and airfield hangar |

A capture takes 120 ticks of clear, steady aim within 36 world units. Hold the existing interact control. The map and cockpit identify remaining observations and show their acquisition state. A blocked sightline or an interruption pauses acquisition while preserving earned progress. A captured observation stays complete. If the photo subject loses all of its owned voxels before capture, the sortie ends with a subject-loss debrief.

## Verification

The mission tests exercise out-of-range, unframed, obstructed, unstable, ready, scanning, captured and lost states. They also verify that two points along the same gamepad aim direction cannot acquire on the same tick and that subject loss takes precedence on the would-be capture tick.

The runtime tests reload a partial Standard photo scan and an unfinished Veteran area observation after one point has been captured. Original and restored sorties record identical continuations through extraction. A separate seed 0 test destroys the required radar through weapon commands and replays the resulting terminal failure with the same voxel damage.

Production Chromium verified both briefings and used ordinary flight and pointer controls to acquire the seed 0 photo. It saved during acquisition, reloaded with the same earned ticks, and finished the photograph by framing the marker and holding E again. Desktop Firefox showed the photo briefing and marker. The sortie version preflight, combined Compose checks, and final formatting, lint, contract and type checks passed.

## Reference sorties

All 48 cases extracted across 16 seeds and three difficulty presets. The sweep covered 15 photo assignments, 15 three-point area assignments, and 18 retained actor or structure assignments. The longest sortie took 4,588 ticks. The lowest remaining armor was 33 and the lowest remaining fuel was 4,768 ticks. The sweep used Node 24.24.0 in a Linux arm64 tooling container. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.71.0 --rules 1.32.0 --seeds 0,1,8,11,16,17,19,24,32,40,42,48,56,64,96,4294967295 --output /workspace/artifacts/vs044-reconnaissance-reference.json
```
