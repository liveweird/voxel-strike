# Performance prototype

## Objective

Determine whether the proposed desktop-browser stack can support a destructible voxel battlefield with hundreds of simulated fragments, while retaining headroom for gameplay, art and effects. The prototype is a technical range with a deterministic 96×96-voxel desert fixture and destructible structures. It uses chunk meshes, Havok rigid bodies, dynamic terrain colliders, shadows and GPU particles.

The production targets remain provisional. The initial benchmark aims for a 1920×1080 render buffer, p95 frame time at or below 16.7 ms and p99 at or below 33.3 ms. Measure explosion latency, including voxel edits, collider reconstruction and debris setup, separately from steady-state rendering.

## Expanded validation range

The second prototype adds a deterministic 192×192-voxel representative desert fixture with more structures, while retaining the original 96×96 reference. Each fixture can run with 16³ (4,096-voxel) or 32³ (32,768-voxel) chunks while preserving terrain, structures, blast centers, timing and rigid-body work. The larger scenario executes four stages and six actual terrain/structure blasts, including two paired bursts. The same rigid-body pool is relaunched at each stage. This makes the pending 16³/32³ hardware comparison a selectable one-variable sweep.

- Frame time uses run-local callback intervals. The first partial callback is discarded so fixture reset work does not enter the sampled window.
- Physics time comes from Babylon `SceneInstrumentation` and is recorded per rendered frame.
- Burst setup is separated into voxel data edits, mesh geometry generation (including normals), engine mesh updates and physics collider reconstruction. The total also includes debris creation or relaunch and GPU particle setup.
- The technical range additionally records `rigidDebrisSetupMs` for body-pool allocation/relaunch and instance setup, and `dustSetupMs` for synchronous GPU particle system emit/start setup. These intervals are included in the existing total burst time. Deferred GPU work continues in later rendering, and the same workload revision and geometry remain comparable across exports.
- Visible latency measures from detonation to completion of the corresponding `scene.render()` call, while display scan-out and GPU execution latency require separate instrumentation.
- Tracked memory sums allocated voxel-array and surface-cache bytes, logical mesh vertex/index/normal/color buffer bytes and debris instance-matrix bytes. The browser, engine and GPU-driver allocations are outside this metric.

The **Export JSON** button saves completed run snapshots locally, including scenario and resolution, scheduled and actual stage execution times, all burst measurements, allocated and observed peak-moving body counts, and final and peak tracked buffer bytes. A run completes only after all scheduled stages have executed and each burst has a recorded render-completion latency. Background stalls therefore extend the run and appear in actual stage execution timing.

## Reproduce

1. Start the server with `docker compose up --build -d`.
2. Open `http://localhost:5173/benchmark.html` in the desktop browser, with graphics acceleration enabled.
3. Choose the 96² reference or 192² representative profile and a 16³ or 32³ chunk edge, then use the 100, 300, 500 and 1,000 rigid-body presets. Each resets the fixture and runs its fixed sequence of blasts over at least eight seconds. For a chunk sweep, repeat the same profile and body target with only the chunk edge changed.
4. Export the completed JSON results. The export records the game version, browser-provided user-agent and renderer data, resolution and device-pixel ratio. Record the device, graphics driver and background workload separately. Repeat each workload before making a stack decision.
5. Use **Reset range** to restore the interactive test scene. Click on terrain or structures to inspect local destruction.

Record the machine and browser versions, renderer and exact sample conditions alongside results.

## First measured results

19 December 2026, Apple M5 Max, 128 GiB RAM, macOS 27.3, Firefox 162.0.1, WebGL 2, fixed 1920×1080 render buffer. One eight-second run per preset. Each run resets the fixture and performs three scripted blasts, relaunching the rigid-body pool. The camera follows a deterministic orbit.

| Allocated bodies | Moving bodies at ~5.1 s | Frame p50 | Frame p95 | Frame p99 | Last voxel/collider edit | Peak burst setup |
| ---------------: | ----------------------: | --------: | --------: | --------: | -----------------------: | ---------------: |
|              100 |                      99 |      8 ms |     10 ms |     10 ms |                    13 ms |            25 ms |
|              300 |                     299 |      8 ms |      9 ms |     10 ms |                    12 ms |            22 ms |
|              500 |                     500 |      8 ms |      9 ms |     10 ms |                    13 ms |            23 ms |
|            1,000 |                     998 |      8 ms |      9 ms |     10 ms |                    11 ms |            25 ms |

Frame percentiles are the browser's completed-run measurements. Moving means linear velocity above the defined threshold at an observed instant. Burst setup measures synchronous CPU work including voxel editing, collider reconstruction, pool creation/relaunch and particle setup. Movement, rendering and settling continue after setup. These single runs establish an encouraging initial signal on this high-performance machine. Repeat runs, separate physics and mesh/collider profiling, memory measurements, and a production-scale map with more varied objects and materials are still needed to complete the stack validation gate.

Decision at this stage: continue the browser-first TypeScript/Babylon/Havok prototype. The observed workload gives no present reason to introduce Rust/Wasm voxel code, but the decision remains open as terrain scale and simulation complexity increase.

### Expanded range measurement status

The desktop browser became unavailable during unattended development. Deterministic voxel tests and the containerized production-build Chromium smoke test passed for both profiles, including all scripted stages and exported measurement integrity. Container software rendering establishes functionality and export integrity, while representative real-GPU performance numbers remain pending. The initial hardware results support proceeding with the portable gameplay simulation and container quality foundation while this measurement is outstanding.

