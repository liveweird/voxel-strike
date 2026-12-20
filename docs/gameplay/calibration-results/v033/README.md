# v0.33 control and audio calibration

## Baseline

The current v0.32 release uses generators 1.20/1.21 and rules 1.10. The last manual feedback reported abrupt building contact; v0.30.1 corrected a reproducible corner-contact miss. The [desktop calibration session](../../difficulty.md#desktop-calibration-session) pins these current generator and rule identities for keyboard/pointer, controller and listening checks.

Both current-density relaxed seed-42 coast-down scenarios passed against the deployed v0.32 production build in containerized Chromium. The ordinary keyboard run accelerates to 12–14.5 units per second, releases movement, then checks that the helicopter still travels more than eight units and retains more than five units per second after the controlled coast interval. The historical 1.2–1.4 cases remain in the suite for comparison.

## Input and audio review

Holding a mouse weapon button while leaving the canvas cleared the visible aim but continued firing at the last bearing. Both isolated pointer-weapon regressions failed against the published v0.32 build: after leaving the battlefield, cannon ammunition fell from 497 to 485 and rockets from 15 to 13 across twelve 100 ms controlled frame advances. Clicking the on-screen Sound button moved focus away from the flight canvas; the focus regression failed at its first canvas-focus assertion. The audio review also identified stale activation status when a previously running AudioContext became suspended, and limited calibration because rotor, combat and warning sounds shared one volume setting.

The v0.33 increment addresses these input and presentation issues, with no change to authoritative generator, rules or replay formats. Pointer hit-testing also accounts for captured drags that continue delivering pointer events to the canvas when the pointer is over an interactive HUD control. The pause menu provides separate rotor, combat and alerts/mission audio levels, starting at 100% of the established mix. Master volume and mute act on the entire mix, and local preferences retain their meaning when loaded from v0.32. Controller-only play can use the existing gesture activation control when the browser requires it.

During v0.33 development, the player reported that v0.32 keyboard-and-mouse flight felt good and asked to keep the current tuning. Standard sorties felt too easy, including resource management. The player uses keyboard and mouse and has yet to evaluate audio. The [difficulty and collision calibration](../v030/README.md) and [corner-contact correction](../../flight-collisions.md) provide the scripted starting point for the new balance iteration. Personal listening and physical controller handling remain open.

## Rules 1.11 resource calibration

The recorded rules 1.10 reference routes across 96 cases consumed 1,001–1,291 fuel ticks, 14–33 cannon rounds and 0–7 rockets, and collected no supply caches. The old starting budget was 21,600 fuel ticks (six minutes), 500 cannon rounds and 16 rockets. The current generator places two generous supply caches. These precise scripted paths establish a lower bound and leave substantial room for tighter ordinary-player budgets.

The new Standard and Veteran presets reduce ammunition, fuel and cache quantities and shorten hostile weapon windup and cooldown intervals. Relaxed retains the established budget and timing. Apply the new budget through the versioned rules at runtime, so the existing procedural map, supply positions, flight physics, player weapon effectiveness and prior saved identities remain reproducible. See the [difficulty guide](../../difficulty.md#current-balance-rules-111) for the exact resource values.

## Reference sorties

The first eight current-rule trials covered seeds 2 and 43, which used seven rockets under the earlier rules. Both Standard and Veteran completed both seeds on both densities with full armor, no rockets remaining, and 85–87 or 55–57 cannon rounds remaining respectively. The reference pilot switched to cannon fire when its rockets ran out.

The same sixteen-seed set used for the published [rules 1.10 comparison](../../balance-results/collision-1.10/README.md) was repeated for both rules and both densities. All 96 new and all 96 historical sorties completed every objective, defeated all threats and passed contract checks. The four reports retain the exact identities, raw measurements and deterministic digests. The bundled authoritative runtime was measured before the package version bump, so `gameVersion` in these records is 0.32.0; the rule identity is explicit.

| Preset | New rules completed | Minimum armor | Minimum fuel ticks | Minimum cannon | Minimum rockets | Sorties exhausting rockets |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Relaxed | 32/32 | 100 | 20,309 | 467 | 9 | 0 |
| Standard | 32/32 | 78 | 9,504 | 85 | 0 | 4 |
| Veteran | 32/32 | 71 | 7,704 | 55 | 0 | 4 |

Completion spans 1,001–1,296 ticks. The precise reference pilot collected no caches; its remaining resources establish a solvable lower-bound route. Ordinary gameplay may require resupply or bypassing optional threats. The new rules increase pressure through ammunition constraints and faster hostile launches. The sampled reference routes retain minimum armor results from the previous sweep.

| Rules | Density | Raw report | Result digest |
| --- | --- | --- | --- |
| 1.11 | Fine | [48/48](fine-48.json) | `49fadca1d5e4e012ca1e4a684292bfbf30b5cf5257651a6022137a3ac0a90e24` |
| 1.11 | Extra fine | [48/48](extra-48.json) | `5fe36cbdbdef3bf9e5ab384de282b447d228d7c80f60d47ac693758111942c73` |
| 1.10 | Fine | [48/48](historical-fine-48.json) | `a48843d708d1ae9d845365f29dd9c408ac8b1cbe49e29674728a27a9aa35bf03` |
| 1.10 | Extra fine | [48/48](historical-extra-48.json) | `c25232dac5bec155095b14d7b5cea75a76d28461f77b0ad9456a294587049658` |

The historical digests match the published values exactly. All 32 Relaxed case records also match between rules 1.10 and 1.11 after excluding elapsed wall-clock time. Reproduce the current Fine workload using the container command below and the same output directory convention described in the [seed sweep guide](../../difficulty.md#broad-deterministic-seed-sweep).

```sh
mkdir -p artifacts/performance
docker compose run --rm -v "$PWD/artifacts/performance:/output" game \
  pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.20.0 --rules 1.11.0 \
  --seeds 0,1,2,3,4,5,8,10,16,23,42,43,67,99,2147483647,4294967295 \
  --difficulties relaxed,standard,veteran --output /output/v033-fine.json
```

## Controlled hostile pressure

The focused seed-67 nonfiring approach compares the first selected hostile launch after entering its detection range. The prior 720-tick armor-pressure scenario remains explicitly pinned to rules 1.10. The new probe stops at the first launch, so subsequent simultaneous fire or terminal damage cannot distort this timing.

| Target | Density | Preset | Rules 1.10 (ticks) | Rules 1.11 (ticks) |
| --- | --- | --- | ---: | ---: |
| Guided SAM | Fine | Standard | 80 | 68 |
| Guided SAM | Fine | Veteran | 63 | 54 |
| Machine gun | Extra fine | Standard | 30 | 26 |
| Machine gun | Extra fine | Veteran | 24 | 21 |

The rule tests additionally verify all seven typed hostile weapon profiles preserve their prior damage, range, trajectory and burst behavior, apply the new rounded windup and cooldown, and retain ordered difficulty presets.

## Browser and integration checks

- Both captured-pointer weapon scenarios pass in pinned Chromium through the production-style NGINX build, including held-button re-entry and deliberate fresh fire. The active-flight action scenario verifies keyboard movement after a Sound click, pointer save/export focus, and retained keyboard control focus.
- The audio graph tests exercise the three gain buses, zero-level startup, routing, suspension/retry, pause, reset and disposal. A compact 760 × 600 Chromium scenario verified v0.32 preference migration, keyboard audio-mix changes and persistence across reload.
- Six focused Chromium scenarios exercise current Relaxed, Standard and Veteran starting budgets and restarts, the published Standard budget under explicit 1.10, and ordinary one-time resupply plus save restoration with both the published and current generators. The 133 focused rule, link, budget, replay, calibration and reference-pilot tests passed in the pinned tooling container.
