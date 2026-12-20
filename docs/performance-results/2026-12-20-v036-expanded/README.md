# v0.36 expanded battlefields

The release introduces four explicitly versioned expanded maps at 256×32×256. Each keeps the physical scale of the published 128-unit worlds and the same 0.5/0.25 voxel sizes. Generation produces continuous terrain and connected operational sites. Compact remains the initial deployment option.

## Native compact reference

Native Firefox 162.0 on the Apple M5 Max, 128 GiB RAM, WebGL 2 ANGLE Metal renderer. The four v0.35 seed-8 Relaxed samples use 1488×840 render buffers, 100% render resolution, Standard camera framing, and ambient occlusion enabled. These are exploratory rolling frame windows from ordinary flight and pauses; the input timing and hostile pressure are not scripted. The Fine desert sample has 488 retained frames, and the remaining windows retain 600 frames. The samples do not establish matched workload speedups.

| Compact generator | Frame p50 / p95 / p99 | Evidence |
| --- | ---: | --- |
| Desert Fine 1.20 | 10 / 22 / 41 ms | [JSON](native-v035-compact-desert-fine.json) |
| Desert Extra fine 1.21 | 15 / 31 / 36 ms | [JSON](native-v035-compact-desert-extra-fine.json) |
| Forest Fine 1.22 | 10 / 24 / 48 ms | [JSON](native-v035-compact-forest-fine.json) |
| Forest Extra fine 1.23 | 15 / 34 / 57 ms | [JSON](native-v035-compact-forest-extra-fine.json) |

## Reproduction

The extended CPU fixture runs actual generated expanded maps, preserving the existing tiled fixtures as separate IDs. It measures authoritative generation and allocation, eager and resident mesh/collider construction, localized voxel edits and staged/smooth traversal on Babylon NullEngine with real Havok-WASM. It does not measure native GPU rasterization or VRAM. Run from the repository root:

```sh
mkdir -p /private/tmp/voxel-strike-expanded

docker compose run --rm -v /private/tmp/voxel-strike-expanded:/output game \
  sh -ec 'cd apps/game && pnpm perf:residency -- \
  --output /output/generated-expanded.json \
  --fixtures expanded-desert-fine-256,expanded-desert-extra-fine-256,expanded-forest-fine-256,expanded-forest-extra-fine-256'
```

## Historical regression

The four compact generator/rules 1.11 combinations completed the same 16 seeds and three difficulty presets as v0.35. All 192 sorties completed and their deterministic result SHA-256 digests match the published v0.35 reports exactly.

| Generator | Successful | Deterministic SHA-256 |
| --- | ---: | --- |
| [1.20.0](reference-sweeps/1.20.0-48.json) | 48/48 | `49fadca1d5e4e012ca1e4a684292bfbf30b5cf5257651a6022137a3ac0a90e24` |
| [1.21.0](reference-sweeps/1.21.0-48.json) | 48/48 | `5fe36cbdbdef3bf9e5ab384de282b447d228d7c80f60d47ac693758111942c73` |
| [1.22.0](reference-sweeps/1.22.0-48.json) | 48/48 | `09be7971725b947efa224ec09bd6170ef8a232919ba21b319b1246d155fd74eb` |
| [1.23.0](reference-sweeps/1.23.0-48.json) | 48/48 | `b82c14fa6114c0745aa45ffcfc66e55135c7680dbacafb36819acfd1964f70f8` |

## Actual generated CPU residency

The seed-8 workload uses 32³ chunks, 44-unit orthographic height at 1600×900, production sun-caster bounds, merged colliders and a radius-5/strength-0.9 blast. Container results on Node 24, Linux arm64, Apple M5 Max with other project checks running. The complete authoritative voxel store remains allocated. Geometry bytes are render plus collider buffers, excluding voxel storage. All timings are observed wall time.

| Expanded generator | Generation incl. terrain adapter | Voxel store | Allocated chunks | Eager mesh startup / buffers | Resident mesh startup / buffers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desert Fine | 1.83 s | 8.39 MB | 256 | 901 ms / 14.65 MB | 345 ms / 6.21 MB |
| Desert Extra fine | 13.49 s | 37.03 MB | 1,130 | 3,259 ms / 56.05 MB | 1,204 ms / 20.20 MB |
| Forest Fine | 2.06 s | 8.39 MB | 256 | 969 ms / 18.26 MB | 474 ms / 7.38 MB |
| Forest Extra fine | 16.27 s | 40.24 MB | 1,228 | 4,301 ms / 68.31 MB | 1,614 ms / 23.10 MB |