During flight-range integration, visual inspection identified the default Babylon right-handed mesh culling orientation as incompatible with the core's outward counterclockwise face winding. The shared renderer now explicitly uses the matching orientation. The authoritative voxel store and chunk renderer have also changed since the initial hardware measurements. Repeat both profiles on the target GPU before making numeric comparisons with the earlier results.

Benchmark workload revision 2 uses 0.72-voxel rigid-body boxes matching their visible fragments and the shared bounded debris adapter. The workload launch grid, fixture and stage schedule are preserved. Selecting a chunk edge does not increment the workload revision because it is the explicit variable under measurement, not a change to the workload. Exported results include a stable workload ID, `workloadRevision`, `fragmentEdgeVoxels`, `chunkEdgeVoxels` and `voxelsPerChunk`; compare IDs that differ only in their final chunk segment. Revision 1 hardware measurements remain historical evidence.

## Automated correctness checks

Run `docker compose run --rm game pnpm check`. The first integrated check passed strict TypeScript checking, eight voxel tests and the production build. A fresh multi-stage Docker build also passed using the frozen lockfile without the development dependency volumes. The voxel tests cover deterministic placement, fixture bounds, mesh buffer integrity, face winding, empty meshes, blast edits, neighboring chunk invalidation, repeated/invalid blasts and extreme-radius bounded work. The initial Vite build reports a large entry chunk from the Babylon import graph. Bundle-size reduction and production loading checks belong in the quality and release work.

## Scope and next decision

This test scene uses synchronous, exposed-face chunk meshing, simple materials and an initial rigid-body debris model. It provides an early performance signal. Representative production-scale content, worker-based meshing, local structural support and collapse rules, collision transitions, game AI, a full flight model and profiling of mesh/collider work continue in the planned milestones.

## CPU kernel benchmark

Run the separate benchmark suite in the project container.

```bash
docker compose run --rm game pnpm perf:cpu
```

The benchmark bundles the TypeScript workspace kernels for Node, then uses Vitest's benchmark runner without the Vite module-runner export-getter instrumentation. World setup is excluded from timed callbacks. The 192×32×192 fixture uses the same deterministic coordinates with 16³ and 32³ chunks, and the simulation samples use fresh seed-42 legacy runtimes with idle inputs or the first 300 commands from the immutable successful v0.5 replay. This keeps the workload comparable as later generation and difficulty features evolve.

The first native bundled run used the pinned Node 24.24.0 ARM64 Linux container on the target Mac, with one benchmark worker. The table records mean and p99 time per batch, and mean time per operation. These CPU-only measurements include neither GPU rendering nor Havok physics.

| Workload                        | Batch | Mean batch | p99 batch | Mean per operation |
| ------------------------------- | ----: | ---------: | --------: | -----------------: |
| Surface queries, 16³            | 4,096 |   4.439 ms |  4.967 ms |           1.084 µs |
| Surface queries, 32³            | 4,096 |   4.175 ms |  4.449 ms |           1.019 µs |
| Chunk snapshots, 16³            |    24 |   4.675 ms |  5.573 ms |           0.195 ms |
| Chunk snapshots, 32³            |    24 |  30.372 ms | 33.572 ms |           1.266 ms |
| Pre-captured chunk meshes, 16³  |     8 |   0.880 ms |  1.326 ms |           0.110 ms |
| Pre-captured chunk meshes, 32³  |     8 |   4.766 ms |  6.266 ms |           0.596 ms |
| Idle authoritative flight ticks |   300 |  158.81 ms | 167.96 ms |           0.529 ms |
| Recorded combat ticks           |   300 |  227.60 ms | 246.60 ms |           0.759 ms |

The measured snapshot copy costs more per chunk than meshing itself at either edge size. Repeated surface lookup also contributes to the automatic flight-clearance workload. Optimize these TypeScript paths while retaining the same authoritative outcomes, and repeat the native benchmark before considering a different implementation language. CPU microbenchmarks are diagnostic measurements, so the regular test gate does not enforce machine-dependent timings.

### Optimized TypeScript kernels

The next increment retains the exact occupancy, revision, halo and surface-query semantics. Chunk snapshots copy contiguous voxel rows and the six neighboring faces directly. Surface lookups use a sparse, lazy per-horizontal-chunk `Uint16Array` of cached column heights, invalidated on committed edits. The normal presentation and simulation query paths both use this cache. At full coverage the cache uses two bytes per horizontal voxel, with partial edge chunks padded to their chunk boundaries. Tracked benchmark memory includes the separately allocated cache arrays.

Two successive runs on the same pinned ARM64 container used the unchanged benchmark fixtures and callbacks. The original measurements above are the baseline. Surface throughput represents repeated queries against cached columns; fresh or changed columns require a scan. The simulation tests start from fresh runtimes and include live edits in the recorded combat workload.

