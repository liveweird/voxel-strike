# Game assets and runtime components

Voxel Strike uses original model assets, procedural artwork and synthesized sounds. Its helicopter and ground models, structure templates, terrain colors, tactical HUD, particle textures and audio cues are authored in the repository. The game's inspiration comes from the flight and tactical mechanics of classic isometric helicopter games and destructible voxel terrain.

| Asset family                                                                       | Source                                                                                                                                           |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| AH-64D Longbow miniature and rotor/flight presentation                             | `apps/game/src/game/models/apache.ts`, `apps/game/src/game/helicopter.ts`, [Apache GLB](../apps/game/src/assets/models/apache.glb)               |
| Structures, pads, tracks and desert terrain                                        | `packages/generation/src/sortie.ts`                                                                                                              |
| Tileable ground and structure material grain                                       | `apps/game/src/game/terrain-material.ts`, `apps/game/src/chunk-geometry.ts`                                                                      |
| Mi-24 Hind, Mi-28 Havoc and Ka-50 hostile helicopter miniatures                    | [Hind GLB](../apps/game/src/assets/models/mi-24.glb), [Havoc GLB](../apps/game/src/assets/models/mi-28.glb), [Ka-50 GLB](../apps/game/src/assets/models/ka-50.glb), `apps/game/src/game/models/enemy-helicopters.ts` |
| BMP-2, T-72, T-80, Shilka and Tunguska-M miniatures | [Runtime GLBs](../apps/game/src/assets/models/), offline factory `apps/game/src/game/models/ground-equipment.ts` |
| 9K33 Osa, 9K37 Buk, S-300PS, Scud-B and BM-21 Grad miniatures | [Runtime GLBs](../apps/game/src/assets/models/), offline factory `apps/game/src/game/models/strategic-equipment.ts` |
| UAZ-469, BTR-80, Igla, Strela and mortar team miniatures | [Runtime GLBs](../apps/game/src/assets/models/), offline factories in `apps/game/src/game/models/` |
| Legacy turret, wave raider, supply crate and parachute, rescue person, retrieval case and allied relay | [Runtime GLBs](../apps/game/src/assets/models/), offline factories in `apps/game/scripts/export-sortie-models.ts` |
| Projectiles and mission indicators | `apps/game/src/game/sortie-visuals.ts` |
| Physical fragments and GPU blast textures                                          | `apps/game/src/debris-effects.ts`                                                                                                                |
| Cannon flashes, tracers, impact sparks, rocket exhaust, blast smoke and wreck fire | `apps/game/src/game/combat-effects.ts`, `apps/game/src/game/mesh-segment.ts`                                                                     |
| Low-hover rotor dust                                                               | `apps/game/src/game/rotor-wash.ts`                                                                                                               |
| Synthesized rotor, weapons and mission cues                                        | `apps/game/src/game/sortie-audio.ts`                                                                                                             |
| HUD, tactical map and typography                                                   | `apps/game/index.html`, `sortie.css`, `tactical-map.ts`                                                                                          |

Aircraft, ground actors and standalone mission props load from 26 editable GLBs. The pinned development container exports these assets from the original mesh factories. Voxel terrain and structures are generated for each sortie. Projectile and indicator geometry, effect textures and synthesized audio are created at runtime.

## Shared miniature scale

The [lineup](gameplay/miniature-results/roster/lineup.png) shows all 18 original models at one orthographic scale in their original paint. Each caption gives the length and height of the visible geometry in game units. The measurements include the weapons and stationary blades. The [before](gameplay/miniature-results/roster/flight-before.png) and [after](gameplay/miniature-results/roster/flight.png) views use the same staged airfield, desert lighting and standard flight camera, cropped from a 1920 × 1080 frame.

