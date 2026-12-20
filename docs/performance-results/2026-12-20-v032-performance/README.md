# v0.32 destruction performance

## Native gameplay baseline

The published v0.31.0 image (commit `23ba3a814b40adb26c5a852a4b48eb916b142c37`) ran on an isolated loopback server and a temporary Firefox 162 window on the Apple M5 Max target machine (18 logical processors, 128 GiB RAM). Firefox Responsive Design Mode provided a 1920 × 1080 CSS viewport at device pixel ratio 2 without throttling. Each downloaded gameplay report confirms the actual WebGL 2 render buffer is 1920 × 1080. The ANGLE Metal renderer string is generic (Apple M1 or similar). The window was smaller than the responsive viewport, so portions of the viewport were clipped on screen. Concurrent container profiling and other desktop activity can affect timing.

All samples use the existing production lighting, SSAO, 2048-pixel shadows, Extra fine 0.25 m voxels, 32³ chunks, merged collision geometry and a 300-body limit. The seed 42 Relaxed sortie was stationary at the initial position. Two ordinary right clicks at the same window coordinate, with a restart between them, produced identical 6,049-voxel, four-chunk edits. The first shot was taken late in the running sortie and the second just after a restart. The seed 67 Standard strategic encounter exercises actual hostile fire, flight, two rockets and a cannon burst. The player took armor damage and moved from 68 m to 49 m away from the waypoint; this is a representative manual run with variable timing. The strategic export was taken after the last blast and does not retain active projectiles at the export tick. Frame percentiles reflect the latest 600 active frames, including settling time; individual blast samples survive that window.

| Scenario | Frame p95 / p99 (ms) | CPU p95 (ms) | Blast CPU samples (ms) | Removed voxels | Moving-body peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Extra fine rocket 1](baseline-extra-1.json) | 19 / 25 | 15 | 117 | 6,049 | 300 |
| [Extra fine rocket 2](baseline-extra-2.json) | 16 / 19 | 14 | 93 | 6,049 | 300 |
| [Extra fine strategic combat](baseline-extra-strategic.json) | 22 / 28 | 17 | 22–79 (11 samples) | 9,527 | 300 |

The matched rockets spent 36/32 ms in simulation and edit, 40/33 ms in mesh and collider rebuild, and 18/11 ms spawning debris. The remaining 23/17 ms includes downstream presentation and render submission. The strategic scenario included 5,650- and 3,710-voxel rocket impacts and nine smaller cannon impacts. The first rocket sample discarded one 16.7 ms simulation tick; the other two runs discarded no simulation time. This establishes current exact-resolution gameplay timing and identifies synchronous destruction costs, with considerable variation even for the same edit. The response target refers to CPU-side render completion, and the frame interval is the browser render-loop observation.

## Combat-frame ownership

A large destruction commit was deeply cloned at the combat environment boundary, cloned again when returning the combat frame, and cloned at the mission boundary. Inspection confirmed that the second copy was of a frame-local collection already owned by the step. Returning that collection directly preserves isolation from the environment, and the mission boundary continues to copy externally supplied combat frames.

An isolated container microbenchmark modeled 6,049 removed-voxel records plus a 512-voxel fragment. Across six alternating rounds of 100 commits, the median cost of the old two-copy path was 10.884 ms/commit; the single boundary copy cost 5.268 ms/commit (51.6% lower in this isolated phase). All 137 simulation tests passed, including an adversarial test of nested mutation by both the environment and caller between returned frames. Independent review traced these ownership boundaries and found no regression.

## Synchronous renderer and collider replacement

The existing renderer disposed and recreated visible meshes, shadow-list entries, hidden collision meshes and Havok bodies for every dirty chunk. The selected increment retains the visible mesh and registered static body for a nonempty chunk, applies the new vertex data, installs a new authored collision shape and disposes the prior shape and hidden mesh. An empty chunk still removes its complete presentation and collider. All updates remain synchronous before the next physics step.

An isolated NullEngine/Havok profile alternated pre-captured before/after geometry from seed 42, generators 1.20/1.21 and the radius-5, strength-0.9 boundary blast at `(64, surfaceHeight(64, 64), 64)`. This removes 744/5,928 voxels and affects four chunks in both densities. The profile timed 16 alternating rebuild cycles, or 64 dirty-chunk rebuilds per density. Its timing fixture was diagnostic and did not add a machine-dependent assertion to CI.

| Density | Phase | Baseline total (ms) | Candidate totals (ms) |
| --- | --- | ---: | ---: |
| Fine | Mesh update | 25.908 | 8.055 / 4.485 |
| Fine | Collider rebuild | 127.907 | 91.238 / 69.314 |
| Extra fine | Mesh update | 13.277 | 6.754 / 6.676 |
| Extra fine | Collider rebuild | 93.258 | 75.870 / 73.693 |

