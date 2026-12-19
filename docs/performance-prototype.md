# Performance prototype

## Objective

Determine whether the proposed desktop-browser stack can support a destructible voxel battlefield with hundreds of simulated fragments, while retaining headroom for gameplay, art and effects. The prototype is a technical range with a deterministic 96×96-voxel desert fixture and destructible structures. It uses chunk meshes, Havok rigid bodies, dynamic terrain colliders, shadows and GPU particles.

The production targets remain provisional. The initial benchmark aims for a 1920×1080 render buffer, p95 frame time at or below 16.7 ms and p99 at or below 33.3 ms. Measure explosion latency, including voxel edits, collider reconstruction and debris setup, separately from steady-state rendering.

## Expanded validation range

The second prototype adds a deterministic 192×192-voxel representative desert fixture with more structures, while retaining the original 96×96 reference. Each fixture can run with 16³ (4,096-voxel) or 32³ (32,768-voxel) chunks while preserving terrain, structures, blast centers, timing and rigid-body work. The larger scenario executes four stages and six actual terrain/structure blasts, including two paired bursts. The same rigid-body pool is relaunched at each stage. This makes the pending 16³/32³ hardware comparison a selectable one-variable sweep.

- Frame time uses run-local callback intervals. The first partial callback is discarded so fixture reset work does not enter the sampled window.
- Physics time comes from Babylon `SceneInstrumentation` and is recorded per rendered frame.
- Burst setup is separated into voxel data edits, mesh geometry generation (including normals), engine mesh updates and physics collider reconstruction. The total also includes debris creation or relaunch and GPU particle setup.
- Visible latency measures from detonation to completion of the corresponding `scene.render()` call, while display scan-out and GPU execution latency require separate instrumentation.
- Tracked memory sums allocated voxel-array bytes, logical mesh vertex/index/normal/color buffer bytes and debris instance-matrix bytes. The browser, engine and GPU-driver allocations are outside this metric.

The **Export JSON** button saves completed run snapshots locally, including scenario and resolution, scheduled and actual stage execution times, all burst measurements, allocated and observed peak-moving body counts, and final and peak tracked buffer bytes. A run completes only after all scheduled stages have executed and each burst has a recorded render-completion latency. Background stalls therefore extend the run and appear in actual stage execution timing.

## Reproduce

1. Start the server with `docker compose up --build -d`.
2. Open `http://localhost:5173/benchmark.html` in the desktop browser, with graphics acceleration enabled.
3. Choose the 96² reference or 192² representative profile and a 16³ or 32³ chunk edge, then use the 100, 300, 500 and 1,000 rigid-body presets. Each resets the fixture and runs its fixed sequence of blasts over at least eight seconds. For a chunk sweep, repeat the same profile and body target with only the chunk edge changed.
4. Export the completed JSON results. Record the device, browser, graphics driver/renderer, and background workload separately. Repeat each workload before making a stack decision.
5. Use **Reset range** to restore the interactive test scene. Click on terrain or structures to inspect local destruction.

Record the machine and browser versions, renderer and exact sample conditions alongside results.

## First measured results

19 December 2026, Apple M5 Max, 128 GiB RAM, macOS 27.3, Firefox 162.0.1, WebGL 2, fixed 1920×1080 render buffer. One eight-second run per preset. Each run resets the fixture and performs three scripted blasts, relaunching the rigid-body pool. The camera follows a deterministic orbit.

| Allocated bodies | Moving bodies at ~5.1 s | Frame p50 | Frame p95 | Frame p99 | Last voxel/collider edit | Peak burst setup |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 99 | 8 ms | 10 ms | 10 ms | 13 ms | 25 ms |
| 300 | 299 | 8 ms | 9 ms | 10 ms | 12 ms | 22 ms |
| 500 | 500 | 8 ms | 9 ms | 10 ms | 13 ms | 23 ms |
| 1,000 | 998 | 8 ms | 9 ms | 10 ms | 11 ms | 25 ms |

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
