# v0.47 destructible Large checkpoint infrastructure acceptance

The new explicit experimental Large identity 1.58 uses rules 1.19, retaining the 1.18 combat and resource configuration. The generator reconstructs the continuous 512-unit Large world, authoring existing optional checkpoint garrisons before new roadside structures, then selecting convoy cargo and the optional airfield response. Historical generator 1.48/1.15 and 1.57/1.18 are retained exactly.

## Bounded module placement and ownership

The new original guard-hut (4×4×3.5 physical units) uses a concrete shell, doorway, glazed windows, and pitched clad roof. Road barriers (4×1×1.5) use concrete and safety markings. Each independent module uses the same authoritative owned voxel and support-collapse machinery as existing military structures. Tests cover dimensions, both voxel densities, all four rotations, openings, root support, bounded cells and localized collapse after support destruction.

At most two optional roadside bundles may be authored alongside complete garrison pairs. One full bundle comprises a guard hut and two barriers. An atomic barrier-only fallback is available. The placement examines 108 candidate arrangements per variant per site, below its 128-per-variant cap. It reserves full module rectangles against existing structure bounds, complete actor squares, installation and objective areas, supplies, explosive envelopes, world boundaries, water, original road network, ground and aerial patrol corridors and the full convoy swept footprint. Module cells must previously contain air. Concrete footings can fill up to one physical unit above solid ground and are owned by the same module. All selected edits are validated before a combined authoritative mutation. The result is capped at six structures and 2,048 new owned cells.

An initial strict shoulder candidate grid produced no scenery on eight actual seeds. The search was broadened with bounded shoulder distances, longitudinal shifts and same-shoulder barrier variants while preserving the original clearance and support invariants. The independently reviewed final planner authored six full bundles across nine complete garrison pairs in nine representative seeds. Three pairs safely omit scenery. The separate barrier-only fallback is exercised by a synthetic regression. High world-bound rejection, duplicate IDs, incomplete pairs, water, installation reservation and deterministic owned footings each have regression coverage. Independent generator/module and application/registry reviews approved the corrected source.

## Historical compatibility and actual destruction

The prior 1.48 and 1.57 seed-42 payloads were independently fingerprinted before and after the extraction of the original Large road-network builder. SHA-256 digests of every occupied coordinate/material and complete generated metadata match for both identities. Persistent tests pin these fingerprints. The actual 1.58 seed-42 generation test compares all prior occupied cells, existing structures, combat definitions, equipment, objectives, water and landmarks against 1.57. The only changes to world occupancy are newly authored owned checkpoint cells. The actual hut owns 238 cells, including footings; its two barriers own 33 and 32 cells. All 303 new cells were previously air.

A normal rocket command approached and damaged the actual seed-42 guard hut, verified the selected owned voxel and additional owned cells were removed, confirmed derived render and collision meshes changed, and restored exact meshes, snapshot, response state and subsequent command replay. This runtime scenario passed in approximately 22 seconds. The installation-module support regression separately verifies complete local collapse when its root support is removed.

## Representative sorties

All 24 reference runs succeeded across the eight usual seeds and three difficulty settings. These reference seeds contain eight complete garrison pairs, five full infrastructure bundles, three safe omissions and no barrier-only fallback. Seed 67 contains no checkpoint garrison. The additional seed 4 contains one full bundle. The reference pilot completed all required objectives with the same tick, minimum armor (62) and fuel (9,021 ticks) measurements as the 1.57 reference sweep. No authored checkpoint cells were hit in the reference run. Their localized damage is covered by the separate ordinary rocket scenario.

| Seed | Complete garrison pairs | Added structures | Added owned voxels |
| --- | ---: | ---: | ---: |
| 0 | 1 | 3 | 312 |
| 5 | 1 | 0 | 0 |
| 8 | 2 | 6 | 593 |
| 11 | 1 | 3 | 283 |
| 42 | 1 | 3 | 303 |
| 43 | 1 | 0 | 0 |
| 67 | 0 | 0 | 0 |
| 4294967295 | 1 | 0 | 0 |

