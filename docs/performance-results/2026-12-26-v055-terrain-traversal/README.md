# v0.55 terrain traversal

The 241 ms maximum in the v0.54 comparison came from a two-unit camera step with eager terrain colliders. Production creates Havok terrain shapes around physical debris. Three initial seed-8 production-policy woodland trials at the standard 0.4-axis step admitted all required diagonal columns ahead of time. Their diagonal CPU sync p95 ranged from 3.21 to 3.49 ms.

A V8 profile of one eager and one debris-region traversal on generator 1.64.0 attributed about 1.44 seconds of sampled self time to `emitGreedyRectangles` under chunk construction. The paired render and collision path called it twice on every directional layer. The paired mask fill now skips both passes when it detects zero exposed faces. Nonempty masks go through the same emitters and the existing exact-buffer tests cover full and mixed chunks, checkerboards, and edits at all three axes of a chunk boundary.

## Matched CPU measurements

Linux arm64 and Node 24.24.0 on Apple M5 Max, Babylon NullEngine and Havok WASM, with world-space terrain UVs. Both variants use the same timed driver, seed 8, camera framing, two fixed 24-unit debris regions, and the same generated worlds. Reference samples advance up to 0.4 units per axis and stress samples up to 0.8 units. Each row describes three unprofiled runs per variant, with baseline/candidate order alternated. Timings are subject to other work on the host. The fixture measures construction and terrain shape installation. The rendered browser workload applies live debris and provides different evidence.

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game perf:collider-residency -- --mode manual --step 0.8 --generators 1.64.0,1.60.0 --runs 3 --output /workspace/artifacts/traversal-0.8.json
```

Compare the v0.54.0 mesher using the same updated CPU driver and workload builder. Run with `--step 0.4` for the reference route. The JSON reports elapsed sync, per-phase required and preload generation and mesh updates, collider activation, work counts, and peak-frame positions.

| Generator | Axis step | Initial admission, ms | Diagonal p95, ms | Diagonal p99, ms | Route admission mesh generation, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Expanded Forest Extra fine 1.64.0 | 0.4 | 140.26 → 102.99 | 2.91 → 2.05 | 3.75 → 2.82 | 917.12 → 561.45 |
| Expanded Forest Extra fine 1.64.0 | 0.8 | 181.14 → 106.27 | 4.18 → 3.10 | 11.43 → 5.73 | 996.15 → 562.95 |
| Large Desert Fine 1.60.0 | 0.4 | 34.67 → 27.58 | 2.39 → 1.67 | 2.69 → 1.82 | 614.62 → 423.82 |
| Large Desert Fine 1.60.0 | 0.8 | 38.88 → 33.92 | 2.69 → 2.34 | 3.27 → 2.81 | 637.98 → 506.98 |

Medians of the three runs per variant. The total mesh generation column accumulates required and preload work from startup through the complete route. Woodland stress diagonal p99 ranged from 9.38–14.44 ms before and 5.40–10.00 ms after. Median required admissions on that diagonal fell from 105 to 95. The other diagonals required no additional synchronous admissions. The stress Large results show more overlap between runs, while the reference Large route and both woodland routes show a larger median construction gain. Woodland first-blast stress sync varied around 17–18 ms while its dirty rebuild improved from 4.61 to 1.60 ms. Havok shape activation can still produce a spike.

All 24 runs agreed within each fixture on initial, diagonal-end and final geometry and tracked allocation, peak active collider counts, and cleanup to zero active colliders and resident meshes. Woodland removed 1,797 and 8,274 voxels over four and six dirty chunks. Large Desert removed 912 and 962 over two chunks each. The two maps held 40,697,856 and 33,554,432 authoritative voxel bytes, respectively. Timing detail, resource snapshots, and repeat data are in the [matched CPU report](matched-comparison.json).

## Native browser comparison

Four foreground runs in one temporary desktop Chrome 159 tab, WebGL 2 at 1920×1080 with ANGLE Metal on Apple M5 Max. Woodland ran baseline first, Large ran candidate first. The comparison bundles share the same package version and traversal fixture selectors. The candidate uses the new paired mesher.

| Generator | Rendered frames per run | Initial admission, ms | Diagonal CPU residency p95 / p99, ms | Diagonal rendered interval p95 / p99, ms |
| --- | ---: | ---: | ---: | ---: |
| Expanded Forest Extra fine 1.64.0 | 1,318 | 146.3 → 104.1 | 3.3 / 3.7 → 2.5 / 3.0 | 9.1 / 9.4 → 8.9 / 9.2 |
| Large Desert Fine 1.60.0 | 2,685 | 71.5 → 40.9 | 4.2 / 5.4 → 3.1 / 3.6 | 9.0 / 9.3 → 9.1 / 9.3 |

The median rendered interval was 8.3 ms in all four runs. The native samples confirm lower CPU residency cost with near-equal rendered cadence in this range. The exported frame intervals include CPU, presentation and display pacing. Individual GPU execution time remains unmeasured.

Both blasts completed in all runs with the same voxel removals, dirty chunks and peak live debris body counts of 150 and 300. Both pairs matched the initial and post-reset terrain buffers. Active terrain shapes varied slightly around the live fragments and returned to zero on reset. Disposal released all terrain meshes and shapes. [Native report summaries](matched-native-summary.json).