| Workload (mean batch time) |  Original | Optimized run 1 | Optimized run 2 | Approximate speedup |
| -------------------------- | --------: | --------------: | --------------: | ------------------: |
| 4,096 surface queries, 16³ |  4.439 ms |        0.112 ms |        0.114 ms |                 39× |
| 4,096 surface queries, 32³ |  4.175 ms |        0.112 ms |        0.112 ms |                 37× |
| 24 chunk snapshots, 16³    |  4.675 ms |        0.189 ms |        0.192 ms |                 24× |
| 24 chunk snapshots, 32³    | 30.372 ms |        0.665 ms |        0.672 ms |                 45× |
| 8 pre-captured meshes, 16³ |  0.880 ms |        0.847 ms |        0.844 ms |                1.0× |
| 8 pre-captured meshes, 32³ |  4.766 ms |        4.382 ms |        4.358 ms |                1.1× |
| 300 idle ticks             | 158.81 ms |        13.29 ms |        13.32 ms |                 12× |
| 300 recorded combat ticks  | 227.60 ms |        31.13 ms |        31.43 ms |                7.3× |

Recorded authoritative combat now averages about 0.104 ms per tick for this workload. The pre-captured mesh workload was unchanged, and its small timing difference is within normal run variation. Focus the next profiling pass on mesh installation, collider reconstruction and actual GPU/Havok timing. The measured CPU bottlenecks no longer justify a Rust/Wasm implementation at this point; VS-003 remains parked pending further evidence. Published legacy and modern replay fixtures guard the authoritative results.

### Production loading footprint

The checked Vite build originally traversed the Babylon package barrel and transformed 3,227 modules. Narrow module imports now select the actual renderer, geometry builders, materials, lights, physics and particles used by the game. Explicit side-effect registration loads scene picking, joined physics and the Havok v2 integration, as well as the WebGL2 GPU particle backend and scene particle component. ESLint guards the application against importing the full engine barrel again.

| Built JavaScript output (Vite reports decimal kB) |      Before |       After |
| ------------------------------------------------- | ----------: | ----------: |
| Transformed modules                               |       3,227 |         653 |
| Largest shared chunk                              | 5,725.68 kB | 1,264.61 kB |
| Largest shared chunk, gzip estimate               | 1,248.86 kB |   246.29 kB |
| Total JS across all build chunks                  | 8,190.61 kB | 2,582.14 kB |
| Total gzip estimate across all JS chunks          | 1,966.46 kB |   590.73 kB |

These are build-output totals for all three entry points and dynamically loaded shader modules. Actual transfer for a particular entry depends on requests, compression and caching. Production browser regression checks exercise pointer picking, physics respawn and debris, shader loading, low-hover particles, audio, saves and complete sorties after narrowing imports.

## Live sortie diagnostics

Babylon creates its physics observables when `scene.enablePhysics` runs. The diagnostics and technical range now activate `SceneInstrumentation.capturePhysicsTime` after that initialization and verify that capture is enabled. Earlier technical-range physics percentiles may have been zero because the capture setter was called before the observables existed. Use exports from v0.8.0 and later for measured physics comparisons.

Append `?perf=1` to an ordinary sortie URL to opt in to a local diagnostics panel. The URL keeps the flag when its seed, generator and rules are written. A 600-frame rolling window reports p50/p95/p99 in milliseconds. Cumulative work counters and observed resource peaks cover the current deployment or restored session. Restart and deployment clear these measurements. The independent 128-batch destruction ring retains individual rendered blast observations even after the rolling frame window has aged out. The default game does not construct the collector or Babylon physics instrumentation.

The measurement fields have distinct scopes.

| Field                                                                                 | Scope                                                                                                                          |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Frame interval                                                                        | Raw wall-clock interval between active visible callbacks, including scheduling and any profiling overhead                      |
| Game/render CPU                                                                       | Callback work through the scene render and target-indicator update, excluding telemetry collection and its DOM refresh         |
| Simulation                                                                            | Fixed-tick loop, including input assembly, authoritative commands and presentation event dispatch                              |
| Physics                                                                               | Babylon scene physics counter after rendering the frame, when physics was enabled                                              |
| Visible mesh generation, collision geometry generation, mesh update, collider rebuild | Separate measurements for the union of dirty chunks; cumulative collision-generation peak captures rare destruction frames     |
| Blast CPU p95 / p99 | Bounded destruction-batch percentiles from the first fixed-tick step producing a nonempty authoritative edit through the corresponding synchronous scene render return; each sample includes tick range, commit count, removed voxels, unique dirty chunks, simulation/edit time and rebuild/debris phases |
| Debris spawn                                                                          | Synchronous presentation setup for committed destruction events                                                                |
| Dropped simulation time                                                               | Wall time exceeding the frame clamp plus whole fixed ticks discarded after the catch-up limit                                  |
| Tracked bytes                                                                         | Allocated voxel and cached column arrays, visible and collision geometry buffers, and gameplay debris instance matrices/colors |
| Bodies                                                                                | Allocated and moving Havok fragments observed at low frequency and on destruction frames                                       |

Paused, hidden and restoring render frames do not enter the timing window. The final active frame is included. Resource observations are initialized after world reconstruction even for restored terminal sorties, then updated every 500 ms or after terrain edits. Tracked bytes cover the named project buffers. Total browser and driver memory require separate measurement. Game/render CPU reports synchronous host work, including driver stalls. GPU execution and scan-out duration require target-hardware instrumentation.

