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
