# v0.24 presentation, destruction and restart lifecycle

## Workload and equipment families

The checked v0.24.0 production image (release commit `260edb7110062c76b34fc4ab0bc460d0c04bdde4`) was exercised sequentially in pinned container Chromium. The browser reports WebGL 2 through ANGLE SwiftShader; gameplay profiles use a 1280 × 720 viewport and the technical range uses its fixed 1920 × 1080 resolution. The host is the Apple Silicon Mac running the project's OrbStack Docker context. Browser runtime metadata and renderer information are included in each raw report. The live game used normal presentation with AO, directional shadows, physical debris and combat effects.

Seed 42 exercises the ground family and seed 67 the Osa/Scud-B strategic family. Fine uses generator 1.12 with 0.5-unit cells and Extra fine uses 1.13 with 0.25-unit cells; both use rules 1.7 and Standard difficulty. Destruction profiles fire an ordinary right-button rocket at the fixed initial screen point (605 × 500). Idle profiles advance flight without player weapons. Each cycle exports the paused live state, returns through ordinary restart controls and captures a comparable paused initial state after the local save acknowledges the reset. Chromium collects garbage before heap/DOM measurements.

## Exact-spawn sampling

The first revision-4 experiment completed 72 cycles across the five other workloads, and its [Extra fine strategic run](r4-extra-strategic-interrupted.json) failed the scene-counter equality check. The [enhanced reproduction](r4-extra-strategic-active-baseline.json) captured an initial enemy tracer at tick 47 before any destruction/restart cycle, with normal mesh, texture and particle totals. The original fixture waited for an active observed frame and then clicked Pause, allowing a legitimate early enemy shot. The mismatch was a sample-timing race.

Revision 5 invokes ordinary Resume, Restart and Pause button clicks within one browser task. This yields tick zero, saved tick zero, exact initial fuel and no newly fired projectiles before the reset sample. The live workload continues under real browser timing. The initial baseline uses the same reset sequence after load. The [previously failing case](r5-extra-strategic-repro-3.json) completed three isolating retries with the corrected sampler, then the full six-profile matrix was repeated with exact initial tick assertions. If a cycle fails, the profiler records its available live and reset samples as well as the completed cycles and diagnostic error.

## Exact presentation and buffer resets

All 80 cycles completed with zero browser errors. Every reset recovered exact initial armor, fuel, cannon rounds and rockets, zero terrain edits and physical fragments, exact tracked terrain and collision buffers, and exact mesh, texture, shadow-map, particle-system and combat-effect counters. All 48 destruction cycles reached 300 peak allocated fragments, with observed peak moving counts of 298–300. All 32 idle cycles retained zero debris bodies. Every reset at tick zero had one document and 84 JavaScript event listeners. Reset backing-storage size was constant within each profile.

| Density, seed            | Reset tracked buffers (bytes) | Reset collision buffers (bytes) | Scene meshes | Removed cells per blast |
| ------------------------ | ----------------------------: | ------------------------------: | -----------: | ----------------------: |
| Fine, 42                 |                     6,140,344 |                         946,656 |          466 |                     536 |
| Extra fine, 42           |                    25,351,600 |                       3,739,104 |          928 |                   4,222 |
| Fine, 67 strategic       |                     6,047,248 |                         928,080 |          446 |                     531 |
| Extra fine, 67 strategic |                    24,930,840 |                       3,632,040 |          910 |                   4,227 |

All profiles reset to the 2048 × 2048 shadow map, 13 scene textures and one scene-owned particle system, with zero active combat effects. The largest captured active combat-effect particle count during a live destruction sample was 879. This is a sampled slot count from the effect system, with some particles draining at capture time. Scene mesh counts and tracked terrain bytes reflect the density and generated equipment layout.

## Post-GC memory

The paired profiles demonstrate the same initial heap warmup and slower later-cycle growth seen in earlier lifecycle measurements. The numbers use decimal MB and describe Chromium's post-GC JavaScript heap. Total process, GPU and Havok WASM memory require additional instrumentation.

