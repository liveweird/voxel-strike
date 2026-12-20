# v0.31 performance and resource validation

## Native baseline

The published v0.30.1 production image (`745ffca7cb03bbe2ed5dce35c062f7c0490b983f`) ran on an isolated local server and a temporary foreground desktop Firefox 162 window. The host is an Apple M5 Max with 18 logical processors and 128 GiB RAM. The runtime reports device pixel ratio 2, WebGL 2 and ANGLE Metal with an Apple renderer. The exact GPU model in ANGLE's renderer string is reported generically as Apple M1 or similar. Measurements use the browser's real-time render loop and its normal 1 ms timer resolution. The first four technical runs overlapped a container lifecycle measurement. The next four ran after the project container profiling finished. Other desktop activity was uncontrolled. The ordinary gameplay tests also ran after the project profiling was paused.

### Technical range

All eight [native range records](native-range-baseline.json) use the representative 192² fixture, workload revision 2, merged surface colliders and a fixed 1920 × 1080 render buffer. Each run reaches its configured moving-body peak and removes the same 1,428 voxels in four stages (218, 528, 240, 442). The standard and stress loads are 300 and 1,000 bodies respectively. The table shows the first sample and the repeat.

| Chunk edge | Moving body target | Frame p95 (ms) | Frame p99 (ms) | Worst visible-response sample (ms) |
| --- | ---: | ---: | ---: | ---: |
| 16³ | 300 | 24 / 11 | 43 / 15 | 44 / 23 |
| 16³ | 1,000 | 21 / 19 | 43 / 66 | 64 / 43 |
| 32³ | 300 | 14 / 16 | 32 / 38 | 33 / 80 |
| 32³ | 1,000 | 21 / 22 | 35 / 35 | 42 / 111 |

The 300-body workload is materially faster than the 1,000-body stress load, with variability between runs. The 32³ normal-load p95 fits the proposed 16.7 ms target in both samples, while one p99 exceeds 33.3 ms. Several stress samples exceed the proposed frame budget and one individual technical visible-response sample exceeds 100 ms. These observations support retaining the current gameplay chunk edge and 300-body limit, and measuring the recurring destruction setup work. Frame-budget acceptance remains conditional on workload and run conditions.

### Current game, real rendering

Seed 42, Relaxed, generators 1.20/1.21 and rules 1.10 are exercised at 100% render scale in a temporarily maximized Firefox window. The measured render buffer is 1488 × 840, with SSAO enabled, production directional shadows, current military miniatures, desert props and combat presentation. The fixed render-buffer benchmark above provides the separate 1080p reference. Idle samples retain the latest 600 active frames. The rocket is fired with an ordinary right click into the staging pad from the initial stationary position, at the same window coordinate in both densities (740 × 620 relative to the window including its browser chrome); one Fine flight sample additionally flies away for about two seconds using keyboard input and includes one cannon round. Fine has autosave enabled; the same-seed Extra fine link uses the normal incompatible-save protection and suspends autosave. Audio is activated by the flight input. The original reporter retains its latest 600 frames, and the peak setup values summarize the whole sortie. The rocket frame samples include settling, so individual blast duration requires separate instrumentation.

| Scenario | Frame p95 / p99 (ms) | Game/render CPU p95 (ms) | Removed voxels | Peak rebuild + debris work (ms) | Peak tracked data (bytes) |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Fine idle](baseline-fine-idle.json) | 11 / 14 | 7 | 0 | 0 | 6,467,296 |
| [Fine rocket](baseline-fine-rocket.json) | 29 / 60 | 11 | 743 | 33 | 6,525,136 |
| [Fine flight](baseline-fine-flight.json) | 12 / 27 | 8 | 744 | 33 | 6,525,136 |
| [Extra idle](baseline-extra-idle.json) | 15 / 20 | 9 | 0 | 0 | 26,689,048 |
| [Extra rocket](baseline-extra-rocket.json) | 21 / 26 | 11 | 6,049 | 69 | 26,846,752 |

Both rocket runs reach the cap of 300 moving debris bodies. The Extra fine rocket rebuilds four dirty chunks (57 ms peak total rebuild; 16 ms peak collision geometry), while the Fine rocket rebuilds one (15 ms peak rebuild; 4 ms peak collision geometry). The first bounded optimization candidate is sharing the immutable voxel snapshot between visual and collider geometry for each dirty chunk. Additional heavy work occurs in voxel edits, physics, effects and rendering, so a change to snapshot construction alone requires an isolated CPU comparison before making a frame-rate claim.

## CPU geometry optimization

An exploratory shared-snapshot candidate reduced copies per visual/collider pair. The initial paired comparison suggested around 9% lower time for 32³ chunks, while the repeat reversed that difference. The isolated copy cost was about 0.48 ms per eight 32³ pairs. The candidate was removed after the repeated comparison.

