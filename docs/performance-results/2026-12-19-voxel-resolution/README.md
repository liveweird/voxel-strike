# Seed 42 resolution comparison — pre-lighting candidate

The three cases ran sequentially against the checked production image from the initial fine-resolution implementation, reporting package version 0.16.1 before the release bump. Pinned container Chromium used WebGL2 ANGLE/SwiftShader at 1280 × 720, DPR 1. Each case used the same seed, Relaxed difficulty, camera framing and mouse aim point (605, 500). The browser held the right mouse button until ammunition decreased, observed destruction, paused, exported diagnostics, reloaded and restarted. Because UI timing varies, the exact number of rockets and frame sample durations can differ. These runs compare representative ordinary-control behavior and approximate work, rather than a fixed-input CPU microbenchmark.

| Cell edge | Startup ms | Removed cells | Visible triangles | Collider triangles | Peak tracked MiB | Peak bodies | Frame p95 ms | Peak rebuild + debris ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 3,991 | 82 | 83,756 | 7,918 | 7.91 | 82 | 168.9 | 15.6 |
| 0.5 | 3,925 | 773 | 27,714 | 26,614 | 5.49 | 300 | 141.1 | 26.5 |
| 0.25 | 10,437 | 6,123 | 107,258 | 105,448 | 22.71 | 300 | 257.0 | 37.2 |

All three passed destruction, save/reload and reset assertions. The 0.5 grid's greedy rendering substantially reduces visible triangles compared with original per-face rendering; both fine grids retain material boundaries. The extra-fine grid takes considerably longer to initialize and produces more collision geometry. Physical debris stays within 300 bodies; removed-cell count naturally increases with density. Software-rendered frame timing is not a GPU performance target.

Native Firefox was also available for a limited live idle check of the same packaged candidate in a temporary local origin. After the rolling sample reached 600 frames, the classic, fine, and extra-fine pages showed p95/p99 9–10/10–12, 10/10, and 9/10 ms respectively, with game/render CPU p95 3–4, 4, and 6 ms. Peak tracked buffers while idle were 7.9, 5.4 and 22.5 MiB. The window was small, the screenshot became white after resize, and no controlled desktop explosion sample or exact rendered resolution was captured. Treat this as a startup/idle sanity observation, not a representative real-GPU benchmark.

The visual comparison shows smaller terrain steps in both fine resolutions, with quarter-size steps especially evident around contours and craters. The previous per-vertex pseudo-grain produces streaks on long greedy rectangles. The follow-up lighting pass addresses that presentation artifact.

| Detail | Initial scene | Post-blast scene | Diagnostics |
| --- | --- | --- | --- |
| Classic | [Start](classic-start.png) | [Crater](classic-crater.png) | [JSON](classic.json) |
| Fine | [Start](fine-start.png) | [Crater](fine-crater.png) | [JSON](fine.json) |
| Extra fine | [Start](extra-fine-start.png) | [Crater](extra-fine-crater.png) | [JSON](extra-fine.json) |

## Lighting pass

The checked lighting candidate retains the same physical cell and collision geometry, replaces rectangle-dependent pseudo-grain with normal-based tint, reduces sky fill, warms and strengthens the directional sun, and deepens filtered shadows. The Fine and Extra fine ordinary-control scenes both passed, including destruction, reload, restart, and Extra-to-Fine deployment. Inspect [Fine start](fine-lighting-start.png), [Fine crater](fine-lighting-crater.png), [Extra fine start](extra-fine-lighting-start.png), and [Extra fine crater](extra-fine-lighting-crater.png). The long rectangle streaks visible in the initial comparison are gone; terrain detail and impact holes remain readable. The lighting visual run overlapped a background regression run, so its frame timings are excluded from the resolution comparison.
