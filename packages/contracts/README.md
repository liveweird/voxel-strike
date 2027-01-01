# Voxel Strike contracts

This package is the contract boundary between input, deterministic game rules, voxel state,
and engine adapters. `schema/contracts.schema.json` is the canonical source. TypeScript types
and standalone Ajv validators are generated from it. Ajv compiles the trusted schema during
containerized generation. Runtime validation uses committed static functions, including in browsers
with a content security policy that forbids dynamic JavaScript evaluation.
Internal code should use the narrowed TypeScript types without repeatedly validating them.

## Public contracts

- `FlightInput` contains horizontal `move` and independent `aim` vectors plus hover, weapon,
  and interaction buttons. Components are limited to `[-1, 1]`. Consumers normalize a vector
  whose length exceeds one. A zero move vector means no requested movement; a zero aim vector
  retains the previous non-zero aim heading.
- `FlightCommand` adds `formatVersion`, the target simulation `tick`, and stable `playerId` to
  a `FlightInput`.
- `FlightSnapshot` contains `formatVersion`, `tick`, `playerId`, world `position`, world
  `velocity`, `yawRadians`, independent `aimRadians`, and `hoverActive`.
- `MaterialDefinition` assigns voxel IDs `1..255`; ID `0` is reserved for empty space. It also
  defines solidity, normalized blast resistance, and a linear RGBA fallback color.
- `MissionDefinition` describes a deterministic authored or seeded desert or forest sortie, its voxel
  dimensions, spawn and extraction positions, and destroy, destroy-structure, rescue, or retrieve objectives. Objectives
  may carry a display label. Rescue and retrieve objectives may depend on one or more destroy
  objectives, which gates their interaction until every prerequisite is complete. A
  seeded source identifies the exact generator and semantic version; an authored source
  identifies immutable content and its semantic version. Together with `seed`, that identity
  selects everything needed to reconstruct the sortie. Changes to generator-dependent content
  that affect reconstruction require a new generator version.
- `GameEvent` currently discriminates `VoxelChunkChanged` and `ObjectiveCompleted`. New event
  variants can be added without coupling the simulation to a transport framework. Events are
  ordered first by `tick`, then by `sequence`; the producer assigns a unique sequence within each
  tick.
- `SortieInput` composes `FlightInput` with a nullable world-space `aimPoint` and an optional
  `deployCountermeasure: true` pulse. `SortieCommand` assigns that input to a player and simulation tick.
  Supported rules consume the pulse as one attempt. Ordinary commands omit it.
- `PlayerResources` stores armor, fuel ticks, cannon ammunition, and rockets as nonnegative safe
  integers. `ThreatSnapshot`, `ProjectileSnapshot`, and `SupplySnapshot` expose the bounded state
  needed by combat presentation while `CombatSnapshot` composes them with the flight snapshot.
- `CombatEvent` is a dedicated discriminated union for weapon fire, impact, damage, actor
  destruction, supply collection, and sortie failure. It does not extend or replace `GameEvent`.
- `ObjectiveProgress` records count and interaction progress for one destroy, destroy-structure, rescue, or retrieve
  objective. `SortieSnapshot` wraps combat state with mission identity, objective progress,
  extraction progress, and the active, failed, or succeeded sortie status.
- `SortieEvent` unifies `CombatEvent`, the existing `ObjectiveCompleted`, and the additive
  `SortieCompleted` terminal event without changing any existing event payload.
- `Difficulty` is the deterministic rules preset selected for a sortie: `relaxed`, `standard`, or
  `veteran`.
- `SortieSave` is the canonical local-save and export/import record. It identifies the generator,
  generator version, rules version, seed, mission, and player, then stores deterministic
  `SortieInput` values as run-length encoded `SortieCommandRun` entries. It is a strict union:
  legacy format `1.0.0` preserves the exact published v0.5 shape without a difficulty field;
  current format `2.0.0` requires `difficulty`.

`validateContract(name, value)` is a type predicate. `assertContract(name, value)` throws a
`ContractValidationError` with path-based issues. Use either only at an untrusted boundary such
as a loaded mission, replay command stream, worker message, or network payload.

## Simulation conventions

- The world is right-handed and Y-up. Positions, velocities, mission `worldSize` and weapon radii use world units.
- Integer voxel `(x, y, z)` occupies `[x,x+1) x [y,y+1) x [z,z+1)` in grid units. Multiply each grid boundary by the generator's pinned voxel edge length to obtain world coordinates. Generators 1.4 and 1.6 use 0.5 units, 1.5 and 1.7 use 0.25 units, and 1.0–1.3 use 1. Voxel and chunk-grid coordinates may be negative but must remain safe JavaScript integers.
- Heading zero points along `+Z`; positive yaw rotates toward `+X` about `+Y`. Serialized angles
  are normalized to `[-pi, pi)`.
- Simulation is fixed at 60 ticks per second. Tick zero is valid, and commands identify the tick
  on which they are applied.
- IDs are stable lowercase kebab-case identities, not display labels. They remain unchanged for
  a saved sortie and deterministic replay.
- JSON numbers must be finite. Ajv is configured with strict numeric validation, so runtime
  `NaN` and infinities are rejected even though valid JSON cannot encode them.

