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
