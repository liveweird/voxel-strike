# v0.38 military installations

The four new expanded generators (1.32–1.35) retain the 256×32×256 physical world, both voxel densities, water domains and rules 1.11. Each sortie places an airfield and a ground base on dry reserved terrain with independently supported modules. Existing required fixed-position targets occupy the sites; supplies, rescue/retrieval, extraction, equipment and resources retain their established roles and definitions. The tactical map identifies each site and ordinary command replay reconstructs its destroyed voxel geometry.

## Generation, destruction and visual validation

The generation suite covers 20 selected Fine seeds, including unsigned-32-bit boundaries and dispersed values, Extra fine woodland, deterministic repeated site placement and historical patrol support at seed 42. Every tested site has dry disjoint bounds, solid owned modules, open level target footprints, asphalt connector continuity and no consecutive connector centerline step greater than one physical unit. Both densities and four module rotations pass unique cell ownership, bounds and foundation-connectivity checks. Complete watchtower foundation severance removes unsupported components through the existing support solver in both densities. A normal-command rocket damages an actual hangar; restoration reconstructs its exact removed cells, site metadata and combat snapshot.

Independent review found a disconnected Extra fine watchtower glazing detail, too-strict airfield placement for seed 5 and a steep connector junction caused by preserving an ungraded shoulder. These were resolved with rooted glazing, a finer bounded search with compact template/fallback pair selection, and connector interpolation to the preserved centerline or patrol support. The final targeted tests pass the specific failed seeds and the broader corpus. A separate application review resolved the browser scenario's selection of an actual installation target.

All three production-style Chromium scenarios passed in 2.5 minutes against pinned NGINX, including CSP, independent deployment selection and restoration, and the installation approach with ordinary keyboard input, save and reload. The screenshot shows the two hangars with ribbed roofs, perimeter panels, the watchtower and part of the marked runway. The tactical map labels AIRFIELD and BASE are visible. [Browser screenshot](chromium-installation-approach.png). The software-rendered virtual-clock performance panel is test diagnostic output, not a native performance measurement.

Native Firefox 162 initialized the expanded seed-42 sortie, with an exploratory 19/52 ms frame p95/p99 and 11 ms game/render CPU p95 while other container workloads ran. Desktop screenshot capture was unavailable after startup, so a controlled native site flyover and GPU comparison remain open. The isolated private test window was closed.

## CPU residency and localized blast

Container measurements on Node 24.24.0, Linux arm64, Apple M5 Max, using the existing Babylon NullEngine and real Havok-WASM fixture. The test records the same seed-8 generated world, generic residency traversal, and a separate installation-specific approach from a cold camera footprint followed by a selected hangar roof blast (radius 3.5, strength 0.9). Results are sensitive to concurrent workloads. The approach sync is a deliberate camera relocation and is not a continuous flight frame.

```sh
mkdir -p artifacts
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:residency -- --output /workspace/artifacts/generated-installations.json --fixtures base-desert-fine-256,base-desert-extra-fine-256,base-forest-fine-256,base-forest-extra-fine-256'
```

| Generator | Generation and terrain adapter | Voxel store | Initial resident geometry | 0.4-axis diagonal p95 | Cold site approach / site sync | Hangar edit / rebuild |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Desert Fine 1.32 | 2.94 s | 8.39 MB | 5.70 MB | 6.8 ms | 176 / 22 ms | 4.9 / 2.8 ms |
| Desert Extra fine 1.33 | 14.74 s | 37.88 MB | 17.10 MB | 8.6 ms | 991 / 101 ms | 31.3 / 3.1 ms |
| Forest Fine 1.34 | 2.74 s | 8.39 MB | 6.65 MB | 6.4 ms | 170 / 24 ms | 3.6 / 3.2 ms |
| Forest Extra fine 1.35 | 16.65 s | 40.70 MB | 19.36 MB | 10.5 ms | 1,083 / 111 ms | 31.1 / 2.4 ms |

The Fine roof blast removes 11 cells from a 1,128-cell hangar. The Extra fine fixture removes 50 from a 6,896-cell hangar. More severe foundation severance is covered by the structural support regression. The existing generic traversal is measured before the site-specific workload. Compared with [v0.37 water](../2026-12-21-v037-water/generated-water.json), initial Fine derived geometry is similar, Extra fine voxel storage adds 0.85 MB/0.46 MB in desert/forest, and observed typical diagonal CPU times retain similar scale. The high cost of cold camera relocation and Extra fine site sync reinforces retaining opt-in Expanded and recommending Fine. [Full CPU fixture](generated-installations.json).

## Reference sorties and release gate

All four generators completed seeds 0, 5, 8, 11, 42, 43, 67 and 4294967295 at Relaxed, Standard and Veteran with the pinned 1.11 rules.

| Generator | Successful | Completion ticks min / p50 / max | Minimum fuel ticks | Deterministic SHA-256 |
| --- | ---: | ---: | ---: | --- |
| [1.32.0](reference-sweeps/1.32.0-24.json) | 24/24 | 1,875 / 1,939 / 2,438 | 6,562 | `ac1399c4847726da4dbc4e876b07ccdb1e2e154d981219a1da50064149807e37` |
| [1.33.0](reference-sweeps/1.33.0-24.json) | 24/24 | 1,888 / 1,936 / 2,438 | 6,562 | `366746f754ea278ce8fdc746287194f7cf6b477f2d611bef0829aecb13c23652` |
| [1.34.0](reference-sweeps/1.34.0-24.json) | 24/24 | 1,897 / 1,939 / 2,438 | 6,562 | `3bc738173993ce0c6ef8869c7ba38bb4a2bdfb60e1d0f01d02e923ce89fc3e78` |
| [1.35.0](reference-sweeps/1.35.0-24.json) | 24/24 | 1,893 / 1,936 / 2,438 | 6,562 | `e08d1a45945c75fbabb44ed96f29e2c1de95b33de1b9cce8f1d461baf9a0b3ec` |

The full v0.38.0 release quality gate passed all 1,149 package and tooling tests, formatting, lint, generated contract verification, type checking, production build and dependency audit. Historical generator and replay suites pass. Existing game rules and current reference-pilot resource feasibility remain intact. Human difficulty calibration and expanded active logistics are tracked in VS-008 and VS-036.
