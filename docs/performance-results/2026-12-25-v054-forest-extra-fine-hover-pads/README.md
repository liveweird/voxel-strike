# v0.54 Expanded Forest Extra fine hover pads

Generator 1.64 brings wider rescue and intelligence pickup areas to the existing 256×32×256 Forest Extra fine battlefield at 0.25-unit voxels. Rules 1.25 use the established Expanded flight, combat, interaction and resource budgets. Earlier generator and rules pairs remain available for saved and linked sorties.

The shared planner runs after woodland installation, convoy cargo and airfield response generation. It reserves owned vegetation, routes, water, structures, actors and protected mission assets. The flat core is 9×9, the rotor envelope is 13×13 and the maximum upward grading is two world units. The planner considers up to 512 candidates per site and caps the total ordered edit batch at 32,768 entries, the same physical grading budget as Fine. A site retains its original pickup and terrain if no candidate qualifies. Cargo clearance follows relocated pickups.

## Historical compatibility

The regression pins the seed-42 mission metadata, occupied voxel count and complete voxel fingerprint of generator 1.56, measured from the published v0.53.0 source. The candidate retains authored structures, owned cells, roads, supplies and the original airfield response. The normal-command integration also tests off-center rescue and retrieval, extraction and exact save restoration for the new profile.

## Placement and reference sorties

All eight reference seeds placed both wider pads. The two locations were identical across difficulty settings for each seed.

| Seed       | Rescue (x, y, z)   | Retrieve (x, y, z) |
| ---------- | ------------------ | ------------------ |
| 0          | 222.5, 4.5, 218.5  | 70.5, 5.5, 196.5   |
| 5          | 210.5, 6.75, 198.5 | 244.5, 5.75, 12.5  |
| 8          | 236.5, 4, 200.5    | 216.5, 8, 106.5    |
| 11         | 70.5, 4.75, 66.5   | 194.5, 6.25, 40.5  |
| 42         | 40.5, 6, 88.5      | 220.5, 6.25, 114.5 |
| 43         | 212.5, 7, 112.5    | 64.5, 5, 200.5     |
| 67         | 236.5, 4.25, 208.5 | 18.5, 6.5, 134.5   |
| 4294967295 | 106.5, 4.25, 214.5 | 248.5, 5, 20.5     |

All 24 reference sorties completed every objective. Compared with the published 1.56 sweep, minimum remaining armor was 62 (previously 50), minimum fuel was 5,378 ticks (previously 5,496), and minimum cannon ammunition was 28 (previously 27). The longest sortie took 2,894 ticks (previously 3,077). [Complete reference sweep](reference-sweeps/1.64.0-24.json).

## Ordinary keyboard and pointer recovery

On the seed-42 Relaxed sortie, headless Chromium cleared all three airfield defenders and secured the crew while the enemy helicopter was airborne. The interaction stayed 1.7–2.5 world units from the pickup center. At completion the player was at approximately (42.9, 88.6) relative to the pickup at (40.5, 88.5), with 3.3 m clearance, zero speed and Low hover. The test passed in 1.9 minutes using the isolated candidate server. [Secured crew on Extra fine woodland terrain](forest-extra-fine-hover-pad-secured.png).

## Matched 256-unit woodland CPU workloads

The project container uses Linux arm64, Node 24.24.0, Babylon NullEngine and Havok WASM. Both actual seed-42 Extra fine profiles ran the same geometry, traversal, reference pilot and explosive-chain workload.

| Generator | Generation and adapter | Eager startup | Occupied voxels | Reference step p95 / p99 |
| --------- | ---------------------- | ------------- | --------------- | ------------------------ |
| 1.56      | 33,311 ms              | 4,370 ms      | 22,622,319      | 8.69 / 12.52 ms          |
| 1.64      | 23,949 ms              | 3,705 ms      | 22,625,967      | 8.11 / 13.39 ms          |

Both allocate 41,811,968 authoritative voxel bytes and retain 294 structures. The seed-42 grading adds 3,648 occupied cells and one 4,096-byte surface-cache allocation. The initial and returned render working sets remain 405 and 433 meshes. The initial collider triangle count remains 147,472 and peak admitted chunks move from 623 to 619. Both fuel tanks detonated in the scripted chain and both reference flights completed. Diagonal admission p95 at a 0.4-unit step was 15.04 ms and 14.52 ms respectively. The candidate still showed admission spikes, including a 241 ms maximum at a 2-unit step. These single executions ran alongside other container work, so wall-time differences include contention. Fine remains the recommended detail for heavier maps pending native GPU testing. [Complete CPU report](forest-extra-fine-wide-hover-pads-cpu.json).