Initial resident geometry is 58–66% smaller than paired eager geometry. Initial resident mesh counts are 110, 406, 110 and 430 respectively. Smooth axial camera traversal p95 at 0.4/0.8/2 physical units per sync is 5.5/6.1/7.1 ms, 7.7/8.2/46.4 ms, 6.7/7.0/10.5 ms and 7.8/10.7/50.7 ms. The two-unit steps stress Extra fine admission. The resident localized blast rebuild takes 11.8–25.5 ms in this CPU fixture. See [complete JSON](generated-expanded.json) for exact workloads and allocation statistics.

## Native expanded candidate

The same native render size and settings as the compact reference were used with the expanded seed-8 candidates. The candidate reports contain game version 0.35.0 because the release bump follows verification; their descriptors identify the new generators. Each flight crossed the 128-unit midpoint using ordinary keyboard input. Mouse rockets were fired in each case. The tests ran during other local CPU workloads and include exploratory differences in travel, stationary intervals and hostile pressure. Frame statistics therefore describe observed gameplay rather than a controlled speedup comparison.

| Expanded generator | Frame p50 / p95 / p99 | Blast CPU p95 | Total evictions | Peak admitted / allocated chunks |
| --- | ---: | ---: | ---: | ---: |
| [Desert Fine](native-v036-expanded-desert-fine.json) | 16 / 31 / 40 ms | 63 ms (2 samples) | 187 | 198 / 256 |
| [Desert Extra fine](native-v036-expanded-desert-extra-fine.json) | 21 / 39 / 80 ms | 119 ms (1) | 284 | 612 / 1,130 |
| [Forest Fine](native-v036-expanded-forest-fine.json) | 13 / 28 / 33 ms | 31 ms (1) | 99 | 200 / 256 |
| [Forest Extra fine](native-v036-expanded-forest-extra-fine.json) | 25 / 49 / 84 ms | 161 ms (1) | 414 | 669 / 1,228 |

A [separate Extra-fine woodland traversal export](native-v036-expanded-forest-extra-fine-traversal.json) taken before the blast recorded 84 ms p95, 246 ms p99 and 2.34 seconds of discarded catch-up time over the full session. This exceeds the target frame budgets. The later rocket damaged two owned fence panels (704 fence cells and 4,047 total observed removals), reached the 300-body cap, and kept the tracked active geometry bounded. Fine woodland damaged 28 owned fence voxels. Desert Extra fine damaged the checkpoint wall. Expanded Extra fine startup and fast traversal remain measurable performance risks.

## Traversal refinement

The comparatively slow native Extra-fine diagonal flight motivated a separate diagonal CPU fixture. Each step translates both world axes by the listed increment (actual travel is √2 times that value). Each 256-unit out-and-back pass uses the same seed-8 forest world and identical authoritative geometry. The initial scheduler sorts by predicted camera-center distance; the priority candidate sorts by the time at which the moving camera rectangle intersects each column. The final candidate also uses a conservative authored voxel-height bound for the projected terrain and sun-caster footprint. For these four seed-8 worlds the bound is 14.5 units, reducing the 162.06×155.66 footprint to 133.64×130.74. Game bounds, shadows, debris support and mandatory admissions retain their existing policies.

| Forest Extra fine | Initial resident meshes / buffers | Peak admitted | Diagonal p95 at 0.4 / 0.8 / 2 axis units | 0.4-axis samples over 33.3 ms |
| --- | ---: | ---: | ---: | ---: |
| [Original scheduler](diagonal-baseline.json) | 430 / 23.10 MB | 782 | 23.4 / 69.7 / 111.4 ms | 23 / 641 |
| [Priority only](diagonal-priority.json) | 430 / 23.10 MB | 782 | 12.2 / 61.1 / 104.5 ms | 18 / 641 |
| [Priority and height bound](generated-expanded-final.json) | 368 / 19.71 MB | 584 | 10.0 / 46.1 / 110.1 ms | 2 / 641 |

