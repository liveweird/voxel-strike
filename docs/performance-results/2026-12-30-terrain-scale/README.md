# Large Desert terrain scaling

## Workload

Both fixtures use seed 8, 0.5-unit Fine voxels, and the 1.48.0 Large Desert pipeline. They build continuous terrain, grade roads, route water, add military installations and vegetation, then place explosive props and a convoy. The 1,024-unit fixture uses an authored identity and is reachable only from the benchmark range and CLI.

The camera moves up to 0.4 units per horizontal axis per sample along the same pattern with a 44-unit orthographic view and debris-region colliders. Each run crosses the full map, blasts an airfield fuel tank and a ground-base ammunition store, and returns to the first blast site. The radius is 5.5 units and strength is 1. Distances and blast coordinates differ with the generated sites and map extent.

Run each sample in a fresh process. The CPU driver uses Babylon NullEngine, Havok WASM, and two fixed 24-unit debris regions. It runs under Node 24.24.0 on Linux arm64 in Docker on Apple M5 Max. It omits rendering, dynamic debris simulation, and browser workers.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:collider-residency -- --runs 1 --mode manual --large-size 512 --output /workspace/artifacts/terrain-scale/node-512-1.json'
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:collider-residency -- --runs 1 --mode manual --large-size 1024 --output /workspace/artifacts/terrain-scale/node-1024-1.json'
```

For the native workload, open `/benchmark.html?workload=generated&large-size=512` and repeat with `large-size=1024`. Start **Run traversal** in a visible desktop browser tab and use **Export JSON** after completion. This path uses the planner worker, transferred pages, prefetch worker, WebGL rendering, and dynamic Havok debris. The deployment timer covers generation and transfer, terrain adapter and scene setup, and initial chunk admission. It starts after renderer and Havok initialization.

## CPU results

Three fresh runs per size, in order 512, 1,024, 1,024, 512, 512, 1,024. Timing varies substantially across runs under concurrent host activity. The final adjacent pair deployed in 5.61 and 14.50 seconds. In the 1,024 runs, generation took at least 98% of deployment when measured before terrain adapter construction.

| Measurement | 512 units | 1,024 units |
| --- | ---: | ---: |
| Generated voxel grid | 1,024 × 64 × 1,024 | 2,048 × 64 × 2,048 |
| Generation, s | 5.37–17.94 | 14.35–43.69 |
| Deployment, s | 5.61–18.63 | 14.50–44.35 |
| Peak Node process RSS, MiB | 412.0–439.4 | 502.6–583.7 |
| Retained voxel material buffers after traversal, bytes | 7,733,271 | 11,606,784 |
| Encoded portion, bytes | 1,441,815 | 5,315,328 |
| Decoded chunks after traversal | 192 | 192 |
| Initial / diagonal end resident meshes | 56 / 72 | 56 / 72 |
| Diagonal distance, units | 656.20 | 1,380.27 |
| Full route distance, units | 1,188.96 | 2,796.55 |
| Diagonal terrain sync p95, ms | 4.61–13.20 | 3.82–9.23 |
| Diagonal terrain sync p99, ms | 6.18–25.16 | 5.00–16.67 |
| Voxels removed by first / second blast | 912 / 962 | 618 / 744 |

Both blasts dirtied two chunks at each size. Buffer counts and blast results repeated exactly. RSS includes the process heap, WASM and native memory. Voxel material buffers account only for decoded and encoded backing, which together grew by 50%. Encoded backing alone grew by 3.69× as horizontal area increased fourfold.

## Native Chrome baseline

One fresh Chrome 159 profile per size on macOS, with a 1,920 × 1,080 WebGL 2 buffer and ANGLE Metal on Apple M5 Max. The test preview ran on localhost port 5183 because the usual development port was occupied. A local driver sampled the Chrome process IDs from DevTools and summed their RSS about four times a second. This counts shared pages in each process and can miss brief peaks. Chrome includes about 930 MiB of idle RSS in these samples. Use the measured peaks to describe this test environment.

| Measurement | 512 units | 1,024 units |
| --- | ---: | ---: |
| Worker generation, transfer and terrain adapter, s | 3.84 | 12.07 |
| Deployment through initial chunk admission, s | 3.95 | 12.21 |
| Peak sampled Chrome RSS during deployment, MiB | 1,150.8 | 1,267.5 |
| Peak sampled Chrome RSS across the run, MiB | 1,274.5 | 1,336.0 |
| Retained voxel material buffers after traversal, bytes | 7,735,893 | 11,606,784 |
| Decoded chunks at end | 192 | 192 |
| Diagonal frame p95 / p99, ms | 9.2 / 10.3 | 9.2 / 9.6 |

Both runs confirmed planner-worker generation, accepted prefetch results and the same two blast removal counts as Node. These figures describe a camera traversal and two destruction events on one desktop, with later Large encounter and aircraft workloads measured separately.

## Deployment profile

A separate 1,024-unit Node CPU profile at an 8-unit camera step sampled 36.62 seconds under the Large generator. Convoy placement accounted for 36.8%, with 35.3% in water lookup. Hydrology accounted for 29.7%, including 8.1% in bridge water membership and repeated road proximity work inside river routing. Fine terrain generation accounted for 29.5%, including the coarse terrain plus natural-column classification. Chunk encoding used 1.3% of the samples directly. These findings prioritize indexed water lookups and repeated river-routing work before changing the voxel storage model.

## Indexed water planning

Convoy planning now indexes water spans by row and preserves the original body precedence and half-open edges. Bridge capture uses the river's ordered rows directly and river routing reuses each candidate cell's road proximity across predecessor checks. Complete material-page and generated metadata digests matched the baseline at both sizes. Occupied voxel counts were 11,453,216 at 512 units and 45,931,201 at 1,024 units.

One fresh native Chrome run per optimized size used the same profile settings as the baseline, in reverse size order.

| Measurement | 512 baseline → optimized | 1,024 baseline → optimized |
| --- | ---: | ---: |
| Worker generation, transfer and terrain adapter, s | 3.84 → 1.98 | 12.07 → 5.04 |
| Deployment through initial chunk admission, s | 3.95 → 2.09 | 12.21 → 5.15 |
| Peak sampled Chrome RSS during deployment, MiB | 1,150.8 → 1,167.4 | 1,267.5 → 1,279.5 |
| Peak sampled Chrome RSS across the run, MiB | 1,274.5 → 1,269.6 | 1,336.0 → 1,357.9 |
| Diagonal frame p95 / p99, ms | 9.2 / 10.3 → 9.0 / 10.1 | 9.2 / 9.6 → 9.0 / 9.3 |

Optimized runs ended with the same decoded chunk counts, retained voxel buffers and blast results as their native baselines. This optimization reduces deployment time. The sampled browser RSS and traversal frame intervals vary between runs.

Two fresh NullEngine pairs at each size reversed baseline and optimized run order within each size. Both runs in each pair used the same route, blast positions, retained voxel buffer sizes and decoded chunk count. The baseline and optimized versions ran in separate checkouts during the same measurement session.

| Size | Pair | Generation, baseline → optimized | Deployment, baseline → optimized |
| --- | ---: | ---: | ---: |
| 512 | 1 | 5.94 → 3.20 s | 6.18 → 3.43 s |
| 512 | 2 | 5.73 → 3.15 s | 5.89 → 3.36 s |
| 1,024 | 1 | 18.97 → 7.58 s | 19.35 → 7.81 s |
| 1,024 | 2 | 24.90 → 11.34 s | 25.26 → 11.88 s |

At 1,024 units, the paired whole-process peaks ranged from 577.8 to 594.6 MiB before the optimization and from 580.0 to 592.3 MiB after it. In the follow-up CPU profile, convoy planning fell from 36.8% to 1.6% of generation samples, and bridge capture fell from 9.8% to 1.6%. Fine terrain generation became the largest remaining cost at 62.3% of optimized generation samples. This includes coarse terrain construction, column classification and Fine voxel materialization. A procedural base with sparse overrides is a candidate for reducing materialization and encoded backing. Its effect on coarse terrain and classification still needs measurement.

## Compatibility checks

The Compose check passed 30 tooling tests and 1,906 workspace tests, including the published Large generator digests and water-row boundary coverage. Chromium deployed the published 1.60.0 Large Desert seed 8 with both workers, fired a rocket, and restored the crater after reload.
