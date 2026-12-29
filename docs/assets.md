# Game assets and runtime components

Voxel Strike uses original model assets, procedural artwork and synthesized sounds. Its helicopter and ground models, structure templates, terrain colors, tactical HUD, particle textures and audio cues are authored in the repository. The game's inspiration comes from the flight and tactical mechanics of classic isometric helicopter games and destructible voxel terrain.

| Asset family                                                                       | Source                                                                                                                                           |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| AH-64D Longbow miniature and rotor/flight presentation                             | `apps/game/src/game/models/apache.ts`, `apps/game/src/game/helicopter.ts`, [Apache GLB](../apps/game/src/assets/models/apache.glb)               |
| Structures, pads, tracks and desert terrain                                        | `packages/generation/src/sortie.ts`                                                                                                              |
| Tileable ground and structure material grain                                       | `apps/game/src/game/terrain-material.ts`, `apps/game/src/chunk-geometry.ts`                                                                      |
| Mi-24 Hind, Mi-28 Havoc and Ka-50 hostile helicopter miniatures                    | [Hind GLB](../apps/game/src/assets/models/mi-24.glb), [Havoc GLB](../apps/game/src/assets/models/mi-28.glb), [Ka-50 GLB](../apps/game/src/assets/models/ka-50.glb), `apps/game/src/game/models/enemy-helicopters.ts` |
| BMP-2, T-72, T-80, Shilka and Tunguska-M miniatures                                | `apps/game/src/game/models/ground-equipment.ts`, `apps/game/src/game/ground-threat-view.ts`                                                      |
| 9K33 Osa, 9K37 Buk, S-300PS, Scud-B and BM-21 Grad miniatures                      | `apps/game/src/game/models/strategic-equipment.ts`, `apps/game/src/game/ground-threat-view.ts`                                                   |
| UAZ-469, BTR-80, Igla and Strela miniatures                                        | [UAZ GLB](../apps/game/src/assets/models/uaz-469.glb), `apps/game/src/game/models/scout-vehicles.ts`, `apps/game/src/game/models/shoulder-fired-soldier.ts`, `apps/game/src/game/models/model-parts.ts` |
| Ground actors, supplies, projectiles and mission indicators                        | `apps/game/src/game/sortie-visuals.ts`                                                                                                           |
| Physical fragments and GPU blast textures                                          | `apps/game/src/debris-effects.ts`                                                                                                                |
| Cannon flashes, tracers, impact sparks, rocket exhaust, blast smoke and wreck fire | `apps/game/src/game/combat-effects.ts`, `apps/game/src/game/mesh-segment.ts`                                                                     |
| Low-hover rotor dust                                                               | `apps/game/src/game/rotor-wash.ts`                                                                                                               |
| Synthesized rotor, weapons and mission cues                                        | `apps/game/src/game/sortie-audio.ts`                                                                                                             |
| HUD, tactical map and typography                                                   | `apps/game/index.html`, `sortie.css`, `tactical-map.ts`                                                                                          |

Most models and textures are created programmatically in the browser. Sound effects use Web Audio synthesis and the UI uses system fonts. The pinned development container exports the editable models from their original mesh factories.

## Editing models in Blender

The UAZ-469, Apache, Mi-24 Hind, Mi-28 Havoc and Ka-50 files in the table are editable runtime assets. The Apache appears in sorties and the flight range. Each enemy aircraft appears in the sorties that select its variant.

1. Import the file with **File → Import → glTF 2.0**. Save a local Blender project if you want to keep Blender-specific edits. [Blender glTF manual](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html)
2. Keep the model at its imported scale and orientation. Preserve the named nodes and their hierarchy so the runtime can animate the rig.
3. Export **glTF Binary (.glb)** with the meshes, materials and empty nodes. Embed any images and leave animations, skins and compression off for these rigid models. Replace the corresponding file in `apps/game/src/assets/models/` and reload the game.

- **UAZ** — keep the ground-level root `scout-uaz-469` and its swivel `scout-swivel-uaz-469`. Put `scout-weapon-anchor-uaz-469` and `scout-windup-anchor-uaz-469` under the swivel.
- **Apache** — keep `helicopter-root` above `helicopter-attitude`. The two rotor pivots `main-rotor` and `tail-rotor`, and the turret `nose-turret`, are direct children of the attitude node. Keep `helicopter-cannon-muzzle` below the turret and `helicopter-missile-launch` below the attitude node.
- **Hind** — keep `enemy-mi24-root` above `enemy-mi24-body`. The rotor pivots `enemy-mi24-mi24-main-rotor` and `enemy-mi24-mi24-tail-rotor` are direct children of the body. Keep `enemy-mi24-mi24-main-rotor-blur` and `enemy-mi24-mi24-tail-rotor-blur` below their corresponding pivots, and keep the muzzle `enemy-mi24-weapon-anchor` below the body.
- **Havoc** — keep `enemy-mi28-root` above `enemy-mi28-body`. The rotor pivots `enemy-mi28-mi28-main-rotor` and `enemy-mi28-mi28-tail-rotor` are direct children of the body. Keep `enemy-mi28-mi28-main-rotor-blur` and `enemy-mi28-mi28-tail-rotor-blur` below their corresponding pivots, and keep the muzzle `enemy-mi28-weapon-anchor` below the body.
- **Ka-50** — keep `enemy-ka50-root` above `enemy-ka50-body`. The coaxial pivots `enemy-ka50-ka50-main-rotor-lower` and `enemy-ka50-ka50-main-rotor-upper` are direct children of the body. Keep `enemy-ka50-ka50-main-rotor-lower-blur` and `enemy-ka50-ka50-main-rotor-upper-blur` below their corresponding pivots, and keep the muzzle `enemy-ka50-weapon-anchor` below the body.

The renderer loads an enemy helicopter template only when a sortie contains that aircraft. Restarts and later sorties in the same scene reuse the template. The renderer uses procedural geometry if an asset fails to load or its rig is invalid. The named anchors position visible weapon effects. Collision, damage and replay use the simulation state.

Blender 4.0.2 was used to repaint and re-export the UAZ, Havoc and Ka-50. Chromium displayed the modified scout, and the enemy rig tests loaded the repainted aircraft and verified their animated pivots, muzzles, casters and wreck materials.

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
