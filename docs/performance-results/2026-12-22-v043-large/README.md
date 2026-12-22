# v0.43 experimental Large battlefield

The new 1.48.0 generator uses a continuous 512×32×512 desert world at the Fine half-unit density. It occupies a real 1024×64×1024 authoritative voxel grid. Every physical structure, weapon and aircraft retains its established size. The original terrain relief and landmarks spread across the extent, with a full-width river, lake, supported crossings, two separated military sites, optional convoys and existing explosive infrastructure. Three representative real-world generation cases (0, 42 and 4294967295) confirm dry opposite-sector sites, supported structures and exact repeat metadata and sampled terrain. Independent review confirmed the published 256-unit path remains mathematically identical. Full operation reference commands verified three representative difficulties, including a real rocket impact on installation geometry beyond 256 physical units and exact restored render/collision meshes.

## CPU traversal comparison

Node 24.24.0 on Linux arm64 (Apple M5 Max), Babylon NullEngine with real Havok-WASM. The paired actual generators 1.44 and 1.48 provide comparable desert Fine environments. Each workload uses seed 8, the same physical movement speed, camera view height, blast radius and two fixed 24-unit debris regions. The 512 diagonal has 1,160 samples versus 520 for 256. Three repetitions each at both collider policies, 12 runs total. Timings are medians of the repeated measurements, observed alongside other container workloads.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:collider-residency -- --runs 3 --generators 1.44.0,1.48.0 --output /workspace/artifacts/large-collider-traversal.json'
```

| Actual world | Collider policy | Authoritative voxel bytes | Generation + terrain adapter | Initial admission | Diagonal p95 / p99 | First blast sync | Peak active colliders |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 256 units, 1.44 | Eager | 8,388,608 | 2,082 ms | 155 ms | 5.35 / 6.40 ms | 0.11 ms | 161 |
| 256 units, 1.44 | Debris region | 8,388,608 | 2,652 ms | 88 ms | 4.56 / 5.30 ms | 8.47 ms | 15 |
| 512 units, 1.48 | Eager | 33,554,432 | 10,694 ms | 158 ms | 6.20 / 7.87 ms | 0.08 ms | 166 |
| 512 units, 1.48 | Debris region | 33,554,432 | 10,716 ms | 100 ms | 4.77 / 6.02 ms | 5.54 ms | 15 |

Both sizes ended the diagonal with 72 resident meshes. Larger physical area increases authoritative voxel allocation fourfold and increases generation/loading time substantially. CPU admission stays bounded near the camera, with broadly similar traversal costs and equal measured peak active debris-region collider counts. The raw [matched CPU results](collider-traversal-cpu.json) include complete phase statistics, blast effects, and cleanup data. This is a CPU diagnostic; it uses real Havok shape creation and fixed debris regions without dynamic fragment simulation. The browser generated traversal uses live physics debris and the same camera path.

The Large experimental option is explicit and restricted to Desert Fine. Rules 1.15 extend starting fuel to 220 seconds on Standard and 190 seconds on Veteran and capacities to 300 and 250 seconds respectively. Standard and Veteran retain the 1.14 ammunition and ordinary supply profiles. Existing saved missions remain versioned independently. Native GPU comparison is still required before adopting 512 as a recommended normal size.

## Reference sorties

All 24 representative cases passed at seeds 0, 5, 8, 11, 42, 43, 67, and 4294967295, across Relaxed, Standard and Veteran. The fixed-tick reference policy completes both independent installation operations and extracts through ordinary controls. Completion tick median 2,891 (range 2,043–4,112), minimum armor 71 and minimum remaining fuel 8,436 ticks. The [full report](reference-sweeps/1.48.0-24.json) records the exact generator/rules identities and outcomes.

Two focused software Chromium scenarios passed in four minutes, including explicit selection with incompatible biome/density choices disabled, save/reload preserving the Large identity, and ordinary flight across the physical 256-unit midpoint with bounded residency and restored position.

## Whole-world diagnostic

The separate [extent comparison](generated-extent-comparison.json) uses actual generated seed-8 terrain with one tile per world and includes a seed-42 Standard reference operation. It intentionally constructs all occupied meshes/colliders eagerly to expose the cost of disabling residency. The 256-unit fixture has 256 occupied chunks, 2,804,269 occupied voxels, 385,024 surface-cache bytes and 277 water spans. The 512-unit fixture has 1,024 chunks, 11,453,216 occupied voxels, 825,344 surface-cache bytes and 533 water spans. Full eager construction took about 898 ms and 3,765 ms respectively in these runs, confirming the need for normal bounded residency. The same localized terrain blast removed 744 voxels in both scenes. Reference operation authoritative step p95 was 3.51 ms versus 6.86 ms during concurrent container load, with median step 1.13 versus 1.20 ms. Treat these single-run timing tails as diagnostic observations.

The chain workload uses seed 42 for 256 and seed 0 for Large. The 512 seed-42 nearest fuel tank detonated independently, leaving the nearby ammunition store intact. Actual seed 0 and seed 8 pairs both chained in ordinary-command probes. A focused Large seed-0 regression now pins a reproducible genuine chain, while both prop types and localized destruction remain available across the generated world.

## Software browser traversal

The complete live-debris Chromium range passed at 1,920×1,080, with 2,685 fixed camera samples and two actual blasts. Generation took about 9.90 seconds, and software rendering took 12.7 minutes for the full run. The two blasts removed 912 and 962 voxels and supported up to 150 and 300 physical debris bodies, respectively. Their phases reached 11 and 21 active terrain colliders. Reset removed all active colliders and debris, and disposal left zero resident meshes. [Full browser report](chromium-large-traversal.json).

The actual ordinary-control midpoint flight used 132 initially admitted chunks and 154 after crossing into the other half of the 1,024-chunk world, with 154 evictions recorded. The [midpoint report](large-residency.json) and [flight screenshot](large-away.png) document the measured bounds and new map extent. The native browser access host was unavailable during two attempts, so these tests establish software-browser correctness and resource containment. Native frame pacing remains an open measurement for the Large experimental size.
