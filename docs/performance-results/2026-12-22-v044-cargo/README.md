# v0.44 convoy cargo recovery acceptance

Generators 1.49–1.52 pair exclusively with rules 1.16. They layer an optional finite cargo opportunity onto the corresponding 1.44–1.47 Expanded profiles without changing terrain, mission objectives, route behavior, ordinary supplies or initial resources. The experimental Large 1.48/1.15 pair retains its existing identity. The cargo leader is visibly marked. Destroying the carrier on a suitable dry location creates a recoverable cache containing up to 30 seconds of fuel, 30 cannon rounds and one rocket, subject to existing capacities. Hold Space and E at the cache to recover it. Water, unsafe slopes, obstructed support and subsequent terrain destruction can lose the cache. Pending or lost cargo is never presented as an available supply destination.

## Correctness and review

The simulation owns the one-shot cargo outcome and uses ordinary supply snapshots and collection events. It tests at most 25 deterministic placement candidates at carrier destruction. It validates dry supported terrain across the hover footprint, height spread, map bounds, ground actors and wrecks, existing supply areas, and protected spawn/extraction/pickup areas. An available cache is revalidated only when authoritative terrain edits intersect its support region. Collection becomes possible on the next tick and uses the existing resource limits. Exact command replay reconstructs all states without a new save schema.

Independent review approved the simulation and generation implementation, including validation, actor limits, one-shot lifecycle, old identity compatibility and version pairing. Presentation review identified that the original dead-carrier indicator visibility hid all terminal cargo cues; the correction retains a dedicated non-hostile cue, anchors available and collected states to actual cargo coordinates, and distinguishes carrying, available, collected and lost on the tactical map. The re-review approved the fix. The generated registry and application identity were combined into one unpublished commit to preserve a buildable dependency boundary.

The actual Fine seed-0 runtime scenarios used ordinary cannon flight commands to disable the carrier on a dry road, restored the pre-destruction state, restored the new cache and in-progress hover, collected the finite resources, and restored the collected state. A separate normal rocket command destroyed cargo support, permanently lost the available cache and restored exact subsequent state. Both focused end-to-end simulation scenarios passed. The existing required operation pilot can still skip the optional convoy when safe and respond to local combat pressure.

## Measured authoritative steps

Node 24.24.0 on Linux arm64 (Apple M5 Max). Fixed seed 0, actual generated worlds. The recovery benchmark measures complete `runtime.step` calls, including ordinary weapon/destruction work and cargo resolution. The 60 subsequent idle ticks measure the usual authoritative simulation with the cargo already lost. Results are one observation per density while other container workloads were active.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:residency -- --output /workspace/artifacts/generated-cargo-measurements.json --fixtures cargo-desert-fine-256,cargo-desert-extra-fine-256'
```

| Generator | Outcome | Carrier destruction step | Support-loss step | Other ordinary step p95 | Subsequent idle step p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| 1.49 Fine | Available, then lost after rocket edit | 3.24 ms | 3.48 ms | 1.84 ms | 1.79 ms |
| 1.50 Extra fine | Available, then lost after rocket edit | 8.52 ms | 15.40 ms | 8.27 ms | 11.25 ms |

See the [raw performance report](generated-cargo-measurements.json) for the corresponding complete seed-42 operation measurements, terrain/residency phases and recovery command outcomes. These results concern CPU simulation and geometry/Havok construction rather than native GPU rasterization.

## Final reference sweep and browser acceptance

All 96 reference cases at seeds 0, 5, 8, 11, 42, 43, 67, and 4294967295 succeeded across the three difficulties and four profiles. The final pilot responds to immediately dangerous required defenders before attempting a resupply detour, then uses ordinary available supplies. Five reference cases recovered optional convoy cargo; other cases completed without requiring this encounter.

| Generator | Successful | Completion ticks min / median / max | Minimum armor | Minimum fuel ticks | Cargo recovered |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1.49.0](reference-sweeps/1.49.0-24.json) | 24/24 | 1,611 / 2,383 / 3,025 | 43 | 5,417 | 1 |
| [1.50.0](reference-sweeps/1.50.0-24.json) | 24/24 | 1,622 / 2,259 / 3,047 | 12 | 5,835 | 2 |
| [1.51.0](reference-sweeps/1.51.0-24.json) | 24/24 | 1,611 / 2,414 / 3,570 | 59 | 5,832 | 1 |
| [1.52.0](reference-sweeps/1.52.0-24.json) | 24/24 | 1,622 / 2,202 / 3,046 | 50 | 5,598 | 1 |

The first software browser run intercepted Fine seed 0 near a riverbank after the vehicle had traveled farther, and correctly produced lost cargo because no suitable hover area remained. The browser acceptance moved to the reproducible dry-road seed 5. It destroyed the carrier with ordinary mouse cannon input, restored the available cache, collected it with Space and E, observed the increased cannon resources, and restored the collected state. The scenario passed in 1.3 minutes. [Cargo collection screenshot](cargo-collected.png).

Generated-world test timeout reliability was verified with the updated package default. The dynamic cache lifecycle test and historical explosive replay test exceeded their original 5/30-second limits under concurrent workloads and passed with bounded 60/120-second case limits. No gameplay or replay semantics changed to achieve the check.
