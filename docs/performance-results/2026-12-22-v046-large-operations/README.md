# v0.46 experimental Large operations acceptance

The explicit Large Desert Fine generator 1.57 uses rules 1.18. It preserves the exact continuous 512×32×512 terrain from generator 1.48 and layers existing convoy cargo, finite airfield response, and up to two optional roadside garrisons. Each complete pair contains a stationary UAZ-469 carrying a machine gun and a MANPAD operator with Igla or Strela equipment. The initial operation objectives, starting resources and flight/combat tuning remain unchanged. Historical 1.48/1.15, Expanded and Compact identities remain supported.

## Placement and independent review

The generator inspects at most 256 deterministic pair arrangements per map half. It uses actual installation access-road samples at spacings 3–6. It requires exact level, solid and dry support across the same complete bounding square of voxel cells used by runtime, clear above-ground volume, and both full footprints within their named z half. The actor squares, structures, installation boundaries, objective pads, supply circles, spawn/extraction 50-unit reservations, explosive envelopes and every convoy segment are protected. Pair spacing and the convoy corridor conservatively account for square circumradii. Infeasible sectors omit their entire pair. No terrain, resources, structures, routes or objective content are modified.

Independent review found three placement defects: circular authoring support skipped runtime square corners, access-road samples could cross the named sector, and convoy corridor clearance initially treated the convoy footprint as circular. The corrected generator validates the exact complete square support, enforces both actor footprints within their sector, and reserves both actor and convoy square circumradii. Focused square-corner support and diagonal convoy-boundary regressions passed. Independent re-review approved the final source; the application identity, pilot and compatibility review also reported no actionable findings.

The first-tick authoritative acceptance checks all eight representative seeds for stable actor IDs, positions and armor. Direct ordinary-command tests engage a generated checkpoint actor and restore its wreck state, trigger and launch the actual Large airfield aircraft and restore its lifted state, and recover actual dry-road cargo on seed 5 and restore the collected cache. The focused Large suite passed 17 tests, including earlier 1.48 operation, destruction and replay scenarios. The final complete seed sweep uses the corrected convoy-square generation.

## Reference sweep

All 24 cases completed successfully on seeds 0, 5, 8, 11, 42, 43, 67, and 4294967295 across Relaxed, Standard and Veteran. Minimum remaining armor was 62, minimum fuel 9,021 ticks, and completion ticks ranged from 2,035 to 4,179 (median 2,828). The reference pilot destroyed 42 optional checkpoint actors across the cases. Seven of the eight seeds supported at least one pair, seed 8 supported both, and seed 67 omitted both safely. The reference pilot destroyed 23 response aircraft before liftoff and one after liftoff; no cargo collection was required in these 24 runs. Separate actual gameplay acceptance proves optional cargo recovery is available on Large. [Complete reference report](reference-sweeps/1.57.0-24.json).

## Matched actual CPU workload

Node 24.24.0, Linux arm64 inside the project container, Babylon NullEngine with Havok WASM, paired geometry. Both 512-unit Fine fixtures use actual seed-8 authoritative terrain and the same camera traversal and blast path. The combat reference workload uses seed 42 Standard; the explosive chain uses seed 0. Both generated worlds report identical 33,554,432 voxel bytes, 825,344 surface-cache bytes, 11,453,216 occupied voxels, 1,024 allocated chunks, 208 structures and 449,586 eager render triangles. Both begin and return with 100 resident meshes. Local blast outcomes match at 744 removed voxels and four dirty chunks; installation destruction also matches.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:residency -- --output /workspace/artifacts/large-operations-cpu.json --fixtures large-desert-fine-512,large-operations-desert-fine-512'
```

| Generator | Generation and adapter | Eager startup | Reference actors / peak projectiles | Reference step p95 / p99 | Smooth diagonal 0.4-unit p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1.48 | 10,650 ms | 2,981 ms | 12 / 2 | 2.24 / 4.59 ms | 5.93 ms |
| 1.57 | 10,308 ms | 2,875 ms | 14 / 4 | 1.70 / 3.90 ms | 6.14 ms |

These are single observations under concurrent container work. Timing variation is not evidence that the extra actors improve performance. Geometry and storage match, and the measured authoritative reference workload remains bounded with extra actors and projectiles. Both ordinary explosive chains completed; the seed-0 Large cargo performance scenario recorded the valid lost-on-drop outcome. See the [complete CPU report](large-operations-cpu.json) for all residency, geometry, destruction and combat metrics.

The Large battlefield remains experimental pending native desktop GPU traversal and human playtesting.

## Ordinary browser acceptance

The integrated Chromium candidate verified explicit Large selection (1.57/1.18), 512-unit Fine deployment, save/reload and restoration of the independent biome/density choices. A second ordinary keyboard/mouse scenario approached and destroyed the actual nearest seed-42 checkpoint actor, saved, reloaded and verified the exact wreck position and airfield response phase. Both tests passed in 4.9 minutes. [Checkpoint engagement](large-checkpoint-engagement.png).

The screenshot also showed a clipped experimental suffix in the battlefield selector. The shorter `Large (512)` label fits the compact control, with the experimental designation preserved in the mission mode and option title.