A second profile isolates a controlled blast at physical `(64, surfaceHeight(64, 64), 64)` with radius 5 and strength 0.9 in seed 42. Fine removes 744 voxels across chunks `3,0,3`, `3,0,4`, `4,0,3`, `4,0,4`; Extra fine removes 5,928 across `7,0,7`, `7,0,8`, `8,0,7`, `8,0,8`. Three warmups and 12 samples found median snapshot-capture time of 0.327/0.288 ms (Fine/Extra), render meshing of 5.449/6.024 ms, and merged collision meshing of 5.148/5.558 ms. The greedy face-mask scan ran in both geometry paths. Replacing per-voxel dynamic coordinate tuple indexing and face-neighbor arithmetic with linear offsets and strides reduced matched mask-fill times from 2.990 to 1.393 ms in Fine, and from 3.574 to 1.694 ms in Extra fine. All face masks matched.

The selected implementation changes only the indexing inside the shared greedy mesher. It preserves face traversal, occupancy and material rules, rectangle order, coordinates, winding, color and index data. Exact typed-array signatures for render positions, indices and colors, and merged collider positions and indices were captured with the published implementation and verified again on the optimized implementation at both densities.

The bundled CPU benchmark now includes this four-chunk workload using pinned generators 1.20/1.21; snapshots and destruction setup occur outside each timed sample. The same benchmark code ran with the published mask-fill implementation and twice with the optimized implementation on the same host/container. It measures the four pre-captured visual and merged-collider geometry pairs, excluding Babylon installation, Havok collision shapes, debris and GPU rendering.

| Density | Published mean (ms) | Candidate mean run 1 (ms) | Candidate mean run 2 (ms) | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Fine | 10.1000 | 6.2992 | 6.1215 | 37.6–39.4% |
| Extra fine | 11.0178 | 6.4976 | 6.4853 | 41.0–41.1% |

Fine sample counts were 100 / 159 / 164, with relative mean errors 2.54% / 2.80% / 1.53%. Extra fine sample counts were 91 / 154 / 155, with relative mean errors 2.29% / 1.57% / 1.81%. The timed suite reports results on stdout. Run the full suite with:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game run perf:cpu
```

For a targeted repeat on the same bundled workload:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game exec vite build --config vite.cpu-bench.config.ts
docker compose run --rm game pnpm --filter @voxel-strike/game exec vitest bench --run --config vite.cpu-bench.config.ts -t 'dirty geometry throughput'
```

A reproducible material improvement in this measured CPU phase supports the selected change. Actual blast completion and frame timing include the rest of the presentation work and are measured separately.

## Native candidate

The candidate production bundle was built from the optimized source later committed as `e0015230c64ffcbbd15f4b29c5c52bb6423fc619`. Runtime metadata still reports package 0.30.1 because release versioning follows this comparison. The bundle was served under the same production server security configuration on another isolated local origin. Project container profiling and builds were paused throughout the candidate native window.

### 1080p technical range

Six [candidate range samples](candidate-range.json) use the identical representative fixture and workload, with two repetitions for each 32³ configuration. All four blast stage removal counts, target body peaks, initial and final render/collider geometry and final tracked-buffer counters match the corresponding baseline configuration. Frame percentiles meet the provisional 16.7/33.3 ms targets in all six samples. Each recorded technical visibility-response sample is below 100 ms.

| Chunk edge | Moving body target | Candidate frame p95 (ms) | Candidate frame p99 (ms) | Worst visible-response sample (ms) |
| --- | ---: | ---: | ---: | ---: |
| 16³ | 300 | 13 | 19 | 34 |
| 16³ | 1,000 | 14 | 19 | 48 |
| 32³ | 300 | 9 / 10 | 12 / 11 | 18 / 16 |
| 32³ | 1,000 | 11 / 9 | 16 / 10 | 27 / 23 |

The native candidate range ran more smoothly than the earlier samples. Because desktop activity and run conditions varied, the controlled bundled CPU comparison provides the isolated evidence for the 38–41% geometry-phase improvement. The range confirms that the updated path can handle the fixed 1080p benchmark on this hardware. The current gameplay cap stays at 300 bodies.

### Gameplay blast diagnostics

The same seed, rules, initial camera, settings and relative window aim point were used for the matched Fine and Extra fine samples. The second Extra fine repetition ran after the operating system resized the test window to 504 × 240 and hit a slightly different part of the staging area; it remains a distinct exploratory run. The two idle and three full-window rocket samples use the baseline 1488 × 840 render buffer. All three full-window rocket samples have exact matching occupied voxel counts, visible and collision triangle counts, 300 moving body peak and tracked buffers compared with their published baseline density. After each restart, the new destruction sample count returned to zero.