| Workload                         | Cycles | Baseline MB | Cycle 8 MB | Final MB | Raw report                                 |
| -------------------------------- | -----: | ----------: | ---------: | -------: | ------------------------------------------ |
| Fine ground idle                 |     16 |      21.918 |     24.529 |   24.869 | [JSON](fine-idle-16.json)                  |
| Fine ground destruction          |     16 |      22.009 |     25.561 |   26.131 | [JSON](fine-destruction-16.json)           |
| Extra fine ground idle           |     16 |      31.528 |     34.274 |   34.583 | [JSON](extra-idle-16.json)                 |
| Extra fine ground destruction    |     16 |      31.527 |     35.416 |   35.948 | [JSON](extra-destruction-16.json)          |
| Fine strategic destruction       |      8 |      22.206 |     25.814 |   25.814 | [JSON](fine-strategic-destruction-8.json)  |
| Extra fine strategic destruction |      8 |      31.880 |     35.712 |   35.712 | [JSON](extra-strategic-destruction-8.json) |

The 16-cycle destruction profiles ended approximately 1.26 MB (Fine) and 1.37 MB (Extra fine) above their idle controls. In both densities, the final four cycles increased by under 0.2 MB. Across the six profiles, measured reset DOM counts remained bounded; the exact scene-counter and tracked-buffer checks passed. The shorter strategic profiles establish correct cleanup, with paired longer Extra fine strategic sessions used to observe later heap behavior.

## Longer Extra fine strategic sessions

The seed-67 Extra fine strategic family received two further independent 24-cycle sessions at exact tick zero. Both passed without browser errors, bringing the verified workload to 128 complete reset cycles (56 idle, 72 destruction) plus the three-cycle targeted reproduction. Every destruction cycle reached 300 peak allocated bodies and each reset reproduced the same 24,930,840 tracked buffer bytes, 3,632,040 collision bytes, 910 meshes, 13 textures, one particle system and zero active effects. Reset DOM and backing-storage invariants remained bounded.

| Strategic Extra fine workload | Cycles | Baseline MB | Cycle 8 MB | Cycle 16 MB | Final MB | Raw report                                  |
| ----------------------------- | -----: | ----------: | ---------: | ----------: | -------: | ------------------------------------------- |
| Idle                          |     24 |      31.878 |     34.819 |      35.210 |   35.634 | [JSON](extra-strategic-idle-24.json)        |
| Destruction                   |     24 |      31.886 |     35.674 |      36.250 |   36.686 | [JSON](extra-strategic-destruction-24.json) |

The extended destruction session ended 1.052 MB above its idle control. Over the final four cycles, the post-GC heap increased by approximately 17 KB in idle and 137 KB after destruction. The warmup growth is substantially slower at the end of both sessions, consistent with the earlier ground-family observations. Keep VS-014 under monitoring and revisit retaining-path analysis if longer runs show a continued increasing slope or a tracked-resource mismatch.

## Representative physics range

Eight runs used the representative 192² fixture at 1920 × 1080, the existing material-preserving merged collision geometry, both 16³ and 32³ chunk sizes and 300/1,000 target bodies. Each of the four configurations ran twice. All eight validated their exact workload identity, 1,428 removed voxels over four bursts, and full target moving-body counts. The [raw report](representative-merged-8.json) includes renderer, geometry, sample counts, body allocation, burst timing breakdowns and memory observations.

| Chunk edge | Bodies | Frame p95 (ms, range of runs) | Physics p95 (ms, range) | Maximum synchronous burst (ms, range) | Tracked peak bytes |
| ---------: | -----: | ----------------------------: | ----------------------: | ------------------------------------: | -----------------: |
|         16 |    300 |                   146.6–153.0 |                 1.2–2.4 |                              6.0–12.5 |         18,205,400 |
|         32 |    300 |                   143.6–147.2 |                 1.2–1.3 |                               7.4–8.6 |         18,713,992 |
|         16 |  1,000 |                   178.2–181.3 |                 3.4–4.4 |                             11.4–13.4 |         18,250,200 |
|         32 |  1,000 |                   162.4–171.8 |                 4.2–5.0 |                             14.2–16.1 |         18,758,792 |

The software renderer dominates the frame intervals. These repeated functional and CPU-side measurements complement the [native Firefox range measurements](../2026-12-19-diorama-detail/README.md#native-desktop-gpu-measurements), which used the same fixture and workload identities and reported 9–10 ms frame p95 with these configurations. Retain the current 32³ gameplay chunks and 300-body cap. Extra fine remains an explicit player option with approximately four times the tracked terrain/collision buffer requirement in the tested scenarios.

The native browser window was unavailable during the current v0.24 session, including a second attempt after deployment. Full-size combined ambient occlusion, directional shadows, models and combat effects on the target GPU remain VS-007. The human flight-feel, audible audio and physical gamepad playtest remains VS-008. The lifecycle and software range observations support the existing technical preview. Native full-size frame-time acceptance remains pending.
