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
