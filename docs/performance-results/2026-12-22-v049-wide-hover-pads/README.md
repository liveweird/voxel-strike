# v0.49 Large installation hover pads

Experimental Large Desert Fine generator 1.59 uses rules 1.20 with the existing flight, interaction, combat and resource tuning. Earlier generator/rules identities remain available for established links and saves.

## Generation and interaction

The new pass starts from the complete 1.58 sortie. It searches up to 512 deterministic candidates per pickup, retaining the existing coordinate as the first candidate and ranking nearby alternatives by displacement. Each accepted pad has a level 9 × 9 physical-unit core and a 13 × 13 square rotor envelope. The core is filled upward by at most two units and its top surface receives the installation pad material. The envelope must contain no higher terrain or owned structures. The larger surface accommodates the existing rotor samples and allows an ordinary off-center low hover without changing the flight model.

The generator reserves water, the captured road network, complete actor footprints, structures, swept convoy and patrol paths, airfield response, supplies, explosive envelopes, spawn, extraction and the other pickup. At most two pads and 4,096 edits are applied in a single batch. Each site is independently optional; if the full placement cannot be validated, its original pickup and terrain are retained. The accepted objective and landmark share the same position, the landmark radius becomes 9.25, and convoy cargo exclusion circles are refreshed from the resulting landmarks.

The fixed reference seeds all accept both pads. Synthetic regressions cover the complete square envelope, a high outer cell, the flat painted core, reservation corners, world bounds, atomic fallback against water, road and structure ownership, and the total edit budget.

| Seed       | Rescue (x, y, z) | Retrieve (x, y, z) |
| ---------- | ---------------- | ------------------ |
| 0          | 322.5, 5, 322.5  | 66.5, 4.5, 224.5   |
| 5          | 128.5, 4, 160.5  | 292.5, 6.5, 362.5  |
| 8          | 380.5, 7, 232.5  | 300.5, 6.5, 304.5  |
| 11         | 301.5, 5, 57.5   | 194.5, 5, 344.5    |
| 42         | 142.5, 7, 192.5  | 222.5, 5, 364.5    |
| 43         | 276.5, 5, 418.5  | 368.5, 7, 226.5    |
| 67         | 294.5, 4, 436.5  | 158.5, 6, 222.5    |
| 4294967295 | 192.5, 5, 400.5  | 332.5, 6, 216.5    |

## Ordinary flight and interaction regression

The seed-42 runtime regression uses the ordinary reference pilot, changing only flight commands during the unlocked pickups to approach a point 2.1 units from each center (one cardinal, one diagonal offset). It enables interaction only within the measured 1.7–2.5-unit horizontal band and near the requested offset. Both pickups complete, the sortie succeeds, and the save restores the exact state and airfield response. The initial focused test passed in 26 seconds. This is measured authoritative simulation evidence.

## Reference sorties

All 24 calibrated cases (eight seeds, three difficulties) completed successfully. Every case included both widened pads. The reference pilot uses normal commands and completed the same four required objectives. Compared with 1.58, minimum remaining armor was 71 (previously 62), fuel 8,949 ticks (previously 9,021), cannon ammunition 36 (previously 37), and maximum completion length 4,211 ticks (previously 4,179). The new positions change route lengths and individual combat trajectories; these results cover deterministic reference inputs, with human difficulty validation still open. [Full sweep](reference-sweeps/1.59.0-24.json).

The full historical compatibility and per-seed pad coverage suite passed all 15 tests, including the exact published 1.48, 1.57 and 1.58 occupied-voxel and metadata fingerprints and convoy cargo exclusions matching all current protected landmarks. Independent review found no actionable correctness defects.

## Ordinary keyboard and pointer browser acceptance

The seed-42 Chromium candidate used normal movement keys and pointer-aimed combat to clear all three required ground-base defenders. With the base intelligence pickup unlocked, it approached the wider pad and completed retrieval while interaction was gated to the measured 1.7–2.5-unit horizontal offset. The visible HUD reading at completion was (224.6, 364.4), relative to the pickup at (222.5, 364.5), with 3.3 m clearance, zero speed and Low hover. The browser test passed in 1.4 minutes. [Secured off-center retrieval](wide-hover-pad-off-center-secured.png). This initial screenshot predates the integration of the final tactical overview interface; the static release acceptance exercises the integrated candidate.

## Matched 512-unit CPU workloads

The project container uses Linux arm64, Node 24.24.0, Babylon NullEngine and Havok WASM. The matched seed-8 generated fixtures run the same eager geometry and residency traversal, and the same ordinary seed-42 Standard reference pilot and seed-0 explosive chain. The new benchmark identity uses the established Large explosive workload seed to permit a like-for-like comparison.

| Generator | Generation and adapter | Eager startup | Occupied voxels | Reference step p95 / p99 |
| --------- | ---------------------- | ------------- | --------------- | ------------------------ |
| 1.58      | 11,961 ms              | 3,569 ms      | 11,453,809      | 1.95 / 4.19 ms           |
| 1.59      | 9,932 ms               | 3,156 ms      | 11,454,178      | 1.97 / 4.18 ms           |

Both fixtures allocate 33,554,432 authoritative voxel bytes, 829,440 surface-cache bytes and 214 structures. They retain the same 100 initial and returned resident meshes and identical tracked geometry at those points. Seed 8 adds 369 occupied voxels. The recorded seed-42 flight has 14 initial threats in both cases and peak projectile counts of four and five respectively; both completed. Both seed-0 explosive chains detonated their complete pairs. These individual measurements were collected under concurrent container work and do not establish native GPU frame timing. [Complete CPU report](wide-hover-pads-cpu.json).
