# Tactical diorama art direction

Voxel Strike depicts a compact tactical desert operation from an elevated orthographic camera. The battlefield should read like a miniature terrain model with visible block layers, recognizable military silhouettes, warm sand, muted equipment and crisp objective markers.

## Scale and palette

New sorties use half-unit voxel edges by default, with quarter-unit Extra fine terrain available. Historical sorties retain one-unit voxel edges. Structures are volumetric assemblies of the same cells used by collision and destruction. The helicopter model, helipads, supply crates and turret emplacements use consistent world-space dimensions. The current gameplay camera frames approximately 44 vertical world units, allowing the pilot to read nearby cover and anticipate movement.

| Surface or signal   | Visual treatment                                                   |
| ------------------- | ------------------------------------------------------------------ |
| Sand                | Warm ochre with small tonal variations and visible stepped relief  |
| Rock                | Darker muted brown, irregular silhouettes and more resistant cells |
| Concrete            | Weathered gray-green, flat recognizable military structures        |
| Equipment and metal | Olive, slate and subdued green                                     |
| Hostile threat      | Coral-red indicator and attack windup                              |
| Field objective     | Amber marker and explicit interaction/progress label               |
| Supply              | Teal ring and crate silhouette                                     |
| Extraction          | Green feedback with a distinct helipad marker                      |

The directional sun supplies warm sunlight and filtering-softened shadows. Reduced, cooler sky fill and a matte terrain material increase the separation between illuminated faces and shade. Coplanar terrain faces share a normal-based tint regardless of greedy mesh partition; this avoids streaks across long merged rectangles. Aircraft cast sun-directed silhouettes from opaque geometry onto the live terrain and structures; the shadow displacement communicates height.

## Presentation rules

- Keep gameplay silhouettes legible at the normal camera scale and avoid microscopic decorative text.
- Use actual voxel occupancy for landscape and structures, including visible blast holes, support loss, and changed sightlines.
- Render the pilot, objective subjects, projectiles and threats as original procedural models with concise markers. Color cues are paired with shape, labels or explicit status.
- Use transient tracer, impact and dust effects to communicate events. GPU particles handle small effects and the gameplay physical debris budget is capped at 300 bodies. Low-hover wash remains translucent and responds to the live terrain surface.
- Preserve the stable aiming camera during visual effects and keep presentation outside authoritative simulation decisions.

## Reference scenes

Deploy seed 42 for the normal staging scene and the full sortie. Seed 99 provides a second reference for low-hover clearance and extraction area framing. The browser tests capture `sortie-start.png`, `sortie-destruction.png`, `sortie-low-hover.png` and `sortie-complete.png` as visual evidence. Compare these on the target desktop browser as part of the performance and art review.

All game artwork is original. The UAZ vehicle uses a Blender-editable GLB asset, and the engine generates terrain and other models and texture data. See the [asset sources and Blender workflow](../assets.md) for the corresponding source paths.

The helicopter model includes restrained engine and side-panel detail plus translucent main and tail rotor sweeps. The sweep meshes are fixed presentation geometry and do not cast shadows. Gameplay explosions use soft procedural dust with warm translucent color and a fading alpha lifecycle. The technical range retains its fixed revision-2 particle appearance for controlled measurements. Player damage adds a short bounded edge vignette driven by authoritative damage events. Reduced-motion mode limits the effect and removes its CSS transition.

Physical gameplay fragments now retain the authored sand, rock, concrete and equipment colors of the exact removed voxels. One opaque, shared thin-instance RGBA buffer reuses the bounded rigid-body pool, with up to 4,800 tracked color bytes for 300 fragments. Physical fragment geometry and collision shapes scale with the deployed voxel edge; movement and GPU dust remain in world units. The pool stays bounded at 300 bodies. The technical range retains its fixed material for comparable measurements. Production Chromium destruction screenshots show warm sand fragments and darker concrete/equipment fragments in the same blast, while actual Babylon/Havok tests verify ring reuse, shader instance colors and opaque material mode.

### Desktop viewport review