The final 0.4-axis diagonal p95 is 57% below the original observation. The maximum drops from 96.6 to 39.9 ms. Faster steps still exceed the target frame budgets. All three are wall-time samples under other container workloads, so use the exact geometry and admission counts, the p95 and excursion counts together. The final CPU matrix also shows diagonal 0.4/0.8/2-axis p95 of 6.0/6.7/13.3 ms in Desert Fine, 9.5/49.6/92.2 ms in Desert Extra fine, and 7.3/8.0/18.9 ms in Forest Fine. Native repeated measurements use the final 0.36.0 build and were taken after the large reference sweeps and CPU benchmark completed, with the same 1488×840 render buffer. The Fine forest traversal crossed the midpoint at 100% render resolution and Standard camera framing with 18 ms p95 and 21 ms p99 ([JSON](native-v036-optimized-forest-fine-traversal.json)). Peak admitted chunks were 154, versus 256 allocated. The Extra-fine Standard diagonal observation had 70 ms p95, 192 ms p99, 1.51 s dropped time and peak 520/1,228 chunks ([JSON](native-v036-optimized-forest-extra-fine-standard-traversal.json)). Close-camera return on the same deployment reduced current resident meshes to 290 but had a 102/214 ms rolling frame window and 1.89 s cumulative dropped time ([JSON](native-v036-optimized-forest-extra-fine-close-return.json)). These exploratory observations differ in travel, sample alignment and other workload, and do not establish matched GPU improvements. Expanded Fine is the suggested initial density for playtesting. Extra fine remains optional, with native traversal tails and large-blast response tracked under VS-007/VS-031. Larger 512-unit generation is still conditional on those budgets.

## Expanded reference missions

Each expanded generator completed the same 16 selected seeds (0, 1, 2, 3, 4, 5, 8, 10, 11, 23, 42, 43, 67, 99, 2147483647 and 4294967295) at all three difficulty presets, using rules 1.11. All 192 sorties completed. The reference pilot spends about 28–32 seconds in simulation on the expanded fields compared with 17–22 seconds on the compact fields. The minimum remaining fuel across expanded cases is 7,052 ticks (117.5 seconds). All reference runs retain 100 armor because the pilot engages from standoff range. This verifies feasibility and preserves the current resource rules; human encounter and logistics tuning remains VS-036 and VS-008.

| Expanded generator | Successful | Completion ticks min / p50 / max | Deterministic SHA-256 |
| --- | ---: | ---: | --- |
| [1.24.0](reference-sweeps/1.24.0-48.json) | 48/48 | 1,687 / 1,848 / 1,938 | `479750b6a12bb000eaa6ce942f1f7dc025f4fb1785401fdf4e07df5503243dee` |
| [1.25.0](reference-sweeps/1.25.0-48.json) | 48/48 | 1,687 / 1,852 / 1,938 | `c4e097b2dba249e02196f5ed4f87820167f8c94db2b0dcb10bf3e5f4eaa408bd` |
| [1.26.0](reference-sweeps/1.26.0-48.json) | 48/48 | 1,687 / 1,848 / 1,945 | `440fd2f1b9fcb949db73eb4842857d6476c827f0ca59995262915f2cb6c24640` |
| [1.27.0](reference-sweeps/1.27.0-48.json) | 48/48 | 1,687 / 1,852 / 1,948 | `09b275d08aa63acd5667de3a50869827f480c76580dd60261e1f5b89f2852621` |

## Browser acceptance

The final v0.36.0 production-style Chromium candidate passed independent battlefield/biome/detail deployment, restart and save restoration, plus the seed-42 expanded desert crossing through ordinary controls. The latter took 3.79 seconds to initialize at 1280×720 under concurrent container checks. It admitted 81/256 chunks initially, admitted 144 total and evicted 72 while crossing the midpoint, then restored the saved location after explicitly braking to prevent post-reload inertia. [Traversal JSON](chromium-expanded-traversal.json) and [screenshot](chromium-expanded-away.png). The compact woodland destruction, eviction, reentry and restore scenario and desktop viewport tests passed earlier in the same increment. An early locator was ambiguous with the canvas accessible name and was corrected to the exact combobox role. The initial movement restore assertion was tightened around an explicit hover-brake step. During the performance refinement, Chromium and TypeScript detected the missing height property on the read-only sortie view; the final getter and replay assertion correct and cover that adapter boundary.
