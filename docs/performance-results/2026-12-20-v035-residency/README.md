# v0.35 terrain residency CPU fixture

## Scope and method

This diagnostic measures CPU-side terrain mesh generation, Babylon buffer bookkeeping,
and real Havok-WASM static mesh-collider construction. It uses Babylon NullEngine, so it
does **not** measure GPU rasterization, driver upload stalls, or VRAM. Native browser
evidence is recorded separately.

The fixture runs in the project container on the Apple M5 Max target host (18 logical
processors, 128 GiB RAM). Raw reports identify Node 24.24.0 on Linux arm64. Every case
uses seed 8, 32³ voxel chunks, merged collision geometry, a radius-5/strength-0.9 blast,
and the production 1600 × 900, 44-unit orthographic camera calculation. The projected
terrain and upstream sun-caster footprint is 162.06 × 155.66 physical units.

The 128-unit cases use the actual generated Desert or Forest sortie. Larger fixtures
tile that exact 128-unit authoritative terrain two or four times along each axis. Tiling
provides matched geometry density and deterministic presentation/collider scaling, but
it is **not an actual generated 256- or 512-unit game world**: generation cost,
authoritative voxel storage, mission layout, AI, water, roads, and encounters remain
outside this measurement. A localized blast edits only the authoritative base tile.

The historical eager baseline builds render and collision meshes in separate passes.
The final candidate combines paired greedy render/collision meshing with camera/debris
residency. Timings are wall-clock observations without assertions and include host
noise; geometry counts and tracked byte counts are deterministic.

## Reproduction

Run from the repository root. Output stays in a mounted temporary directory:

```sh
mkdir -p /private/tmp/voxel-strike-residency

docker compose run --rm \
  -v /private/tmp/voxel-strike-residency:/output \
  game sh -ec 'cd apps/game && pnpm perf:residency -- \
    --output /output/separate-baseline.json \
    --fixtures fine-128,fine-256,fine-512,extra-fine-128,extra-fine-256 \
    --eager-mode separate'

docker compose run --rm \
  -v /private/tmp/voxel-strike-residency:/output \
  game sh -ec 'cd apps/game && pnpm perf:residency -- \
    --output /output/paired-candidate.json \
    --fixtures desert-fine-128,desert-extra-fine-128,fine-128,fine-256,extra-fine-128,extra-fine-256 \
    --eager-mode paired'
```

Known fixture IDs are `desert-fine-128`, `desert-extra-fine-128`, `fine-128`,
`fine-256`, `fine-512`, `extra-fine-128`, and `extra-fine-256`. Unknown IDs and
invalid modes fail before generation. The default runs every fixture with paired eager
geometry and writes `/output/residency-benchmark.json`.

## Eager scaling baseline

The two matched separate-meshing runs show the cost of retaining every derived chunk:

| Fixture | Resident meshes | Tracked render + collision | Startup run 1 / 2 |
| --- | ---: | ---: | ---: |
| Forest Fine 128 | 64 | 5.30 MB | 356 / 393 ms |
| Forest Fine 256 tiled | 256 | 21.20 MB | 1,149 / 1,234 ms |
| Forest Fine 512 tiled | 1,024 | 84.80 MB | 4,227 / 4,378 ms |
| Forest Extra Fine 128 | 347 | 19.88 MB | 1,161 / 1,413 ms |
| Forest Extra Fine 256 tiled | 1,388 | 79.51 MB | 4,918 / 5,176 ms |

This is near-linear scaling with resident geometry: doubling both horizontal axes
quadruples meshes and tracked bytes. Localized blasts remain four or five dirty chunks;
their rebuild wall times were 14–26 ms and did not scale with total battlefield area.

## Paired residency candidate

The production camera footprint exceeds the current 128-unit battlefield. At the centered benchmark position, all occupied visible geometry remains resident. Desert Fine retained 64 meshes, Desert Extra Fine 298, Forest Fine 64, and Forest Extra Fine 347. Camera positions near the edge can retain fewer chunks. Residency becomes material when the physical world is larger than the view/caster footprint.