The exact v0.11.0 production build (`f1de73b91d35a7b8265eeed731e2621bc51697b1`) was exercised in pinned Chromium at 1920×1080, 1440×900, 1024×768, 1024×600, 800×600 and 760×600. An ordinary seed-42 sortie, pause menu and enemy-fire failure debrief were visually reviewed at each size (18 screenshots). Every visible reviewed HUD region remained contained without peer-panel overlap or clipping, with the helicopter and immediate play area visible. The pause and debrief cards remained fully contained at all sizes with initial Resume or Restart focus. Browser console and page error counts were zero. Heights of 600 px hide the keyboard hint, and the 760 px layout also hides the tactical map while preserving primary controls and the mission waypoint. This is the lower reviewed desktop boundary. [Viewport measurements](viewport-results/2026-12-19-v0110-desktop.json) preserve the inspected geometry and focus evidence. Real desktop graphics and controller/audio feel remain separate acceptance checks.

The pointer reticle identifies the camera-ray selection with a pale dashed circle (empty), an amber square (terrain) or a coral diamond (live hostile). A dark outline supports contrast against terrain. The cue uses the same fixed-tick target selection as the actual input; projectile range and cover still resolve through the ordinary weapon rules. Active right-stick aim hides the mouse reticle. Production Chromium screenshots of all three cue states and live hostile targeting were visually reviewed, with browser regression checks for terrain, moving scout, dead-target rejection, gamepad suppression and lifecycle reset.

The tactical map's amber outer ring marks the currently selected mission waypoint, progressing from defenses to retrieval or rescue and then extraction. A filled coral circle identifies a live stationary defense, a coral diamond identifies the scout, an amber outline circle marks the field objective, a teal outline square marks available supplies, and a green diamond marks extraction. The compact legend pairs color and shape with each meaning. The cannon-specific cue appears next to the hostile pointer reticle using the current committed line geometry, with edge-aware placement.

## Finer terrain and lighting comparison

The current Fine and Extra fine worlds preserve the original map and mission scale, with smaller natural terrain height steps and finer physical craters. [Matched pre- and post-lighting screenshots](../performance-results/2026-12-19-voxel-resolution/README.md) show the smaller contours and removal of greedy-rectangle grain streaks. Both fine modes passed the checked production destruction and save lifecycle tests.

Version 0.18 adds half-resolution screen-space ambient occlusion, a seamless world-space terrain grain and physically destructible facade and roof details. The ambient-occlusion preference is available in both pause menus. It shades exposed craters using current scene depth and normals. Material grain stays continuous across voxel densities, greedy faces and chunk boundaries. Generator versions 1.6 and 1.7 add roof posts, vents, rails, parapets, facade apertures and contrasting material bands. The [diorama comparison](../performance-results/2026-12-19-diorama-detail/README.md) includes matched screenshots, workload measurements and limitations. Continuous sloped surface refinement remains parked in VS-017.

## Military installations

Generators 1.18 (Fine) and 1.19 (Extra fine) author five recognizable installations within the previously prepared military plots. Their geometry uses physical world-space dimensions quantized at the deployed voxel size. The warehouse has a stepped gabled roof, wide loading door, separate personnel entrance, loading platform and cargo stacks. The service shelter has a lower gabled silhouette, the bunker has recessed upper walls, firing openings and nearby field stores, the watchtower has slender supports and a roofed observation cabin, and the checkpoint has a passable gate with prominent posts. Existing concrete and muted painted-metal materials maintain the desert miniature palette.

Every building and freestanding prop occupies authoritative solid voxels with unique structure ownership and its own ground support. Rockets can remove roof sections, expose interiors and damage cargo. Plots remain separated from mission-critical landmarks and the patrol road. The generator preserves earlier published content identities and the rules 1.9 weapon loadouts. Fine and Extra fine use the same authored proportions, with finer edges at the quarter-unit density. The [matched browser views and destruction evidence](camp-architecture-results/README.md) document both densities and the saved Fine warehouse damage. The [96-case reference-pilot sweep](balance-results/camp-1.18/README.md) completed successfully across both grids and all difficulties.

## Desert environmental detail

Generators 1.20 (Fine) and 1.21 (Extra fine) introduce dry shrubs, muted olive foliage, warm scrub wood, sun-dried grass and small rocky outcrops. A dedicated seed stream chooses sparse clusters of vegetation and rocks away from the authored installations and operational routes. Around 24–48 shrubs, 8–12 tufts and 4–7 rock clusters provide varied natural silhouettes without filling the terrain with props. The same physical shape and placement intent scales to the selected voxel density. All added cells are authoritative solid voxels belonging to independently supported structures and participate in ordinary blast removal. The version-specific palette is registered at world construction; earlier generators retain the published four materials.

