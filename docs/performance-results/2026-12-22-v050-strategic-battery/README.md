# v0.50 Large strategic missile battery acceptance

Experimental Large Desert Fine generator 1.60 with rules 1.21 adds a third operation when complete safe placement is available. The final generator pass starts from the complete 1.59 sortie, preserving the original two installation chains, wider pickups, checkpoint scenery, cargo and airfield response. The S-300PS uses its existing light armor and active SAM weapon; the Scud-B uses its existing light armor and authored passive launcher-target behavior. The radar and concrete barriers use the existing independent owned voxel modules. The new objective requires disabling both vehicles before extraction. It is emitted only with the complete site, and the tactical map labels the installation MISSILE SITE.

## Representative placement and ordinary engagement

The initial eight-seed probe accepted seven complete sites, safely omitting the maximum uint32 seed. Each emitted site includes two vehicle actors, one radar and two barriers. The fixed site-placement cap is 4,096 owned cells. The actual probe gives the following centers and newly owned cell counts.

| Seed       | Site center (x, y, z) | Owned cells |
| ---------- | --------------------- | ----------- |
| 0          | 339.25, 7, 193.5      | 337         |
| 5          | 237.75, 3, 344.5      | 252         |
| 8          | 236.75, 3, 155        | 248         |
| 11         | 314.75, 3, 264        | 314         |
| 42         | 155.5, 5, 301.75      | 318         |
| 43         | 152, 3, 249.75        | 250         |
| 67         | 311.25, 3, 238.5      | 249         |
| 4294967295 | Omitted safely        | 0           |

The seed-42 Standard runtime regression used ordinary reference flight and combat commands, capturing a save after exactly one strategic target was disabled. The pilot disabled both battery targets, completed all five mission objectives and extracted. Restoring that partial battery save and applying the exact remaining command sequence produced the same terminal snapshot, world edit count and airfield state. The focused run passed in 27 seconds. The existing Large rules are reused for initial calibration.

The exact seed-42 comparison with generator 1.59 confirms every previously occupied voxel retains its material. The increment adds exactly 318 previously empty, uniquely owned cells. All original mission objectives, threats, equipment, structures, installations, landmarks, water, materials, supplies and other combat state are retained. The complete historical 1.59 metadata and occupied-voxel fingerprints are recorded in the compatibility suite. The eight independent actual placement cases passed, as did the exact additive comparison (24.5 seconds).

An independent review identified that the initial sweep validator treated intentional empty omission as a failure. The corrected validator distinguishes complete omission from orphan actors, structures or an installation; verifies exact emitted targets and site/radar identity; and requires both targets disabled. Seven focused validation cases passed; independent re-review found no remaining actionable defects.

## Reference sorties

All 24 calibrated Large cases completed successfully across the eight reference seeds and three difficulties. The 21 cases with an authored battery completed both exact additional targets and the required objective. The three maximum-uint32 cases emitted no battery objective, actors, site or structure and completed the four original objectives. With unchanged Large resource tuning, minimum remaining armor was 62, fuel 8,917 ticks, cannon ammunition 31, and the longest sortie took 4,604 ticks (previously 4,211 under 1.59). These results support carrying the existing budget into the preview. [Full reference sweep](reference-sweeps/1.60.0-24.json).

## Matched 512-unit CPU workload and radar damage

The project container uses Linux arm64, Node 24.24.0, Babylon NullEngine and Havok WASM. The two seed-8 fixtures use actual generated terrain, identical eager startup and residency workloads, seed-0 explosive chain and seed-42 Standard reference pilot.

| Generator | Generation and adapter | Eager startup | Occupied voxels | Reference step p95 / p99 |
| --------- | ---------------------- | ------------- | --------------- | ------------------------ |
| 1.59      | 11,185 ms              | 3,833 ms      | 11,454,178      | 2.28 / 4.40 ms           |
| 1.60      | 11,330 ms              | 2,927 ms      | 11,454,426      | 2.54 / 5.88 ms           |

Both fixtures allocate 33,554,432 authoritative voxel bytes and retain 100 initial and returned resident meshes. The new battery adds 248 seed-8 owned voxels and three structures, increasing the measured surface cache from 829,440 to 915,456 bytes. Seed-42 reference flight adds two threats (14→16), with observed peak projectile counts five and four respectively. Both completed. The single observed authoritative step p99 increases by 1.49 ms; these individual timings were collected under concurrent container work and do not establish native GPU frame timing.

The separate ordinary seed-42 Relaxed radar shot removed 46 of 238 authored radar cells and 505 voxels overall in one dirty chunk. The damage transition took 5.53 ms; synchronous derived geometry and Havok collider rebuild took 3.79 ms (2.20 ms collider rebuild). Both before and after the edit, 132 meshes remained resident. The ordinary runtime regression independently verified changed render and collision meshes, and exact save restoration. The combined historical checkpoint and new strategic operation/radar regressions passed all three tests. [Complete CPU report](strategic-battery-cpu.json).

## Ordinary browser acceptance and responsive HUD

The seed-42 Relaxed Chromium scenario used ordinary keyboard flight, M tactical overview and pointer-aimed combat. It verified the MISSILE SITE map label, engaged the actual S-300PS and Scud-B markers, advanced the objective from 0/2 through 1/2 to 2/2, then saved and restored the exact generator, rules, destroyed actors and objective progress. The final complete run passed in 1.3 minutes.

The initial 1024×600 test exposed a 22-pixel mission/map overlap with the sixth row. The compact styles now fit all six rows with both the visible airfield warning and its actual hidden-state layout, while preserving the previous five-row behavior. A bounded short-height tablet layout also fits the six-row mission above the resources at 760×600, with the existing hidden minimap behavior. The final browser regressions verified that all required rows were visible and unclipped. All three existing tactical overview profiles and both tactical-map clarity viewports passed; the resized map assertion now samples the complete live DOM frame and waits briefly for it to settle, retaining containment, pixel, focus and restore checks.

[760 × 600 mission layout](strategic-battery-six-row-layout-760.png) · [1024 × 600 mission layout](strategic-battery-six-row-layout-1024.png) · [Missile site tactical map](strategic-battery-missile-site-map.png) · [S-300PS engagement](strategic-battery-sam-targeted.png) · [Scud-B engagement](strategic-battery-launcher-targeted.png) · [Completed strategic objective](strategic-battery-neutralized.png).