| Forest 256 tiled | Paired eager startup / meshes / bytes | Residency startup / meshes / bytes | Startup reduction | Byte reduction |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fine | 983 ms / 256 / 21.20 MB | 479 ms / 110 / 8.62 MB | 51% | 59% |
| Extra Fine | 4,119 ms / 1,388 / 79.51 MB | 1,377 ms / 509 / 27.64 MB | 67% | 65% |

After a full staged traversal and return, Fine retained 128 meshes/9.71 MB and Extra
Fine retained 545 meshes/30.05 MB. Peak admitted chunks were 185 and 889. All resident
dirty chunks were rebuilt; the matched local blast rebuild took 17.4 ms Fine and
19.3 ms Extra Fine.

Smooth out-and-back camera traversal samples the production directional preloader at
three physical movement increments per sync:

| Density | Step | Samples | Median / p95 / max | Over 16.7 ms | Over 33.3 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fine | 0.4 | 641 | 0.02 / 5.29 / 9.97 ms | 0 | 0 |
| Fine | 0.8 | 321 | 0.02 / 6.34 / 10.86 ms | 0 | 0 |
| Fine | 2.0 stress | 129 | 0.05 / 7.09 / 8.39 ms | 0 | 0 |
| Extra Fine | 0.4 | 641 | 3.43 / 7.67 / 18.50 ms | 1 | 0 |
| Extra Fine | 0.8 | 321 | 5.14 / 10.39 / 38.44 ms | 10 | 3 |
| Extra Fine | 2.0 stress | 129 | 5.23 / 49.47 / 63.58 ms | 23 | 13 |

The 4 ms optional-preload budget is checked between chunks, so one Extra Fine mesh and
collider can overrun it. Ordinary 0.4-unit traversal is healthy in this CPU fixture;
0.8 retains occasional tails, and the 2.0 stress case is not frame-safe. Required
admission after camera teleports is deliberately synchronous and remains expensive:
35–128 ms Fine and 225–587 ms Extra Fine. Teleports should remain behind transitions or
loading coverage rather than normal flight.

## Evidence

- [Separate baseline run 1](full-run-1.json)
- [Separate baseline run 2](full-run-2.json)
- [Paired 128 biome/density matrix](candidate-128-biomes-paired.json)
- [Paired 256 residency and traversal](candidate-256-forest-paired-camera.json)

## Deterministic reference validation

The full 16-seed, three-preset workload ran on the current four generators with rules 1.11. All 192 sorties completed. Their deterministic result digests match the published v0.34 evidence exactly.

| Generator | Successful runs | SHA-256 |
| --- | ---: | --- |
| [1.20.0](reference-sweeps/1.20.0-48.json) | 48/48 | `49fadca1d5e4e012ca1e4a684292bfbf30b5cf5257651a6022137a3ac0a90e24` |
| [1.21.0](reference-sweeps/1.21.0-48.json) | 48/48 | `5fe36cbdbdef3bf9e5ab384de282b447d228d7c80f60d47ac693758111942c73` |
| [1.22.0](reference-sweeps/1.22.0-48.json) | 48/48 | `09be7971725b947efa224ec09bd6170ef8a232919ba21b319b1246d155fd74eb` |
| [1.23.0](reference-sweeps/1.23.0-48.json) | 48/48 | `b82c14fa6114c0745aa45ffcfc66e55135c7680dbacafb36819acfd1964f70f8` |

## Paired mesh extraction

The bundled CPU benchmark now exercises separate and paired greedy mesh extraction on the same captured post-blast snapshots. All four seed-42 cases use a radius-5, strength-0.9 boundary blast. The original separate benchmark labels and geometry partitions are retained. The final clean container run completed all 15 diagnostic tasks. Run it with `docker compose run --rm game pnpm --filter @voxel-strike/game perf:cpu`. Timings measure CPU-only mesh extraction, excluding upload, collider installation and GPU rendering.

