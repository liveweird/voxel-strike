# v0.37 battlefield water and crossings

Expanded-only generators 1.28–1.31 retain the 256×32×256 physical area, 0.5/0.25 voxel sizes and current rules 1.11. The river follows a seeded continuous row route around operational footprints. The lake is separated from actual river spans and road clearance. Wet road corridors are covered by connected, owned bridge decks and solid piers. Water level is 2.5 world units, with solid beds and graded banks. Water is regenerated from the seed; the save format and published descriptors retain their meaning.

## Historical and gameplay validation

The prior expanded generators 1.24–1.27 each completed seeds 0, 8, 42 and 43 at all three difficulty presets. All 48 result records match their corresponding published v0.36 values exactly, excluding elapsed wall time. See the [previous 192 expanded runs](../2026-12-20-v036-expanded/README.md#expanded-reference-missions) and the [current reference reports](reference-sweeps).

The four new water generators each completed seeds 0, 5, 8, 11, 42, 43, 67 and 4294967295 at Relaxed, Standard and Veteran. All 96 reference sorties passed.

| Generator | Completed | Completion ticks min / p50 / max | Deterministic SHA-256 |
| --- | ---: | ---: | --- |
| [1.28.0](reference-sweeps/1.28.0-24.json) | 24/24 | 1,713 / 1,825 / 1,938 | `64a2bdd83241b0475972e7a847627095c445cfe9ad23866bf11e0d822bee6b9c` |
| [1.29.0](reference-sweeps/1.29.0-24.json) | 24/24 | 1,713 / 1,827 / 1,938 | `fec603974bc06bb962d891688208725e7ca63a79e12d0b93942d657e90b9be74` |
| [1.30.0](reference-sweeps/1.30.0-24.json) | 24/24 | 1,713 / 1,825 / 1,938 | `133b2d278c0e354b85c634e1acc4f00d40b4d663ba43951210cd337a81089e94` |
| [1.31.0](reference-sweeps/1.31.0-24.json) | 24/24 | 1,713 / 1,827 / 1,938 | `ee61007cc3fffa74167399f21fb55d6b53662cad65691eb0ed1a7f1316ac5cd0` |

Minimum remaining fuel across the new reference runs is 7,062 ticks (117.7 seconds). Standoff reference combat retains 100 armor; human difficulty calibration remains VS-008 and VS-036.

The 17 hydrology generation tests cover deterministic water, disjoint bodies, connected spans, all wet road corridor samples, dry operational footprints, owned solid cells, graded banks, bridge blast damage, both density grids and 14 selected Fine seeds. The generated sortie replay integration fires a normal-command rocket at an actual bridge deck, checks that committed removal exposes water and that save restoration reconstructs the same water and combat snapshot. Dry support and clearance behavior is covered in simulation tests. The final independent generation re-review found the crossing, bank and separation findings resolved.

## CPU residency workload

The same seed-8 generated-terrain fixture from v0.36 measures generation, real Havok-WASM colliders with Babylon NullEngine, paired greedy geometry, 44-unit orthographic camera coverage and three smooth diagonal steps. Run through the repository container.

```sh
mkdir -p artifacts/performance
docker compose run --rm -v "$PWD/artifacts/performance:/output" game \
  sh -ec 'cd apps/game && pnpm perf:residency -- \
  --output /output/generated-water.json \
  --fixtures water-desert-fine-256,water-desert-extra-fine-256,water-forest-fine-256,water-forest-extra-fine-256'
```

Container measurements on Node 24.24.0, Linux arm64, Apple M5 Max. Other container workloads ran concurrently, including reference sorties and full quality checks. Wall times are observed values and are sensitive to contention. The CPU fixture measures terrain and collision geometry, while the separate native export includes water presentation buffers.

| Expanded generator | Previous / water generation incl. terrain adapter | Voxel store | Previous / water initial resident geometry | Previous / water 0.4-axis diagonal p95 |
| --- | ---: | ---: | ---: | ---: |
| Desert Fine | 1.95 / 3.95 s | 8.39 MB | 5.65 / 5.70 MB | 6.0 / 6.7 ms |
| Desert Extra fine | 12.34 / 14.93 s | 37.03 MB | 17.48 / 17.04 MB | 9.5 / 10.8 ms |
| Forest Fine | 2.44 / 3.44 s | 8.39 MB | 6.52 / 6.56 MB | 7.3 / 10.1 ms |
| Forest Extra fine | 13.35 / 29.74 s | 40.24 MB | 19.71 / 19.28 MB | 10.0 / 14.4 ms |

Authoritative voxel allocations and initial resident mesh counts are identical to the earlier expanded fixture for all four seeds/densities (100, 352, 100, 368 meshes respectively). Fine water terrain geometry adds about 48 KB/46 KB, and Extra fine reduces initial derived buffers by approximately 0.44/0.42 MB. The high-load observations show meaningful Extra fine initialization and traversal costs, with the two-unit diagonal p95 up to 142.7 ms. Existing performance limits remain VS-007/VS-031. The [complete water fixture JSON](generated-water.json) and [previous fixture JSON](../2026-12-20-v036-expanded/generated-expanded-final.json) contain all phases and traversal counts.

## Native GPU observation

Native Firefox 162.0 with WebGL 2 ANGLE Metal ran the final pre-release seed-8 Relaxed desert Fine descriptor. Ordinary keyboard flight travelled from (50.5, 52.5) to (144.4, 57.4), across the river domain, and one cannon round removed seven voxels. Water was visibly blue with curved highlights and stepped banks. The native window was enlarged after initialization, so the JSON's 504×240 startup resolution does not describe the later full-window render; the frame sample is exploratory and cannot establish a controlled GPU comparison. Other project checks were running. The retained 600-frame window records 11/31/44 ms p50/p95/p99 and 14 ms game/render CPU p95, with a 154/256 peak admitted-chunk count. The water diagnostic records exactly two surfaces, 4,432 vertices, 14,958 indices and 272,568 bytes of surface buffers, plus one bounded reusable ripple mesh. The physical-unit water lookup uses a separate 256 KiB column index. A native woodland flight initialized and crossed the same physical corridor, but another desktop activity took focus before its performance export. [Desert native report](native-desert-fine.json).

A previous native inspection reproduced invisible water surfaces with an earlier material. The corrected double-sided material and brighter cyan highlights appeared in subsequent screenshots. All three final production-style Chromium scenarios pass (CSP, independent deployment selection and restore, and water flight). The water scenario verifies actual blue pixels in the rendered battlefield in addition to tactical-map samples and save restoration. [Screenshot](chromium-water-crossing.png). Virtual clock and software rendering timings in the screenshot are diagnostic test artifacts and do not represent native GPU performance.

Fixed water bounds, approximate lighting highlights, and dry support are the explicit v0.37 semantics. Dynamic flow, flooding outside the generated domain, fords, and projectile-impact splashes are tracked in VS-032/VS-033. Fine remains the recommended density for expanded exploration.

The first two full checks overlapped intensive seed sweeps and residency runs. Four historical generation tests exceeded the default five-second wall-time limit; no assertion mismatch occurred. Their exact assertions remain unchanged, with explicit 20–30 second time limits appropriate to whole-world hashing and repeated generation. The four targeted suites then passed all 11 tests.

The full v0.37.0 release quality gate passed all 1,113 package and tooling tests, formatting, lint, generated contract verification, type checking, production build and the production dependency audit.