**Export performance JSON** is available during flight, in the pause menu and in the debrief while diagnostics are enabled. Reports include the game/browser/renderer identity, exact sortie descriptor, captured tick range, bounded timing summaries, individual destruction batches and cumulative totals. Multiple nonempty commits between two renders contribute one batch. The CPU render-completion metric includes synchronous driver stalls and terminates on return from `scene.render()`. The technical range retains its own visible-response measurement. Gameplay reports from releases through v0.34 use schema version 1. Starting with v0.35, schema version 2 identifies resident render and collider geometry (`terrain.geometryScope`) separately from the whole-world voxel counts. `terrain.geometryMode` identifies paired greedy extraction at Fine and Extra fine densities. The shared pass is reported under `meshGenerationMs`, so compare the sum of mesh generation and separate collision geometry with earlier releases. `residency` records admissions, evictions, dirty rebuilds, skipped absent edits, synchronous setup timings and exact current resident render and collision buffer bytes. `measurements.resources` remains a periodic active-flight observation and can lag a paused framing change. Dirty chunk counts remain authoritative. Technical range reports retain their existing schema.

Starting with v0.41, the top-level gameplay report uses schema 3. `residency.colliderActivation` identifies the eager or manual mode. Prepared collision geometry retains the published `collisionGeometryBytes` measurement; `activeCollisionGeometryBytes` and `activeColliders` identify the subset with physical Havok shapes. Required and preload admission counts and mesh/collider phase totals are separate from dirty rebuilds; explicit collider activation and deactivation timings are recorded separately. The inner gameplay measurement schema remains version 2. Add `?colliders=eager` to compare with the eager terrain path.

