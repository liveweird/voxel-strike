# v0.40 installation operations

The four new Expanded generators (1.40–1.43) use the existing 256×32×256 battlefield and rules 1.13. The airfield and base each have three required defenses, including two new authored defenders. Destroying those defenders unlocks a crew rescue or intelligence pickup at the respective site. Either operation can be completed first. Existing optional threats, supply caches, bridges, roads and four explosive structures remain active. Extraction requires all four objectives.

## Generation, mission and replay

Schema 1.5 provides optional objective labels and destroy prerequisites. Both sites retain the authoritative fixed-tick objective and resource model. Locked pickups cannot accumulate interaction progress; the defense's completion unlocks the pickup on the next tick regardless of array order. The new waypoint chooses the closest available target or pickup. World and map indicators reflect objective availability, and the mission panel labels the four steps separately.

The independently reviewed contract, generation and runtime suites pass, including 116 contracts, 149 simulation tests, 14 operation generation cases, 34 historical registry/patrol/explosive cases, and five full runtime and mid-save replay tests. Independent reviews confirmed exact-ground interaction positions and protected explosive footprints, old generator compatibility, next-tick unlocking, and reference pilot validation of all six required targets while permitting the optional threats to survive. During implementation, runtime construction caught missing palette registration and a pickup altitude mismatch, resolved by applying the registered explosive palette and using exact authoritative ground elevation. The generation search now checks each defender footprint at its actual size, preserves the larger hover footprint, excludes road/runway materials and enforces half-open site bounds.

Rules 1.13 use the same published flight and combat tuning. Standard starts with 150 seconds of fuel, 90 cannon rounds and four rockets; Veteran starts with 130 seconds, 70 cannon rounds and three rockets. Relaxed retains the generous published allocation. The reference pilot may detour to an uncollected supply when its measured resource reserve warrants it. Human calibration remains VS-008.

## CPU operation workload

Node 24.24.0 on Linux arm64 (Apple M5 Max), Babylon NullEngine with real Havok-WASM. The fixture retains seed-8 residency and localized hangar/paired explosive workloads plus an ordinary-command seed-42 Standard reference sortie. A wrapper observes the authoritative `step` boundary and excludes the pilot policy and Babylon rendering. These wall-clock CPU measurements were collected alongside other container workloads and are sensitive to scheduling. The historical comparison uses the published 1.36/1.38 generators and their existing pilot; the operation pilot pursues the new mission structure.

```sh
mkdir -p artifacts
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:residency -- --output /workspace/artifacts/generated-installation-operations.json --fixtures operations-desert-fine-256,operations-desert-extra-fine-256,operations-forest-fine-256,operations-forest-extra-fine-256'
```

| Generator | Threats | Completion ticks | Armor | Fuel remaining (ticks) | Collected caches | Step p50/p95/p99 | Peak projectiles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Desert Fine 1.36 | 5 | 1,988 | 100 | 8,812 | 0 | 0.79/1.45/3.54 ms | 2 |
| Forest Fine 1.38 | 5 | 1,991 | 100 | 8,809 | 0 | 0.95/1.46/2.40 ms | 2 |
| Desert Fine 1.40 | 9 | 2,378 | 95 | 9,322 | 1 | 0.79/1.48/3.35 ms | 8 |
| Desert Extra fine 1.41 | 9 | 2,281 | 95 | 9,419 | 1 | 2.76/5.64/8.67 ms | 7 |
| Forest Fine 1.42 | 9 | 2,406 | 95 | 9,294 | 1 | 0.71/1.37/2.48 ms | 8 |
| Forest Extra fine 1.43 | 9 | 2,828 | 81 | 10,672 | 2 | 2.93/6.15/9.69 ms | 4 |

All six runs complete. The Fine step measurements stay close to the prior baseline with four additional threats and greater live projectile pressure. All four new chain fixtures maintain at most one secondary detonation per eight-tick processing batch and remove the same 373 + 406 Fine or 2,929 + 3,309 Extra fine fuel-tank cells. Extra fine remains a heavier edit and residency workload. The [operation measurements](generated-installation-operations.json) and [matched Fine baseline](previous-explosive-baseline-fine.json) include full geometry, construction phases, destruction batches and reference metrics. No distance-based suspension of authoritative actors was introduced. Native GPU traversal remains a separate performance gate.

## Reference sorties

All four generators succeeded at seeds 0, 5, 8, 11, 42, 43, 67 and 4294967295, with Relaxed, Standard and Veteran difficulty.

| Generator | Successful | Completion ticks min / p50 / max | Minimum armor | Minimum fuel ticks | Cache use (Standard / Veteran) | Deterministic SHA-256 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [1.40.0](reference-sweeps/1.40.0-24.json) | 24/24 | 1,599 / 2,383 / 3,478 | 21 | 5,752 | 5/8, 6/8 | `cc3fa540cf4bf1930434abc26b6ec71a214e3a4e448af4b3f503fcbf14340b90` |
| [1.41.0](reference-sweeps/1.41.0-24.json) | 24/24 | 1,610 / 2,336 / 3,469 | 29 | 5,777 | 5/8, 6/8 | `f34690c1dc7704c53d195f49702fb8835e3ac17fe5c5b3d9874ed8f460fd7c54` |
| [1.42.0](reference-sweeps/1.42.0-24.json) | 24/24 | 1,599 / 2,406 / 3,703 | 21 | 5,758 | 6/8, 6/8 | `03ff19a49c2a086eb3f73a859674ea28db14ec70f12933eaf6e43da4ad09b621` |
| [1.43.0](reference-sweeps/1.43.0-24.json) | 24/24 | 1,610 / 2,430 / 3,679 | 29 | 6,190 | 5/8, 7/8 | `d9093d671e5e03512be9bec6f283d2b718008a6ca0654a3c010696a427183bed` |

## Browser and release gate

Four focused Chromium preview scenarios passed, including independent deployment/reload selection, tactical-map spacing at [1280×720](installation-objectives-1280x720.png) and [1024×600](installation-objectives-1024x600.png), and a complete ordinary-keyboard/mouse seed-42 operation. The browser pilot collected one forward supply, disabled six of nine threats, [unlocked](installation-pickup-unlocked.png) and [secured](installation-pickup-secured.png) the pickups, extracted with 96 armor and 348 seconds of fuel, then restored the [success debrief](installation-operation-complete.png). The initial browser test stopped 2.1 units from a pickup and maintained excessive hover clearance near a cliff. Centering within 0.8 units succeeded. The HUD now explicitly guides centering and the mission panel has more spacing above the map. A separate bounded generation study found that the compact base has no dry non-road, structure-clear 4.25- or 4.5-unit pad in seeds 42 and 4294967295; broader site-adjacent hover pads are tracked as VS-037.

The full v0.40.0 release quality gate passed 1,225 package and tooling tests, formatting, lint, generated contract checks, typecheck, production build and dependency audit. All 96 reference sorties succeeded. Native GPU and human playtest calibration remain open.

The immutable v0.40.0 tag passed the normal quality gate and an exact static package build, but two independent package attempts exceeded the expanded waypoint test’s five-second default during concurrent workloads. v0.40.1 widens that test timeout without changing gameplay, generator or rules identities, and is the release candidate for reproducible packaging.