| Generator | Removed voxels | Separate mean (ms) | Paired mean (ms) | Reduction |
| --- | ---: | ---: | ---: | ---: |
| Desert Fine 1.20 | 744 | 4.1141 | 3.6268 | 11.8% |
| Desert Extra fine 1.21 | 5,928 | 4.5667 | 3.3806 | 26.0% |
| Forest Fine 1.22 | 757 | 4.3430 | 3.5811 | 17.5% |
| Forest Extra fine 1.23 | 6,015 | 4.1538 | 3.2466 | 21.8% |

[Raw bundled CPU results](paired-meshing-benchmark.txt). Exact-array equivalence tests exercise filled and checkerboard chunks, overhangs, holes, mixed materials, physical scale and edited halo boundaries. Earlier unbundled repeated probes independently measured 13–23% lower Extra fine extraction time.

## Production-style browser scenes

The seed-8 matched staging views at 1280 × 720, Relaxed and Standard camera framing compare the new resident geometry at the staging position with the v0.34 eager full-world diagnostic. There are fewer resident meshes at this position because the visible footprint is near the map edge. The current occupied voxel and structure totals remain authoritative. The optimized candidate was built before the release version bump and before the final schema-2 byte fields were added. These screenshots and geometry measurements establish visual and functional evidence in software-rendered Chromium.

| Generator | v0.34 whole-world render triangles | v0.35 resident render triangles | Admitted / allocated chunks |
| --- | ---: | ---: | ---: |
| [Desert Fine](browser-staging/1.20.0-desert.png) | 28,040 | 24,362 | 56 / 64 |
| [Desert Extra fine](browser-staging/1.21.0-desert.png) | 106,742 | 77,806 | 229 / 302 |
| [Forest Fine](browser-staging/1.22.0-forest.png) | 41,848 | 37,068 | 56 / 64 |
| [Forest Extra fine](browser-staging/1.23.0-forest.png) | 156,198 | 115,184 | 267 / 350 |

All three focused forest browser scenarios passed, including repeated biome switches and both voxel densities. The v0.34 [matched baseline images and diagnostics](../../gameplay/forest-results/v034/README.md) provide the comparison. The production-style browser view retains the expected terrain and shadows in the inspected staging scenes.

The final schema-2 browser replay flew through the seed-42 Extra fine forest using ordinary keyboard and pointer controls. It fired a rocket, traveled to the opposite side of the battlefield, returned to the starting area, widened the paused camera, restored the saved terrain, and restarted. The clock-controlled scenario checks correctness and resource identity rather than physical timing. Paused viewport changes update exact resident bytes without changing the last active-flight telemetry sample.

| Stage | Admitted / 369 allocated chunks | Cumulative admissions / evictions | Resident render + collider bytes | Occupied voxels |
| --- | ---: | ---: | ---: | ---: |
| Initial Close camera | 284 | 284 / 0 | 18,759,456 | 6,254,785 |
| After rocket impact | 284 | 284 / 0 | 18,951,984 | 6,251,518 |
| Opposite area | 275 | 369 / 94 | 17,661,960 | 6,250,824 |
| Return | 346 | 531 / 185 | 22,520,160 | 6,250,824 |
| Wide camera while paused | 369 | 554 / 185 | 23,626,152 | 6,250,824 |

[Raw browser traversal and diagnostic stages](residency.json) and [opposite-area screenshot](away.png). Save reload preserved the committed removal count. Restart recreated the original occupied voxel count and reset dirty rebuild and eviction counters. Real-Havok tests at both resolutions additionally confirm that absent terrain still participates in authoritative traces, chunk-boundary blast edits persist when a chunk is later admitted, retained debris regions preserve collider support, and eviction releases mesh, body and shadow resources.

## Native timing gate

A matched v0.34/v0.35 native desktop comparison was attempted after the container measurements. Firefox's desktop window and browser host were unavailable to computer control. No new native GPU frame-time claims are made for v0.35. Existing native baselines are in the [v0.34 forest report](../../gameplay/forest-results/v034/README.md) and [v0.32 destruction report](../2026-12-20-v032-performance/README.md). VS-007 retains the native frame-time and actual destruction-response comparison, plus the 256-unit target-hardware traversal gate before expanding the playable generator.
