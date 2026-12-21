# ADR 0019 — Versioned battlefield hydrology

Status: Accepted for the v0.37 technical preview.

## Context

Expanded battlefields have space for rivers, lakes and meaningful road crossings. A surface water representation must retain the authoritative voxel collision and destruction model, avoid adding rigid bodies or fluid simulation, and regenerate consistently from existing sortie descriptors.

## Decision

Use four explicit 256×32×256 generators with fixed water domains and the existing calibrated rules 1.11.0. Compact remains the initial selection. Selecting Expanded and deploying a new sortie chooses the hydrology variant. Restarting or restoring an older sortie uses its exact original generator.

| Biome | Fine | Extra fine |
| --- | --- | --- |
| Desert | 1.28.0 | 1.29.0 |
| Forest | 1.30.0 | 1.31.0 |

Generate the expanded military layout before hydrology and add vegetation after water and crossings. `WaterBody` contains a stable identity, kind, fixed physical level and sorted integer world-space `WaterSpan` rows. Each span covers `[minX,maxX)` × `[z,z+1)`. This metadata is independent of voxel density and is cloned and frozen in the presentation view. It is regenerated with the world from the saved seed and generator identity, so the existing save format requires no change.

Beds, banks, roads, bridge decks and supports are authoritative solid voxels. Bridge cells belong to supported destructible structures. Water domains remain fixed during destruction. A damaged bridge reveals the water below through normal depth testing and the terrain's live exposed-water query. Water never enters voxel sweeps, projectile traces, structure anchoring or physical debris colliders.

`FlightEnvironment.waterLevel` supplies an optional independent altitude surface. Flight clearance samples the maximum of solid terrain and water. Solid collision sweeps remain the source of physical contacts and damage. Ground actors require dry solid support, and pickups, extraction and resupply require dry terrain. The generator and runtime validate mission placement. An absent water query retains published flight and interaction behavior.

The water presentation uses bounded meshes and animated materials derived from spans. The tactical map samples exposed water where the live solid surface is lower. Dust emission yields to water-specific rotor wash above exposed water. Presentation resources follow the sortie lifecycle.

## Consequences

- Water bodies have deterministic level and domain; terrain and bridge damage alter exposed water and depth within that domain.
- Physical flow, flooding outside the authored domain, buoyancy, amphibious movement and ford traversal require separate design and measured workloads.
- The current level patrol support requirement remains; generalized sloped ground routes stay in VS-033.
- Water visual reflections are approximated with animated highlights and material response to the existing lighting. A second rendered reflection scene is avoided.