The 17 focused renderer tests passed with the real Havok adapter, including both collider topologies and chunk edges, fine physical scale, post-edit raycasts, support loss, repeated mesh/body identity reuse, merged shape removal and restoration, full chunk deletion/recreation, bounded scene-mesh counts and final disposal. Independent review found no actionable issue. The native browser and repeated-session measurements below validate the integrated path with physical debris.

## Authoritative voxel edits and blast scan

The voxel store now deduplicates edits with an exact numeric linear coordinate identity, calculates the chunk and local index once per changed cell, and reuses them for the write. The bounded blast scan traverses occupied cells directly within each intersecting chunk, without exporting mutable storage. It retains the existing distance, material resistance, global removal ordering, dirty-chunk/revision and debris sampling rules. The numeric key covers all supported dimensions without 32-bit truncation (maximum key is below 2³³). The visitor validates integer bounds and clips partial chunks.

The `pnpm perf:cpu` bundled benchmark includes reproducible seed-42 Extra fine workloads at the same four-chunk boundary as the geometry profile. Each timed cycle restores the same authoritative occupancy, so the times include restoration. Generation is outside the measurement. Each blast removes 5,928 voxels. The combined workload evaluates structural support but produces zero collapsed voxels, zero fragments and zero pending structures. It does not establish a timing result for a large unsupported fragment.

| Workload (mean roundtrip, ms) | Published implementation | Optimized run 1 | Optimized repeat |
| --- | ---: | ---: | ---: |
| Blast and restore | 15.4485 | 7.2003 | 7.7850 |
| Edit remove and restore | 8.4231 | 4.4661 | 5.3091 |
| Blast, support evaluation and restore | 20.5562 | 7.2691 | 11.0863 |

The repeat confirms a 50% reduction in the measured blast roundtrip and 37% reduction in the edit roundtrip. Both runs show the improvement in the combined workload, with run-to-run variability. Structural support semantics are preserved. The 105 voxel tests, game type check and exact Fine/Extra geometry signature tests passed. New tests cover maximum-volume coordinate identity, a direct 2³² collision case, clipped occupied-cell traversal order and invalid bounds. Independent review confirmed the original edit, traversal and deterministic ordering behavior.

## Synthetic structural collapse

A separate matched container measurement detaches a real registered 4,096-voxel fragment. The fixture uses a 64 × 32 × 64 voxel world with 16³ chunks and one solid material (ID 1, stone, resistance 0.5). The external support cell is `(16, 0, 16)`; the owned root is `(16, 1, 16)`. The rest of the registered structure is a complete rectangular block of 4,096 cells (`x=8..39`, `y=2..9`, `z=8..23`, inclusive). Each iteration removes the root, calls `StructureSupport.collapseAffected` with that removed record, asserts 4,096 collapsed voxels, exactly one fragment and an empty pending queue, then restores the root and all fragment cells to their recorded materials. The same restored world and support registry run 20 untimed warmups and 100 measured iterations with the v0.31 implementation and the current implementation in the same container tooling. Percentiles use the sorted sample at index `floor(n × fraction)`.

| Phase | v0.31 median / p75 / p95 (ms) | Candidate median / p75 / p95 (ms) |
| --- | ---: | ---: |
| Structural collapse | 13.5643 / 14.8177 / 18.6659 | 11.8505 / 13.5689 / 17.0743 |
| Root removal, collapse and restore | 17.5476 / 19.0188 / 23.3145 | 14.3929 / 16.6605 / 20.0837 |

The median collapse phase is 12.6% shorter and the full cycle is 18.0% shorter. The support evaluator implementation is byte-identical across versions, so the improvement reflects faster authoritative edit/removal and restoration. The scratch measurement used no timing assertion in the regular test gate. Actual generated camp collapse under native rendering and concurrent combat remains a distinct workload for further measurement.

## Integrated candidate native gameplay

The production-style optimized bundle contains the three reviewed implementation increments through commit `4a356bf`; it was built before the release version bump, so the exported game version remains 0.31.0. It ran on a second isolated loopback origin using the same Firefox responsive viewport and production image configuration. The candidate runs used the same pointer window coordinate (985, 805, including browser chrome). The first Extra fine click produced a slightly different impact, so only the two restarted 6,049-voxel runs form the exact Extra fine comparison. All exports report 1920 × 1080, the same lighting settings and the 300 peak moving bodies. The matched Fine baseline and candidate were measured in the same later native session, with autosave paused in both due to the prior incompatible density save. Extra fine seed 42 had autosave on in both builds. The strategic runs used the same manual input sequence with differing tick timing and impact locations; they are representative combat samples rather than deterministic timing pairs.

