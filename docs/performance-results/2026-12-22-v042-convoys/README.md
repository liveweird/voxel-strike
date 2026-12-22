# v0.42 road convoy acceptance

The four Expanded generator identities 1.44.0–1.47.0 use rules 1.14.0. They preserve the published operation objectives, resources, installations and terrain while adding an optional convoy of two or three existing UAZ-469, BTR-80 or BMP-2 vehicle models. Roads are captured before operation objectives replace the historical pickup landmark. Candidates are bounded open runs of 48–160 world units from the actual connected network. Intact supported river crossings take priority. Terrain, structures, protected interaction pads, supplies, actors, water and steep columns constrain selection. An operation remains playable if a seed has no feasible convoy route.

## Authoritative support and review

The simulation caches the continuous swept footprint of the polyline, validates underlying adjacent columns independently of smoothed elevation, and only examines local segments as a vehicle advances. The queue retains spacing behind surviving vehicles, parked leaders and wrecks. A missing bridge or crater blocks advance. If support is removed underneath an actor, the fixed-tick combat rules apply deterministic consequences. Replay reconstructs route progress and support damage from the seed and normal command sequence without a new save schema.

Independent simulation review initially identified a missed diagonal column (`230:178` on Fine seed 0), smoothed height accepting a two-unit cliff, and excessive full-route scans. New regressions cover the continuous diagonal, transient corner gap, actual neighboring cliff limit, bounded route length and local sweeps. The re-review approved the fixes. Independent generation review identified missing interaction-pad reservations. The new clearance assertion reproduced a convoy passing just 0.707 units from extraction on seed 4294967295. Protected spawn, extraction and objective footprints now participate in route validation. No historical generator behavior changes.

The runtime acceptance tests drive ordinary commands, verify exact intact traversal to the endpoint, damage the actual seed-0 river crossing with a rocket, observe revealed water and convoy obstruction or destruction, and restore the exact continuation. Four representative reference pilots complete the required installation chains, including cases with optional convoy members still alive. The initial wider sweep identified sustained convoy pressure at seed 8 on Standard/Veteran. The reference pilot now responds to visible optional threats when armor drops. Extra-fine Veteran cases exposed unsafe resupply attempts in range of required defenders; the revised policy prioritizes an immediate visible armed required threat when ammunition permits, then resumes ordinary resupply and optional encounter behavior. Published combat tuning is unchanged.

## CPU measurements

Node 24.24.0 on Linux arm64 (Apple M5 Max), Babylon NullEngine with real Havok-WASM. The seed-42 Standard reference operation observes the authoritative `step` boundary and excludes policy/rendering. Seed-8 geometry and localized destruction workloads exercise the complete actual generated terrain. Observations were collected during concurrent container work, so timing tails are sensitive to scheduling.

| Generator | Threats | Step p50/p95/p99 | Vehicle count | Traveled per vehicle |
| --- | ---: | ---: | ---: | ---: |
| Desert Fine 1.44 | 12 | 1.17/2.12/3.41 ms | 3 | 100 m |
| Desert Extra fine 1.45 | 12 | 3.18/7.16/13.15 ms | 3 | 100 m |
| Forest Fine 1.46 | 12 | 0.94/1.69/3.38 ms | 3 | 100 m |
| Forest Extra fine 1.47 | 12 | 3.39/7.42/12.00 ms | 3 | 100 m |

The [raw CPU report](generated-convoys.json) includes the four authoritative terrain workloads, route distances, localized damage, full operation outcomes and phase timing. The reference policy measured here predates the final wider-sweep tactical refinement; the authoritative simulation and generator are identical. In Fine, the previous operation-only p95 was 1.48/1.37 ms on desert/forest, with nine threats. Extra fine still has larger authoritative timing tails.

Three final versioned Chromium scenarios passed in 6.4 minutes, including independent battlefield selection and save restore, the [moving convoy engagement](road-convoy-engagement.png) through ordinary keyboard/mouse controls and destroyed-vehicle restoration, and the complete two-site installation operation and extraction with the default manual collider policy.

Quality reliability: under simultaneous representative seed sweeps, a historical structure-detail generation test exceeded Vitest's inherited five-second allowance by 81 ms. The generation and game package test commands now use a bounded 30-second default for actual world construction and runtime behavior; existing explicit longer case limits remain. The historically CPU-heavy explosive save/replay test allows up to 120 seconds after a separate concurrent check exceeded its 30-second limit. Contract and simulation unit-test defaults remain unchanged. Performance is measured by dedicated workloads rather than these scheduling-sensitive wall-clock test deadlines.

## Final reference sweep

All 96 cases succeeded at seeds 0, 5, 8, 11, 42, 43, 67, and 4294967295 across Relaxed, Standard and Veteran. Every case extracted with at least one optional threat still active. The focused runtime cases additionally verify that specific convoy members survive where the pilot can safely avoid them, while the two seed-8 Extra fine Veteran regressions exercise response to sustained pressure. Historical operation tests pass unchanged.

| Generator | Successful | Completion ticks min / median / max | Minimum armor | Minimum fuel ticks |
| --- | ---: | ---: | ---: | ---: |
| [1.44.0](reference-sweeps/1.44.0-24.json) | 24/24 | 1,611 / 2,383 / 3,046 | 43 | 5,417 |
| [1.45.0](reference-sweeps/1.45.0-24.json) | 24/24 | 1,622 / 2,259 / 3,055 | 43 | 5,835 |
| [1.46.0](reference-sweeps/1.46.0-24.json) | 24/24 | 1,611 / 2,414 / 3,570 | 59 | 5,832 |
| [1.47.0](reference-sweeps/1.47.0-24.json) | 24/24 | 1,622 / 2,202 / 3,046 | 50 | 5,598 |
