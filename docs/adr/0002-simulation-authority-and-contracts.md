# ADR 0002 — Simulation authority, tick and public contracts

Status: Accepted for the first gameplay slice.

## Context

Accurate motion, persistent terrain damage, procedural mission generation, save compatibility and potential future co-op depend on consistent game state. Renderer updates and physics effects run at hardware-dependent rates.

## Decision

The simulation runs at a fixed 60 Hz with commands, deterministic tick ordering, snapshots and typed events. Coordinate space is right-handed with Y up. Voxel coordinates are integers, with cell `(x, y, z)` occupying the half-open unit volume `[x, x+1) × [y, y+1) × [z, z+1)`.

The authoritative voxel state governs game collision queries and material edits. Render meshes and physics terrain colliders derive from it, with revisions for asynchronous updates. Flight, combat and mission rules remain engine-independent; the browser application translates input and presents snapshots and events. Havok handles the rigid-body dynamics of physical props and debris through an adapter.

Public serialized commands, snapshots, material and mission definitions use JSON Schema Draft 2020-12 as their source of truth. Derive TypeScript types from schemas, validate at external-data boundaries and check generated files for drift. Document units, ranges, IDs, compatible changes and format versions within the public contracts.

## Consequences

- Simulation scenarios can run headlessly with known commands, fixture worlds and seeds.
- The rendering adapter can interpolate between simulation snapshots and update geometry independently of the simulation tick rate.
- Future multiplayer can use the same local authority's command and snapshot boundary. Physics replication and cross-platform determinism require separate design and validation when co-op is scheduled.
- Use bounded resources and explicit mutation order when changing the authoritative world. Verify edits, collision changes and derived geometry in integration tests.
