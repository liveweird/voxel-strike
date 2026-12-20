# ADR 0012 — Versioned aerial encounters

Status: Accepted for v0.22.

## Context

The existing mission and combat snapshots represent ground threats with position, spherical weapon-hit radius, armor, windup and aim state. The user requested flying enemy helicopters, recognizable miniature models and air-to-air combat. The new encounter must preserve published generation, rules and save identities.

## Decision

Generator 1.8 and 1.9 wrap the frozen detailed worlds in generator 1.6 and 1.7, adding a single optional aircraft actor, authored four-point patrol and landmark. Rules 1.5 enable the aerial controller and provide an immutable distinct flight, terrain-contact and engagement configuration. Previous generator and rules pairs retain their exact mappings. Fresh links choose 1.8/1.5, while rules-only 1.4 links retain generator 1.6. Save format 2.0 and the canonical serialized contracts continue unchanged.

The private aerial controller maintains a deterministic flight snapshot, route index, engagement phase and counters and collision-damage grace. It uses the engine-independent swept terrain solver. The actor follows a bounded patrol, engages a nearby visible player at a short standoff distance, then returns to its route. Voxel support beneath an airborne actor is independent of its flight occupancy. Destroyed actors retain their terminal authoritative position. Existing weapon intersection, cover and damage rules operate in three dimensions. The required destroy pair and field objective remain unchanged, and the aircraft is optional.

The browser uses the existing `SortieInput.aimPoint` for explicit three-dimensional pointer aiming and limited right-stick assistance under aerial rules. It records the selected world point and horizontal heading. The aerial presentation adapter builds one of three original miniature variants from the seed, derives attitude from authoritative motion and aim, updates actual rotor casters, and owns a cosmetic crash and wreck-emitter lifecycle. A presentation-only copy of an airborne weapon-fired event places its flash and newly visible round at the rendered gun muzzle; the round eases to the authoritative projectile. Damage, audio and replay use the original event.

## Consequences

There is one additional actor per new sortie, using existing typed command, event and snapshot boundaries. Saves reconstruct route and collision-grace state by replay. A loaded dead aircraft appears settled on the current terrain, while a live death animates a bounded descent. The actor's swept hull remains an arcade approximation; rotating blades and decorative tail overhang belong to presentation. Exact generator goldens, replay continuation, targeted air-combat tests, a broad reference-pilot sweep and browser visual review pin the new identities. See the [air-combat guide and evidence](../gameplay/air-combat.md).
