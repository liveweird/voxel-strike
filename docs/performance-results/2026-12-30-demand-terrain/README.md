# On-demand natural terrain for Large Desert Fine

## Workload

The [Large Desert terrain scale fixture](../2026-12-30-terrain-scale/README.md#workload) uses the seed 8 generated 512- and 1,024-unit worlds at 0.5 units per voxel. Both builds use the indexed water planners and the same camera path, two infrastructure blasts and return to the first blast site. The baseline is commit `c98f7d1`. The 1,024-unit world is a benchmark fixture.

For fully natural 32×32 horizontal tiles, generation stores one byte per column plus a three-byte material header. The page records the sampled height and whether the surface has a sand cap. Point and surface queries can sample the page cold. Bulk reads and the prefetch worker build dense voxels when needed. A real edit promotes the affected tile to dense voxels so later eviction preserves the edited material data. Mixed and authored tiles use the existing material path.

## Compatibility and backing size

Full decoded voxel pages, occupied counts, chunk revisions, the occupied-height bound and complete mission metadata matched the baseline at each size for seeds 8 and 42. Page storage changes independently of these logical values.

| Seed 8 world | Heightfield tiles / total | Encoded snapshot, baseline | Encoded snapshot, on demand |
| --- | ---: | ---: | ---: |
| 512 units | 653 / 1,024 | 1,444,179 B | 1,322,117 B |
| 1,024 units | 3,476 / 4,096 | 5,315,478 B | 4,687,511 B |

Encoded snapshots count every page once, including copies of the currently decoded chunks. This metric describes planner transfer and differs from the backing measured after traversal. The planner still classifies coarse terrain and samples all Fine heights to track exact occupied volume.

## Native Chrome

One fresh visible desktop run per build and size used Chrome 159, WebGL 2 and ANGLE Metal on Apple M5 Max at 1,920 × 1,080. The run order was 512 baseline, 512 candidate, 1,024 candidate, 1,024 baseline. These measurements used the initial integrated implementation. The final candidate also skips the heightfield lookup in non-streaming surface scans.

| Measurement | 512 baseline → on demand | 1,024 baseline → on demand |
| --- | ---: | ---: |
| Worker generation, transfer and terrain adapter, s | 2.38 → 2.03 | 5.29 → 5.00 |
| Deployment through initial chunk admission, s | 2.52 → 2.18 | 5.43 → 5.18 |
| Retained voxel material buffers at traversal end, bytes | 7,735,893 → 7,613,831 | 11,606,784 → 10,978,817 |
| Sampled Chrome deployment peak RSS, MiB | 1,104.0 → 1,093.8 | 1,273.5 → 1,190.2 |
| Sampled Chrome whole-run peak RSS, MiB | 1,219.7 → 1,280.2 | 1,370.1 → 1,316.4 |
| Diagonal frame p95 / p99, ms | 9.3 / 12.2 → 10.6 / 14.1 | 9.0 / 9.4 → 10.1 / 14.5 |

Both variants used the planner and prefetch workers, ended at 192 decoded chunks and removed the same 912/962 and 618/744 voxels in the two blasts at 512 and 1,024 units respectively. Native deployment improved in these samples. Diagonal frame tails rose and stayed within the current 16.7 ms p95 and 33.3 ms p99 targets. Chrome RSS includes shared pages counted in multiple processes and varied by size and phase.

## Paired Node traversal

Two fresh baseline/candidate pairs per size used Node 24.24.0 on Linux arm64 in Docker on the same host, Babylon NullEngine, Havok and the standard 0.4-unit traversal step. The run order reversed within each size. Both candidates were built from the final implementation.

| Size | Pair | Generation, baseline → on demand | Deployment, baseline → on demand | Process peak RSS, baseline → on demand |
| --- | ---: | ---: | ---: | ---: |
| 512 | 1 | 2.62 → 2.79 s | 2.82 → 2.99 s | 442.9 → 420.7 MiB |
| 512 | 2 | 2.50 → 2.26 s | 2.68 → 2.39 s | 439.1 → 447.5 MiB |
| 1,024 | 1 | 6.78 → 5.35 s | 6.95 → 5.67 s | 593.4 → 545.0 MiB |
| 1,024 | 2 | 7.66 → 5.63 s | 7.89 → 5.81 s | 574.4 → 539.8 MiB |

Generation fell by 21–27% in the 1,024-unit Node pairs. The 512-unit CPU timing varied in both directions. The matched routes, blast voxel counts, dirty chunks and final collider cleanup passed at both sizes. All runs ended with 192 decoded chunks. The remaining scale work includes coarse terrain classification and repeating the native traversal with ordinary gameplay.
