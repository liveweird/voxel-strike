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
