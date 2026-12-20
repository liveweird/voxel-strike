# v0.30 difficulty calibration baseline

This checkpoint preserves the v0.29 combat balance as the starting point for v0.30. The available positive
manual evaluation ("the game feels quite good") was made against v0.24.1, before the v0.25-v0.29 increments.
Current v0.29 human tuning feedback is not yet available, and no concrete difficulty defect or tuning request
has been reported. Accordingly, this checkpoint measures the shipped behavior without changing it.

## Identities and method

- Candidate: v0.30 development baseline, measured 2026-12-20.
- Rules: `1.9.0`; generators: fine `1.20.0` and extra fine `1.21.0`; seed: `67`.
- Inputs: the helicopter never aims, fires, hovers or interacts. It flies directly toward the first generated
  threat carrying the named weapon, then releases movement at 25 world units horizontal distance.
- Exposure: 720 authoritative ticks with the complete generated hostile layout active. The same seed, target
  selection and input algorithm are replayed independently for Relaxed, Standard and Veteran.
- Selected-threat metrics: launch delay starts at the first tick within the selected weapon's 3D detection
  range, measured against its authoritative live position; first-hit damage and launch count are attributed to
  that generated threat and weapon.
- Whole-layout metric: armor lost includes pressure from every hostile encountered on the scripted approach,
  not only the selected threat. This intentionally catches the combined effect a nonfiring player experiences.

| Generator | Threat | Difficulty | First launch delay | First-hit damage | Selected launches | Armor lost at tick 720 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1.20.0 | SAM (guided) | Relaxed | 134 | 15 | 2 | 26 |
| 1.20.0 | SAM (guided) | Standard | 80 | 22 | 2 | 60 |
| 1.20.0 | SAM (guided) | Veteran | 63 | 29 | 3 | 79 |
| 1.21.0 | machine gun (three-round burst) | Relaxed | 50 | 2 | 9 | 12 |
| 1.21.0 | machine gun (three-round burst) | Standard | 30 | 3 | 12 | 34 |
| 1.21.0 | machine gun (three-round burst) | Veteran | 24 | 4 | 15 | 57 |

The focused regression in `apps/game/src/game/sortie-calibration.test.ts` verifies the intended ordering:
Veteran launches sooner, hits harder and creates more aggregate armor pressure than Standard; Standard does
the same over Relaxed. It also pins the selected weapon's first actual hit to its rules-derived damage profile.
No inverted preset or typed-weapon damage defect was observed.

## Context and limitations

The earlier deterministic reference-pilot sweep remains the broader solvability evidence: all 96 sorties
passed for rules `1.9.0` across 16 seeds, three difficulties and both terrain densities, with 71 as the lowest
remaining armor. See [the hostile 1.9 report](../../balance-results/hostile-1.9/README.md) and
[the latest 1.20/1.21 report](../../balance-results/desert-1.20/README.md).

This scripted nonfiring pressure probe measures preset ordering. Ordinary-player skill, evasive flight and
subjective fairness require desktop playtesting. The route can expose the player to other generated threats,
as reflected by the whole-layout armor figure. Future tuning requires a reproducible manual-play observation
(seed, preset, approach and failure mode); it should not be inferred solely from this adverse exposure.
