# Difficulty and sortie balance

Each new deployment chooses Relaxed, Standard or Veteran. All three use the same helicopter controls, weapons and mission interactions. Relaxed gives enemy aiming and recovery more time and reduces damage. Veteran shortens those periods and increases damage. The active preset appears in the mission header and remains fixed through replay and restart.

## Compact balance (rules 1.11)

Compact sorties use the existing Fine and Extra fine biome generators with difficulty-specific resource budgets. Both Standard and Veteran shorten their previous hostile weapon aiming intervals by 15% and recovery intervals by 20% (rounded up to a whole tick). Relaxed retains the established fuel, ammunition, supplies and enemy timing. Flight, player weapon effectiveness and damage per enemy hit follow the published rules 1.10 configuration.

Each preset starts with 100 armor. Fuel is expressed in seconds of simulation time.

| Preset | Starting fuel / capacity | Starting cannon / capacity | Starting rockets / capacity |
| --- | ---: | ---: | ---: |
| Relaxed | 360 / 480 | 500 / 700 | 16 / 24 |
| Standard | 180 / 240 | 120 / 180 | 6 / 10 |
| Veteran | 150 / 180 | 90 / 140 | 4 / 8 |

The two one-use caches remain in their generated locations. Standard's forward cache contains 20 armor, 30 seconds of fuel, 50 cannon rounds and two rockets; the deep cache contains 30 armor, 45 seconds, 70 rounds and three rockets. Veteran's caches contain 15/25 armor, 20/30 seconds, 40/60 rounds and one/two rockets. Over-capacity resources are clipped on collection, so timing a resupply matters. Use a rocket on a heavy target or a destructible obstacle and the cannon on softer targets; bypass optional threats when the remaining resources are needed for objectives. New Compact deployments use 1.11. Restart and saved or shared links preserve their selected rules.

## Expanded installation operations (rules 1.13)

New Expanded deployments use the same weapon and flight tuning with two installation-specific defense and recovery chains. Standard and Veteran begin with tighter resources; existing supplies and capacities from rules 1.11 remain available. Relaxed retains its established budget. The two sites can be completed in either order. Each pickup requires that site's three defenses to be defeated. Use the low hover over the center of the marked recovery point, then hold Space + E. The pilot can leave optional patrols or aircraft active and still extract.

| Preset | Starting fuel / capacity | Starting cannon / capacity | Starting rockets / capacity |
| --- | ---: | ---: | ---: |
| Relaxed | 360 / 480 | 500 / 700 | 16 / 24 |
| Standard | 150 / 240 | 90 / 180 | 4 / 10 |
| Veteran | 130 / 180 | 70 / 140 | 3 / 8 |

See the [operation reference pilot, supply use and measured workload](../performance-results/2026-12-22-v040-operations/README.md). Previous rules and generator identities remain playable through saved or shared links.

## Earlier balance evidence

Generator `1.1.0` chooses one of three desert arrangements and one of three required turret pairs. A third defense remains an optional hazard. The pilot then completes a rescue or retrieval and extracts. The initial ammunition and fuel budgets support a generous first balance pass, with two resupply locations available on each layout.

## Automated balance evidence

The fixed-tick reference pilot completes all nine layout and target-pair branches without changing terrain, resources or mission state outside ordinary flight, weapon and interaction commands. This pilot uses precise movement and aiming, so its completion time establishes a lower-bound reference for a familiar route rather than a human session-duration target.

| Seed | Layout    | Difficulty | Completion tick | Armor | Fuel ticks | Cannon | Rockets |
| ---: | --------- | ---------- | --------------: | ----: | ---------: | -----: | ------: |
|    8 | Crosswind | Relaxed    |             987 |   100 |     20,613 |    487 |      13 |
|    0 | Crosswind | Standard   |             911 |   100 |     20,689 |    487 |      13 |
|    7 | Crosswind | Veteran    |             959 |   100 |     20,641 |    487 |      13 |
|   12 | Crescent  | Veteran    |           1,022 |   100 |     20,578 |    480 |      12 |
|    4 | Crescent  | Relaxed    |           1,180 |   100 |     20,420 |    480 |      12 |
|    3 | Crescent  | Standard   |           1,047 |   100 |     20,553 |    487 |      13 |
|    5 | Diagonal  | Standard   |           1,080 |   100 |     20,520 |    487 |      13 |
|    1 | Diagonal  | Veteran    |             826 |   100 |     20,774 |    487 |      13 |
|    2 | Diagonal  | Relaxed    |             789 |   100 |     20,811 |    487 |      13 |

