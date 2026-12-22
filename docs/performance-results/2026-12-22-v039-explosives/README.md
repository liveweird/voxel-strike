# v0.39 explosive infrastructure

Expanded generator versions 1.36–1.39 add four owned voxel structures in two pairs: fuel tanks at the airfield and ammunition stores at the base. Rules 1.12 enable authoritative explosive damage. A fuel tank ignites after losing 20% of its original cells and has a 60-tick fuse; a store ignites after losing 25% with a 30-tick fuse. Detonation removes the remaining source cells, applies terrain-aware collateral damage, and may ignite its partner. Stable ordering and an eight-tick global minimum interval keep the detonation workload bounded. Earlier generator and rules identities are preserved.

## Validation

The contract and simulation tests exercise threshold boundaries, damaged cover, deterministic fuse ordering, one-time detonation, actor damage and invalid inputs. Generation tests cover four props with unique ownership, dry support, clearance from installation routes and actors, bounded cell counts, and deterministic placement across the selected seeds and densities. Ordinary combat commands ignite a fuel tank and reconstruct a saved burning chain exactly through the versioned replay pipeline. Independent reviews corrected the terrain ownership index to track explicit explosive IDs only, eliminated a redundant cell-array copy, and checked compatibility, lifecycle and placement invariants.

Four production-style Chromium scenarios passed: independent deployment selection, tactical map layout at 1280×720 and 1024×600, and an ordinary-control fuel tank ignition, pause/fuse freeze, secondary explosion and save/reload. Persistent fire is derived from the authoritative burning state and remains bounded; the explosion and audio adapters use pooled effects. [Burning](fuel-tank-burning.png) and [secondary blast](fuel-tank-secondary-blast.png) screenshots show the effects and tactical indicators at 1280×720. The map width and short-height layout were adjusted to keep it clear of the mission panel. These software-rendered browser tests validate behavior and presentation. Native audio listening and controlled native GPU flight measurements remain open.

## CPU destruction and residency

The [complete report](generated-explosive-installations.json) uses Node 24.24.0 on Linux arm64 (Apple M5 Max), Babylon NullEngine and real Havok-WASM. It includes the seed-8 residency and hangar-blast workloads from v0.38, plus an ordinary-command seed-42 fuel tank chain in a warmed installation camera footprint. After ignition, eight authoritative ticks are processed before synchronous dirty-chunk rebuild. The timings are wall-clock CPU measurements under concurrent container workloads.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:residency -- --output /workspace/artifacts/generated-explosive-installations.json --fixtures explosive-desert-fine-256,explosive-desert-extra-fine-256,explosive-forest-fine-256,explosive-forest-extra-fine-256'
```

| Generator | Generation | Chain resident render + collision geometry, before / after | First detonation / rebuild | Second detonation / rebuild |
| --- | ---: | ---: | ---: | ---: |
| Desert Fine 1.36 | 2.58 s | 5.52 / 5.64 MB | 8.9 / 7.2 ms | 7.5 / 5.8 ms |
| Desert Extra fine 1.37 | 12.79 s | 14.51 / 15.03 MB | 41.8 / 21.8 ms | 25.5 / 11.7 ms |
| Forest Fine 1.38 | 1.76 s | 7.77 / 7.89 MB | 9.1 / 7.0 ms | 8.2 / 6.1 ms |
| Forest Extra fine 1.39 | 14.93 s | 21.54 / 22.06 MB | 18.3 / 7.4 ms | 17.5 / 8.1 ms |

All four fixtures ignite within 62 ticks and detonate in batches 119–126 and 151–158, with at most one detonation in any eight-tick batch. Fine removes 373 and 406 cells, dirtying three and two chunks. Extra fine removes 2,929 and 3,309 cells, dirtying five chunks in each batch. Fine remains the recommended Expanded density: the Extra fine workload has longer startup and higher transient CPU costs. These measurements do not measure native GPU rasterization, VRAM or audio latency.

## Reference sorties and release gate

All four generators are exercised at seeds 0, 5, 8, 11, 42, 43, 67 and 4294967295, with Relaxed, Standard and Veteran difficulty and rules 1.12. The reference pilot uses normal deterministic commands. Its bundle was built before the release version synchronization, so its game version label is 0.37.0; the generator and rules IDs in the report are the new candidate identities.

| Generator | Successful | Completion ticks min / p50 / max | Minimum fuel ticks | Deterministic SHA-256 |
| --- | ---: | ---: | ---: | --- |
| [1.36.0](reference-sweeps/1.36.0-24.json) | 24/24 | 1,875 / 1,939 / 2,438 | 6,562 | `ac1399c4847726da4dbc4e876b07ccdb1e2e154d981219a1da50064149807e37` |
| [1.37.0](reference-sweeps/1.37.0-24.json) | 24/24 | 1,888 / 1,936 / 2,438 | 6,562 | `1deb29f8192124886ce819b4b5ad613b48c0d5e0dd7fead52ac7c701eb877871` |
| [1.38.0](reference-sweeps/1.38.0-24.json) | 24/24 | 1,897 / 1,939 / 2,438 | 6,562 | `3bc738173993ce0c6ef8869c7ba38bb4a2bdfb60e1d0f01d02e923ce89fc3e78` |
| [1.39.0](reference-sweeps/1.39.0-24.json) | 24/24 | 1,893 / 1,936 / 2,438 | 6,562 | `1e1900ed40b72630fc54b50644c0cfa4b20f2366f25db502831aa5bbea1d26df` |

All 96 reference sorties succeeded. The full v0.39.0 release quality gate passed 1,184 package and tooling tests, formatting, lint, generated contract validation, type checking, production build and dependency audit. Historical generator and replay suites pass. Human balance and native hardware validation remain tracked in VS-008 and VS-007.