See the [complete 24-case report](reference-sweeps/1.58.0-24.json). Large remains an experimental battlefield until native GPU and human playtest measurements are available.

## Matched actual CPU workload

Node 24.24.0, Linux arm64 inside the project container, Babylon NullEngine with Havok WASM, paired geometry. Both 512-unit Fine fixtures use actual seed-8 terrain and the same camera and blast workload. The seed-8 scenery adds six structures and 593 owned voxels. Authoritative allocated voxel storage remains 33,554,432 bytes, with a 4,096-byte increase in the surface cache. Both fixtures begin and return with 100 resident meshes. Seed-42 Standard reference combat uses fourteen actors and peaks at four projectiles in both versions.

```sh
docker compose run --rm game sh -ec 'cd apps/game && pnpm perf:residency -- --output /workspace/artifacts/checkpoint-infrastructure-cpu.json --fixtures large-operations-desert-fine-512,checkpoint-infrastructure-desert-fine-512'
```

| Generator | Generation and adapter | Eager startup | Seed-8 structures | Reference step p95 / p99 |
| --- | ---: | ---: | ---: | ---: |
| 1.57 | 11,483 ms | 3,270 ms | 208 | 2.33 / 4.87 ms |
| 1.58 | 10,176 ms | 2,840 ms | 214 | 1.86 / 4.26 ms |

Timing differences are individual observations under concurrent container work. The comparable authoritative allocation and residency measurements establish the bounded geometry impact; the timing variation supplies no evidence that extra scenery improves speed.

The separate ordinary seed-42 guard-hut rocket workload used 460 approach steps and 35 damage-window steps. The damaging tick took 6.95 ms, removed 28 of the hut's 238 owned cells plus surrounding terrain (757 total voxels, two dirty chunks), and produced no detached fragments in that shot. Derived paired mesh and Havok collision rebuilding took 6.04 ms, including 2.99 ms for collider rebuild. Both before and after the edit, 132 meshes remained resident. The focused module root-removal tests cover detached structural collapse. See the [complete CPU report](checkpoint-infrastructure-cpu.json).

## Ordinary browser acceptance

The integrated Chromium candidate verified Large generator 1.58/rules 1.19 selection and save/reload. The normal-control scenery scenario flew toward the actual seed-42 checkpoint, aimed a single rocket using the visible orthographic HUD landmarks, verified the rocket stock decreased and the committed terrain damage survived reloading. The combined two scenarios passed in 6.5 minutes. The closer framing retry passed in 1.2 minutes. [Intact guard hut and barriers](large-checkpoint-hut-intact.png) and [ordinary rocket impact on the hut](large-checkpoint-hut-damaged.png).

## Hosted generated-traversal quality gate

The v0.42 hosted Chromium job completed 43 of 44 tests, while the full generated traversal remained in the Running state at its 450-second limit on both attempts. Static/unit and Firefox jobs succeeded. The failure occurred in the whole 256-unit software-rendered traversal, with no reported simulation assertion failure before the timeout. The quality workflow now runs both complete generated traversal workloads in separate matrix jobs (256 and 512), uses a consistent 960×540 hosted software-rendered viewport, records periodic progress and applies separate bounded completion budgets. Every original phase, destruction, debris-region collider, exported report and cleanup assertion is retained. The normal Chromium smoke jobs exclude only the two tagged traversal cases; the dedicated jobs run each explicitly. Native performance measurements continue to use their separate recorded desktop workload.

The local container run reproduced the hosted configuration (`CI=true`, Chromium software rendering, 960 × 540 and exact tagged cases). Both complete traversals passed in 16.4 minutes combined, including 1,362 frames for 256 units and 2,685 frames for 512 units with all original end-state assertions. The loaded-runner terrain tests were also split into independent per-seed cases with bounded per-case allowances; all 21 focused generation tests passed with coverage retained. Hosted confirmation remains pending.