The reference pilot defeats all live threats and avoids every hit. No supply pickup is needed in these routes. A separate controlled exposure scenario enters the same hostile perimeter without firing, then verifies that armor failure occurs progressively sooner on Standard and Veteran than on Relaxed. This establishes that the presets affect actual combat outcomes even though precise automated flight avoids that pressure in the completion scenarios.

Desktop playtesting remains necessary to calibrate resource pressure, encounter readability and typical session duration. Versioned replay fixtures retain the current configuration when future tuning is introduced.

## Generator 1.2 patrol balance

The new default generator and rules 1.2 add the optional scout while retaining the same presets, weapon/resource budgets and required mission targets. The reference pilot uses normal commands and engages every live threat, including the scout. All nine layout/target-pair branches and the uint32 boundary seeds complete successfully. These are deterministic reference routes; desktop human-session calibration remains pending.

|          Seed | Layout    | Difficulty | Completion tick | Armor | Fuel ticks | Cannon | Rockets |
| ------------: | --------- | ---------- | --------------: | ----: | ---------: | -----: | ------: |
|             8 | Crosswind | Relaxed    |           1,001 |   100 |     20,599 |    484 |      13 |
|             0 | Crosswind | Standard   |             988 |   100 |     20,612 |    484 |      13 |
|             7 | Crosswind | Veteran    |             970 |   100 |     20,630 |    484 |      13 |
|            12 | Crescent  | Veteran    |           1,103 |   100 |     20,497 |    484 |      13 |
|             4 | Crescent  | Relaxed    |           1,168 |   100 |     20,432 |    484 |      13 |
|             3 | Crescent  | Standard   |           1,061 |   100 |     20,539 |    484 |      13 |
|             5 | Diagonal  | Standard   |           1,068 |   100 |     20,532 |    484 |      13 |
|             1 | Diagonal  | Veteran    |             921 |   100 |     20,679 |    484 |      13 |
|             2 | Diagonal  | Relaxed    |             773 |   100 |     20,827 |    484 |      13 |
| 4,294,967,295 | Boundary  | Standard   |             820 |   100 |     20,780 |    484 |      13 |

Every reference route destroys the scout and retains full armor without a supply pickup. The [v1.2 replay fixtures](../../apps/game/src/game/fixtures/README-v120.md) preserve moving and destroyed scout states, edited terrain, exact save identity and deterministic continuation. The production Chromium scenario targets a moving scout using the visible indicator and ordinary cannon input, then verifies its wreck state on reload.

## Broad deterministic seed sweep

The optional `sweep:sorties` diagnostic exercises a selected supported generator through the existing reference pilot. It uses 119 distinct seeds: 0–99, the signed/unsigned transition at 2,147,483,647 and 2,147,483,648, the maximum uint32 value, and 16 deterministic dispersed uint32 values. Each seed is run on Relaxed, Standard and Veteran. Final snapshots must satisfy their public contract, the pilot must reach success, and every objective and threat must be resolved by its ordinary commands. The diagnostic records each result and a reproducible failing-case command if any case fails.

Two independent pinned Node 24.24.0 container runs used game version 0.11.0, generator/rules 1.2.0 and save format 2.0.0. Both completed all 357 cases without a failure, in 44.4 and 49.1 seconds. The authoritative gameplay source matches v0.11.0 commit `f1de73b91d35a7b8265eeed731e2621bc51697b1`. A third run after integrating explicit seed and runtime-identity validation completed all 357 cases in 42.3 seconds. All three produce the same SHA-256 digest of result values excluding machine-dependent elapsed times, `a5a3078e7e51f7d99efbb7159ac4a7fcc5627216e185cc9d991560c240a5a4ca`.

