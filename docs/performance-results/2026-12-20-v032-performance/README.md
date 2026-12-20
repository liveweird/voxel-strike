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
