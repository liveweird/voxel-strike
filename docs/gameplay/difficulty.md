# Difficulty and sortie balance

Each new deployment chooses Relaxed, Standard or Veteran. All three use the same helicopter controls, weapons and mission interactions. Relaxed gives enemy aiming and recovery more time and reduces damage. Veteran shortens those periods and increases damage. The active preset appears in the mission header and remains fixed through replay and restart.

Generator `1.1.0` chooses one of three desert arrangements and one of three required turret pairs. A third defense remains an optional hazard. The pilot then completes a rescue or retrieval and extracts. The initial ammunition and fuel budgets support a generous first balance pass, with two resupply locations available on each layout.

## Automated balance evidence

The fixed-tick reference pilot completes all nine layout and target-pair branches without changing terrain, resources or mission state outside ordinary flight, weapon and interaction commands. This pilot uses precise movement and aiming, so its completion time establishes a lower-bound reference for a familiar route rather than a human session-duration target.

| Seed | Layout | Difficulty | Completion tick | Armor | Fuel ticks | Cannon | Rockets |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 8 | Crosswind | Relaxed | 987 | 100 | 20,613 | 487 | 13 |
| 0 | Crosswind | Standard | 911 | 100 | 20,689 | 487 | 13 |
| 7 | Crosswind | Veteran | 959 | 100 | 20,641 | 487 | 13 |
| 12 | Crescent | Veteran | 1,022 | 100 | 20,578 | 480 | 12 |
| 4 | Crescent | Relaxed | 1,180 | 100 | 20,420 | 480 | 12 |
| 3 | Crescent | Standard | 1,047 | 100 | 20,553 | 487 | 13 |
| 5 | Diagonal | Standard | 1,080 | 100 | 20,520 | 487 | 13 |
| 1 | Diagonal | Veteran | 826 | 100 | 20,774 | 487 | 13 |
| 2 | Diagonal | Relaxed | 789 | 100 | 20,811 | 487 | 13 |

The reference pilot defeats all live threats and avoids every hit. No supply pickup is needed in these routes. A separate controlled exposure scenario enters the same hostile perimeter without firing, then verifies that armor failure occurs progressively sooner on Standard and Veteran than on Relaxed. This establishes that the presets affect actual combat outcomes even though precise automated flight avoids that pressure in the completion scenarios.

Desktop playtesting remains necessary to calibrate resource pressure, encounter readability and typical session duration. Versioned replay fixtures retain the current configuration when future tuning is introduced.


## Generator 1.2 patrol balance

The new default generator and rules 1.2 add the optional scout while retaining the same presets, weapon/resource budgets and required mission targets. The reference pilot uses normal commands and engages every live threat, including the scout. All nine layout/target-pair branches and the uint32 boundary seeds complete successfully. These are deterministic reference routes; desktop human-session calibration remains pending.

| Seed | Layout | Difficulty | Completion tick | Armor | Fuel ticks | Cannon | Rockets |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 8 | Crosswind | Relaxed | 1,001 | 100 | 20,599 | 484 | 13 |
| 0 | Crosswind | Standard | 988 | 100 | 20,612 | 484 | 13 |
| 7 | Crosswind | Veteran | 970 | 100 | 20,630 | 484 | 13 |
| 12 | Crescent | Veteran | 1,103 | 100 | 20,497 | 484 | 13 |
| 4 | Crescent | Relaxed | 1,168 | 100 | 20,432 | 484 | 13 |
| 3 | Crescent | Standard | 1,061 | 100 | 20,539 | 484 | 13 |
| 5 | Diagonal | Standard | 1,068 | 100 | 20,532 | 484 | 13 |
| 1 | Diagonal | Veteran | 921 | 100 | 20,679 | 484 | 13 |
| 2 | Diagonal | Relaxed | 773 | 100 | 20,827 | 484 | 13 |
| 4,294,967,295 | Boundary | Standard | 820 | 100 | 20,780 | 484 | 13 |

Every reference route destroys the scout and retains full armor without a supply pickup. The [v1.2 replay fixtures](../../apps/game/src/game/fixtures/README-v120.md) preserve moving and destroyed scout states, edited terrain, exact save identity and deterministic continuation. The production Chromium scenario targets a moving scout using the visible indicator and ordinary cannon input, then verifies its wreck state on reload.