| Preset   | Successful cases | Completion tick range | Armor | Fuel ticks remaining | Cannon remaining | Rockets remaining |
| -------- | ---------------: | --------------------: | ----: | -------------------: | ---------------: | ----------------: |
| Relaxed  |          119/119 |             760–1,247 |   100 |        20,353–20,840 |          474–484 |             11–13 |
| Standard |          119/119 |             760–1,247 |   100 |        20,353–20,840 |          474–484 |             11–13 |
| Veteran  |          119/119 |             760–1,247 |   100 |        20,353–20,840 |          474–484 |             11–13 |

Every reference route disabled all four threats, removed 163–353 voxels and required no resupply. Its precise aim and movement avoid all hostile damage on these sampled routes; the controlled exposure tests remain the evidence for different enemy difficulty behavior. These automated completions establish broad generated-layout accessibility and reproducibility. Human playtesting is still needed for enjoyable pacing and resource pressure.

The [first raw sweep](balance-results/2026-12-19-v120-seed-sweep.json), [independent repeat](balance-results/2026-12-19-v120-seed-sweep-repeat.json) and [integrated verification](balance-results/2026-12-19-v120-seed-sweep-integrated.json) retain the exact seed list, runtime metadata, complete result statistics and deterministic digest. Reproduce the default sweep from the repository root:

```sh
mkdir -p artifacts/performance
docker compose run --rm -v "$PWD/artifacts/performance:/output" game \
  pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.2.0 --output /output/v120-sorties.json
```

Use `--seeds 42,99 --difficulties standard,veteran` for a smaller reproduction. This optional diagnostic stays outside the ordinary fast test gate; targeted generator, reference pilot and replay regression tests remain part of `pnpm check`.

## Generator 1.3 ridge outpost

Generator 1.3 extends the same desert biome to four layouts and 12 layout/required-target combinations. The southeast-entry ridge-outpost has a stepped, destructible rock formation separated by a broad gap, a distinct scout loop and the existing objectives and supplies. Combat rules stay at 1.2.0. [ADR 0007](../adr/0007-versioned-ridge-outpost-generation.md) records the version matrix and content boundary.

The authoritative core at `fd876a078a7d4eed815026a8ed5e130652ac5beb` was measured with the same 119-seed, three-preset workload. Two independent generator 1.3 sweeps completed all 357 cases each in 47.7 and 44.3 seconds, with identical timing-independent result digest `44ef17d364b4474a66c96562f249e29cfeae4ab5da4ecf22ba4b1902185638c1`. A separate explicit generator 1.2 sweep reproduced the previous 357-case digest `a5a3078e7e51f7d99efbb7159ac4a7fcc5627216e185cc9d991560c240a5a4ca` after the shared assembly/versioning change.

| Preset | Successful cases | Completion tick range | Armor remaining | Fuel ticks remaining | Cannon remaining | Rockets remaining |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Relaxed | 119/119 | 760–1,558 | 100 | 20,042–20,840 | 445–484 | 6–13 |
| Standard | 119/119 | 760–1,558 | 88–100 | 20,042–20,840 | 445–484 | 6–13 |
| Veteran | 119/119 | 760–1,558 | 84–100 | 20,042–20,840 | 445–484 | 6–13 |

Every reference route disabled the four threats, removed 75–312 voxels and required no resupply. Seed 333,028,350 caused the reference pilot to lose 12 armor in Standard and 16 in Veteran while Relaxed retained 100. The fourth-layout branch seeds 43, 20 and 2 completed at 1,178, 1,185 and 1,106 ticks across all presets. The wider layout set includes longer routes and measurable hostile exposure for a deterministic pilot, while all sampled missions remained completable. Human resource and session calibration remains necessary.

Production Chromium also completed seeds 42 and 43 using the ordinary keyboard and pointer controls. The browser pilot engages nearby live threats, maintains a useful combat distance and uses the visible aiming cue before firing, then follows the mission waypoint for retrieval and extraction. Ridge seed 43 completed with full armor, all four threats disabled and one voxel removed. Both successful debriefs were restored from local saves and restarted. A separate frozen replay records ordinary rocket damage to ridge rock and an exact continuation.

Raw evidence: [historical 1.2 compatibility repeat](balance-results/2026-12-19-v130-v120-compat.json), [1.3 sweep](balance-results/2026-12-19-v130-seed-sweep.json), [1.3 repeat](balance-results/2026-12-19-v130-seed-sweep-repeat.json). Reproduce the current workload:

```sh
mkdir -p artifacts/performance
docker compose run --rm -v "$PWD/artifacts/performance:/output" game \
  pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.3.0 --output /output/v130-sorties.json
```

## Desktop calibration session

Use the checked production entry (`http://localhost:4173`) on the intended desktop hardware. The current desert baseline uses generators 1.20/1.21 and rules 1.11, with the player-confirmed flight tuning and recalibrated economy. The following explicit links pin the exact content and rules so every comparison exercises the same encounter. Replace `rules=1.11.0` with `rules=1.10.0` to compare the published v0.32 balance. Export or finish any saved sortie you want to keep before deploying another. Record the release, seed, difficulty, input device, render resolution and browser. Use ordinary flight, aiming and hover interactions, with separate results for keyboard/pointer and a physical gamepad when available.

| Scenario | Standard baseline |
| --- | --- |
| Ground encounter, Fine | [Seed 42](http://localhost:4173/?seed=42&difficulty=standard&generator=1.20.0&rules=1.11.0) |
| Ridge outpost and rebuilt warehouse, Fine | [Seed 43](http://localhost:4173/?seed=43&difficulty=standard&generator=1.20.0&rules=1.11.0) |
| Osa and Scud-B, Fine | [Seed 67](http://localhost:4173/?seed=67&difficulty=standard&generator=1.20.0&rules=1.11.0) |
| S-300PS and Grad, Extra fine | [Seed 10](http://localhost:4173/?seed=10&difficulty=standard&generator=1.21.0&rules=1.11.0) |
| Forest ground encounter, Fine | [Seed 42](http://localhost:4173/?seed=42&difficulty=standard&generator=1.22.0&rules=1.11.0) |
| Forest ridge outpost, Extra fine | [Seed 43](http://localhost:4173/?seed=43&difficulty=standard&generator=1.23.0&rules=1.11.0) |
| Mortar encounter, Extra fine | [Seed 42](http://localhost:4173/?seed=42&difficulty=standard&generator=1.21.0&rules=1.11.0) |

Use the [flight range](http://localhost:4173/flight.html) for a short isolated controller check before combat. Accelerate, release movement, countersteer into a turn, hold low hover and steer past obstacles. During combat compare the cannon on an unarmored target with a rocket against heavy armor, watch the hit-point bars fade and identify the different hostile fire and warning cues.

- Fly from the staging pad, engage marked defenses or launchers, secure the field objective and extract. Observe whether steering, braking, target selection and hover acquisition feel predictable.
- Use one supply pad during a sortie and confirm the map, interaction progress, pickup sound and resource changes are understandable. Engage or bypass the mobile vehicle and enemy aircraft deliberately. Compare the aircraft lock cue and ground-target controls.
- Compare Relaxed and Veteran on the same seed. Record attempts, time to completion, remaining armor/fuel/ammunition, supply usage, and which encounter or control caused each failure. The debrief exposes the remaining resources and disabled threats.
- Review audible rotor, weapon, warning and mission cues at a comfortable volume. Check that the viewpoint and HUD remain legible during destruction and that pauses/resumes behave as expected.
- For a repeatable technical observation, enable `?perf=1` on a fresh sortie and export the gameplay report. Use [the representative range methodology](../performance-prototype.md) for the separate target-GPU workload.

Record qualitative observations alongside the measured outcomes before adjusting flight or difficulty parameter versions. The deterministic reference pilot establishes that generated sorties are completable and the desktop session calibrates their human pacing.

For each flight, record the result from the debrief, the main control or combat difficulty, and any audio or visibility issue. The debrief exposes flight time, remaining armor, fuel, cannon rounds, rockets, destroyed threats and used supply pads. Save exports preserve the exact input history; attach one for an unexpected collision, failed interaction or weapon behavior. Include whether audio was activated and whether actual hardware or a synthetic controller was used.

| Seed / preset | Input | Result / flight time | Armor / fuel / cannon / rockets | Control, collision or combat issue | Audio and HUD observations |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

The [v0.29 paired-grid report](balance-results/desert-1.20/README.md) provides the scripted baseline for all three difficulties. The [v0.30 controlled exposure report](calibration-results/v030/difficulty.md) measures guided SAM and machine-gun pressure in the latest generated worlds for each preset. The physical controller, listening and native GPU observations require the intended desktop hardware.
