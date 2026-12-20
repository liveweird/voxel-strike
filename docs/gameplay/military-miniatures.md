# Military miniature models

Voxel Strike uses original, simplified models that retain characteristic aircraft and vehicle silhouettes at the tactical camera distance. The geometry is authored in TypeScript with Babylon.js primitives. The game uses fictional arcade equipment capabilities and its existing world units.

## First model batch

| Miniature       | Recognition features                                                                                                                              | Model source                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| AH-64D Longbow  | Narrow tandem cockpit, separated engine nacelles, stub wings and pods, chin turret, long tail boom, mast-mounted radar and four-bladed main rotor | `apps/game/src/game/models/apache.ts`                 |
| UAZ-469         | Short bonnet, two-part windscreen, open utility body, four wheels and rear spare. A fictional armed recon variant carries a pintle-mounted gun.   | `apps/game/src/game/models/scout-vehicles.ts`         |
| BTR-80          | Eight wheels, sloped armored bow, low elongated hull and compact rotating turret                                                                  | `apps/game/src/game/models/scout-vehicles.ts`         |
| Igla and Strela | Standing helmeted shoulder-fired missile soldiers with distinct launcher shapes                                                                   | `apps/game/src/game/models/shoulder-fired-soldier.ts` |

The player model retains the existing four-blade main rotor span, independent turret yaw and visual banking parameters. Scout vehicles use the mission seed parity to choose between the BTR-80 (even) and UAZ-469 (odd). They preserve the scout actor's identity, position, movement, 1.25-unit hit radius and combat rules. The infantry factories are ready for a later infantry encounter type. The first batch supplies the infantry assets for their later gameplay integration.

## Construction conventions

- Aircraft face local +Z, with the root at the authoritative flight position. Ground-rooted models face local +Z with the origin on ground level.
- `createModelPartRegistry` parents the original primitives, retains an explicit list of opaque shadow casters and excludes translucent rotor sweeps and glass. Derived pose and rotor animation stay in the presentation layer.
- Player aircraft own their materials. Ground miniatures borrow the scene adapter's shared olive, sand and dark materials and return their root, opaque shadow list, recolorable parts and vehicle weapon attachments. The owning adapter releases instances and the shared materials at scene disposal.
- World positions, damage, movement and replay state come from the authoritative simulation. Slight visual overhang of decorative tail and rotor geometry is intentional within the existing arcade collision approximation. Scout bounds are checked against the approximate existing hit radius. When introducing an actor with different mechanics, version the generation and rules together.
- Test distinctive parts, dimensions, material ownership, opaque shadow registration, animation/reset and disposal with Babylon's headless engine. Inspect the normal in-game view in a real browser at both fine terrain densities.

## Visual provenance

These recognition references informed the original silhouettes. The repository contains original generated geometry and materials, with no imported model files, images or weapon performance data.

- [US Army AH-64D reference](https://api.army.mil/e2/c/downloads/300622.pdf)
- [GRYF Military Technology Museum UAZ-469](https://muzeumgryf.pl/en/eksponaty/uaz-469-en/)
- [US Army ARMOR vehicle recognition reference, September–October 1989](https://www.benning.army.mil/Armor/eARMOR/content/issues/1989/SEP_OCT/ArmorSeptemberOctober1989web.pdf#page=56)
- [BICC Small Arms and Light Weapons Guide, Igla family](https://salw-guide.bicc.de/en/weapon/view/46/igla-sa-16-sa-18)
- [BICC Small Arms and Light Weapons Guide, Strela family](https://salw-guide.bicc.de/en/weapon/view/45/strela-sa-7-sa-14)

## v0.21 visual verification

The reference lineup uses the production miniature factories and directional desert lights in a temporary 1280 × 720 browser scene. At left is the Longbow. The middle foreground shows the UAZ, the right foreground shows the BTR, and the rear displays Igla and Strela respectively. The flat platform provides a clear reference for the model proportions and opaque caster shadows. The lineup fixture is for asset review; only the helicopter and two scout models are deployed in this preview.

![Original miniature lineup](miniature-results/v021/model-lineup.png)

Matched ordinary game views compare v0.20 with the integrated v0.21 candidate in pinned Chromium at Standard camera framing, Relaxed difficulty and rules 1.4. The Fine seed-42 sortie uses the BTR scout, and the Extra fine seed-99 sortie uses the armed UAZ. The ordinary controls follow the moving scout to a clear cannon aim position. The new player model retains the same flight envelope and silhouette scale. The existing approximate actor envelopes, user-facing indicators and targeting behavior are preserved.

| View                 | v0.20                                                                  | v0.21                                                              |
| -------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Fine, aircraft       | ![Baseline aircraft](miniature-results/v021/baseline-fine-apache.png)  | ![Longbow](miniature-results/v021/candidate-fine-apache.png)       |
| Fine, scout          | ![Baseline scout](miniature-results/v021/baseline-fine-scout.png)      | ![BTR-80 scout](miniature-results/v021/candidate-fine-scout.png)   |
| Extra fine, aircraft | ![Baseline aircraft](miniature-results/v021/baseline-extra-apache.png) | ![Longbow](miniature-results/v021/candidate-extra-apache.png)      |
| Extra fine, scout    | ![Baseline scout](miniature-results/v021/baseline-extra-scout.png)     | ![UAZ-469 scout](miniature-results/v021/candidate-extra-scout.png) |

All four ordinary visual comparisons and the model lineup completed with zero browser errors. Eight focused production browser regressions passed, covering training, inertial steering, historical rules 1.2–1.4, collision feedback, live rocket effects, scout destruction and wreck restoration. Model geometry tests verify four opaque main rotor blades reaching ±2.455 units, four- versus eight-wheel signatures, characteristic cockpit and turret parts, original weapon attachments, caster exclusions and material/resource lifetime. Infantry gameplay integration follows in VS-024.

The [second miniature batch](air-combat.md#models-and-crash-presentation) covers the original Mi-24 Hind, Mi-28 Havoc and Ka-50 aircraft, with shared flying-threat presentation and model-specific weapon anchors.

The [third miniature batch](ground-combat.md) covers the original tracked IFV, tanks, anti-aircraft gun and combined gun/missile platform. It deploys the earlier soldier models in the procedural ground roster.

The [fourth miniature batch](strategic-combat.md) covers the original 9K33 Osa, 9K37 Buk, S-300PS, Scud-B and BM-21 Grad strategic systems and their shared ground presentation.
