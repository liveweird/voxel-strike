# Strategic encounters

New generator 1.12 (Fine) and 1.13 (Extra fine) sorties use rules 1.7. The seed selects either the existing varied ground encounter or a new strategic objective family. Both keep the same map scale, four ground actors, optional airborne patrol, field objective, supplies and extraction. In the strategic family, a defense system and a passive launcher form the required destroy objective. Infantry, a vehicle road patrol and an aircraft add pressure while the player completes the required objective.

| Role                  | Miniatures                         | Gameplay                                                                             |
| --------------------- | ---------------------------------- | ------------------------------------------------------------------------------------ |
| Strategic air defense | 9K33 Osa, 9K37 Buk, S-300PS        | Longer detection, deliberate windup and slower visible missile rounds                |
| Launcher objective    | Scud-B, BM-21 Grad                 | Stationary armored target that contributes required objective progress when disabled |
| Infantry              | Igla, Strela                       | Existing shorter-range profile                                                       |
| Road patrol           | UAZ-469, BTR-80, BMP-2, T-72, T-80 | Existing recon or armored attack and mobility profiles                               |

The new defense profile uses fictional arcade values and the established difficulty damage budget. Strategic launchers remain passive; the same authoritative weapon, blast, support and actor-destruction rules govern their objective state. Prior ground and air encounter identities retain their published worlds, combat behavior and rules. See [ADR 0014](../adr/0014-versioned-strategic-encounters.md).

## Original miniature models

The original Osa has a sloped six-wheel hull, paired canister banks and tracking radar. The Buk uses a tracked chassis with four missile shapes and a compact radar. The S-300PS has four upright capped canisters on a heavy wheeled chassis. The Scud-B has a raised single rocket and its supporting cradle. The Grad has grouped visible launch tubes and dark end ports. Shared scene materials, opaque shadow lists and model-local weapon tip anchors support the same presentation and wreck lifecycle as earlier equipment. The lineup shows the production factories under the directional desert lights in a temporary 1280 × 720 browser scene, in the order Osa, Buk, S-300PS, Scud-B and Grad.

![Original strategic equipment lineup](miniature-results/v024/model-lineup.png)

Visual provenance for silhouette reference:

- [Osa photograph](https://commons.wikimedia.org/wiki/File:Nellis_SA-8.jpg)
- [Buk visual reference](https://www.armyrecognition.com/military-products/army/air-defense-systems/air-defense-vehicles/sa-11-gadfly-9k37-buk-m1-russia-uk)
- [S-300PS launcher photograph](https://www.defencetalk.com/military/photos/5p85-s-300ps-launcher.41461/)
- [US Army ODIN Scud-B](https://odin.t2com.army.mil/WEG/Asset/SS-1C_%28Scud-B%29_Russian_Close-Range_Ballistic_Missile)
- [BM-21 Grad photograph](https://commons.wikimedia.org/wiki/File:BM-21.JPG)

## Deterministic validation

The generation corpus covers both encounter families, all four layouts and both fine densities. It includes all five strategic equipment variants and checks the exact wrapped worlds, fixed objective pair, equipment identities, preserved ground family, five-actor budget, full pad and road support. Sixteen immutable signatures pin these generated identities. The strategic rules and links retain exact compatibility with earlier versions, and model tests verify registered mesh/material ownership, disposal, bounded pad footprints and exact visual launcher tips. The passive launcher presentation test verifies an idle launcher, destruction, wreck settlement after terrain edits and disposal.

The app reference-pilot matrix passed 33 cases (24 Fine, eight Extra fine and a corpus coverage check), spanning both encounter families, all four layouts and three difficulty presets. It verifies required and optional threat completion, legal resource bounds and exact gameplay preservation for the wrapped ground family. The two replay checks preserve a live strategic-defense round, continuing objective progress through launcher destruction, zero launcher shots and exact prior ground identity. Three additional scene integration cases exercise the actual model-local missile origin and first-frame projectile and flash for Osa, Buk and S-300PS while retaining the canonical event.

The broad Fine generator-1.12/rules-1.7 reference-pilot sweep passed 357/357 sorties across 119 seeds and three difficulty presets, with completion ticks 919–1,331 and full remaining armor under the deterministic pilot. Its result digest is `ebdfe8a29a3febdd3ebcb58f1ba8cb62bab1d056c6464c319659cb85e5ec87b9`. The [raw candidate report](../performance-results/2026-12-20-strategic-combat/fine-357-candidate.json) records the exact workload, Linux arm64/Node runtime and all results. The [Extra fine seed-10 CLI smoke](../performance-results/2026-12-20-strategic-combat/extra-seed10-candidate.json) completed successfully under generator 1.13/rules 1.7. Both reports retain the preceding package version during implementation. Human difficulty and controller feel remain separate desktop playtest work.

## Browser review

The production Chromium candidate uses ordinary keyboard and pointer input with a controlled flight clock. Fine seed 67 disables Scud-B, confirms the first required objective step and advances the waypoint to Osa, approaches the live Osa within range, disables it and restores the completed destroy objective from the local save. Extra fine seed 10 targets and disables the S-300PS and Grad pair, completes the field objective, extraction and success debrief, then restores the terminal save. The visual comparison captures the exact equipment names in the objective navigation and markers. The new mission brief includes both patrol warnings and fits above the tactical map at 1280 × 720, with the smaller 1024 × 600 layout also checked.

| View                              | Fine seed 67                                                                                                                    | Extra fine seed 10                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Required targets                  | ![Scud-B targeting](miniature-results/v024/scud-b-targeted.png)                                                                 | ![Strategic target engagement](miniature-results/v024/strategic-target-engagement.png) |
| Strategic pressure and completion | [Osa approach](miniature-results/v024/strategic-defense-pressure.png), [Osa targeting](miniature-results/v024/osa-targeted.png) | [Successful extraction](miniature-results/v024/strategic-sortie-complete.png)          |

See the final [1280 × 720 layout](miniature-results/v024/tactical-map-1280x720.png) and [1024 × 600 layout](miniature-results/v024/tactical-map-1024x600.png). The screenshots use the pinned software WebGL2 renderer. Native gameplay workload calibration remains tracked in VS-007.

## Extended Extra fine seed sweep

The v0.24 validation follow-up ran the same 119 seeds and three difficulty presets with Extra fine generator 1.13/rules 1.7. All 357 completed with zero failures, for 714 successful runs across both fine grids. The completion-tick range was again 919–1,331. Every paired run had identical status, completed objective and disabled-threat counts, and remaining armor. Of the 357 pairs, 330 completed on the exact same tick; the maximum absolute difference was 44 ticks. Final ammunition differed by at most three cannon rounds or one rocket. The finer occupied grid produces distinct removed-cell counts. The [Extra fine candidate report](../performance-results/2026-12-20-strategic-combat/extra-357-candidate.json) records digest `594893a822c01f060599299ce19683c169b57c5383e0e119f097b249da84c724`. Like the Fine report, its package version identifies the isolated candidate's predecessor while generator and rules identify the final encounter behavior.
