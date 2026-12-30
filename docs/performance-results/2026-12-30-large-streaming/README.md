# Large Desert voxel streaming

## Workload

Compare the dense store at `138d321` with the [paged store](../../adr/0024-large-terrain-pages.md). Run from each checkout with seed 8, generator 1.60.0, a 0.4-unit camera step and manual debris-region colliders. The 512×32×512 mission uses a 1,024×64×1,024 voxel grid. The driver runs Babylon NullEngine with Havok WASM, two 24-unit debris regions and no browser workers in Node 24.24.0 on Linux arm64 in Docker on Apple M5 Max.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:collider-residency -- --runs 2 --mode manual --generators 1.60.0 --output /workspace/artifacts/paired.json'
```

## Results

The two streamed runs each retained **7,735,536 bytes** of voxel material buffers after traversal. The dense world used 33,554,432 bytes. The 76.9% reduction includes the 192 decoded chunks (6,291,456 bytes) and 1,444,080 bytes of encoded pages. This measurement excludes the separate surface cache, planning intermediates, meshes, physics, object overhead and worker heaps.

All four runs admitted 56 meshes at deployment and ended the diagonal with 72. Both blasts dirtied two chunks each and removed 912 and 962 voxels respectively. Runs finished with 15 active colliders and 158–159 meshes depending on the optional preload budget. Disposal returned both counters to zero.

| Store | Generation and terrain adapter, seconds | Diagonal CPU sync p95 / p99, ms |
| --- | ---: | ---: |
| Dense, trial 1 | 42.47 | 16.86 / 32.75 |
| Dense, trial 2 | 46.94 | 12.15 / 24.72 |
| Paged, trial 1 | 14.03 | 9.24 / 16.77 |
| Paged, trial 2 | 15.90 | 9.02 / 17.57 |

Concurrent project tests placed substantial and variable load on the host. An earlier unpaired manual run gave 7.39 seconds dense and 15.14 seconds paged under different loads. These timings do not establish an isolated speedup or a GPU frame budget. The buffer comparison and blast counts were consistent across runs.

## Browser and compatibility checks

The production Chromium test in `tests/browser/sortie-residency.spec.ts` deployed Large Desert seed 8 at 1280×720. The performance export confirmed worker generation and accepted prefetch results. The test fired a rocket, verified terrain removal and reloaded the local save with the same removed and occupied counts. Desktop Chrome separately reached the active Large Desert Fine mission with a tactical map. The isolated desktop preview used localhost port 5183 because 5173 was in use.

Historical seed 42 fixtures verify the full occupied voxel and metadata digests for generators 1.48.0, 1.57.0, 1.58.0 and 1.59.0, plus the 1.60.0 battery additions. The cache tests force eviction at a one-chunk limit and check exact edited halos, surface queries, snapshot transfer, raw fallback and delayed worker responses.

The combined Compose check passed 30 tooling tests and 1,901 workspace tests, formatting, lint, schema generation, strict type checking and the production build. Chromium repeated the worker and crater test on that build. The check used an isolated copy of the streaming changes on `138d321` to exclude concurrent aircraft model edits.