The [generated terrain traversal range](http://localhost:5173/benchmark.html?workload=generated) offers a fixed 1080p route over either expanded biome and voxel density. Choose Eager or Debris regions, run the complete workload and export JSON. Keep the tab visible throughout. The eight phases record every sample, paired local destruction and live debris coverage. The [v0.41 comparative report](performance-results/2026-12-22-v041-residency/README.md) includes the repeated container CPU command and measurements, alongside the native hardware verification status.

## Container browser profiling

The technical range's native JSON export can be collected through ordinary UI controls with the pinned Playwright service. For example, run two repetitions at 300 bodies for both chunk edges using the checked production server.

```sh
docker compose --profile production up --build --wait production
mkdir -p artifacts/performance
docker compose run --build --rm \
  -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-browser.mjs \
  --profile representative --bodies 300 --chunks 16,32 --repetitions 2 \
  --output /output/representative-300.json
```

The runner validates exact fixture and workload constants, exported order, stage timings, removal counts, browser metadata and sample integrity before writing the JSON. Add `--colliders full,merged` to run a paired collider comparison. The first repetition uses the requested topology order, the second reverses it, and later repetitions alternate. Full-only runs remain compatible with the earlier revision-2 export. It uses the container's Chromium renderer, so its frame times are software-rendering observations. Burst CPU timings can support controlled comparisons on the same container host. Real-hardware frame-time acceptance still uses the desktop browser, the same workload identities, and recorded renderer conditions.

### v0.8 representative-profile container sweep

The profiling runner completed two repetitions for each of the four body targets and both chunk edges using the exact v0.8.0 candidate, commit `4ffa64fc33850d289b72caa236ef82617ad227b0`. The pinned Headless Chromium 160.0.8195.19 container reported WebGL 2, ANGLE/SwiftShader with Vulkan, and a 1920×1080 render buffer. All 16 runs completed the same four stages and removed `[218, 528, 240, 442]` voxels. Each reached its full configured moving-body target. The [native JSON export](performance-results/2026-12-19-v080-representative.json) preserves the raw results, including exact workload IDs and browser renderer metadata.

The table reports the range across the two repetitions. The collider and burst columns use each run's highest measured synchronous stage cost. Frame intervals reflect the container software renderer. Desktop GPU targets require separate hardware measurements.

| Bodies | Chunk edge | Frame p95 (ms) | Physics p95 (ms) | Peak collider rebuild (ms) | Peak total burst (ms) | Tracked peak (MiB) |
| -----: | ---------: | -------------: | ---------------: | -------------------------: | --------------------: | -----------------: |
|    100 |         16 |    140.6–144.8 |          0.9–2.3 |                   5.5–15.1 |             12.6–20.4 |               16.7 |
|    100 |         32 |    136.9–137.7 |          0.6–0.8 |                  13.7–13.9 |             16.7–16.9 |               17.3 |
|    300 |         16 |    145.5–151.1 |          1.6–1.7 |                    5.8–5.9 |              9.6–13.3 |               16.8 |
|    300 |         32 |    144.6–146.6 |          1.6–1.7 |                  15.5–17.5 |             18.1–20.6 |               17.3 |
|    500 |         16 |    153.0–154.6 |          2.7–2.8 |                    6.1–8.3 |             10.8–12.8 |               16.8 |
|    500 |         32 |    154.3–156.7 |          3.3–4.4 |                  13.8–14.6 |             16.5–18.2 |               17.3 |
|  1,000 |         16 |    167.7–170.1 |          6.0–6.2 |                    5.5–5.9 |             16.5–17.0 |               16.8 |
|  1,000 |         32 |    164.8–170.9 |          5.5–5.9 |                  14.0–14.1 |             18.4–18.5 |               17.3 |

Summing the four stages for the 300-body runs, mean collider rebuild cost was 16.95 ms with 16³ chunks and 45.35 ms with 32³ chunks. The corresponding summed visible mesh generation and installation costs were 2.75 ms and 5.35 ms. This keeps 16³ as the provisional gameplay default and identifies static collision-mesh construction as the next CPU optimization candidate. Evaluate a separate merged collider surface against the original per-voxel collider while preserving the visible geometry, exact authoritative occupancy, body launch schedule and destructive edits. Actual Havok raycast and fragment-contact integration tests establish the baseline for that comparison.

### Merged collider A/B experiment

The exact experiment commit `0e1e16a974ea7412135c65a63efdfc326da93c64` (runtime version 0.10.0, preceding v0.11) compares full exposed-face colliders with a separate greedy-merged collision surface. Both consume halo snapshots of the same authoritative world and preserve the visible mesh. Each topology uses the same fixed fixture-v1/workload-r2 blast schedule, 1920×1080 buffer, fragment dimensions and launch grid. The runner alternates order within four repetitions for 300 and 1,000 bodies at 16³ and 32³ chunk sizes. All 32 runs reached their full moving-body target and the same four removal counts `[218, 528, 240, 442]`. The initial 300-body/16³ pair overlapped a brief unrelated browser validation, so an additional eight-run isolated repetition replaces that group in the comparison below. Both [original export](performance-results/2026-12-19-collider-ab-0e1e16a.json) and [isolated repeat](performance-results/2026-12-19-collider-ab-0e1e16a-300-16-repeat.json) are retained for auditability.

The pinned Chromium 160 container uses ANGLE/SwiftShader with Vulkan. Each number below is the median of four repetitions, full → merged. Initial build measures synchronous chunk mesh and collider construction after world generation. Collision work sums added collision geometry generation and collider reconstruction across the four stages; peak burst includes all synchronous edit, mesh and debris setup work. Physics p95 is sampled after the render/physics step. These CPU results support adoption independent of desktop GPU frame-time calibration.

| Bodies | Edge | Initial build (ms) | Four-stage collision work (ms) | Peak total burst (ms) | Physics p95 (ms) |
| -----: | ---: | -----------------: | -----------------------------: | --------------------: | ---------------: |
|    300 |   16 |       174.9 → 47.8 |                   17.50 → 4.60 |          12.40 → 6.40 |      1.60 → 1.05 |
|    300 |   32 |       189.7 → 53.0 |                   41.45 → 8.45 |          18.15 → 6.40 |      1.70 → 1.20 |
|  1,000 |   16 |       180.5 → 49.0 |                   18.70 → 5.10 |         16.05 → 11.50 |      6.00 → 4.00 |
|  1,000 |   32 |       185.6 → 50.2 |                   40.70 → 8.30 |          18.20 → 9.50 |      6.00 → 4.00 |

| Edge | Initial collider triangles, full → merged | Final collider triangles, full → merged | Additional final tracked geometry |
| ---: | ----------------------------------------: | --------------------------------------: | --------------------------------: |
|   16 |                          183,248 → 16,902 |                        184,028 → 17,698 |                         0.608 MiB |
|   32 |                          183,248 → 15,470 |                        184,028 → 16,238 |                         0.557 MiB |

Both modes render the same 183,248 initial and 184,028 final visible triangles. The additional position/index buffers account for about 3–4% more project-tracked memory; this excludes Havok's internal acceleration structures and driver memory. For the isolated 300-body/16³ configuration, every full collision-work sample was 17.2–17.9 ms and every merged sample was 3.8–5.2 ms. The net 3.8× median improvement includes the extra merged geometry generation. At 1,000 bodies, median physics p95 decreases from 6 ms to 4 ms with either edge. The software renderer frame p95 remains roughly 144–175 ms across the configurations; use real GPU measurements for final frame budgets.

**Decision (VS-011).** Enable the merged collider in ordinary sorties, retaining 16³ as the provisional gameplay chunk edge for smaller dirty regions. The benchmark continues to expose both topologies, and its default remains the historical full collider for repeatable comparisons. Authoritative voxels, targeting, flight clearance, replay data and visible triangles retain their existing semantics. Exact face-coverage tests and actual Havok ray, seam-contact, hole and disposal checks at both chunk sizes guard the collision adapter. The live diagnostic export now includes collision-geometry timings, a cumulative peak for sparse destruction frames, and the extra tracked geometry buffers.

## Synchronous debris setup breakdown

The exact experiment source `fe09420e9136a12a352a80ace2a99fae4e8ead58` (runtime 0.15.0) completed eight representative merged-collider runs in pinned Chromium 160 with ANGLE/SwiftShader at 1920×1080. Each configuration ran twice, with the original workload-r2 launch schedule and geometry. All runs reached the requested moving-body peak and exact stage removals `[218, 528, 240, 442]`. The newly recorded intervals measure CPU-side pool allocation/relaunch and instance setup, followed by GPU particle emit/start setup; deferred graphics work remains in subsequent frames. The table shows medians and observed ranges of the four-stage sums.

| Bodies | Chunk edge | Rigid setup (ms) | Dust setup (ms) |     Combined (ms) |
| -----: | ---------: | ---------------: | --------------: | ----------------: |
|    300 |         16 |   6.70 (3.8–9.6) |  7.00 (5.0–9.0) |  13.70 (8.8–18.6) |
|    300 |         32 |   6.70 (3.7–9.7) |  3.85 (3.5–4.2) |  10.55 (7.2–13.9) |
|  1,000 |         16 | 10.45 (7.8–13.1) |  3.45 (2.7–4.2) | 13.90 (12.0–15.8) |
|  1,000 |         32 |   7.80 (7.6–8.0) |  3.25 (2.2–4.3) |  11.05 (9.8–12.3) |

For 300 bodies and 16³ chunks the median remaining interval after measured edit, geometry and collision work was 13.85 ms, almost entirely explained by the two new phases. Initial body allocation and the fourth dust burst varied most between repetitions. These two repetitions characterize setup cost and variability; more paired measurements are needed to establish an optimization benefit. The subsequent retention experiment (VS-012) evaluates the tradeoff in retained allocations. The [raw observations](performance-results/2026-12-19-fe09420-debris-phase.json) preserve every stage and workload identity.

### Expired dust retention A/B experiment (VS-012)

An isolated scratch build applied the [experiment patch](performance-results/2026-12-19-expired-dust-ab/expired-dust-reuse.patch) to `fe09420e9136a12a352a80ace2a99fae4e8ead58` (runtime 0.15.0). Both modes use the same build and server. Recreation follows the published lifecycle; retention stops and resets expired GPU particle systems, holds them in bounded idle slots and reuses them on later bursts. Reset and disposal release all slots. The scratch implementation passed the full container check, including focused lifecycle tests for expiry, same-system reuse and disposal.

The runner executed the order ABBA BAAB, where A recreates and B retains, with one run each at 300 and 1,000 bodies per invocation. All 16 runs used pinned Chromium 160 with ANGLE/Vulkan SwiftShader, the representative workload-r2, merged 16³ colliders and the 1920×1080 buffer. Every run reached its full configured moving-body peak and exact stage removals `[218, 528, 240, 442]`. The table shows medians and ranges from four repetitions per mode/body target, in milliseconds.

| Bodies | Mode     | Dust stages 3–4 sum | All dust setup |    All burst work |            Frame p95 |    Physics p95 |
| -----: | -------- | ------------------: | -------------: | ----------------: | -------------------: | -------------: |
|    300 | Recreate |      3.70 (2.3–5.0) | 8.05 (5.8–8.9) | 25.70 (24.8–31.8) | 151.15 (148.8–155.9) | 1.95 (1.5–2.7) |
|    300 | Retain   |        0.10 (0–0.2) | 3.60 (3.4–6.0) | 22.10 (20.1–23.5) | 217.30 (211.6–228.1) | 2.20 (1.9–3.3) |
|  1,000 | Recreate |      1.25 (1.2–1.3) | 3.45 (2.7–4.3) | 26.00 (24.0–31.2) | 172.95 (169.2–173.6) | 4.05 (3.6–4.8) |
|  1,000 | Retain   |             0 (0–0) | 1.95 (1.7–2.3) | 26.00 (24.7–29.7) | 233.00 (225.1–247.0) | 3.75 (3.3–4.7) |

Retention reduced median synchronous dust setup by 55% at 300 bodies and 43% at 1,000. Total burst work fell 14% at 300 and was unchanged at 1,000. Frame p95 increased by 44% and 35% respectively, with disjoint observed ranges in each configuration. Continued scene traversal of stopped systems is a possible cause. The experiment measures synchronous setup and frame scheduling in a software renderer. GPU allocation bytes, actual hardware frame timings and visual equivalence remain unmeasured.

**Decision:** keep the existing expired-system disposal policy. Revisit only if target-hardware measurements establish a meaningful dust bottleneck and a candidate preserves frame budgets and visual behavior. [Reproduction steps and raw exports](performance-results/2026-12-19-expired-dust-ab/README.md) include all eight ordered invocations and the exact experimental code.

## v0.10 long replay restoration

The production Chromium v0.10.0 build from `6abb018cc4cb66f6d6f149a37297297f4e3e2f7a` was profiled through the ordinary **Import** file input. The deterministic seed-2 generator/rules 1.2 Standard records use the published scout fixture's identity, with stationary flight inputs in three variants. Three repetitions were measured at 1280×720 on the pinned software-rendered Chromium container. A change-event listener measures elapsed time until the loading indicator becomes hidden; a mutation observer records its progress updates, `requestAnimationFrame` samples scheduling gaps during the import, and the Long Tasks API captures tasks intersecting the measurement. Each import was accepted, reported an active sortie and saved the expected tick or later. These are warm imports including replay, scene installation and persistence initiation, without the initial page download or human interaction time.

| Record                      |  Ticks | Command runs | JSON bytes |  Elapsed range | Longest observed long task |
| --------------------------- | -----: | -----------: | ---------: | -------------: | -------------------------: |
| Short idle                  |    120 |            1 |        441 |     144–169 ms |                     110 ms |
| Five-minute idle            | 18,000 |            1 |        445 | 1,701–1,713 ms |                      99 ms |
| Five-minute alternating aim | 18,000 |       18,000 |  2,934,278 | 1,707–1,740 ms |                     122 ms |

Both long records produced 152 loading-indicator observations, including the 150 replay-batch updates and start/end progress. Long replay imports remained under 1.8 seconds on this host. The high-entropy record reveals separate validation and scene-installation tasks, so a worker could improve responsiveness on slower hardware; the measured latency does not justify changing authoritative save representation or adding checkpoints yet. Revisit VS-009 after target-hardware testing with longer combat-heavy records. The [raw observations](performance-results/2026-12-19-v0100-replay-restore.json) include runtime identity, progress, animation-frame gaps and long tasks. The 120-tick batching behavior remains covered by the replay tests. Reproduce the same records with the production server and the checked profiling script.

```sh
mkdir -p artifacts/performance
docker compose run --build --rm \
  -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-replay.mjs /output/replay-restore.json
```

## Repeated destruction and restart lifecycle

The exact v0.14.0 production build (`1344bd10690da59aa57ed356e0b0748766b8b7af`) was exercised in pinned container Chromium, using one page per run. Each cycle used an ordinary pointer-controlled rocket in seed 42, exported gameplay telemetry while paused, then restarted through the game UI and captured a comparable paused reset. Chromium collected garbage before reading its JavaScript heap, backing-storage and DOM counters. Revision 2 of the diagnostic additionally waited for the local save acknowledgement before each sample.

Four nonoverlapping runs completed all 88 requested cycles. Each live blast removed exactly 65 voxels and reached 65 allocated physics bodies. Every reset restored the initial armor, ammunition and rockets, cleared terrain edits and physical bodies, and reproduced exactly 8,252,232 current project-tracked buffer bytes, including 279,000 collision-geometry bytes. Browser error counts were zero. Two exploratory overlapping runs were excluded from the memory comparison.

| Workload         | Cycles | Initial post-GC JS heap (MB) | At cycle 8 (MB) | At cycle 16 (MB) | Final (MB) |
| ---------------- | -----: | ---------------------------: | --------------: | ---------------: | ---------: |
| R1 repeat 1      |     16 |                       16.762 |          20.159 |           20.743 |     20.743 |
| R1 repeat 2      |     16 |                       16.730 |          20.130 |           20.735 |     20.735 |
| R2, save settled |     16 |                       16.744 |          20.138 |           20.740 |     20.740 |
| R2, extended     |     40 |                       16.742 |          20.155 |           20.723 |     21.307 |

The 40-cycle run increased by 3.413 MB over its first eight cycles, and by 0.050 MB over its last eight. Backing storage increased by 135,244 bytes on the first cycle and then held steady; documents and event listeners remained at 1 and 83 respectively, with modest oscillation in DOM node count. The tracked-resource reset checks establish repeated presentation cleanup. The measured post-GC JavaScript heap retains a smaller continuing growth signal after the initial increase; an idle restart control and, if warranted, heap retaining-path analysis can distinguish scene/cache warm-up from destruction-specific retention. These Chromium counters describe observed page memory and exclude total process, driver, GPU and Havok WebAssembly memory.

Raw evidence: [R1 repeat 1](performance-results/2026-12-19-v0140-session-r1-repeat-1.json), [R1 repeat 2](performance-results/2026-12-19-v0140-session-r1-repeat-2.json), [R2 16 cycles](performance-results/2026-12-19-v0140-session-r2-16.json), [R2 40 cycles](performance-results/2026-12-19-v0140-session-r2-40.json).

Revision 3 of the checked runner preserves a partial report after each completed cycle, validates current/peak reset resources and the saved-tick acknowledgement, and accepts an explicit idle-control workload. Start the checked production service and run either profile in its browser container:

```sh
mkdir -p artifacts/performance
docker compose --profile production up --build --wait production
docker compose run --build --rm -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-session.mjs --mode destruction --cycles 16 --output /output/session-destruction.json
docker compose run --rm -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-session.mjs --mode idle --cycles 16 --output /output/session-idle.json
```

### Paired idle and destruction comparison

The exact v0.15.0 production candidate (`1c75787a15d0ddae6b60c64228f2460f9809287b`) completed one isolated 16-cycle destruction run and one subsequent isolated 16-cycle idle control using revision 3. Both reports completed successfully with exact saved-tick acknowledgement, zero browser errors and identical reset current/peak tracked bytes (8,252,232), collision bytes (279,000), bodies (zero) and destruction work peaks (zero). The destruction workload removed 65 voxels and retained 65 live allocated bodies in each pre-reset sample. The idle control had zero edits and zero bodies throughout. Active live sample ticks were 70–93 for destruction and 105–117 for idle; the reset cycle count is the comparison unit.

| Workload    | Baseline post-GC JS heap (MB) | Cycle 1 (MB) | Cycle 8 (MB) | Cycle 16 (MB) | Cycle 8–16 growth (MB) |
| ----------- | ----------------------------: | -----------: | -----------: | ------------: | ---------------------: |
| Destruction |                        16.736 |       17.777 |       20.142 |        20.732 |                  0.591 |
| Idle        |                        16.730 |       17.293 |       19.391 |        19.649 |                  0.258 |

The destruction run finished approximately 1.083 MB above the idle control. Its backing-storage sample increased by approximately 135 kB after the first cycle, then stayed near that level; idle backing storage was stable. Both retained one document and 83 JavaScript event listeners throughout. DOM nodes varied modestly across the resets. Both page heaps grew more slowly after the first eight cycles, and the project-tracked lifecycle counters stayed exact. The extra observed JavaScript heap in the destruction path warrants retaining-path analysis if longer sessions demonstrate meaningful continuing growth. Raw evidence: [destruction](performance-results/2026-12-19-v0150-session-destruction-16.json), [idle control](performance-results/2026-12-19-v0150-session-idle-16.json).

## Fine-resolution sortie comparison (VS-015)

Generator 1.4 (0.5-unit) and 1.5 (0.25-unit) preserve the physical 128 × 32 × 128 world while changing grid density. The checked pre-lighting candidate passed the same seed-42 ordinary-control destruction and save/reload/restart scenario at all three resolutions in 1.7 minutes. Original / Fine / Extra fine tracked peak buffers were 7.91 / 5.49 / 22.71 MiB and startup took 3.99 / 3.93 / 10.44 seconds. Material-aware greedy rendering reduced visible triangles in the Fine world to 27,714, compared with 83,756 in the original, despite higher cell density. Extra fine produced 107,258 visible triangles and 105,448 collider triangles. Physical fragments stay capped at 300. See the [full measurements and screenshots](performance-results/2026-12-19-voxel-resolution/README.md) for renderer, timing limitations, exact workload and raw exports. A limited native Firefox idle reading also succeeded, while a representative desktop explosion test remains pending. Keep 0.5 as the default and 0.25 as an explicit preview.

Deterministic reference-pilot runs for seeds 42 and 43 at Standard completed at both densities using normal commands. Fine reached success at ticks 1069 and 1191 (digest `ba7eb6efef967d539c4d4b1f1067da00bb1c9204d95925302503356f9378ff1e`); Extra fine at ticks 1066 and 1185 (digest `9dc4d6bd3589b46edfbbd58a1804b29f4303b705529bbfb80a97e02344925536`). All four disabled all four threats and retained 100 armor.

## v0.18 diorama detail and native hardware comparison (VS-018, VS-007)

The [diorama report](performance-results/2026-12-19-diorama-detail/README.md) records matched AO and building-detail screenshots, eight software-rendered destruction/restoration runs, four native gameplay idle samples, four native physics-range samples and eight successful reference-pilot runs. Native Firefox with WebGL 2 ANGLE Metal at the small 504 × 243 gameplay viewport produced Fine/Extra fine frame p95 of 9/10 ms both with and without AO. At the technical range's fixed 1920 × 1080 resolution, four representative 192² merged-collider runs at 300 and 1,000 bodies across both chunk edges produced frame p95 of 9–10 ms and physics p95 of 2–5 ms, with identical 1,428-voxel removals. Retain the 32³ gameplay choice and 300-body cap. Full-size gameplay explosion profiling with AO and repeated native range sweeps remain open.

### Version-pinned presentation lifecycle profiling

Lifecycle workload revision 5 accepts paired `--generator` and `--rules` arguments to select an exact published sortie independently of the current deployment default. For example, the following two commands exercise the strategic Fine and Extra fine identities using the same fixed seed and pointer-controlled rocket workload.

```bash
docker compose run --rm -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-session.mjs --generator 1.12.0 --rules 1.7.0 \
  --mode destruction --cycles 16 --output /output/session-fine-destruction.json

docker compose run --rm -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-session.mjs --generator 1.13.0 --rules 1.7.0 \
  --mode destruction --cycles 16 --output /output/session-extra-destruction.json
```

The default seed 42 exercises the ground family. `--seed 67` selects the strategic Osa/Scud-B family at the same crosswind layout and fixed 1280 × 720 rocket point. Use a seed with a verified reachable terrain target for destruction-mode comparisons. The report records the seed and resolved generator and rules in its workload identity. A capable runtime (v0.20 and later) must export the complete scene presentation diagnostic shape, including shadows, meshes, textures, particle systems and active combat-effect counters. The initial baseline has zero active combat effects. Each reset invokes the existing Resume, Restart and Pause controls in one browser task so no gameplay tick can advance after redeployment. The baseline uses the same reset sequence after initial loading. Both require paused tick zero, a matching save acknowledgment, exact initial fuel, and exact scene presentation counters alongside the existing terrain, collision geometry and debris-resource invariants. Live destruction uses real browser time. Revision 4 previously waited for an observed active frame before pausing; a legitimate enemy shot in the Extra fine strategic seed made that baseline timing noncomparable. The exact-spawn revision removes that timing race and retains captured failed-cycle samples for diagnosis. Earlier published runtimes can omit presentation counters. The profiler retains durable per-cycle results and validates that the runtime and sortie descriptor stay identical throughout a session.

This revision measures logical resource lifecycle and Chromium post-GC heap/DOM observations on the recorded renderer. The native desktop GPU workload and physical controller playtest have independent acceptance evidence.

The [v0.24 presentation and lifecycle report](performance-results/2026-12-20-presentation-lifecycle/README.md) records 128 exact reset cycles, the extended paired strategic memory measurements and eight representative software-renderer physics workloads. It includes the timing-race reproduction that motivated revision 5 and the current native-desktop blocker.

## Current target-GPU and destruction baseline (v0.31)

The [v0.31 report](performance-results/2026-12-20-v031-performance/README.md) records the current desert generation on Apple M5 Max Firefox WebGL2, eight baseline and six candidate fixed-1080p technical-range samples, ordinary gameplay at the measured render size, a bundled four-dirty-chunk CPU geometry benchmark, and repeated-session memory/reset checks. Greedy face-mask direct-stride indexing reduces the bundled geometry phase by 38–41% with exact typed-array output at both current densities. Candidate technical results meet the proposed range targets. Fine matched gameplay blast CPU completions were 51–68 ms, with a heavier Extra fine full-window observation reaching 149 ms. The latter identifies a remaining authoritative edit/collapse and collider reconstruction workload under VS-007. The report distinguishes CPU render-return time from display latency and tracks current native gameplay render-buffer sizes.
