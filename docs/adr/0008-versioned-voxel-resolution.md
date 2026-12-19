# ADR 0008 — Physical voxel size and versioned terrain detail

Status: Accepted for the preview; quarter-size default pending target-GPU measurement.

## Context

The original one-world-unit cells give destruction visible but coarse steps. Smaller cells retain volumetric destruction and improve terrain relief and crater detail. Increasing density changes deterministic occupancy and the cost of geometry, clearance and structural collapse.

## Decision

Keep the original 128 × 32 × 128 world extent, mission placements, actor scale and weapon radii. Use the existing generator identity to pin terrain detail.

| Generator | Cell edge in world units | Grid dimensions | Chunk edge in cells |
| --- | ---: | --- | ---: |
| 1.0–1.3 | 1 | 128 × 32 × 128 | 16 |
| 1.4 (Fine) | 0.5 | 256 × 64 × 256 | 32 |
| 1.5 (Extra fine) | 0.25 | 512 × 128 × 512 | 32 |

New unversioned deployments select 1.4. The extra-fine option is explicit. Both use the same physical-world combat tuning (rules 1.2) and save format 2. A versioned link or save resolves its exact grid. The existing published generators and commands continue to run with the unit grid. Existing rules-only links retain their construction defaults.

Voxel dimensions, chunk indices, ownership, storage edits and removed-cell coordinates are integer grid coordinates. `voxelSize` is an immutable edge length (default 1). Scale at public physical queries, geometry and debris boundaries. Cached integer-column heights are converted at `surfaceHeight`. DDA returns grid cell identity, world-space hit point and physical distance. Blasts remove cells according to their physical centers and resistance. Visible and collision meshes consume the same authoritative occupancy and have world-space positions. Dense visible geometry greedily merges same-material faces; collision geometry greedily merges across materials. The flight footprint samples its declared terrain cell width. Physical debris stays capped at 300, with fragment dimensions matching terrain detail.

Fine generation derives from deterministic 1.3 mission content, subdivides authored geometry and introduces smaller natural sand height steps while preserving operational surfaces and structural foundations. The new versions use 32³ chunks to limit mesh/body counts.

## Consequences

- Fine and Extra fine increase potential occupied-cell density by 8× and 64× respectively. Surface geometry cost depends on actual exposed faces and greedy merging. Structural support and flight coverage also have higher work per physical area.
- Save reconstruction at earlier versions remains a historical requirement and retains immutable compatibility fixtures.
- Quarter-size cells remain an opt-in preview until representative real-GPU measurements and visual review establish suitable performance. Current container measurements establish CPU/functional behavior.
- Continuous sloped render meshes and ambient/contact occlusion are future presentation decisions. Any surface algorithm must preserve aiming and collision agreement with authoritative occupancy.
