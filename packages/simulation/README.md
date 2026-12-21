# Voxel Strike simulation

Pure, engine-independent fixed-tick game rules. Babylon.js, Havok and browser input translation
belong in adapters outside this package.

## Flight API

```ts
createFlightSnapshot(
  spawn: FlightSpawn,
  environment: FlightEnvironment,
  config?: FlightConfig,
): FlightSnapshot;

stepFlight(
  previous: FlightSnapshot,
  input: FlightInput,
  environment: FlightEnvironment,
  config?: FlightConfig,
): FlightSnapshot;
```

Both functions are deterministic and never mutate their arguments. `stepFlight` applies exactly
one 60 Hz input sample and returns a new contract `FlightSnapshot` whose tick is one greater than
the previous snapshot. Input adapters must translate camera-relative controls into world X/Z
before calling it. Weapon buttons are carried by the public input contract but do not affect the
flight state.

`FlightEnvironment` is deliberately minimal:

- `bounds` are finite geometric X/Z mission edges. The aircraft center stays inside them by its
  footprint radius plus the configured collision margin.
- `surfaceHeight(x, z)` returns the finite world-space Y coordinate of the highest solid voxel top
  face (terrain or roof) at an in-bounds point, or `undefined` for an empty column. Empty columns
  use the bounded simulation floor at Y=0. The simulation queries every voxel column intersected
  by the square footprint as it sweeps along segmented lookahead paths. The configured footprint
  and margin keep all queries inside the bounds. Voxel integration should make this query
  authoritative and synchronous; rendering meshes and physics colliders are not valid sources.
- `sweepTerrain(start, end, halfExtents)` is required for collision-enabled profiles. It sweeps a
  world-space box against current solid voxel occupancy and reports the first contact's fraction,
  outward normal and cell. `SortieTerrain` uses the shared bounded voxel query.

`DEFAULT_FLIGHT_CONFIG` centralizes playtest tuning. Custom configurations must retain positive
speeds, accelerations and footprint radius; voxel-aware probe spacing in `[0.25, 1]`; non-negative
clearances, lookahead and boundary margin; a bounded speed/lookahead probe distance;
`hoverMaxHorizontalSpeed <= maxHorizontalSpeed`; and
`hoverClearance <= normalClearance`. The default configuration is frozen; pass a complete
replacement to tune a scenario.

`INERTIAL_FLIGHT_CONFIG` is the frozen rules-1.3 gameplay profile. It uses 14 world units/s² horizontal acceleration and 6 units/s² passive braking,
with a 30 units/s² explicit hover acceleration. Its configured clearance and footprint match the
published gameplay profile. The fixed-tick controller and `FlightInput`/`FlightSnapshot` shapes
are identical for both profiles. Select the profile using the authoritative rules identity.

Angles follow the contract convention: heading zero is +Z, positive rotation points toward +X,
and snapshots normalize angles to `[-pi, pi)`. A zero aim vector retains the prior aim. Horizontal
movement normalizes input magnitude above one, accelerates toward requested velocity, and brakes
without erasing momentum instantaneously. Historical profiles use the original hard desired-clearance
guard. `COLLISION_FLIGHT_CONFIG` combines the inertial settings with a frozen physical box and normal
response. Desired clearance guides altitude; solid voxel contacts limit actual movement. The solver
reflects or projects inward velocity with bounded contact iterations and keeps tangent movement.
The virtual map limits and synthetic floor constrain movement harmlessly. `stepFlightWithImpact`
returns the next snapshot and optional strongest inward contact speed/normal; `stepFlight` remains
the snapshot-only entry point. New training and rules 1.4 use this profile, with combat applying
`COLLISION_DAMAGE_CONFIG` through the existing damage event pipeline. See [ADR 0011](../../docs/adr/0011-authoritative-aircraft-contact.md).

## Combat API

`createCombatSession(definition, environment, config?)` owns the current flight state, resources,
threats, projectiles and supplies. Call `getSnapshot()` for a detached view and `step(command)` with
the next strict `SortieCommand`. The frame contains the new `CombatSnapshot`, ordered `CombatEvent`s,
dirty chunk keys and destruction commits. Destroyed enemies retain their stable IDs with zero armor
so mission progress and presentation can consume the same authoritative state.

`CombatEnvironment` extends `FlightEnvironment` with solid-voxel tracing, blast commits and a
bounded destruction continuation. Each tick validates the command, advances flight/fuel, drains
pending support work, advances existing projectiles, fires player weapons, updates ground threats,
processes resupply and adjudicates terminal failure. See the [combat rules](../../docs/gameplay/combat.md).

Threat definitions can optionally specify a validated `GroundPatrolDefinition` with a `scout-loop`,
2–16 waypoints and bounded speed. The session copies routes and owns cursor progress; stationary
threat behavior remains unchanged. Current support loss destroys a scout before it can act, and a
flat swept footprint is required for movement. Active windup freezes motion. The existing threat
snapshot exposes live position, allowing deterministic replay and presentation without a separate
movement-state serialization contract.

## Sortie API

`createSortieSession(mission, combat, environment, config?)` wraps a combat session with the mission
definition and extraction lifecycle. It validates world bounds, spawn, ground targets and destroy
references before starting. `step(command)` returns a `SortieSnapshot`, ordered `SortieEvent`s and
the combat frame's committed terrain changes. Objective interactions require uninterrupted low hover
and stable horizontal/vertical motion. Their clearance uses the combat session's rotor-footprint
query. The mission definition stores original ground positions; interactions follow the current
authoritative terrain after edits. Once all required objectives complete, hold the extraction
interaction to succeed. Combat failure takes precedence and both terminal outcomes stop future ticks.

### Water-aware terrain

The optional `FlightEnvironment.waterLevel(x, z)` query returns a fixed water level in physical units. Flight clearance samples the maximum of solid `surfaceHeight` and that level. Swept solid collisions and projectile traces retain their voxel authority. Ground actors, supplies and pickup/extraction interaction require dry solid support. Environments without water preserve published behavior.