| Scenario | Render buffer | Frame p95 / p99 (ms) | Removed voxels | Peak rebuild + debris (ms) | Blast CPU completion (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| [Fine idle](candidate-fine-idle.json) | 1488 × 840 | 18 / 25 | 0 | 0 | — |
| [Fine rocket 1](candidate-fine-rocket-1.json) | 1488 × 840 | 24 / 45 | 743 | 39 | 68 |
| [Fine rocket 2](candidate-fine-rocket-2.json) | 1488 × 840 | 15 / 19 | 743 | 28 | 51 |
| [Extra idle](candidate-extra-idle.json) | 1488 × 840 | 15 / 25 | 0 | 0 | — |
| [Extra rocket 1](candidate-extra-rocket-1.json) | 1488 × 840 | 22 / 28 | 6,049 | 64 | 149 |
| [Extra rocket 2](candidate-extra-rocket-2.json) | 504 × 240 | 23 / 30 | 6,121 | 48 | 93 |

The independent destruction samples now retain phase timing even after the rolling frame window contains settling instead of the blast. The full-window Extra fine blast spent 62 ms in authoritative simulation/edit work, 16 ms generating the render mesh, 10 ms generating collision geometry, 4 ms updating the mesh, 19 ms rebuilding colliders and 15 ms setting up debris. CPU completion was 149 ms through the matching scene render return. At the smaller viewport and slightly different impact, the same phases took 31, 12, 10, 2, 10 and 14 ms, with 93 ms CPU completion. Fine matched samples complete in 51–68 ms. These are isolated blast observations and the measure excludes GPU present and display scan-out. The Extra fine 100 ms gameplay response budget remains open, with authoritative voxel edit/collapse and synchronous collider work identified for follow-up. Full 1920 × 1080 combined gameplay validation also remains open; the technical range above uses the exact buffer. The release retains the existing visual-quality settings and flight/combat tuning.

## Repeated-session baseline

The published v0.30.1 bundle ran the existing `profile-session.mjs` revision 5 at seed 67, both current desert generators and rules 1.10. Pinned Chromium 160 with ANGLE SwiftShader rendered at 1280 × 720, with post-GC memory observations after each exact tick-zero restart. The four isolated 16-cycle sequences covered 64 resets, with zero browser errors. Every destruction cycle removed 531 Fine or 4,227 Extra fine voxels with 300 peak bodies; each reset restored resources, terrain, colliders and presentation counters, including zero gameplay debris/effects.

| Density / mode | Post-GC JS heap baseline (bytes) | Final reset (bytes) | Change from cycle 13 to 16 (bytes) |
| --- | ---: | ---: | ---: |
| [Fine idle](baseline-fine-strategic-idle-16.json) | 22,291,252 | 26,374,684 | +106,136 |
| [Fine destruction](baseline-fine-strategic-destruction-16.json) | 22,282,188 | 26,860,380 | +81,924 |
| [Extra fine idle](baseline-extra-strategic-idle-16.json) | 29,969,616 | 34,104,276 | +125,856 |
| [Extra fine destruction](baseline-extra-strategic-destruction-16.json) | 29,987,236 | 34,244,916 | −286,784 |

Fine reset tracked data 6,327,040 bytes, collision geometry 997,704 bytes and 446 scene meshes. Extra fine reset tracked data 25,961,320 bytes, collision geometry 3,872,520 bytes and 906 scene meshes. Both reset to 13 textures, one particle system and zero active effects. The heap growth is concentrated in early cycles, with the terminal destruction/idle heap differences of approximately 486 KB Fine and 141 KB Extra fine. Follow-up candidate resets use the same test. JS heap, DOM and tracked buffers are the observed resource scopes; driver, GPU and Havok internal storage remain outside these counters.

### Optimized candidate restart verification

The candidate bundle served on the isolated origin completes eight destruction/restart cycles at each density in the same strategic workload. The captured blast sample count is one on each live cycle and zero on every reset, with an empty retained destruction ring. Each Fine sample attributes exactly 531 removals and one dirty chunk; each Extra fine sample attributes exactly 4,227 removals and seven dirty chunks. All 16 candidate resets retain the baseline voxel/collider/scene resource counters and original mission resources. No browser errors occurred. The candidate runs overlap the containerized release check, so the software-render timings are unsuitable for comparison.

| Density | Published first-eight heap growth (bytes) | Candidate first-eight heap growth (bytes) | Candidate final post-GC heap (bytes) |
| --- | ---: | ---: | ---: |
| [Fine](candidate-fine-strategic-destruction-8.json) | 3,910,716 | 4,005,120 | 26,273,480 |
| [Extra fine](candidate-extra-strategic-destruction-8.json) | 3,998,308 | 4,039,856 | 34,049,888 |

The short candidate sequences show comparable early warm-up behavior, with exact reset resource bounds and a cleared diagnostic ring. Candidate reset backing storage is consistently 6,636 bytes higher per density (Fine 9,543,394 versus 9,536,758; Extra fine 29,177,674 versus 29,171,038), consistent with the bounded additive diagnostics. The longer published paired control sequences provide the late-cycle heap slope. Continued monitoring remains tracked under VS-014.
