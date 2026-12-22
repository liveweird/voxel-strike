# v0.51 Expanded Desert Fine hover pads

Generator 1.61 brings the wider installation recovery pads to the 256×32×256 Desert Fine battlefield. Rules 1.22 reuse historical Expanded rules 1.17 flight, combat, interaction and resource budgets. The historical 1.53 generation, earlier Expanded profiles and all Large/Compact identities remain available. Forest and Extra fine placement remain future measured increments.

The shared planner retains its 9×9 flat physical-unit core, 13×13 square rotor envelope, maximum two-unit upward grading, 512 candidates per site and 4,096 total changed cells. The new pass starts from the complete 1.53 installation, convoy cargo and airfield response world. Captured original road paths are retained from before the operation objectives replace the original landmarks. All existing route, structure, actor, supply, water and mission reservations are enforced, with original pickup and terrain retained atomically at any site where a safe pad cannot fit. Accepted objective and landmark coordinates agree; cargo exclusion circles are refreshed.

## Initial actual placement

The eight representative seeds accepted both sites (16/16), including seed 42 and maximum uint32, the previously difficult compact-base template cases. The new search uses the existing bounded grading and safety limits.

| Seed       | Rescue (x, y, z)  | Retrieve (x, y, z) |
| ---------- | ----------------- | ------------------ |
| 0          | 226.5, 5, 212.5   | 86.5, 7, 204.5     |
| 5          | 218.5, 6, 194.5   | 248.5, 6, 16.5     |
| 8          | 236.5, 4, 200.5   | 216.5, 8, 106.5    |
| 11         | 70.5, 4.5, 66.5   | 194.5, 6, 40.5     |
| 42         | 40.5, 6, 88.5     | 232.5, 5.5, 114.5  |
| 43         | 212.5, 7, 112.5   | 64.5, 5, 200.5     |
| 67         | 228.5, 4.5, 212.5 | 18.5, 6.5, 134.5   |
| 4294967295 | 106.5, 4.5, 214.5 | 240.5, 5, 8.5      |

## Ordinary flight and replay

The shared normal-command regression exercises both historical Large 1.59 and new Expanded 1.61 seed-42 Relaxed sorties. It deliberately approaches each unlocked recovery target 2.1 units from center (one cardinal and one diagonal offset), enables interaction only within the measured 1.7–2.5-unit horizontal band, checks the low-hover clearance and completes both pickups and extraction. Both versions passed; the Expanded case took 11.5 seconds. The exact final snapshot, voxel statistics and airfield response restored from the saved sortie.

## Reference sorties

All 24 calibrated cases across the eight seeds and three difficulties completed successfully, with both upgraded landmarks in every case (48 of 48). Compared with the published 1.53 sweep, minimum remaining armor was 49 (previously 43), fuel 5,375 ticks (previously 5,798), cannon ammunition 27 (previously 31), and the longest completion was 2,963 ticks (previously 2,988). The unchanged Expanded budget remains viable for these reference inputs. The sweep contract accepts genuine safe per-site fallback at the original 3.5 landmark radius or the upgraded 9.25 radius while requiring exact objective IDs and coordinate correspondence. [Complete reference sweep](reference-sweeps/1.61.0-24.json).

The complete original 1.53 seed-42 metadata and voxel fingerprints and the existing 1.59 fingerprints passed after the builder refactor. The exact 1.53→1.61 seed-42 comparison confirms only bounded terrain grading, pickup/landmark coordinates and cargo exclusion areas change, preserving original content and occupied terrain. All eight independent actual generation cases passed, along with registry/default identity checks.

## Matched 256-unit CPU workloads

The project container uses Linux arm64, Node 24.24.0, Babylon NullEngine and Havok WASM. Both actual seed-42 Expanded fixtures use the same eager geometry and residency traversal, reference pilot and explosive-chain seed.

| Generator | Generation and adapter | Eager startup | Occupied voxels | Reference step p95 / p99 |
| --------- | ---------------------- | ------------- | --------------- | ------------------------ |
| 1.53      | 4,463 ms               | 820 ms        | 2,817,334       | 1.65 / 4.32 ms           |
| 1.61      | 3,572 ms               | 771 ms        | 2,817,515       | 1.64 / 3.41 ms           |

Both allocate 8,388,608 authoritative voxel bytes and 415,744 surface-cache bytes with 172 structures. Seed 42 adds 181 occupied voxels, retains 100 initial and 116 returned resident meshes, 12 initial threats and a peak of four projectiles in both reference flights. Both ordinary explosive pairs detonated. Timing differences are individual container observations, with native GPU performance validation still pending. [Full CPU report](expanded-wide-hover-pads-cpu.json).

## Ordinary keyboard and pointer browser acceptance

The seed-42 Expanded Chromium scenario cleared all three airfield defenders using normal movement and pointer-aimed combat, then secured the crew while the existing enemy helicopter was airborne. Interaction was gated to the measured 1.7–2.5-unit horizontal band. The completion HUD showed approximately (42.9, 88.6) relative to the pickup at (40.5, 88.5), 3.3 m clearance, zero speed and Low hover. The successful browser run took 40.3 seconds. [Secured crew from an off-center hover](expanded-wide-hover-pad-secured.png). The initial browser connection used a preview host name rejected by Vite; the retry used the existing isolated container's private IP and passed without changing application security settings.

Independent review found no actionable correctness defects in the generation, prior-profile compatibility, rules, selection, pilot and sweep placement validation. All focused generation, identity, fallback validation, off-center runtime, tooling type check and matched workload checks passed.
