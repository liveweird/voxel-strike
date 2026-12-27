# v0.61 personnel and equipment recovery

Expanded Desert Fine generator 1.70.0 and rules 1.31.0 select a named recovery while retaining two installation operations and a field assignment. The new objective uses the existing fixed-tick rescue or retrieval interaction, the established defense prerequisite, and the original extraction requirement. The site planner prefers the corresponding wide hover pad and can use the other installation when it has a wider usable site.

| Seed | Required recovery | Confirmation |
| --- | --- | --- |
| 42 | Prisoner of war | POW aboard |
| 16 | Downed pilot | Pilot aboard |
| 17 | Crash-site black box | Black box recovered |

The salvage site adds a supported, destructible metal wreck outside the pickup clearance. Placement shares the reservation checks for flight paths, convoy routes, roads, supplies, structures, and explosives. If the bounded search cannot place a wreck, the same pickup becomes a downed-pilot evacuation. Earlier sortie links and saves keep their generator and rules identities.

## Verification

Runtime tests complete all three scenarios and extract through ordinary flight commands. A save taken during a partially completed pilot evacuation restores the same progress and reproduces the subsequent flight through extraction. The generation tests check pickup support, deterministic wreck placement and ownership, and fallback when every wreck candidate is blocked.

Chromium verified the three briefings and used ordinary keys and pointer input to clear the way to seed 1's pilot. An off-center low hover completed the pickup. The mission list showed **Pilot aboard** before and after reload.

## Reference sorties

All 51 cases extracted across 17 seeds and three difficulty presets. The sweep covered 15 POW rescues, 15 pilot evacuations, and 21 black-box recoveries. Each black-box case had a 24-voxel wreck, and both pickup sites used wide pads on each seed. The longest sortie took 7,599 ticks. The lowest remaining armor was 27 and the lowest remaining fuel was 3,201 ticks. The sweep used Node 24.24.0 in a Linux arm64 tooling container before the workspace version bump. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.70.0 --rules 1.31.0 --seeds 0,1,2,4,5,8,11,16,17,18,19,20,21,22,23,42,4294967295 --output /workspace/artifacts/v0.61.0-reference-sorties.json
```
