# Game assets and runtime components

Voxel Strike uses original procedural artwork and synthesized sounds. Its helicopter and ground models, structure templates, terrain colors, tactical HUD, particle textures and audio cues are authored in the repository. The game's inspiration comes from the flight and tactical mechanics of classic isometric helicopter games and destructible voxel terrain.

| Asset family                                                                       | Source                                                                                                                                           |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| AH-64D Longbow miniature and rotor/flight presentation                             | `apps/game/src/game/models/apache.ts`, `apps/game/src/game/helicopter.ts`                                                                        |
| Structures, pads, tracks and desert terrain                                        | `packages/generation/src/sortie.ts`                                                                                                              |
| Tileable ground and structure material grain                                       | `apps/game/src/game/terrain-material.ts`, `apps/game/src/chunk-geometry.ts`                                                                      |
| Mi-24 Hind, Mi-28 Havoc and Ka-50 hostile helicopter miniatures                    | `apps/game/src/game/models/enemy-helicopters.ts`, `apps/game/src/game/aerial-threat-view.ts`                                                     |
| BMP-2, T-72, T-80, Shilka and Tunguska-M miniatures                                | `apps/game/src/game/models/ground-equipment.ts`, `apps/game/src/game/ground-threat-view.ts`                                                      |
| 9K33 Osa, 9K37 Buk, S-300PS, Scud-B and BM-21 Grad miniatures                      | `apps/game/src/game/models/strategic-equipment.ts`, `apps/game/src/game/ground-threat-view.ts`                                                   |
| UAZ-469, BTR-80, Igla and Strela miniatures                                        | `apps/game/src/game/models/scout-vehicles.ts`, `apps/game/src/game/models/shoulder-fired-soldier.ts`, `apps/game/src/game/models/model-parts.ts` |
| Ground actors, supplies, projectiles and mission indicators                        | `apps/game/src/game/sortie-visuals.ts`                                                                                                           |
| Physical fragments and GPU blast textures                                          | `apps/game/src/debris-effects.ts`                                                                                                                |
| Cannon flashes, tracers, impact sparks, rocket exhaust, blast smoke and wreck fire | `apps/game/src/game/combat-effects.ts`, `apps/game/src/game/mesh-segment.ts`                                                                     |
| Low-hover rotor dust                                                               | `apps/game/src/game/rotor-wash.ts`                                                                                                               |
| Synthesized rotor, weapons and mission cues                                        | `apps/game/src/game/sortie-audio.ts`                                                                                                             |
| HUD, tactical map and typography                                                   | `apps/game/index.html`, `sortie.css`, `tactical-map.ts`                                                                                          |

Models and textures are created programmatically in the browser, and sound effects use Web Audio synthesis. The UI uses system fonts. The asset pipeline needs no external model or audio editor and runs through the pinned development/build container.

The original Voxel Strike code and procedural assets listed above are licensed under MIT. The full terms are in `LICENSE` at the root of the repository and the static release archive.

The production build includes notices from its exact installed runtime components. Babylon.js Core uses Apache-2.0, Havok's distributed npm package uses MIT, and Ajv and its `fast-deep-equal` helper use MIT according to their package metadata. The build copies their distributed license and notice files to `dist/third-party/`, which is included in the production container and static release archive.

Gameplay physical fragment colors derive from the original material definitions in `packages/generation/src/sortie.ts`, sampled through `apps/game/src/game/debris-fragments.ts` and rendered by the bounded `apps/game/src/debris-effects.ts` adapter.

The [military miniature program](gameplay/military-miniatures.md) records visual recognition sources, original geometry conventions and browser review evidence.

The [hostile aircraft guide](gameplay/air-combat.md) records visual recognition sources, original aircraft construction and air-targeting/crash evidence.

The [ground-combat guide](gameplay/ground-combat.md) records original tracked miniature construction, reference sources and equipment-specific encounter behavior.

The [strategic-combat guide](gameplay/strategic-combat.md) records original launcher and air-defense miniature construction, visual reference sources and strategic encounter evidence.
