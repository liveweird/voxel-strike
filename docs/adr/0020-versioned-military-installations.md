# ADR 0020 — Versioned military installations

Status: Accepted for v0.38 technical preview.

## Context

Expanded battlefields have connected roads, terrain, water and separated operational positions. Larger military installations should provide recognizable military functions, combat positions and more interesting destructible terrain while keeping the existing physics, resource and replay contracts.

## Decision

Introduce generator versions 1.32.0, 1.33.0, 1.34.0 and 1.35.0 for Expanded Desert Fine, Desert Extra fine, Forest Fine and Forest Extra fine respectively. Compact selection and historical generator identities stay fixed. All four use rules 1.11.0. Compose expanded camp generation, fixed-level hydrology, military installation placement and biome decoration in that order.

- A bounded, seeded physical-unit reservation grid selects dry site rectangles and reconstructs access paths from existing road centerlines. The search considers four cardinal orientations and compact variants when space is constrained. Grade site platforms and connectors while preserving solid existing patrol support. Keep old operational landmarks and water domains intact.
- Model buildings with a pure module planner returning unique, ordered voxel edits and `StructureDefinition` ownership. Each module has rooted, face-connected geometry and remains within the runtime support evaluation limit at both densities. Pavement markings are solid terrain materials. Modules and paving participate in existing blast, meshing, collider and collapse behavior.
- Reposition two existing required stationary ground threats onto open defense pads and update their landmarks. Equipment, weapons, threat armor, supplies, objectives, flight rules and resource rules retain their contracts. Site access connects to the established road and supply network.
- Expose generated site metadata in immutable replay presentation, tactical map and performance export. Regenerate it from the ordinary saved descriptor and command stream. No serialized installation geometry or dedicated engine meshes are needed.

## Consequences

The new identities add military architecture without replay migration or a separate authoritative entity system. Buildings use existing bounded voxel residency and support evaluation. More densely populated sites add voxel and support registration costs, particularly at Extra fine density. Performance comparisons must include both standard residency and actual site traversal/destruction. The 256-unit Expanded setting remains opt-in with Fine recommended. Explosive fuel and ammunition stores, richer airfield activity, convoy routes and multi-stage operations are tracked under VS-035 and VS-036.
