# v0.34 forest biome validation

## Matched staging views

Seed 8, Relaxed, rules 1.11, with the established Standard camera and a 1280 × 720 Chromium viewport. The production-style candidate used the existing NGINX image and optimized v0.34 source bundle before the package version bump. Both forest generators place 88 rooted conifers and 32 shrubs in this seed. The staging clearing preserves access to the rescue, supply and extraction approaches; clustered woodland occupies other areas of the map.

| Density | Biome | Occupied cells | Render triangles | Collider triangles | Tracked bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Fine | [Desert view](1.20.0-desert.png) | 782,646 | 28,040 | 26,934 | 6,226,168 |
| Fine | [Forest view](1.22.0-forest.png) | 789,404 | 41,848 | 40,280 | 8,197,888 |
| Extra fine | [Desert view](1.21.0-desert.png) | 6,258,672 | 106,742 | 105,000 | 25,728,360 |
| Extra fine | [Forest view](1.23.0-forest.png) | 6,311,447 | 156,198 | 152,984 | 34,369,896 |

The woodland adds approximately 49% and 46% render triangles and 32% and 34% tracked bytes at the two respective densities. Raw diagnostics: [desert Fine](1.20.0-desert-performance.json), [forest Fine](1.22.0-forest-performance.json), [desert Extra fine](1.21.0-desert-performance.json), [forest Extra fine](1.23.0-forest-performance.json). Tracked bytes describe the application-owned terrain and presentation buffers exposed by diagnostics. The figures exclude total browser, native GPU and WASM allocation.

The focused browser suite passed all five scenarios against the final rooted-tree candidate. It covers both terrain densities, exact terrain and presentation resource reset across repeated Fine biome switches, independent biome and detail deployment, save and restart identity, a complete Standard seed-42 mission through normal mouse and keyboard controls, and a one-time Standard seed-2 resupply with reload and consumed-cache restoration.

## Native flight and destruction samples

Firefox 162 on the Apple M5 Max target machine (18 logical processors), WebGL 2 ANGLE Metal, used an isolated temporary desktop window and origin. Each downloaded report confirms an actual 1488 × 840 render buffer at device pixel ratio 2, 100% render resolution, SSAO and 2048-pixel shadows. The four samples use seed 8, Relaxed and rules 1.11. The native session overlapped the container reference sweep and some software-rendered browser validation. Each run includes one real rocket impact and ordinary horizontal flight. Pointer targets and elapsed flight time vary by biome, and the frame percentiles use the most recent 600 active frames. The forest shots visibly removed cells from multiple conifers and shrubs. The Fine forest sample damaged two trees and three shrubs; the Extra fine sample damaged two trees and two shrubs. The original desktop sortie remained paused in its original window.

| Sample | Frame p95 / p99 (ms) | CPU p95 (ms) | Blast CPU (ms) | Removed cells | Dirty chunks | Peak moving bodies | Discarded simulation time (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [Desert Fine](native-desert-fine.json) | 31 / 41 | 14 | 83 | 714 | 2 | 300 | 274.7 |
| [Forest Fine](native-forest-fine.json) | 24 / 34 | 10 | 42 | 199 | 2 | 199 | 0 |
| [Desert Extra fine](native-desert-extra.json) | 21 / 30 | 16 | 105 | 5,935 | 4 | 300 | 217.7 |
| [Forest Extra fine](native-forest-extra.json) | 19 / 28 | 13 | 101 | 1,161 | 8 | 300 | 50 |

Both forest densities remained playable during actual destruction. The Extra fine forest rocket exercised eight dirty chunks, with 23 ms render meshing, 22 ms collision geometry and 12 ms collider rebuild. The 300-body cap held. The Fine blast met the existing 100 ms response target; the Extra fine blast slightly exceeded it. The forest frame p95 samples exceed the 16.7 ms target, and Fine p99 slightly exceeds 33.3 ms. Concurrent load, different destruction locations and flight timing limit direct comparisons. Retain the current defaults and continue the matched target-GPU workload and large collapse profiling in VS-007. A longer human woodland playtest remains open.

## Reference sorties

The reference pilot uses 16 representative seeds across Relaxed, Standard and Veteran at both voxel sizes. The repeated desert runs use the historic generators and rules 1.11.0. Their deterministic result digests match the v0.33 report byte for byte. Forest results use the final geometry after the root-support review fixes. Aesthetic placement is bounded and may gracefully underfill constrained seeds; the sweep is representative evidence, not exhaustive enumeration of every seed.

| Biome and density | Successful sorties | Minimum armor | Minimum remaining fuel (ticks) | Deterministic SHA-256 |
| --- | ---: | ---: | ---: | --- |
| [Desert Fine](desert-fine-48.json) | 48/48 | 71 | 7708 | `49fadca1d5e4e012ca1e4a684292bfbf30b5cf5257651a6022137a3ac0a90e24` |
| [Desert Extra fine](desert-extra-48.json) | 48/48 | 71 | 7704 | `5fe36cbdbdef3bf9e5ab384de282b447d228d7c80f60d47ac693758111942c73` |
| [Forest Fine](forest-fine-48.json) | 48/48 | 71 | 7697 | `09be7971725b947efa224ec09bd6170ef8a232919ba21b319b1246d155fd74eb` |
| [Forest Extra fine](forest-extra-48.json) | 48/48 | 79 | 7705 | `b82c14fa6114c0745aa45ffcfc66e55135c7680dbacafb36819acfd1964f70f8` |

All 96 forest and all 96 desert cases completed. Reproduce the workload with the [container seed-sweep guide](../../difficulty.md#broad-deterministic-seed-sweep), selecting generator 1.22.0 or 1.23.0 and rules 1.11.0.
