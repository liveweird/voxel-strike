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