Vegetation remains low in the arid biome so it interacts predictably with automatic helicopter clearance, aiming and terrain destruction. The [forest biome](forest-biome.md) uses layered conifers, low shrubs, moss and dirt roads, with cooler sky fill, softer sunlight and olive installations. Protected landing sites and mission routes provide open tactical clearings. The [matched browser views and geometry diagnostics](desert-detail-results/v029/README.md) record the new props and their rendering and collision costs for both playable terrain densities. The [96-case reference-pilot sweep](balance-results/desert-1.20/README.md) completed successfully across both grids and all difficulties.

## Military miniature roster

Model recognizable real-world military hardware as original, slightly simplified miniature diorama assets, with distinct silhouettes and a consistent scale. Use an AH-64D Longbow player aircraft and predominantly Russian/post-Soviet inspired enemy equipment. The model program favors identifiable shapes and characteristic equipment details at the ordinary isometric camera distance. Moving parts, weapon visual attachment points, shadow casters, collision envelopes and gameplay markers require corresponding validation. Balance fictional arcade weapon and damage profiles independently of visual reference details.

| Target release | Planned equipment                                                                | Gameplay scope                                                                                                             |
| -------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| v0.21          | AH-64D Longbow; UAZ-469; BTR-80; Igla and Strela shoulder-fired missile soldiers | Player aircraft refresh, basic ground-actor models and reusable asset conventions.                                         |
| v0.22          | Mi-24 Hind; Mi-28 Havoc; Ka-50                                                   | Flying enemies and air-to-air combat. Introduce one helicopter archetype first and expand variants in verified increments. |
| v0.23          | BMP-2; T-72; T-80; ZSU-23-4 Shilka; 2K22 Tunguska (SA-19)                        | Armored patrols and mobile air-defense encounters. Share behavior and rendering components across appropriate variants.    |
| v0.24          | 9K33 Osa; 9K37 Buk; S-300PS; Scud-B; BM-21 Grad                                  | Strategic defenses and missile/artillery objectives; broaden seeded mission variety.                                       |

The plan includes both the Mi-24 Hind and Mi-28 Havoc (the Hind designation belongs to the Mi-24 family). See the US Army equipment recognition references for [Mi-24](https://odin.t2com.army.mil/WEG/Asset/Mi-24_%28Hind%29_Russian_Attack_Helicopter) and [Mi-28](https://odin.t2com.army.mil/WEG/Asset/Mi-28_%28Havoc%29_Russian_Attack_Helicopter).

v0.20 revises directional aircraft shadows and combat effects. The [combat presentation comparison](../performance-results/2026-12-20-combat-presentation/README.md) records the selected configuration, native shadow measurements and matched destruction screenshots. Warm flashes, sparks, fire and pale-to-warm-gray smoke keep weapons and blast aftermath readable against the desert. Wreck fires expire, trails follow the visible rockets and the scene owns bounded particle resources. Verify the cast silhouette of the fuselage, tail and rotor over flat ground, stepped terrain, rooftops and blast craters, including altitude, pose and sun direction. Retain the game's readable tactical-miniature presentation and measure the resulting GPU workload. See VS-021–VS-024 in the [backlog](../../BACKLOG.md) for the corresponding delivery milestones. Original model geometry, textures and any future externally sourced material must have documented provenance and containerized build/validation tooling.

v0.21 delivers the original Longbow player miniature, BTR-80 and armed UAZ-469 scout variants, and reusable Igla/Strela soldier assets. The [first miniature batch](military-miniatures.md) records the silhouettes, attachment conventions, source references and matched browser screenshots. Infantry encounters follow the current roadmap.

v0.22 delivers the three original hostile helicopter miniatures, with distinct tandem or single cockpits, rotor configurations, weapon attachments and opaque caster shadows. The [air-combat review](air-combat.md) includes the close-up model lineup and ordinary Fine/Extra fine engagement screenshots.

v0.23 deploys all four ground roles with original BMP-2, T-72, T-80, ZSU-23-4 Shilka and Tunguska-M models and the earlier recon/infantry assets. The [ground-combat review](ground-combat.md) records the miniature lineup, recognizable silhouettes, physical support and browser scenarios.

v0.24 completes the scheduled equipment roster with original Osa, Buk, S-300PS, Scud-B and Grad models. See the [strategic miniature review](strategic-combat.md) for the final model lineup and ordinary gameplay evidence.
