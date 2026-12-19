# Diorama surface depth and building detail (v0.18 candidate)

## Matched visual scenes

Seed 42, Fine, ordinary staging scene at 1280 × 720, using the checked production candidate with 12 AO samples, 8 bilateral samples, half-resolution AO and blur, radius 1.25, strength 0.9 and maximum depth 150. The deterministic mipmapped surface grain is enabled in both images.

| Ambient shading on | Ambient shading off |
| --- | --- |
| ![Ambient shading on](ambient-on.png) | ![Ambient shading off](ambient-off.png) |

Seed 43, service shelter, matched helicopter position (approximately x=115, z=71.7) and low hover. The new roof elements and facade are occupied material cells; the existing generator remains available for an old sortie.

| Detailed generator 1.6 | Historical generator 1.4 |
| --- | --- |
| ![Detailed shelter](shelter-detailed.png) | ![Historical shelter](shelter-historical.png) |

## Container destruction and restoration

Four sequential pairs used pinned Chromium with WebGL 2 ANGLE/SwiftShader at 1280 × 720, 18 reported logical processors, seed 42, Relaxed, generators 1.6 and 1.7, rules 1.2, and ordinary right-button rocket input at (605, 500). The test saves, reloads and restarts the edited world; Extra fine additionally redeploys to Fine. The candidate still reports package version 0.17.0 because the release bump follows verification. The sequence alternates AO on, off, off, on. Each export retains the active frame samples and records cumulative destruction and body work.

| Run | AO | Voxel edge | Removed | Render / collider triangles | Frames | Frame p95 / p99 (ms) | Peak destruction work (ms) |
| --- | --- | ---: | ---: | --- | ---: | --- | ---: |
| 1 | On | 0.5 | 536 | 27,840 / 26,696 | 147 | 72.6 / 370.7 | 14.2 |
| 1 | On | 0.25 | 4,222 | 106,966 / 105,098 | 124 | 99.6 / 322.5 | 16.2 |
| 2 | Off | 0.5 | 773 | 28,072 / 26,928 | 139 | 96.7 / 497.5 | 25.8 |
| 2 | Off | 0.25 | 6,123 | 107,626 / 105,760 | 110 | 147.6 / 472.3 | 32.4 |
| 3 | Off | 0.5 | 773 | 28,072 / 26,928 | 128 | 102.4 / 550.7 | 25.2 |
| 3 | Off | 0.25 | 6,123 | 107,626 / 105,760 | 103 | 157.2 / 561.9 | 32.5 |
| 4 | On | 0.5 | 773 | 28,072 / 26,928 | 87 | 400.5 / 4,552.3 | 26.1 |
| 4 | On | 0.25 | 6,123 | 107,626 / 105,760 | 82 | 443.9 / 3,304.1 | 58.5 |

The first run produced a smaller crater because real-time input duration varies with browser scheduling. Runs 2–4 produced matching terrain/removal counts and tracked peak bytes (6,253,408 Fine / 25,645,816 Extra fine), with 299–300 moving bodies. The large frame-interval variance across this sequential software-renderer series prevents a reliable estimate of AO overhead. Frame intervals include scheduling delays and rendering; synchronous destruction work uses separate CPU timings. Project-tracked bytes exclude GPU render targets, driver allocations and the physics engine's internal allocations. The raw exports are retained beside this report. Native GPU readings are required to establish a hardware frame budget.

## Authoritative compatibility and mission checks

All older generator and replay goldens were retained. New generator signatures pin 1.6 and 1.7, including occupied material and structure ownership. Fixed-tick rocket replay fixtures remove real new roof/post cells at both densities and verify exact saved world, replay and continuation hashes.

The reference pilot completed four different layouts at Standard for each new generator, with four threats disabled and 100 armor in all eight runs. The seed order is 8, 42, 1, 43. Fine completion ticks were 969, 1069, 944, 1191; Extra fine ticks were 969, 1066, 944, 1185. See [Fine results](pilot-1.6.json) and [Extra fine results](pilot-1.7.json).

## Native desktop GPU measurements

The target Apple Silicon Mac ran Firefox 162 with WebGL 2, reported ANGLE Metal (an Apple M1 or similar), 18 logical processors and DPR 2. A temporary tab used the isolated production candidate origin. Four seed-42 stationary sortie samples had identical spawn position, zero terrain edits and 600 retained frames each. Firefox reported a 504 × 243 render viewport; an attempted window expansion yielded a blank capture, so the measurements use this small viewport and do not establish full-size AO performance in combat.

| Terrain | AO | Frame p50 / p95 / p99 (ms) | CPU p95 (ms) | Render / collider triangles |
| --- | --- | --- | ---: | --- |
| Fine | Off | 8 / 9 / 10 | 4 | 27,458 / 26,296 |
| Fine | On | 8 / 9 / 10 | 4 | 27,458 / 26,296 |
| Extra fine | Off | 8 / 10 / 12 | 7 | 105,756 / 103,864 |
| Extra fine | On | 8 / 10 / 15 | 7 | 105,756 / 103,864 |

All four cases retain identical geometry and tracked storage within each density, and remain below a 16.7 ms p95 frame interval. See the [Fine off](native-fine-ao-off.json), [Fine on](native-fine-ao-on.json), [Extra fine off](native-extra-ao-off.json) and [Extra fine on](native-extra-ao-on.json) exports. AO stays enabled by default with a player-controlled fallback; full-size gameplay explosion profiling remains open.

The technical range forces 1920 × 1080 during scripted runs independently of the browser viewport. The same native Firefox session completed four eight-second representative 192² runs with merged collision, 16³ and 32³ chunks, and 300 and 1,000 rigid bodies. Each removed exactly 1,428 voxels in four bursts and reached its full moving-body target. The technical range retains its fixed presentation without gameplay AO or grain.

| Bodies | Chunk edge | Frame p95 / p99 (ms) | Physics p95 (ms) | Peak synchronous burst (ms) | Peak visible latency (ms) |
| ---: | ---: | --- | ---: | ---: | ---: |
| 300 | 16 | 9 / 13 | 2 | 21 | 35 |
| 300 | 32 | 9 / 10 | 2 | 20 | 23 |
| 1,000 | 32 | 9 / 12 | 5 | 24 | 30 |
| 1,000 | 16 | 10 / 12 | 5 | 40 | 53 |

The [raw native technical-range export](native-physics-192.json) includes renderer, resolution, geometry, sample counts, all individual bursts and memory observations. This is a short exploratory comparison with one sample per configuration. It supports the existing 32³ gameplay chunk choice and 300-body cap, with additional headroom observed in the technical range. Repeat the wider matrix and measure full-size live gameplay with AO before final world-scale budgeting.
