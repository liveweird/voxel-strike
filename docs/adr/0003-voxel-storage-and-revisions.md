# ADR 0003 — Sparse voxel authority and derived geometry

Status: Accepted for the voxel core implementation.

## Context

The technical range has a deterministic 96² and 192² desert fixture, true 3D voxel edits, exposed-face mesh generation and synchronized physics terrain colliders. Gameplay needs the same world data for safe flight clearance, projectile queries, structure support and mission outcomes. The current benchmark uses 16³ chunks. A 32³ comparison is part of the pending representative hardware workload.

## Decision

Extract engine-independent storage into `packages/voxels`. Mission dimensions are finite, origin-zero and half-open, and the world supports 16³ or 32³ chunk sizes and partial boundary chunks. Material IDs are stored in sparse allocated `Uint8Array` chunks. Material zero represents air. A world-owned immutable registry supplies the solidity, blast resistance and color of occupied materials.

All material changes pass through an atomic validated batch operation. Duplicate writes resolve to the final value at a cell, and a batch that causes no net change is a no-op. A successful batch increments a world-local revision and marks changed chunks and affected in-bounds boundary neighbors dirty, including valid empty neighbors. This revision identifies geometry inputs as well as local occupancy.

Capture independent chunk snapshots with a one-cell face halo for pure exposed-face meshing. The benchmark fixture adapter will generate its deterministic terrain and structures over the shared core, and preserve the existing benchmark profiles. The browser renderer derives chunk meshes and terrain colliders from the authoritative data. Keep synchronous chunk/collider updates during extraction so visible and physical geometry remain aligned.

Expose a narrow read-only world view for queries. `surfaceHeight(x, z)` uses the highest solid cell in a voxel column and returns its top-face height, including roofs. Empty and outside columns return `undefined`. A bounded segment traversal returns the first solid cell crossed by a projectile or sightline and handles half-open boundaries without skipping thin walls.

When meshing moves to workers, results carry both the chunk revision and a world-generation identifier that changes on reset. Validate both before installing a result. Collider freshness before a physics step requires an explicit policy as part of worker integration.

## Consequences

- The simulation can query newly edited voxel state immediately.
- Render and physics geometry can be regenerated from one source.
- Snapshot isolation and revision checks allow parallel mesh generation without restoring stale geometry.
- The initial mesher uses exposed faces and deterministic X/Y/Z chunk ordering. Profile later changes to memory representation, chunk sizes, meshing and collider management against the preserved fixture.
- Structural ownership, material-aware blast resistance and support connectivity are separate rules implemented over atomic world edits.
