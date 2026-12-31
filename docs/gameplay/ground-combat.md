# Ground combat

The first ground encounters used generator 1.10 (Fine) or 1.11 (Extra fine) and rules 1.6. Four ground actors share the original three fixed positions and one optional road loop. The seed assigns the equipment variants and which vehicle patrols the road. An optional hostile helicopter remains active. Completing the marked defense pair, field objective and extraction completes the sortie.

## Ground roles

| Role        | Miniatures                  | Engagement                                                              |
| ----------- | --------------------------- | ----------------------------------------------------------------------- |
| Infantry    | Igla, Strela                | Shorter detection range, deliberate windup, visible missile rounds      |
| Recon       | UAZ-469, BTR-80             | Existing general-purpose attack and agile road movement                 |
| Armor       | BMP-2, T-72, T-80           | Slower cadence, higher armor, more damaging individual shots            |
| Air defense | ZSU-23-4 Shilka, Tunguska-M | Longer detection and faster follow-up fire with lower individual damage |

Specialized profiles use fictional arcade tuning under the existing difficulty damage budget. Each of the 12 original vehicles has [compound weapon hit boxes](combat.md#vehicle-hit-boxes) and a separate square support footprint. A blast that removes sufficient support under the footprint disables the actor. Road patrols sweep that footprint across the current voxel occupancy, with centerlines inset to accommodate vehicle widths through corners. Aim and damage use the fixed-tick simulation. The grounded model, turret/swivel, actual muzzle tip, wound-up attack cue, projectile appearance, smoke and wreck consume the committed state.

The equipment metadata is derived with the seeded world. Saves record the existing canonical input stream and regenerate combat state and presentation identity during restore. Earlier generator/rules combinations retain published results. See [ADR 0013](../adr/0013-versioned-ground-encounters.md).

## Original miniature models

Five original tracked miniatures use the shared scene palette, model-part registry and existing opaque-shadow and wreck-material conventions. The BMP-2 uses a low troop deck and compact autocannon, the T-72 a rounded turret, the T-80 a more angular turret and armor cheeks, the Shilka four guns and a radar, and the Tunguska paired side pods and search radar. The common factory exposes exact barrel tip anchors and independent aim yaw. Original soldier and recon factories use the same presentation adapter.

The lineup uses the production factories under directional desert lighting in a temporary 1280 × 720 browser scene. Left to right are BMP-2, T-72, T-80, Shilka and Tunguska-M. The refined tank profiles and raised radar faces improve recognition at tactical distance.

![Original ground miniature lineup](miniature-results/v023/model-lineup.png)

Visual provenance for silhouette reference:

- [US Army ODIN BMP-2](https://odin.t2com.army.mil/WEG/Asset/BMP-2_Russian_Infantry_Fighting_Vehicle_%28IFV%29)
- [US Army ODIN T-72](https://odin.t2com.army.mil/WEG/Asset/805d8d9f2e9c02fab6a81028d4f77d0b)
- [US Army ODIN T-80B](https://odin.t2com.army.mil/WEG/Asset/T-80B_Russian_Main_Battle_Tank_%28MBT%29)
- [US Army ODIN ZSU-23-4](https://odin.t2com.army.mil/WEG/Asset/d4cb684d59fa9e42f8fbc8224c92972a)
- [US Army ODIN 2K22 Tunguska](https://odin.t2com.army.mil/WEG/Asset/5fadf3d546d246dc08b49b62deed65a2)

## Deterministic validation

The fixed corpus covers all four layouts at both fine densities, pins exact new generation signatures and compares the underlying worlds against the corresponding published aerial generators. Full-footprint support is checked across the stationary actors and swept road centerlines. The simulation regression suite covers independent attack profiles, damage from an already-fired round after its shooter dies, passive targets, and support removal under stationary and moving vehicles. The app balance matrix passed all 22 scenarios, including 15 Fine and five Extra fine reference-pilot sorties across difficulty presets, corpus coverage and a sortie that skips both optional actors. Two replay scenarios preserve active rounds, windup and aim state, moving patrol position, destroyed equipment, terrain and prior aerial identity.

The broad reference-pilot sweep completed 119 seeds at three difficulty presets, 357/357 sorties with zero failures. Completion ticks ranged from 969 to 1,308 and all finished with 100 armor under the reference pilot. The deterministic result digest is `1f930fa38e46e5b62ede850316be504051b36587a136dbb51dc7fe70d63bdbb8`. The [raw candidate report](../performance-results/2026-12-20-ground-combat/fine-357-candidate.json) records the exact workload, Linux arm64/Node runtime and individual results. It retains the predecessor package version during implementation and identifies the new generator 1.10 and rules 1.6. Human difficulty and controller feel remain part of the desktop playtest.

## Browser review

The pinned Chromium production candidate exercises ordinary keyboard, pointer and standard-gamepad input. Fine seed 3 demonstrates the moving Tunguska patrol, cannon aim and destruction, wreck smoke and subsequent save restoration. Extra fine seed 0 verifies an actual right-stick cannon hit on the BMP-2 followed by pointer destruction of the BMP-2 and Igla. These scenarios also verify roster labels, patrol and helicopter markers, the objective text, resource use and incoming damage. The model refinement passed the same ground-combat scenarios and both tactical-map layouts. Default deployments, legacy links, terrain settings, full mission completion, damage and debrief behavior also receive focused browser regression coverage. Independent review identified a stale generic patrol label in the debrief. The corrected [T-80 patrol debrief](miniature-results/v023/t80-patrol-debrief.png) survives a terminal save reload. The [1024 × 600 tactical layout](miniature-results/v023/tactical-map-1024x600.png) places targeting marks beneath the HUD. All six final completion, damage and map checks passed.

| View                   | Fine seed 3                                                        | Extra fine seed 0                                             |
| ---------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| Engagement             | [Tunguska targeting](miniature-results/v023/tunguska-targeted.png) | ![BMP-2 targeting](miniature-results/v023/bmp-2-targeted.png) |
| Aftermath and infantry | ![Destroyed Tunguska](miniature-results/v023/tunguska-wreck.png)   | [Igla encounter](miniature-results/v023/igla-targeted.png)    |

These screenshots use the controlled browser clock and software WebGL2 renderer. Native gameplay workload calibration remains tracked in VS-007.
