# Combat sandbox

The first combat sandbox adds a cannon, a straight-flying rocket, finite ammunition and fuel, armor, supply pickups and a stationary ground turret. The player flies by the existing terrain-following rules. A pointer selects an aim point on the visible battlefield; a gamepad can select a forward point using the independent aim heading.

## Authority and tick order

The combat session is the gameplay entry point. Its input identifies the next 60 Hz tick, the player and a flight input plus an optional three-dimensional aim point. Validate the command at the boundary before state changes. The session owns flight, resources, projectiles, actors, interaction progress, and terminal state. The terrain port reads and edits the authoritative voxel world. Babylon and Havok consume committed state and events for rendering, camera, collision proxies and effects.

Each simulation tick advances flight and debits one fuel tick. Drain one pending structural-support evaluation before advancing existing projectiles in stable order, resolve impacts and commit their effects immediately. Process cannon fire and rocket launches, then enemy actions. A projectile launched on this tick starts traveling on the next tick. Apply eligible supply interactions and adjudicate failure after all actions have resolved. Later actions see occupancy changes made earlier in the tick. A terminal session no longer advances gameplay.

## Weapons and resources

New deployments use rules 1.43.0. On each shot the simulation transforms the selected [muzzle or launch marker](../assets.md#muzzle-and-launch-markers) using the vehicle’s position, heading, pitch, bank and turret angle. Cannon traces, projectile motion, flashes and positional enemy sounds share that starting point. The mortar’s arc starts at the tube opening. Rules through 1.42.0 preserve the original trajectories for saved commands and shared links.

Each shooter advances to the next barrel, tube or rail only on firing. A cooldown, incomplete lock or full projectile pool leaves the same point ready. Rockets and guided missiles cycle independently. Both guided modes share the missile rails. A save restores the sequence by replaying the recorded commands.

The cannon traces a segment from the chin gun to the aim point at its configured range. The first solid voxel or actor hit volume wins. Terrain wins equal-distance ties. Cannon impacts on terrain use a small localized blast. A rocket advances a swept segment each tick and explodes at the first hit. A finite lifetime and a cap on active projectiles bound the workload. Held fire respects integer-tick cooldowns. Consume ammo only when a shot or launch occurs.

When a pointer selects a live hostile, the reticle displays `CANNON CLEAR`, `CANNON BLOCKED` or `CANNON OUT OF RANGE`. The read-only cue uses the latest committed aircraft position, current terrain and actor geometry, and the deployed rules' muzzle offset and cannon range. It samples the target again after the camera moves so a turn cannot leave the preview aiming at an old wing or tail position. Weapon input remains independent of the cue.

Blast damage to actors is evaluated using pre-explosion cover and a configured distance falloff. Then the world commits material-aware voxel removal and structural collapse. Apply actor damage once, including potential self-damage. A terrain edit updates sightlines and flight clearance immediately. The renderer rebuilds dirty meshes and their colliders before emitting physical fragments and dust.

Armor, ammo and fuel ticks are nonnegative integers. Fuel represents remaining flight time at the fixed simulation rate. A supply pickup requires low hover, proximity, stable movement, and held interaction for its configured number of ticks. It completes once, clamping granted resources to their capacities. Terminal loss occurs when armor or fuel reaches zero after supply processing.

The cockpit advisory highlights one low resource in priority order. Armor at or below 30% of capacity takes precedence, followed by fuel at or below 60 simulation seconds, cannon ammunition at or below 10% of capacity, then rockets at or below two rounds. The nearest uncollected cache with a positive grant for that resource is selected from the current snapshot and deployed definitions. A camera-relative arrow, rounded distance and outlined teal cache marker indicate the route, including when the compact HUD hides its map. When no eligible cache remains, the advisory reports resupply unavailable. These are presentation thresholds; resource accounting and mission objectives follow the deployed rules. The debrief reports consumed caches alongside the remaining resources.

## Mortar team hit boxes

Since rules 1.42.0, the [mortar team](miniature-results/roster/mortar-hit-volumes.png) has 16 boxes. Eight cover the two crew members, six follow the sloping bipod legs, one follows the tilted tube and one covers the baseplate. The team turns as a unit and keeps its last heading after firing. The tube center is the default aim point. A shot through overlapping boxes damages the team once.

The [side view](miniature-results/roster/mortar-alignment-side.png) shows the tube running from the plate center to the amber cross. The cross marks the muzzle node loaded from the GLB. The [shared layout](../../apps/game/src/game/models/mortar-layout.ts) determines the tube length, tilt and bipod position for both the exporter and the hit boxes. Rules 1.41.0 retain the previous tilt and bipod boxes for replay compatibility.

The [profile](../../apps/game/src/game/infantry-hit-boxes.ts) is relative to the ground in both placements. The regular infantry slot keeps its center 0.55 units above the ground and the sector defender keeps its 0.65-unit offset. Even counting overlaps twice, the boxes occupy at least 76% less volume than the former regular sphere and 85% less than the sector sphere. Ground support and blast damage are unchanged. Rules 1.40.0 and earlier retain the original spheres.

## Infantry hit boxes

Rules 1.40.0 introduced the Igla and Strela [infantry profiles](../../apps/game/src/game/infantry-hit-boxes.ts) with 15 boxes each. Eleven cover the soldier and four cover the launcher, including the Igla's long forward end or the Strela's flared rear. The entire profile turns toward the player during aiming and keeps its last heading after firing. The torso is the default aim point. Pointer fire can target any exposed box, and an impact damages the soldier once.

The [overlay](miniature-results/roster/infantry-hit-volumes.png) shows all 18 models. The [comparison](miniature-results/roster/infantry-hit-comparison.png) adds the spheres from rules 1.39.0. Counting overlapping regions once, the Igla volume falls from 1.317 to 0.141 cubic units and the Strela volume from 0.951 to 0.140. These are three-dimensional volumes. The area a shot can hit depends on the angle. A direct shot can pass between the boots, though a nearby blast can still damage the soldier. Earlier saves retain their original hit geometry.

## Helicopter hit boxes

Rules 1.39.0 introduced [airframe profiles](../../apps/game/src/game/helicopter-hit-boxes.ts) with 16 boxes each for the AH-64D, Mi-28 and Ka-50, and 15 for the Mi-24. The boxes cover the fuselage, cockpit, engines, short wings, stores, landing gear, fixed mast, tail surfaces and weapons. The Apache chin gun turns about its own pivot. Spinning blades and blur discs do not register hits.

The simulation updates yaw, pitch and bank at each fixed tick. Direct fire, pointer selection and the cannon cue use the posed boxes. Incoming rounds trace against the Apache boxes and terrain, with terrain winning ties. Overlapping boxes register once. Guided weapons still aim at the aircraft center. Flight clearance, blast damage, armor and the 14 ground profiles are unchanged.

The [overlay](miniature-results/roster/airframe-hit-volumes.png) shows the fit and the [comparison](miniature-results/roster/airframe-hit-comparison.png) shows the previous spheres at a common scale. Even counting box overlaps twice, the new volumes are at least 78% smaller on the Apache, 85% on the Hind, 87% on the Havoc and 88% on the Black Shark. The visible target area varies with shot angle. Some space between wheels and around curved parts remains inside the boxes.

## Enemy helicopter hits

In rules 1.37.0 and 1.38.0 the Mi-24 Hind has a 2.43-unit hit radius, the Mi-28 Havoc a 2.42-unit radius and the Ka-50 a 2.41-unit radius. Pointer selection, cannon previews and projectile traces share the same sphere centered at the authoritative aircraft position. Each radius rounds the farthest rigid GLB vertex up to the next hundredth of a game unit. The spinning rotor tips do not determine the radius.

Rules 1.36.0 retain the same Hind and Havoc radii and a 2.25-unit Ka-50. Earlier rules keep the original 2.25-unit sphere for all three variants.

## Apache and ground model hits

In rules 1.37.0 and 1.38.0 the Apache uses two overlapping spheres for incoming direct hits. The 1.89-unit body sphere covers the gun through its full swivel. A 1.29-unit sphere sits 2.60 units behind and 0.20 above the flight center, following the aircraft's yaw. It covers the tail boom, fin and rear wheel throughout banking and pitching. Both spheres participate in the same nearest-impact test with terrain. Rules before 1.37 use one 1.80-unit sphere.

### Vehicle hit boxes

Rules 1.38 use [55 oriented boxes](../../apps/game/src/game/vehicle-hit-boxes.ts) across the 12 original vehicles. Each hull has its own box. Cabs, guns, radar dishes, launchers and other exposed parts use additional boxes. The [side views](miniature-results/roster/hit-volumes.png) show the fit. The [common-scale comparison](miniature-results/roster/hit-comparison.png) includes the old standard spheres as dashed circles.

Each vehicle occupies at least 78% less hit volume than its previous standard sphere. For example, the T-72 drops from 44.00 cubic units to less than 5.27. This upper bound adds the volumes of all four boxes, counting overlaps twice. The reduction in projected target area depends on the shot angle.

The simulation sets heading, road pitch and turret rotation at each fixed tick. The renderer and weapon traces read that pose even after skipped frames or a reload. Convoy boxes follow grades up to ±0.35 radians. The picked surface guides pointer fire and the cannon preview, so a visible turret can be hit over cover. Guided missiles and target markers track the hull center. A hit on any box damages the same actor. Overlapping boxes only register once.

Snapshots retain the old radius for compatibility. When boxes are present, direct hits use only the boxes. Igla and Strela kept their 1.37 spheres through rules 1.39.0. Placement, terrain support, road clearance, firing origins, armor and blast falloff are unchanged. The boxes still include small gaps around curved parts and between wheels.

### Historical ground spheres

Rules 1.37 used the following [ground radii](../../apps/game/src/game/model-hit-volumes.ts) for all 14 ground models. The three convoy vehicles needed larger spheres for road pitch.

| Model | Previous radius | Rules 1.37 | In a road convoy |
| --- | ---: | ---: | ---: |
| UAZ-469 | 1.00 | 1.25 | 1.47 |
| BTR-80 | 1.15 | 1.60 | 1.84 |
| BMP-2 | 1.40 | 1.82 | 2.13 |
| T-72 | 1.60 | 2.19 | — |
| T-80 | 1.60 | 2.18 | — |
| Igla | 0.55 | 0.68 | — |
| Strela | 0.55 | 0.61 | — |
| Shilka | 1.45 | 1.99 | — |
| Tunguska-M | 1.45 | 1.99 | — |
| Osa | 1.45 | 1.93 | — |
| Buk | 1.55 | 2.05 | — |
| S-300PS | 1.65 | 2.24 | — |
| Scud-B | 1.65 | 2.24 | — |
| BM-21 Grad | 1.45 | 2.02 | — |

Existing saves use their recorded rules. Relay raiders retain their original geometry.

## Helicopter missiles

Rules 1.35.0 onward use independent ammunition stocks. Press **V** or **D-pad Up** to cycle missiles. Fire with **right click**, **left trigger** or the gamepad **east face button**.

| Mode | Aim and launch |
| --- | --- |
| Unguided air-to-ground rocket | Fires immediately along the aim line and explodes on impact. |
| Guided air-to-air | Hold aim over an enemy helicopter to acquire it. |
| Guided air-to-ground | Hold aim over a ground threat or a marked destructible structure to acquire it. |

| Difficulty | Guided air-to-air | Guided air-to-ground | Unguided rockets | Cannon rounds |
| --- | ---: | ---: | ---: | ---: |
| Relaxed | 8 | 12 | 32 | 640 |
| Standard | 7 | 10 | 28 | 480 |
| Veteran | 6 | 8 | 24 | 360 |

Firing spends one round from the selected stock. Ground ammunition caches replenish up to one guided air-to-air missile, two guided air-to-ground missiles and six rockets. Parachute crates replenish cannon rounds and rockets. Published rules 1.34.0 retain the shared missile stock for exact replay.

Guided acquisition takes one second of flight time with a clear sightline. The brackets tighten during acquisition and change shape with a confirmation tone when the missile is ready. Moving the reticle far enough away or losing sight of the target drops the lock. A launched missile follows its assigned target while the pilot can aim elsewhere.

The cockpit warns when a hostile helicopter starts locking onto the player. Break the sightline to interrupt acquisition or use **C** to deploy flares and chaff after launch. In a relay defense, enemy helicopters can also attack the relay with guided missiles and unguided rockets. Terrain can stop both types.

Saves retain the original rules identity and record the selected guided mode and aim. Restoring a current sortie reconstructs lock progress and missiles in flight.

## Parachute ammunition

Parachute ammunition first appeared in **Expanded · Desert · Fine** with generator 1.65.0 and rules 1.26.0. The ammo drop is marked on the tactical map, and the cockpit shows its countdown, descent and readiness. Hold **Space** and **E** over a landed crate to collect up to 100 cannon rounds and three rockets, within your aircraft's capacities. A crate stays available while both ammunition pools are full.

The first parachute starts descending three seconds into the sortie and descends for four seconds. The replacement countdown starts at pickup. Relaxed, Standard and Veteran have four, three and two deliveries, with respective replacement delays of 24, 30 and 40 seconds. Every available crate uses the same fixed-tick hover interaction as other supplies. Terrain damage can divert a delivery to the extraction pad or delay it until a safe landing is available. The cockpit reports delays and an exhausted reserve.

Deployment, collection and terrain support checks run in the fixed-tick simulation. Save restoration replays the delivery schedule and reserves from the existing command stream. Published sortie profiles retain their original supply rules.

## Scenery fires

Select **Expanded · Forest · Fine** for damage-triggered fires under generator 1.66.0 and rules 1.27.0. A hit can ignite a tree or a timber barracks wall if some of its combustible voxels survive the blast. Flames and smoke last up to 10 seconds of flight time, with up to 12 fires per sortie at any moment. Further hits can move or extinguish a fire as its anchor changes. A hit on an already burning owner leaves its original expiry in place.

The terrain adapter identifies the affected material through explicit voxel ownership. Combat admits fires after all destruction commits in the tick, including support collapse. The resulting snapshots carry surviving anchors and expiry ticks. The save system reconstructs them by replaying the recorded commands. These effects are cosmetic. The separate explosive infrastructure rules govern fuel tank and ammunition store damage.

## Flares and chaff

Countermeasures first appeared in **Expanded · Desert · Fine** with generator 1.67.0 and rules 1.28.0. The cockpit warns when a guided missile is incoming. Press **C** to spend one combined flares-and-chaff charge. Start with three charges and wait four seconds between deployments. In Expanded Desert Fine, hover and hold **E** over either ground supply cache to regain one charge, up to three.

The decoy lasts 2.4 seconds. It can draw in-range guided missiles away from your helicopter. Newly launched missiles can still trigger the warning, and diverted missiles can hit terrain or your helicopter if their paths cross. Missiles that reach the decoy are spent there. Surviving missiles resume guidance when it expires. Ballistic rounds continue their ordinary flight.

The ammo drop continues to supply cannon ammunition and rockets on this profile. Saves reconstruct countermeasure charges, cooldown and any active diversion by replaying the cockpit input.

## Target protection

Generator 1.14 (Fine) and 1.15 (Extra fine) assign armor protection to the existing deterministic equipment roster. Rules 1.8 keep the existing ammunition budgets and hit-point capacities and resolve player weapon effectiveness using the following fictional damage per direct hit.

| Target protection | Equipment examples | Cannon | Direct rocket |
| --- | --- | ---: | ---: |
| Unarmored | Igla/Strela infantry, UAZ-469 | 24 | 70 |
| Light | BTR-80, BMP-2, Shilka, Tunguska, strategic defense and launcher vehicles | 12 | 70 |
| Heavy | T-72, T-80 | 3 | 70 |
| Aircraft | Enemy helicopters | 18 | 70 |

A direct rocket deals its configured damage once to the struck target. Nearby actors use the pre-blast cover and radial falloff calculation, including player self-damage. Terrain removal and loss of ground support can still disable actors independently of hit points. Unarmored and light targets can be engaged with the cannon to reserve rockets for heavy armor. Cannon fire can eventually defeat tanks, including when rockets are exhausted. Rules 1.7 and earlier retain their published target-independent behavior and direct-rocket radial damage. The [714-case reference-pilot sweep](balance-results/armor-1.8/README.md) verifies both fine terrain densities and all three difficulty presets with zero failures.

## Hostile weapon roles

Generator 1.16 and 1.17 assign one distinct hostile weapon to every active threat in the prepared roster. Rules 1.9 apply the following fictional Standard-difficulty tuning. Relaxed and Veteran scale damage and warning/cooldown durations. The passive Scud-B and Grad objective vehicles remain passive. A deterministic subset of infantry positions deploy an original mortar team instead of Igla or Strela infantry.

| Weapon | Equipment | Standard damage per hit | Characteristics |
| --- | --- | ---: | --- |
| Machine gun | UAZ-469, BTR-80 | 3 | Three-round tracer burst |
| Autocannon | BMP-2, Shilka, Tunguska-M | 6 | Two-round heavier tracer burst |
| Tank shell | T-72, T-80 | 14 | Single visible shell |
| MANPAD | Igla, Strela | 18 | Bounded homing, small missile trail |
| SAM | Osa, Buk, S-300PS | 22 | Longer warning, guided missile and prominent trail |
| Air-to-air missile | Enemy helicopters | 16 | Bounded homing in flight engagements |
| Mortar | Mortar team | 20 maximum | Ballistic arc toward the player's recorded ground position, six-unit 3D splash radius and cover |

Every typed hostile projectile has finite life, swept terrain/player checks where applicable, a frozen launch profile, and shares the existing 12-projectile hostile cap. Guided weapons turn by a bounded angle per fixed tick; a lateral flight maneuver can evade a finite-lifetime missile. Mortars resolve their first terrain impact and apply distance-based damage to the player. A projectile survives the destruction of its shooter until it impacts or expires. Impact events retain shooter and projectile identity, so visual and audible effects follow the actual weapon during simultaneous encounters. New combat and sortie snapshots use format 2.0.0, while historical snapshots, events, generator/rules identities and save command records retain their published formats. The [paired browser checks](hostile-weapon-results/README.md) demonstrate guided SAM and ballistic mortar launches. The [96-case reference-pilot sweep](balance-results/hostile-1.9/README.md) completed every mission across both terrain densities and all three difficulty presets.

## Ground threats

Ground and airborne target markers display a health bar after authoritative damage. Its fill reflects remaining armor relative to the generated threat's starting capacity. A new hit refreshes the 2.5-second hold, followed by a 1.5-second fade during active flight. Pausing freezes the fade. Cover and offscreen positions conceal the marker, destroyed actors lose it, and restart or save restoration clears the transient health display. The targeting ring and air-lock cue remain independent of the bar.

A stationary ground turret detects the helicopter within range when authoritative occupancy allows line of sight. It telegraphs a brief windup. Loss of sight cancels the windup. A turret fires toward the current aircraft position after the windup, subject to cooldown and a bounded hostile-projectile pool. Weapons and terrain destruction can disable the turret. Destroyed actors remain in snapshots with zero armor, stable identity and cleared aiming state. Its visual representation follows gameplay state; debris bodies do not control damage or targeting.

### Mobile ground scout

New generator/rules 1.2 sorties include an optional scout on a flat road loop. It has 45 armor and moves at 3.6 units per second. It shares the turret detection, windup and hostile rounds. When it winds up a shot, movement stops; during cooldown it can continue along the route. A crater ahead blocks its swept footprint, while loss of support underneath destroys it before its next action. Rockets and cannon fire resolve against its current authoritative position. The scout uses a distinct wheeled silhouette and diamond tactical marker; defeating it is optional for extraction.

## Integration and verification

Use JSON Schema contracts for sortie inputs, snapshots and ordered combat events. Keep simulation and world mutation synchronous initially. Tests cover command sequencing, deterministic replay, cooldowns and ammunition, swept collision, terrain-vs-actor ordering, changing cover, splash and self-damage, supply consumption, terminal state and fresh restart. The browser test exercises real controls and observes resource and battlefield changes. Representative GPU measurements remain a separate calibration task.