Mission validation also enforces rules that JSON Schema cannot express directly: objective IDs
are unique within a sortie, objective prerequisites reference destroy objectives in the same sortie,
a destroy objective cannot require more targets than it declares, a destroy-structure objective
cannot require more removed voxels than its declared initial count, and spawn, extraction, rescue,
retrieval, and structure-target positions lie within the half-open world bounds
`[0,size.x) x [0,size.y) x [0,size.z)`.

A combat snapshot with `status: "active"` must have a null `failureReason`; a snapshot with
`status: "failed"` must identify either `armor-depleted` or `fuel-exhausted`. Combat events use
the same deterministic `(tick, sequence)` ordering convention as game events. Event producers are
responsible for assigning a unique sequence within each tick.

Objective count and interaction progress never exceed their required values. An objective is
`complete` exactly when its completed count reaches its required count. Destroy and destroy-structure objectives have no
interaction timer; rescue and retrieve objectives each represent one target and require a positive
interaction duration. Objective IDs are unique within a sortie snapshot.

A sortie succeeds exactly when every objective is complete and extraction progress reaches its
required duration. Failed combat and failed sortie status occur together; active and succeeded
sorties contain active combat state.

## Save and replay conventions

- Reconstruct authoritative world, mission, and runtime state from the named generator version,
  rules version, seed, and canonical command runs. A save does not serialize derived meshes,
  collision shapes, particles, or cosmetic debris.
- `lastTick` equals the sum of all command-run counts. Command runs are empty exactly at tick zero.
  Both individual runs and the full replay are bounded to 72,000 ticks (20 minutes at 60 Hz).
- Adjacent runs must have different inputs; equal adjacent inputs are merged into one canonical run.
  Use `areSortieInputsEqual` in recorders so construction and boundary validation share exact,
  property-order-independent value equality.
- `savedAt` is required display metadata in ISO 8601 UTC form with a literal `Z`. It never affects
  deterministic simulation or replay output.
- Save format `1.0.0` predates explicit difficulty. Its effective tuning remains part of the named
  rules implementation, and adding a `difficulty` field to a legacy record is invalid. Save format
  `2.0.0` records the selected preset explicitly. Both variants retain identical replay bounds,
  canonical run-length encoding, timestamp rules, and generator/rules semantic-version fields.
- Treat imported save JSON as untrusted input and validate `SortieSave` once at the boundary before
  selecting a compatible generator and rules implementation. Structural acceptance does not imply
  that the running game supports the named generator or rules version; runtime compatibility
  resolution remains a separate step.

## Versioning and generation

The package follows repository SemVer. Schema revision `1.13.0` adds the optional zero-based `nextMuzzleIndex` to `ThreatSnapshot` so warning effects follow the next firing point. The simulation rebuilds firing order from saved commands. Schema revision `1.12.0` adds optional bank to vehicle poses, permits zero height for aircraft and exposes the optional `playerHitBoxes` pose in format `3.0.0` combat snapshots. Schema revision `1.11.0` adds optional `weaponHitBoxes` to threat snapshots. Each equipped vehicle carries hull and attachment boxes, pivot, ground offset and current pose. Saves still store commands and rebuild the pose on replay. Schema revision `1.10.0` adds the `arctic` mission biome without changing serialized payload formats. Schema revision `1.9.0` adds destroy-structure objectives whose progress is derived from authoritative live voxel ownership without changing mission, snapshot, or save format identities. Schema revision `1.8.0` adds the optional countermeasure pulse and version `3.0.0` combat state. That state includes the charge reserve, cooldown, incoming guided missile count and at most one decoy with its active projectile IDs. Save format `2.0.0` records the pulse through the existing canonical command runs. Schema revisions `1.7.0` and `1.6.0` add optional scenery fire and parachute ammo lifecycle state to format `3.0.0` combat snapshots. Historical generator and rules pairs omit these fields. Schema revision `1.5.0` adds optional mission objective labels and destroy-objective prerequisites for rescue and retrieve objectives without changing serialized format identities. Schema revision `1.4.0` adds format `3.0.0` combat and sortie snapshots with authoritative explosive-infrastructure state, plus versioned ignition and detonation events. Revision `1.3.0` extended the mission biome enum with `forest`; serialized payload formats remained unchanged. Revision `1.2.0` added typed hostile weapons. Serialized payloads separately carry `formatVersion`. The original combat and sortie snapshots and weapon-fire/impact events accept format `1.0.0` exactly. Format `2.0.0` combat and sortie snapshots carry typed hostile projectile kinds, and typed hostile launch and impact events use `2.0.0`. Hostile impacts identify the original shooter and projectile. Commands, unrelated event payloads, nested flight snapshots, and sortie save versions retain their published identities. Sortie saves use their
own format evolution: strict legacy `1.0.0` and current `2.0.0` variants are discriminated by
`formatVersion`; unknown versions and fields are rejected. Generator and rules versions remain
Semantic Versions that identify deterministic source behavior, not save-schema versions. Breaking field changes require a new format and an explicit migration. Optional derived snapshot fields may use a compatible schema revision when historical rules continue to emit exactly their published state.

After changing the schema, run `pnpm generate` in the package through Docker Compose and commit
`src/types.generated.ts`, `src/validators.generated.js` and `src/validators.generated.d.ts`.
CI runs `pnpm generate:check` and fails when generated types or standalone validators drift
from the schema. Examples in `examples/` are executable fixtures validated by the test suite.
