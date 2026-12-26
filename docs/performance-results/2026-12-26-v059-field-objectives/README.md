# v0.59 seeded field assignments

Expanded Desert Fine generator 1.68.0 and rules 1.29.0 append one required destroy objective to the two installation operations. The exact profile uses the v0.58 terrain, authored structures, installation objectives, resources, parachute supply and countermeasures. Earlier profiles retain their published replay versions.

| Seed | Assignment | Required targets |
| --- | --- | ---: |
| 8 | Single helicopter | 1 |
| 4 | Helicopter squadron | 2 |
| 5 | Named ground target | 1 |
| 42 | Moving convoy | 3 |
| 11 | Marked command sector | 3 |

The squadron's second aircraft starts on the opposite leg of the existing validated patrol circuit. The convoy assignment uses the roster of one supported road route. The marked sector groups a prepared defender with two added personnel on supported ground. If a convoy or sector cannot place its complete roster, the seed assigns a separate existing ground actor.

## Verification

The runtime tests keep each roster alive for 12 idle ticks before flying the five seed examples with ordinary controls through all objectives and extraction. A second seed-42 sortie saves partway through the convoy objective. Replay matches the active convoy roster, actor locations, counters and subsequent extraction. The renderer and HUD take assignment positions and counts from the live combat snapshot.

Generation checked the 32 sector candidates from seeds 3 through 127 in steps of four. It placed 29 complete sectors with supported footprints and no authored structure overlaps. Seeds 23, 35 and 59 used the named-ground fallback. A focused regression blocks the possible placements and verifies that fallback adds no sector defenders.

Isolated Chromium checks the briefing labels, map markers, aircraft names and roster counts. Its seed-42 pilot tracks a moving marker, destroys an assigned vehicle with keyboard and pointer controls, then reloads and verifies the remaining targets and progress.

## Reference sorties

All 27 cases completed across nine seeds and three difficulty presets, with every assigned roster and both installation operations complete. The longest sortie took 3,342 ticks. The lowest remaining armor was 73 and the lowest remaining fuel was 5,375 ticks. These runs used the reference pilot in a Linux arm64 container. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.68.0 --rules 1.29.0 --seeds 0,4,5,8,11,42,43,67,4294967295 --output /workspace/artifacts/v0.59.0-reference-sorties.json
```
