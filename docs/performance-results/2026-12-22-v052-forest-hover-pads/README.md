# v0.52 Expanded Forest Fine hover pads

Generator 1.62 brings the wider installation recovery pads to the existing 256×32×256 Forest Fine battlefield. Rules 1.23 reuse the historical Expanded rules 1.17 flight, combat, interaction and resource budgets. Historical 1.55 woodland sorties and all other generator/rules identities remain available; Extra fine remains a separately measured future increment.

The shared planner applies after the complete woodland installation, convoy cargo and airfield response world. Original road paths are captured before operation landmarks are replaced. The versioned pass retains a 9×9 flat core, complete 13×13 square rotor envelope, maximum two-unit upward fill, 512 candidates per site and 4,096 total changed cells. Owned vegetation and its support are reserved alongside water, routes, structures, actors, supplies, explosive areas and protected mission assets. A site is only upgraded if the complete clearance and grading can be validated; otherwise the original pickup and terrain remain. Accepted pickup landmarks follow the objective coordinates, and the cargo exclusion areas are refreshed.

## Representative placement

The initial eight actual Forest Fine seeds accept both pickup sites. Existing vegetation changes the location of some otherwise similar Desert candidates, preserving the original reserves and safety limits.

| Seed       | Rescue (x, y, z)  | Retrieve (x, y, z) |
| ---------- | ----------------- | ------------------ |
| 0          | 226.5, 5, 212.5   | 62.5, 6, 208.5     |
| 5          | 218.5, 6, 194.5   | 248.5, 6, 16.5     |
| 8          | 236.5, 4, 200.5   | 216.5, 8, 106.5    |
| 11         | 70.5, 4.5, 66.5   | 194.5, 6, 40.5     |
| 42         | 40.5, 6, 88.5     | 220.5, 6.5, 114.5  |
| 43         | 212.5, 7, 112.5   | 64.5, 5, 200.5     |
| 67         | 236.5, 4.5, 208.5 | 18.5, 6.5, 134.5   |
| 4294967295 | 106.5, 4.5, 214.5 | 248.5, 5, 20.5     |

The exact 1.55 seed-42 historical metadata and voxel fingerprints are pinned before the new profile. Its documented occupancy is 2,831,465. The new 1.62 comparison preserves forest vegetation and every previously owned structure cell, with no removed voxels or unrelated metadata changes; the only new occupied cells fit the deterministic grading budget. For seed 42 the net addition is 614 voxels. All eight independent actual placements, prior 1.53/1.59/1.61 compatibility and registry checks passed. Independent static review of the forest palette, exact profile gate, vegetation/structure reservations, cargo refresh, rules and sweep validation found no actionable correctness defects.

## Ordinary flight and replay

The shared normal-command regression exercises Large 1.59, Expanded Desert Fine 1.61 and Expanded Forest Fine 1.62 seed-42 Relaxed sorties. Each deliberately approaches the unlocked recovery targets 2.1 units from center, enables interaction only within the measured 1.7–2.5-unit horizontal band and verifies low-hover clearance. All three profiles complete both pickups and extraction, restore their exact final snapshot, world statistics and airfield response. The new forest case passed in 12.3 seconds.

## Reference sorties

All 24 calibrated cases across eight seeds and three difficulties completed successfully, with both upgraded landmarks in every case (48 of 48). Compared with the published 1.55 sweep, minimum remaining armor was 59 (unchanged), fuel 5,378 ticks (previously 5,777), cannon ammunition 28 (previously 34), and longest completion was 2,944 ticks (previously 3,061). These reference inputs complete using the existing Expanded resource budget. The shared validation accepts upgraded 9.25 and genuine safe fallback 3.5 landmark radii with exact objective/position correspondence. [Complete reference sweep](reference-sweeps/1.62.0-24.json).

## Ordinary keyboard and pointer browser acceptance

The seed-42 Forest Fine Chromium candidate cleared all three airfield defenders using normal movement and pointer-aimed combat, then secured the crew while the existing enemy helicopter was airborne. The helicopter stayed within the measured 1.7–2.5-unit horizontal interaction band. The completion HUD showed approximately (42.9, 88.6) relative to the pickup (40.5, 88.5), 3.3 m clearance, zero speed and Low hover. The browser test passed in 1.2 minutes. [Secured crew from an off-center woodland hover](forest-wide-hover-pad-secured.png).

## Matched 256-unit woodland CPU workloads

The project container uses Linux arm64, Node 24.24.0, Babylon NullEngine and Havok WASM. Both actual seed-42 Forest Fine fixtures use the same eager geometry and residency traversal, reference pilot and explosive-chain seed.

| Generator | Generation and adapter | Eager startup | Occupied voxels | Reference step p95 / p99 |
| --------- | ---------------------- | ------------- | --------------- | ------------------------ |
| 1.55      | 4,089 ms               | 907 ms        | 2,831,465       | 1.59 / 2.64 ms           |
| 1.62      | 4,089 ms               | 886 ms        | 2,832,079       | 1.52 / 2.66 ms           |

Both allocate 8,388,608 authoritative voxel bytes and 356,352 surface-cache bytes with 294 structures. Seed 42 adds 614 occupied voxels, retains 100 initial and 116 returned resident meshes, 12 initial threats and a peak of four projectiles in both reference flights. Both seed-42 explosive pairs detonated. These single observations demonstrate bounded geometry impact and similar CPU step timing on the container workload. Native GPU performance validation remains open. [Full CPU report](forest-wide-hover-pads-cpu.json).
