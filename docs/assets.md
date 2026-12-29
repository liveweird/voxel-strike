# Game assets and runtime components

Voxel Strike uses original model assets, procedural artwork and synthesized sounds. Its helicopter and ground models, structure templates, terrain colors, tactical HUD, particle textures and audio cues are authored in the repository. The game's inspiration comes from the flight and tactical mechanics of classic isometric helicopter games and destructible voxel terrain.

| Asset family                                                                       | Source                                                                                                                                           |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| AH-64D Longbow miniature and rotor/flight presentation                             | `apps/game/src/game/models/apache.ts`, `apps/game/src/game/helicopter.ts`, [Apache GLB](../apps/game/src/assets/models/apache.glb)               |
| Structures, pads, tracks and desert terrain                                        | `packages/generation/src/sortie.ts`                                                                                                              |
| Tileable ground and structure material grain                                       | `apps/game/src/game/terrain-material.ts`, `apps/game/src/chunk-geometry.ts`                                                                      |
| Mi-24 Hind, Mi-28 Havoc and Ka-50 hostile helicopter miniatures                    | `apps/game/src/game/models/enemy-helicopters.ts`, `apps/game/src/game/aerial-threat-view.ts`                                                     |
| BMP-2, T-72, T-80, Shilka and Tunguska-M miniatures                                | `apps/game/src/game/models/ground-equipment.ts`, `apps/game/src/game/ground-threat-view.ts`                                                      |
| 9K33 Osa, 9K37 Buk, S-300PS, Scud-B and BM-21 Grad miniatures                      | `apps/game/src/game/models/strategic-equipment.ts`, `apps/game/src/game/ground-threat-view.ts`                                                   |
| UAZ-469, BTR-80, Igla and Strela miniatures                                        | [UAZ GLB](../apps/game/src/assets/models/uaz-469.glb), `apps/game/src/game/models/scout-vehicles.ts`, `apps/game/src/game/models/shoulder-fired-soldier.ts`, `apps/game/src/game/models/model-parts.ts` |
| Ground actors, supplies, projectiles and mission indicators                        | `apps/game/src/game/sortie-visuals.ts`                                                                                                           |
| Physical fragments and GPU blast textures                                          | `apps/game/src/debris-effects.ts`                                                                                                                |
| Cannon flashes, tracers, impact sparks, rocket exhaust, blast smoke and wreck fire | `apps/game/src/game/combat-effects.ts`, `apps/game/src/game/mesh-segment.ts`                                                                     |
| Low-hover rotor dust                                                               | `apps/game/src/game/rotor-wash.ts`                                                                                                               |
| Synthesized rotor, weapons and mission cues                                        | `apps/game/src/game/sortie-audio.ts`                                                                                                             |
| HUD, tactical map and typography                                                   | `apps/game/index.html`, `sortie.css`, `tactical-map.ts`                                                                                          |

Most models and textures are created programmatically in the browser. Sound effects use Web Audio synthesis and the UI uses system fonts. The pinned development container can export the UAZ and Apache from the original mesh factories.

## Editing models in Blender

The [UAZ-469 GLB](../apps/game/src/assets/models/uaz-469.glb) is the asset loaded by the sortie renderer. The [Apache GLB](../apps/game/src/assets/models/apache.glb) is available for editing and includes the separate main rotor, tail rotor and turret pivots. The Apache's in-game visuals still use the procedural factory.

1. Import the file with **File → Import → glTF 2.0**. Save a local Blender project if you want to keep Blender-specific edits. [Blender glTF manual](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html)
2. Keep the UAZ at its imported scale and orientation, with the ground-level root named `scout-uaz-469`. Keep `scout-swivel-uaz-469` below the root and `scout-weapon-anchor-uaz-469` and `scout-windup-anchor-uaz-469` below the swivel. The runtime rotates the swivel; the two empty nodes position the muzzle and windup effect.
3. Export **glTF Binary (.glb)** with the meshes, materials and empty nodes. Replace `apps/game/src/assets/models/uaz-469.glb` and reload the game. Keep external image files embedded in the GLB and leave animations, skins and compression off for the rigid UAZ. The game controls motion, targeting and wreck pose.

The UAZ renderer shares a loaded asset template across redeployments and creates individual meshes for each scout. The voxel terrain and its collision, weapon intersections and replay logic are independent of this visual asset. If the file is unavailable or its named nodes are invalid, the original procedural UAZ is used.

The initial round-trip test compares the imported silhouette and palette with the procedural original. Update those visual expectations for intentional redesigns and keep the muzzle, swivel, shadow and wreck checks.

To reproduce the starting exports from the original factories, run this from the repository root:

```bash
docker compose run --rm game pnpm --filter @voxel-strike/game export:models
```

The exporter writes to `artifacts/model-exports/` by default, keeping Blender edits in the tracked GLB files safe.

## Licensing

The original Voxel Strike code and artwork listed above are licensed under MIT. The full terms are in `LICENSE` at the root of the repository and the static release archive.

The production build includes notices from its exact installed runtime components. Babylon.js Core and the Babylon glTF loader use Apache-2.0, Havok's distributed npm package uses MIT, and Ajv and its `fast-deep-equal` helper use MIT according to their package metadata. The build copies their distributed license and notice files to `dist/third-party/`, which is included in the production container and static release archive.

Gameplay physical fragment colors derive from the original material definitions in `packages/generation/src/sortie.ts`, sampled through `apps/game/src/game/debris-fragments.ts` and rendered by the bounded `apps/game/src/debris-effects.ts` adapter.

The [military miniature program](gameplay/military-miniatures.md) records visual recognition sources, original geometry conventions and browser review evidence.

The [hostile aircraft guide](gameplay/air-combat.md) records visual recognition sources, original aircraft construction and air-targeting/crash evidence.

The [ground-combat guide](gameplay/ground-combat.md) records original tracked miniature construction, reference sources and equipment-specific encounter behavior.

The [strategic-combat guide](gameplay/strategic-combat.md) records original launcher and air-defense miniature construction, visual reference sources and strategic encounter evidence.