The [factory scale factors](../apps/game/src/game/models/miniature-scale.ts) apply to the model and its attachments once during construction. The exported GLBs carry the revised dimensions. The game and Model Viewer both load them without another scale adjustment. [Rules 1.36.0](gameplay/combat.md#enemy-helicopter-hits) cover the resized Hind and Havoc. [Rules 1.37.0](gameplay/combat.md#apache-and-ground-model-hits) extend this pass to the Ka-50, Apache and all 14 original ground models. Animated blades can extend outside the hit spheres.

The [vehicle hit boxes](gameplay/combat.md#vehicle-hit-boxes) in rules 1.38.0 follow the hull, swivel and angled launchers. The [overlay](gameplay/miniature-results/roster/hit-volumes.png) uses individual scales for legibility. The [comparison](gameplay/miniature-results/roster/hit-comparison.png) shows all 18 at a shared scale with the previous vehicle spheres.

Rules 1.39.0 add [compound helicopter hits](gameplay/combat.md#helicopter-hit-boxes). The [updated overlay](gameplay/miniature-results/roster/airframe-hit-volumes.png) shows the 18 deployed GLBs in their neutral poses. The [shared-scale comparison](gameplay/miniature-results/roster/airframe-hit-comparison.png) includes the old helicopter spheres. Check the airframe profiles against the shipped GLBs after changing scale, attachments or pivots.

Rules 1.40.0 complete the original roster with [Igla and Strela hit boxes](gameplay/combat.md#infantry-hit-boxes). The [18-model overlay](gameplay/miniature-results/roster/infantry-hit-volumes.png) shows 148 boxes. Orange outlines mark the infantry launchers and swiveling assemblies. The [comparison](gameplay/miniature-results/roster/infantry-hit-comparison.png) adds the two former infantry spheres. These views fit each model individually.

| Models | Change from the first individual rebuilds |
| --- | --- |
| Apache, Hind, Havoc, Black Shark | −15%, +15%, +7.5%, +5% respectively. Added access panels, engine vents and landing gear detail to the existing mesh groups. |
| UAZ-469, Igla and Strela | UAZ −15%, infantry −18%. The crew and infantry share head, helmet, skin and clothing details. Simpler curved surfaces cut the infantry pair from 20,548 to 10,660 triangles. |
| BTR-80, BMP-2, T-72 and T-80 | Same scale. Revised deck vents, hatch outlines, circular rims on the T-72 and segmented armor on the T-80 distinguish the silhouettes from above. |
| Shilka, Tunguska-M, Osa, Buk and Grad | Same scale. Revised grille spacing, deck trim, tube bands and hood vents improve visibility from the flight camera. |
| S-300PS and Scud-B | +10% with shorter overhangs and a repositioned rear tandem to fit the 1.75-unit pads. Width and height grow 10%, overall length grows from 3.17 to 3.37 units. |

With one of each model and rotor blur disabled, the 18 models use 199,664 triangles across 550 meshes, down from 202,204 triangles across 550 meshes. The individual comparisons and file sizes below document the earlier rebuilds before this shared pass.

## Muzzle and launch markers

The [Model Viewer comparison](gameplay/miniature-results/roster/muzzles.png) shows all 184 markers on the 19 shipped models. Enable **Muzzles** to draw amber crosshairs at the firing points. Enable **Hit volumes** separately to compare them with the direct-hit boxes. Markers stay visible through the model, so orbit to check depth or to separate points that overlap in projection.

The initial audit compared 28 points on the original 18 models with the ends of the loaded meshes, after scaling and pivot conversion. Four points were recessed. The Apache launch point moved forward 0.0119 game units to the center rocket tube face. The T-72 and T-80 points moved forward 0.0015 each to meet the dark bore faces. The Grad point moved 0.01 along the tilted tube from the recessed disk to the lip. The other 24 points matched their geometry. The mortar team retains its [tube alignment](gameplay/combat.md#mortar-team-hit-boxes).

| Model | Markers per model | Where to look |
| --- | ---: | --- |
| AH-64D | 25 | Chin gun, 16 rocket tubes and eight guided missile rails |
| Mi-24 | 23 | Chin gun, 18 rocket tubes and four missile rails |
| Mi-28, Ka-50 | 27 | Chin or side gun, 18 rocket tubes and eight missile rails |
| UAZ-469, BTR-80 | 1 | Main barrel tip |
| BMP-2 | 2 | Autocannon and roof missile launcher |
| T-72, T-80 | 2 | Tank gun and roof machine gun |
| Shilka | 4 | Four individual gun barrels |
| Tunguska-M | 12 | Four gun barrels and eight missile tubes |
| Igla, Strela, mortar team | 1 | Launcher or tube opening |
| Osa | 6 | Three cap centers on each side |
| Buk | 4 | Four missile noses |
| S-300PS | 4 | Center of each vertical lid |
| Scud-B | 1 | Rocket nose |
| Grad | 40 | Four rows of ten tubes |

Rules 1.43.0 use the [aircraft](../apps/game/src/game/models/helicopter-launches.ts) and [ground](../apps/game/src/game/models/ground-muzzle-layout.ts) layouts in the same order as the loaded rig markers. Aircraft alternate left and right before moving to the next pair. Shilka and Tunguska-M fire the lower pair then the upper pair. Osa cycles through center, outer and inner pairs. Buk starts with the inner missiles. S-300PS alternates across each row. Single-barrel weapons reuse one point.

In the firing preview, select a weapon and use **Fire once** to advance one position or **Auto fire** to repeat the sequence. **Stop** leaves a white ring at the last firing point, even when **Muzzles** is off. Switching weapons preserves each sequence. **Reset view** or changing the model clears them all. Try Apache rockets to compare [the first tube](gameplay/miniature-results/roster/firing-preview.png) with [the next tube on the opposite pod](gameplay/miniature-results/roster/firing-preview-next.png).

The viewer groups 134 GLB markers and 50 additional points into 31 weapon groups. It places the additional points on the modeled openings of the BMP-2 launcher, both tank roof guns, eight Tunguska-M missile tubes and the other 39 Grad tubes. Grad alternates left and right from the center outward. The preview slows the effects for inspection and ignores ammunition limits. Sorties still use the [active loadout and firing rules](gameplay/combat.md#weapons-and-resources). Tunguska-M uses its guns, and Scud-B and Grad remain passive targets.

## Apache miniature

The [Longbow concept](gameplay/concept-art/ah-64d-longbow.png) and the supplied ComfyUI model `ah64longbow.glb` informed the proportions of the cockpit, engines, radar and weapon stations. Viewed along the leveled rotor axes, the reference's tail veers off center and the wing stores sit at different longitudinal positions. The [Apache factory](../apps/game/src/game/models/apache.ts) builds the body from [chamfered cross sections](../apps/game/src/game/models/airframe.ts) and uses the same dimensions for both sides. The tail rotor remains offset on the fin. The downloaded mesh and textures are not bundled or required for export.

The [three-quarter comparison](gameplay/concept-art/ah-64d-before-after.png) and [front view](gameplay/concept-art/ah-64d-front.png) show the previous model on the left and the revised model on the right, with rotor blur hidden. The exported asset grew from 322,532 to 445,624 bytes and from 6,970 to 10,490 triangles including rotor effects. Small fixed details share meshes by material. The cannon anchor stays at the barrel tip. The launch anchor now meets the center tube face.

## Hind miniature

The [Hind concept](gameplay/concept-art/mi-24-hind.png) and orthographic views of the supplied ComfyUI model `mi24hind.glb` guided the [Mi-24 airframe](../apps/game/src/game/models/hind.ts). The supplied mesh combines the rotors and body, with a bend behind the cabin and uneven wing mounts. The rebuilt model uses a centered boom and mirrors the engines, wings, stores and main gear. The three-bladed tail rotor sits to one side of the fin. The five main blades rotate on a separate pivot. The original gun muzzle position is unchanged. Export requires only the repository sources.

The [three-quarter comparison](gameplay/concept-art/mi-24-before-after.png) and [front view](gameplay/concept-art/mi-24-front.png) show the previous model on the left and the revised model on the right, with rotor blur hidden. Including rotor effects, the GLB grew from 204,000 bytes and 2,052 triangles to 338,040 bytes and 7,076 triangles. The model uses 40 meshes and six materials.

## Havoc miniature

The [Mi-28A concept](gameplay/concept-art/mi-28-havoc.png) and leveled views of the supplied ComfyUI model `mi28havoc.glb` guided the [Havoc airframe](../apps/game/src/game/models/havoc.ts). The supplied mesh joins the rotors to the body and includes a bent tail, uneven wing mounts and extra wheels. The rebuilt miniature places the two stepped cockpits, nose radome, optic and tail boom on one centerline. Both sides use the same dimensions for the nacelles, wings, stores and main gear. The five main blades and four tail blades turn on separate pivots. The gun muzzle retains its gameplay position.

The [three-quarter comparison](gameplay/concept-art/mi-28-before-after.png) and [front view](gameplay/concept-art/mi-28-front.png) show the previous model on the left and the revised model on the right, with rotor blur hidden. Including rotor effects, the GLB grew from 143,088 bytes and 1,792 triangles to 351,844 bytes and 6,648 triangles. It uses 40 meshes and six materials. Export requires only the repository sources.

## Black Shark miniature

The [Ka-50 concept](gameplay/concept-art/ka-50-black-shark.png) and leveled views of the supplied ComfyUI model `ka50blackshark.glb` guided the [Black Shark airframe](../apps/game/src/game/models/black-shark.ts). The supplied 699,808-triangle mesh joins both rotors to the body and has a bent tail, staggered wing stores and extra undercarriage beneath the boom. The rebuilt miniature aligns the cockpit, mast and tail on one centerline and mirrors the engines, wings, stores, main gear and stabilizer tips. Two three-bladed rotors turn in opposite directions on separate pivots along the same shaft. The Ka-50 has no tail rotor. The side cannon retains its gameplay muzzle position.

The [three-quarter comparison](gameplay/concept-art/ka-50-before-after.png) and [front view](gameplay/concept-art/ka-50-front.png) show the previous model on the left and the revised model on the right, with rotor blur hidden. Including rotor effects, the GLB grew from 89,436 bytes and 940 triangles to 335,296 bytes and 6,028 triangles. It uses 38 meshes and six materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## UAZ-469 miniature

The [crewed UAZ concept](gameplay/concept-art/uaz-469-armed.png) and leveled views of the supplied ComfyUI model `uaz469.glb` guided the [UAZ factory](../apps/game/src/game/models/uaz-469.ts). The supplied model has a single 699,986-triangle mesh. Its sides flare unevenly toward the rear, and the gun sits off center. The new [runtime GLB](../apps/game/src/assets/models/uaz-469.glb) uses mirrored wheel positions and fenders, a centered pintle and an upright spare mounted flat against the tailgate. The driver stays at the wheel while the gunner turns with the weapon. The muzzle and windup anchors retain their original positions.

The [three-quarter comparison](gameplay/concept-art/uaz-469-before-after.png) and [rear view](gameplay/concept-art/uaz-469-rear.png) show the previous model on the left and the revised model on the right. The GLB grew from 73,492 bytes and 1,800 triangles to 400,728 bytes and 7,658 triangles. It uses 25 meshes and seven materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## BTR-80 miniature

The [BTR-80 concept](gameplay/concept-art/btr-80.png) and leveled views of the supplied ComfyUI model `btr80.glb` guided the [BTR-80 factory](../apps/game/src/game/models/btr-80.ts). The supplied model combines the hull and turret in a single 699,860-triangle mesh. Its wheels vary in size and alignment. The [runtime GLB](../apps/game/src/assets/models/btr-80.glb) pairs eight equal wheels across four axles, with a wider gap for the two-part side doors. The hull slopes inward above the wheel arches and rises to a pointed bow. The turret turns independently and retains the original muzzle and windup positions.

The [three-quarter comparison](gameplay/concept-art/btr-80-before-after.png) and [side view](gameplay/concept-art/btr-80-side.png) show the previous model on the left and the revised model on the right. The GLB grew from 40,608 bytes and 580 triangles to 543,108 bytes and 8,728 triangles. It uses 24 meshes and six materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## BMP-2 miniature

The [BMP-2 concept](gameplay/concept-art/bmp-2.png) and leveled views of the supplied ComfyUI model `bmp2.glb` guided the [BMP-2 factory](../apps/game/src/game/models/bmp-2.ts). The supplied model combines the turret and hull in a single 699,876-triangle mesh. Its wheel diameters and axle heights vary along the tracks. The rebuilt [runtime GLB](../apps/game/src/assets/models/bmp-2.glb) uses mirrored tracks, six evenly spaced road wheels per side, raised front sprockets and rear idlers. The driver’s hatch and engine grille occupy opposite sides of the sloped bow. The roof launcher turns with the autocannon on the original pivot. Only the autocannon has a gameplay muzzle.

The [three-quarter comparison](gameplay/concept-art/bmp-2-before-after.png) and [side view](gameplay/concept-art/bmp-2-side.png) show the previous model on the left and the revised model on the right. The GLB grew from 48,068 bytes and 652 triangles to 561,372 bytes and 9,896 triangles. It uses 32 meshes and six materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## T-72 miniature

The [T-72A concept](gameplay/concept-art/t-72.png) and leveled views of the supplied ComfyUI model `t72.glb` guided the [T-72 factory](../apps/game/src/game/models/t-72.ts). The supplied model joins the hull and turret in a single 699,922-triangle mesh. Its gun points off the hull centerline, and its wheel sizes vary along the tracks. The rebuilt [runtime GLB](../apps/game/src/assets/models/t-72.glb) pairs six equal spoked wheels on each side between raised front idlers and toothed rear sprockets. The marker on the straight main gun now meets the dark bore face. The searchlight, roof machine gun and rear stowage turn with the rounded turret.

The [three-quarter comparison](gameplay/concept-art/t-72-before-after.png) and [side view](gameplay/concept-art/t-72-side.png) show the previous model on the left and the revised model on the right. The GLB grew from 91,744 bytes and 1,072 triangles to 667,832 bytes and 12,304 triangles. It uses 31 meshes and six materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## T-80 miniature

The [T-80U concept](gameplay/concept-art/t-80.png) and overhead, side and end views of the supplied ComfyUI model `t80.glb` guided the [T-80 factory](../apps/game/src/game/models/t-80.ts). The supplied model has a single 699,920-triangle mesh. Its tracks diverge toward the rear and the gun points off the hull centerline. The [runtime GLB](../apps/game/src/assets/models/t-80.glb) has parallel tracks, six evenly spaced solid-faced wheels per side and a straight gun. Five armor wedges and short rubber flaps on each cheek turn with the turret. The original pivot stays in place. The muzzle marker now meets the dark bore face.

The [three-quarter comparison](gameplay/concept-art/t-80-before-after.png) and [side view](gameplay/concept-art/t-80-side.png) show the previous model on the left and the revised model on the right. The GLB grew from 54,528 bytes and 700 triangles to 772,136 bytes and 13,900 triangles. It uses 32 meshes and six materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## ZSU-23-4 Shilka miniature

The [Shilka concept](gameplay/concept-art/zsu-23-4-shilka.png) and overhead, side and end views of the supplied ComfyUI model `shilka.glb` guided the [Shilka factory](../apps/game/src/game/models/zsu-23-4.ts). The supplied model joins the entire vehicle in one 699,970-triangle mesh. Its tracks diverge and the gun cluster points off the hull centerline. The [runtime GLB](../apps/game/src/assets/models/zsu-23-4.glb) has parallel tracks and six evenly spaced wheels per side. The four barrels stay level at their original firing positions. The roof hatch and raised dish sit on opposite sides of the turret and turn with it.

The [three-quarter comparison](gameplay/concept-art/zsu-23-4-before-after.png) and [side view](gameplay/concept-art/zsu-23-4-side.png) show the previous model on the left and the revised model on the right. The GLB grew from 53,080 bytes and 756 triangles to 685,800 bytes and 12,144 triangles. It uses 32 meshes and six materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## 2K22 Tunguska-M miniature

The [Tunguska-M concept](gameplay/concept-art/2k22-tunguska-m.png) and overhead, side and end views of the supplied ComfyUI model `tunguska.glb` guided the [Tunguska-M factory](../apps/game/src/game/models/tunguska.ts). The supplied model has a single 699,960-triangle mesh. Its launcher banks differ in length, angle and fore-aft position. The [runtime GLB](../apps/game/src/assets/models/2k22-tunguska-m.glb) has four parallel canisters on each side of the turret. The front tracking dome and curved rear search radar turn with the guns. The original turret pivot and all four muzzle positions are unchanged.

The [three-quarter comparison](gameplay/concept-art/2k22-tunguska-m-before-after.png) and [side view](gameplay/concept-art/2k22-tunguska-m-side.png) show the previous model on the left and the revised model on the right. The GLB grew from 65,420 bytes and 908 triangles to 837,000 bytes and 15,338 triangles. It uses 32 meshes and five materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## Igla infantryman

The [Igla concept](gameplay/concept-art/igla.png) and projections of the supplied ComfyUI model `igla.glb` guided the [infantry figure](../apps/game/src/game/models/infantry-figure.ts) and [launcher factory](../apps/game/src/game/models/shoulder-fired-soldier.ts). The supplied mesh combines the figure and launcher in 699,766 triangles. The [runtime GLB](../apps/game/src/assets/models/igla.glb) keeps the staggered stance and two-handed grip, levels both soles and places the straight tube on the soldier’s left shoulder to preserve the game’s original muzzle position. The whole figure turns to aim. The skin, gloves and webbing keep their colors as the uniform changes with the biome.

The [three-quarter comparison](gameplay/concept-art/igla-before-after.png) and [launcher profile](gameplay/concept-art/igla-profile.png) show the previous model on the left and the revised model on the right. The GLB grew from 42,428 bytes and 1,056 triangles to 305,204 bytes and 10,142 triangles. It uses 19 meshes and seven materials. Export requires only the repository sources. The supplied mesh and textures are excluded from the game.

## Strela infantryman

The supplied ComfyUI model `strela.glb` combines the soldier and launcher in one 699,854-triangle mesh. Its side profile and the [Strela concept](gameplay/concept-art/strela.png) guided the proportions of the khaki tube, open sights and flared bell. The [launcher factory](../apps/game/src/game/models/shoulder-fired-soldier.ts) aligns the tube and bell on a single axis. The [shared infantry figure](../apps/game/src/game/models/infantry-figure.ts) brings both hands closer to the shoulder for the shorter launcher and plants both boots flat. The launcher sits on the left shoulder to keep the original muzzle position as the figure turns. The uniform changes with the biome while the skin and launcher retain their colors.

The [three-quarter comparison](gameplay/concept-art/strela-before-after.png) and [launcher profile](gameplay/concept-art/strela-profile.png) show the previous model on the left and the revised model on the right. The [runtime GLB](../apps/game/src/assets/models/strela.glb) grew from 42,496 bytes and 1,056 triangles to 313,200 bytes and 10,406 triangles. It uses 20 meshes and six materials. The export needs only repository sources and includes none of the downloaded geometry or textures.

## 9K33 Osa miniature

The [Osa concept](gameplay/concept-art/9k33-osa.png) and projections of the supplied ComfyUI model `osa.glb` guided the [Osa factory](../apps/game/src/game/models/osa.ts). The supplied mesh combines the vehicle and its skewed upper assembly in 699,842 triangles. The rebuild puts six wheels on three evenly spaced axles and seats the turntable above the cabin and deck fittings.

Both banks share one inclination and front plane. Each carries three rectangular canisters. The tracking antenna and curved search reflector share the centerline, and the complete assembly turns around the original pivot. The firing point remains on the middle lid of the bank at negative X. The [front](gameplay/concept-art/9k33-osa-front.png), [overhead](gameplay/concept-art/9k33-osa-top.png) and [three-quarter](gameplay/concept-art/9k33-osa-before-after.png) comparisons show the previous model on the left and the revised model on the right.

The [runtime GLB](../apps/game/src/assets/models/9k33-osa.glb) grew from 49,132 bytes and 652 triangles to 1,042,048 bytes and 15,774 triangles. It uses 31 meshes and six materials. The export uses only repository sources and includes none of the downloaded geometry or textures.

## 9K37 Buk miniature

The [Buk factory](../apps/game/src/game/models/buk.ts) follows the [concept art](gameplay/concept-art/9k37-buk.png) and projections of the supplied `buk.glb`. The source combines a tilted chassis and uneven missile rack in one 699,894-triangle mesh. The rebuilt hull sits level on mirrored tracks with six road wheels per side. The rounded radar cover sits on the centerline below four evenly spaced missiles that share a single incline.

The cabin and rack turn together around the original pivot. The visual launch point retains its horizontal position and rises to meet the second missile's nose. The [front](gameplay/concept-art/9k37-buk-front.png), [overhead](gameplay/concept-art/9k37-buk-top.png) and [three-quarter](gameplay/concept-art/9k37-buk-before-after.png) comparisons show the previous model on the left and the rebuild on the right.

The [runtime GLB](../apps/game/src/assets/models/9k37-buk.glb) grew from 59,648 bytes and 844 triangles to 812,608 bytes and 14,196 triangles. It uses 32 meshes and seven materials. The export uses only repository sources and includes none of the downloaded geometry or textures.

## S-300PS miniature

The [S-300PS factory](../apps/game/src/game/models/s-300ps.ts) follows the [concept art](gameplay/concept-art/s-300ps.png) and projections of the supplied `s300.glb`. The source combines the tilted truck and launcher in a single 699,756-triangle mesh. The rebuilt chassis sits on four mirrored pairs of tires. The cab stays offset to leave room for the lower engine cover. The Osa and S-300PS share the same [tread and hub geometry](../apps/game/src/game/models/offroad-wheels.ts) at different scales.

The four upright canisters form a square centered over the rear two axles. Their swivel clears the equipment shelter throughout a full turn. All four visual launch points follow their lid centers at the original height. The [side](gameplay/concept-art/s-300ps-side.png), [overhead](gameplay/concept-art/s-300ps-top.png) and [three-quarter](gameplay/concept-art/s-300ps-before-after.png) comparisons show the previous model on the left and the rebuild on the right.

The [runtime GLB](../apps/game/src/assets/models/s-300ps.glb) grew from 52,064 bytes and 764 triangles to 957,624 bytes and 16,728 triangles. It uses 31 meshes and seven materials. The export uses only repository sources and includes none of the downloaded geometry or textures.

## Scud-B miniature

The [Scud-B factory](../apps/game/src/game/models/scud-b.ts) follows the [concept art](gameplay/concept-art/scud-b.png) and projections of the supplied `scud.glb`. The source combines the truck and its leaning rocket in one 699,796-triangle mesh. The rebuild shares the [eight-wheel chassis](../apps/game/src/game/models/maz-chassis.ts) with the S-300PS. Two matching cab pods flank a central channel, and low equipment lockers run along both sides of the deck.

The rocket and open cradle share one incline along the truck's centerline. The original upper pivot stays in place and the tip anchor follows the reshaped nose. The Scud-B remains a passive objective. The [front](gameplay/concept-art/scud-b-front.png), [overhead](gameplay/concept-art/scud-b-top.png) and [three-quarter](gameplay/concept-art/scud-b-before-after.png) comparisons show the previous model on the left and the rebuild on the right.

The [runtime GLB](../apps/game/src/assets/models/scud-b.glb) grew from 38,136 bytes and 528 triangles to 752,128 bytes and 12,190 triangles. It uses 28 meshes and six materials. The export uses only repository sources and includes none of the downloaded geometry or textures.

## BM-21 Grad miniature

The [Grad factory](../apps/game/src/game/models/bm-21-grad.ts) uses the [concept art](gameplay/concept-art/bm-21-grad.png) and projections of the supplied `grad.glb` as references. The download combines the tilted rack and uneven wheels in one 699,968-triangle mesh. The rebuilt truck has three level axles, a long hood and a split windshield. A single upright spare sits beside a locker behind the cab.

The centered rack holds four rows of ten parallel tubes with recessed openings at both ends. The bottom row clears the cab roof. The upper pivot stays in place and the visual tip anchor sits in the fifth opening of the top row. The Grad remains a passive objective. The [front](gameplay/concept-art/bm-21-grad-front.png), [side](gameplay/concept-art/bm-21-grad-side.png) and [three-quarter](gameplay/concept-art/bm-21-grad-before-after.png) comparisons show the previous model on the left and the rebuild on the right.

The [runtime GLB](../apps/game/src/assets/models/bm-21-grad.glb) grew from 52,788 bytes and 732 triangles to 828,028 bytes and 17,680 triangles. It uses 25 meshes and six materials. The export uses only repository sources and includes none of the downloaded geometry or textures.

## Editing models in Blender

The game reads the tracked files in `apps/game/src/assets/models/`. The Apache appears in sorties and the flight range. Each enemy aircraft appears in the sorties that select its variant.

1. Import the file with **File → Import → glTF 2.0**. Save a local Blender project if you want to keep Blender-specific edits. [Blender glTF manual](https://docs.blender.org/manual/en/latest/addons/scene_gltf2.html)
2. Keep the model at its imported scale and orientation. Preserve the named nodes and their hierarchy so the runtime can animate the rig.
3. Export **glTF Binary (.glb)** with the meshes, materials and empty nodes. Embed any images and leave animations, skins and compression off for these rigid models. Replace the corresponding file in `apps/game/src/assets/models/` and reload the game.

- **UAZ** — keep the ground-level root `scout-uaz-469` and its swivel `scout-swivel-uaz-469`. Put `scout-weapon-anchor-uaz-469`, `scout-windup-anchor-uaz-469` and all gunner meshes under the swivel. Keep the driver under the vehicle root.
- **Apache** — keep `helicopter-root` above `helicopter-attitude`. The two rotor pivots `main-rotor` and `tail-rotor`, and the turret `nose-turret`, are direct children of the attitude node. Keep `helicopter-cannon-muzzle` below the turret and all tube and rail markers below the attitude node. The first rocket retains the legacy name `helicopter-missile-launch`. Use `helicopter-rocket-launch-2` through `-16` and `helicopter-missile-rail-1` through `-8` for the rest. On each enemy helicopter keep the numbered `rocket-launch-` and `missile-launch-` markers under the body.
- **Hind** — keep `enemy-mi24-root` above `enemy-mi24-body`. The rotor pivots `enemy-mi24-mi24-main-rotor` and `enemy-mi24-mi24-tail-rotor` are direct children of the body. Keep `enemy-mi24-mi24-main-rotor-blur` and `enemy-mi24-mi24-tail-rotor-blur` below their corresponding pivots, and keep the muzzle `enemy-mi24-weapon-anchor` below the body.
- **Havoc** — keep `enemy-mi28-root` above `enemy-mi28-body`. The rotor pivots `enemy-mi28-mi28-main-rotor` and `enemy-mi28-mi28-tail-rotor` are direct children of the body. Keep `enemy-mi28-mi28-main-rotor-blur` and `enemy-mi28-mi28-tail-rotor-blur` below their corresponding pivots, and keep the muzzle `enemy-mi28-weapon-anchor` below the body.
- **Ka-50** — keep `enemy-ka50-root` above `enemy-ka50-body`. The coaxial pivots `enemy-ka50-ka50-main-rotor-lower` and `enemy-ka50-ka50-main-rotor-upper` are direct children of the body. Keep `enemy-ka50-ka50-main-rotor-lower-blur` and `enemy-ka50-ka50-main-rotor-upper-blur` below their corresponding pivots, and keep the muzzle `enemy-ka50-weapon-anchor` below the body.

- **Other ground equipment** — preserve the node names ending in `:ground-root`, `:ground-swivel` for vehicles with a turret, and `:ground-muzzle`. The muzzle belongs below the swivel, or below the root for infantry. Preserve the numbered `:ground-muzzle-N` suffixes on all additional barrels and launchers in firing order. Keep `ground-windup` under the BTR-80 swivel. The `wreck-` mesh-name prefix identifies parts to recolor on destruction.
- **Legacy actors and standalone mission props** — keep the `asset-root` node and its meshes. Preserve `turret-swivel-model-instance` on the legacy turret and `allied-relay-panel` on the relay.

The renderer requests the models required by the selected sortie, including supplies and reinforcements that can appear later. Restarts and later sorties in the same scene reuse loaded templates. A missing or invalid required model blocks deployment and shows the asset name. Load failures during a new deployment leave the active sortie available and can be retried. The named anchors position visible weapon effects. Collision, damage and replay use simulation state.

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