| Scenario | Frame p95 / p99 (ms) | CPU p95 (ms) | Blast duration (ms) | Removed voxels | Dropped simulation time (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Extra candidate, exploratory](candidate-extra-1.json) | 18 / 25 | 15 | 99 | 6,047 | 33.3 |
| [Extra candidate, exact repeat 1](candidate-extra-2.json) | 16 / 18 | 13 | 76 | 6,049 | 0 |
| [Extra candidate, exact repeat 2](candidate-extra-3.json) | 15 / 16 | 13 | 83 | 6,049 | 0 |
| [Fine baseline](baseline-fine.json) | 12 / 15 | 7 | 51 | 743 | 16.7 |
| [Fine candidate](candidate-fine.json) | 11 / 17 | 7 | 52 | 743 | 72.7 |
| [Extra candidate strategic combat](candidate-extra-strategic.json) | 13 / 16 | 11 | 23–77 (10 samples) | 11,721 | 115.7 |

The matched Extra fine blast CPU times improved from 93–117 ms to 76–83 ms. The candidate simulation/edit phase took 20–22 ms versus 32–36 ms, synchronous rebuild took 28–30 ms versus 33–40 ms, and the final world had exactly 6,193,999 occupied voxels, 114,606 visible triangles, 112,718 collider triangles, 4,057,848 collision geometry bytes and 26,846,752 peak tracked bytes in all four matched runs. Fine retained 774,514 occupied voxels, 29,964 visible triangles, 28,800 collider triangles and 6,525,136 tracked bytes, with similar measured blast response. The two exact Extra fine candidate samples meet the proposed 100 ms response and 16.7/33.3 ms frame p95/p99 budgets, and both discard zero simulation time. The exploratory run also meets the response target but exceeds the p95 frame target.

The candidate strategic run includes two rocket impacts (5,650/5,875 voxels) and eight smaller cannon impacts while the aircraft moves under fire, reaching 52/100 armor. Its largest blast response is 77 ms. The live panel during the active sequence showed frame p95/p99 of 18/29 ms; the exported later 600-frame window shows 13/16 ms. The session discarded 115.7 ms of simulation time, including startup; the samples cannot establish uninterrupted 60 fps throughout combat. The combined workload removed 11,721 voxels versus 9,527 in the baseline, so a direct percentage speedup for strategic gameplay would be misleading. The comparison supports retaining current detail, presentation and body budgets. Remaining acceptance work is profiling substantial unsupported fragments in generated camps during native rendering, active combat frame spikes and broader representative target-machine runs.

## Deterministic reference sorties

The same 16 seeds and three difficulty presets as the [published rules-1.10 reference validation](../../gameplay/balance-results/collision-1.10/README.md) completed 96/96 reference sorties on the optimized core (48 for each density). The full deterministic result digests are unchanged: [Fine](fine-48.json) `a48843d708d1ae9d845365f29dd9c408ac8b1cbe49e29674728a27a9aa35bf03`, [Extra fine](extra-48.json) `c25232dac5bec155095b14d7b5cea75a76d28461f77b0ad9456a294587049658`. All mission completions, resources, threats and recorded authoritative outcomes match the published reference. No new generator or rules identity is required.

## Repeated destruction and restart lifecycle

The candidate passed the focused production Chromium diagnostics scenario, including pause, retained samples and redeployment reset. Eight destruction/restart cycles in each density ran against the isolated candidate with seed 67 and rules 1.10. The two Chromium sessions and the full project gate ran concurrently. Both reports completed without browser errors or failures. Each live cycle removes the same 531 Fine or 4,227 Extra fine voxels in one/seven dirty chunks, with 300 peak allocated bodies and 298–300 observed moving bodies. The exact after-reset tracked data, collision geometry, zero bodies, zero destruction samples and saved tick zero pass every cycle, matching the prior v0.31 reports.

| Density | Reset tracked data (bytes) | Reset collision geometry (bytes) | Candidate baseline → eighth post-GC heap (bytes) | v0.31 baseline → eighth post-GC heap (bytes) |
| --- | ---: | ---: | ---: | ---: |
| [Fine](candidate-fine-strategic-destruction-8.json) | 6,327,040 | 997,704 | 22,231,224 → 26,173,284 | 22,268,360 → 26,273,480 |
| [Extra fine](candidate-extra-strategic-destruction-8.json) | 25,961,320 | 3,872,520 | 29,970,008 → 34,012,008 | 30,010,032 → 34,049,888 |

The early page-heap increase is similar to the previous eight-cycle comparison. No growth in the tracked resource reset values was observed. These observations cover browser-visible tracked resources and a bounded heap window; they do not measure total native GPU or WASM memory nor establish long-duration leak freedom.
