# Hostile aircraft and air-to-air combat

The v0.22 encounter adds a single deterministic hostile helicopter to newly deployed desert sorties. The patrol is optional and its equipment appearance is selected by the mission seed. The seed modulo three chooses a Mi-24 Hind, Mi-28 Havoc or Ka-50 respectively. Each model is an original stylized miniature. Their flight and weapon behavior shares a fictional arcade profile, so the player can recognize the tactical mechanic across variants.

## Generation, rules and saves

Generator 1.8 (Fine) and 1.9 (Extra fine) preserve the detailed physical worlds and ground threats from generator 1.6 and 1.7. They add one `helicopter-patrol` actor with a bounded four-waypoint route and a tactical landmark. The existing required air-defense objectives, pickup and extraction stay in place. The airborne threat can be avoided or disabled during the sortie. Rules 1.5 enable the aerial controller and the right-stick air-targeting assistance. Historical generators and rules retain their published compatibility pairs, including links containing an explicit earlier rules version.

The authored aerial descriptor lives in `ThreatDefinition` and the private deterministic controller state lives in simulation. The public `ThreatSnapshot` continues to provide identity, position, radius, armor, aiming target and windup ticks. A save contains the original immutable generator/rules identity and recorded commands. Replaying reconstructs the private flight, patrol and combat state. The original save and API contract versions remain valid.

## Flight and combat

The hostile aircraft uses the shared fixed-tick swept-flight solver with its own arcade movement configuration. It follows its patrol route, engages a nearby visible player at a short standoff distance, and returns to a waypoint after a bounded engagement or sustained loss of line of sight. Terrain guidance, map insets, collision rebound and speed-based damage use the authored flight envelope. Terrain support beneath a flying aircraft can be destroyed without treating the airborne actor as an unsupported ground emplacement. Dead actors stop advancing authoritatively.

The player selects an airborne target with the ordinary pointer. Cannon and rocket trajectories use the existing three-dimensional weapon intersections and voxel cover. With a standard gamepad, a live aerial target within 36 world units and an 18-degree horizontal right-stick cone can receive assistance when the current cannon line is clear. The selected world point and horizontal heading are written to the ordinary recorded input. The in-world AIR LOCK cue identifies assisted aim; the tactical map uses a distinct cross-shaped aircraft symbol. Flight controls and unsupported historical rule identities preserve their earlier aim behavior.

## Models and crash presentation

The Babylon presentation adapter takes the authoritative actor's current altitude and position. Its local +Z heading follows motion and weapon aim, with smoothed bank and pitch and bounded rotor animation. The factory exposes opaque casters and a weapon anchor. The Hind has a broad windowed cabin, separate rounded tandem canopies, downward stub wings and a five-bladed main rotor. The Havoc has a narrower stepped cockpit, nose radome, fixed landing wheels and tail plane. The Ka-50 has a distinctive single cockpit and counter-rotating coaxial rotors. The visual tail and rotors can extend beyond the physical swept hull approximation.

An actor destruction event triggers the existing airborne blast presentation. A short cosmetic descent settles the damaged aircraft on the current terrain, with wreck smoke anchored to the rendered position. Pause freezes this animation and the effects. Restoration creates an already-settled wreck; historical commands rebuild the death position and damage. Materials, rotors, telegraph and effect resources are scene-owned, and redeployment disposes them.

The reference lineup shows the Hind at left, Havoc in the center and Ka-50 at right under the production desert lighting.

![Three hostile aircraft miniature models](miniature-results/v022/model-lineup.png)

Visual provenance for the original models:

- [US Army ODIN Mi-24 Hind](https://odin.t2com.army.mil/WEG/Asset/Mi-24_%28Hind%29_Russian_Attack_Helicopter)
- [US Army ODIN Mi-28 Havoc](https://odin.t2com.army.mil/WEG/Asset/Mi-28_%28Havoc%29_Russian_Attack_Helicopter)
- [US Army TC 3-01.80 aircraft recognition, Ka-50, page G-17](https://rdl.train.army.mil/catalog-ws/view/100.ATSC/9132D7F5-95A6-4723-A29E-B1D4B6F8E3CE-1456490341914/tc3_01x80.pdf#page=167)

## Reference-pilot evidence

The authoritative reference pilot completed four layout cases spanning both fine terrain sizes and all three difficulty presets, with every threat disabled. A separate seed-8 run completes the required objectives and extraction while the optional helicopter stays alive. Paired runs on the unchanged Fine world show increased completion time and cannon usage when engaging the added aircraft. Simulation checks include route validation at actual flight bounds, repeated-contact collision grace, damage and destruction ordering, and historical ground behavior. The reference pilot uses authoritative world coordinates; human difficulty and controller feel remain separate calibration work.

A dependency-free container sweep ran 119 reproducibly selected seeds at three difficulty presets (357 Fine generator-1.8/rules-1.5 sorties). All 357 completed with no failures, completion ticks 969–1,308 and full remaining armor under the reference pilot. The SHA-256 digest of deterministic results is `f545b6efc05e404bc684ad0522d35a5947bb321917f1b54dcc9d92cfdc98e021`. The [candidate report](../performance-results/2026-12-20-air-combat/fine-357-candidate.json) records the exact workload, Linux arm64/Node runtime and results. Its package metadata still uses the predecessor version during the isolated candidate implementation; generator and rules are the new identities. The result measures deterministic gameplay completion.

## Browser review

The production candidate runs the ordinary pointer and standard-gamepad input paths in pinned Chromium with a controlled flight clock. Fine seed 42 exercises a distant patrolling Hind; Extra fine seed 8 exercises a Ka-50 that holds a combat standoff. Both use Relaxed difficulty and rules 1.5. The pilot approaches, fires an ordinary cannon shot using the pointer, acquires the AIR LOCK through the right stick, finishes the target, observes the crash effects, pauses, restores the local save and verifies the already-disabled actor. The HUD assertion pins separation of the mission and tactical-map panels at the 1280 × 720 viewport.

| View | Fine, Mi-24 Hind | Extra fine, Ka-50 |
| --- | --- | --- |
| Pointer targeting | ![Fine pointer aim](miniature-results/v022/fine-pointer-aircraft.png) | ![Extra fine pointer aim](miniature-results/v022/extra-pointer-aircraft.png) |
| Gamepad assist | ![Fine air lock](miniature-results/v022/fine-gamepad-air-lock.png) | ![Extra fine air lock](miniature-results/v022/extra-gamepad-air-lock.png) |
| Airborne destruction | ![Fine crash](miniature-results/v022/fine-aircraft-crash.png) | ![Extra fine crash](miniature-results/v022/extra-aircraft-crash.png) |

In rules 1.43.0 the airborne attacker launches guided shots from alternating missile rails and its unguided relay strike from a rocket pod. The simulation samples the aircraft’s pose at the firing tick. The warning beam follows the next rail. See [weapon origins and firing order](combat.md#weapons-and-resources).

An independent review identified a difference between the modeled muzzle and the authoritative weapon origin. For older rules the adapter copies aerial fire events for presentation, using the rendered weapon-anchor offset at the event's committed actor center. Newly seen rounds start at that muzzle and ease to the authoritative projectile. The canonical event, recorded command, damage and audio continue to use authoritative positions. Headless scene tests pin the barrel tip, flash origin, round convergence, pause/settle, restored projectiles, and resource disposal.
