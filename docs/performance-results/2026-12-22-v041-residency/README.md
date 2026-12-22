# v0.41 terrain collider residency experiment

The normal sortie uses the authoritative voxel world for flight collision, terrain clearance, aiming, line of sight, hostile movement and destruction. Havok terrain shapes support the bounded presentation debris pool. The new manual collider activation mode retains the same admitted greedy render and prepared collision geometry while installing terrain shapes only around all launched debris regions, including settled and off-camera fragments. It activates complete required columns before physics, retains a one-column margin and replaces active dirty shapes synchronously. The normal sortie selects manual activation by default after the matched CPU and browser validation. `?colliders=eager` retains the eager diagnostic fallback. No simulation, generator or save identity changes are required.

## CPU comparison

Three paired runs per fixture alternate eager/manual order using Node 24.24.0 on Linux arm64 (Apple M5 Max), Babylon NullEngine, and real Havok-WASM shapes. Seed 8 uses the published expanded explosive generators, an identical 44-unit orthographic camera path, two local voxel blasts and two fixed 24-unit debris regions. The fixed regions isolate terrain shape installation; the native browser workload follows the live fragment bounds instead. Measurements are wall-clock CPU timings under concurrent local container workloads.

```sh
mkdir -p artifacts
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:collider-residency -- --runs 3 --output /workspace/artifacts/collider-residency-cpu.json'
```

| Generator | Initial admission eager / manual | Diagonal sync p95 eager / manual | Diagonal p99 eager / manual | First blast edit + rebuild + sync eager / manual | Peak active colliders eager / manual |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desert Fine 1.36 | 167.5 / 102.7 ms | 6.03 / 4.48 ms | 7.04 / 5.53 ms | 11.03 / 17.17 ms | 161 / 12 |
| Desert Extra fine 1.37 | 560.2 / 299.0 ms | 7.16 / 5.38 ms | 11.77 / 7.87 ms | 21.52 / 33.20 ms | 510 / 51 |
| Forest Fine 1.38 | 155.8 / 91.1 ms | 5.92 / 4.48 ms | 8.83 / 5.32 ms | 6.14 / 10.61 ms | 161 / 12 |
| Forest Extra fine 1.39 | 521.7 / 304.8 ms | 9.47 / 5.98 ms | 21.81 / 11.17 ms | 20.51 / 25.55 ms | 538 / 50 |

Times are medians across the three runs for each mode, and peak shape counts are maxima across the runs. Initial render and prepared collision vertex/triangle counts match in all 12 eager/manual pairs. Both modes remove identical voxel counts and dirty the same chunks in every authored blast. Optional time-budgeted preload work can complete at different speeds, so total resident geometry at intermediate phase boundaries may differ slightly. The manually activated mode has zero initial shapes, retains both disjoint debris regions through the route, returns to zero after debris reset, and both modes release all shapes and render meshes on disposal.

The manual mode reduces initial admission cost by approximately 39–47% across the four fixtures and lowers typical diagonal admission tails. Its first cold blast pays the shape activation cost, adding approximately 4–12 ms to the measured authoritative edit, dirty rebuild and required activation batch. All measured medians stay below the project's 100 ms destruction goal on the CPU-only workload. These figures do not measure display latency, GPU shading or the dynamic body solver. [Full repeated report](collider-residency-cpu.json).

## Correctness validation

The renderer tests exercise real Havok raycasts through updated holes, visible mesh identity, independent activation, empty and missing requests, dirty rebuilds, and disposal. The residency tests cover required camera and debris coverage, disjoint remote regions, retention, preload, and request state across empty/nonempty transitions. Independent review identified that actual shape transition counters could diverge from desired coverage for empty chunks. The implementation now tracks requested keys independently and only counts actual Havok installations and disposals. The new lifecycle regression verifies materialization, disappearance, coverage exit and re-entry.

## Native traversal benchmark

The generated traversal range at `/benchmark.html?workload=generated` offers the same pinned seed, camera samples and blasts in eager and debris-region modes. It renders at 1920×1080 with production terrain colors, lighting and water surfaces; ambient occlusion is off. Its eight phases record every frame interval, CPU submission, physics, residency, required/preload construction, activation and live debris/resource counts rather than discarding older samples. The native run requires a visible tab and invalidates incomplete/backgrounded workloads. The exported JSON includes renderer metadata, the exact generator, route, phase boundaries and cleanup totals. A native hardware run was attempted but the desktop browser access host was unavailable and the existing Firefox app had no accessible window. Native frame timings remain unmeasured pending a usable desktop session.

The browser validation exercised manual collider activation through actual rocket destruction, camera traversal, remote terrain eviction, replay restoration and restart. The generated benchmark also completed the full fixed 1,362-frame workload with live debris in Chromium, verified both blast phases, and exported all phase samples and zero-shape cleanup. The [Chromium software-rendered report](chromium-generated-traversal.json) records 255 and 931 cells removed, 150 and 300 live fragments, at most 10 and 19 active shapes in the two blast phases, and zero shapes/meshes after reset/disposal. Its renderer is ANGLE SwiftShader at 1920×1080; these frame times are verification evidence for workload completion, not native performance. The initial software-rendered test exceeded its 270-second wait during concurrent workloads and subsequently passed with a longer deadline. Eager diagnostic compatibility remains covered by the live performance report scenario.

The full v0.41 container quality gate passed 1,235 package and tooling tests, formatting, lint, generated contract checks, typecheck, production build and dependency audit. A targeted expanded-world waypoint test timeout was widened after the v0.40 exact-tag packaging build exceeded its 5-second default under concurrent load.

The final merged v0.41 preview passed all six focused Chromium scenarios in 11.5 minutes: complete generated traversal export, fuel-tank ignition and restoration, full installation operation and extraction, eager diagnostics, manual Extra fine woodland destruction/eviction/replay and Expanded midpoint traversal. The actual final generated workload report above was captured from that run.
