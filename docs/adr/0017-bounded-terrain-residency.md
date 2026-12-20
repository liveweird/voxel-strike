# ADR 0017 — Bounded terrain presentation residency

Status: Accepted for the v0.35 performance foundation.

## Context

The existing sortie worlds are 128×32×128 physical units. The player wants larger battlefields, connected infrastructure and denser military operations while retaining current voxel resolution and localized destructive physics. Previously the sortie renderer built every occupied chunk mesh and static Havok collider on deployment, and rebuilt every authoritative dirty chunk regardless of its position. A tiled same-density 256-unit workload makes that cost observable independently of future generation changes.

## Decision

Keep the entire voxel world and all authoritative simulation queries resident. `ChunkResidency` manages only derived terrain meshes and static debris colliders. Compute the required chunk columns from the orthographic camera's projected terrain slab, including upstream casters that can cast a shadow into view. Include separate swept horizontal regions for each retained physics fragment, including sleeping fragments, before the next Babylon physics step. The pinned non-lockstep physics engine clamps its step to 0.1 seconds. Include conservative rotation extent, motion and gravity in each fragment region. Disjoint regions avoid loading an area merely because it lies between two debris locations.

Load required chunks synchronously, including after a camera snap or a viewport change. One extra chunk ring preloads in the camera's direction of travel with a four-chunk and nominal four-millisecond per-frame budget. Required coverage can exceed that budget. A mesh upload or collider build can also exceed the optional time budget if it has already started. A second retention ring prevents small camera movements from repeatedly evicting and recreating terrain. Shadow projection is stable and covers the physical world and actor height independently of the current terrain caster list.

The controller tracks admitted allocated chunks independently of visible geometry. Fully occluded or emptied chunks can remain admitted without a mesh. Authoritative dirty batches rebuild resident chunks synchronously and skip absent chunks. Every later admission reads current voxel occupancy and its boundary halo. Eviction removes the visible mesh, collider body, invisible collision mesh and shadow registration. Restart and saved replay restoration construct a clean resident set from the restored state. No generator, rules or save identity changes are required.

Fine and Extra fine terrain use a single padded snapshot and paired greedy extraction for material-preserving render and material-agnostic collision meshes, retaining the exact independent geometry partitions. Historical one-unit render geometry continues through the existing separate path. Gameplay performance exports use schema 2 to identify resident geometry and the paired extraction timing convention.

## Consequences

- Future generated battlefields can increase in physical area while the camera and local debris determine the terrain presentation workload. Authoritative generation, voxel memory and other world-wide operations still scale with map size.
- The current wide terrain-and-shadow footprint can cover most of a compact sortie. Benefits are largest when a battlefield is substantially larger than the footprint.
- Distant sleeping debris can pin additional local regions, bounded by the existing 300-body pool. The terrain projection and physics step policy must be reconsidered if camera, dynamic-body or world-height behavior changes.
- Synchronous admissions during abrupt camera snaps can be expensive. Larger playable maps need measured traversal, initialization and shadow quality checks before release. Worker-based geometry scheduling and demand-generated voxel storage are later options.

See the [v0.35 measured evidence](../performance-results/2026-12-20-v035-residency/README.md) and [battlefield expansion plan](../../tasks/plan.md#9-larger-battlefields-and-environmental-expansion).
