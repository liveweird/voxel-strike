# Destruction and local structural collapse

## Blast rules

Voxel edits use the material registry and one authoritative world mutation API. For the first combat slice, a blast has a center, positive radius and strength in the range `(0,1]`. Evaluate voxel centers inside the sphere. The available damage decreases linearly from the blast center to its radius. Remove an occupied voxel when the available damage meets its material's normalized resistance threshold. A zero-resistance material can be removed anywhere within the sphere by a positive-strength blast. Repeated blasts can remove newly exposed material; the initial rule uses per-blast resistance thresholds.

Clamp blast iteration to the bounded world. Return the actual removed cells and their material IDs, the committed world revision and dirty chunk set. Preserve deterministic iteration and a budgeted sample of debris positions. Collision and sightline queries read the edited voxel state immediately. Geometry and rigid-body terrain colliders are refreshed together in the initial renderer.

The technical range uses zero-resistance fixture materials to preserve the established benchmark workload. Gameplay materials can use different strengths to make cannon fire, light rockets and heavy explosives tactically distinct.

## Structure support

Structures carry stable gameplay identities independent of material IDs and physical debris bodies. Register bounded structure cells when placing a template; reject overlapping ownership. Maintain ownership information for affected structures, so an explosion removing a structure cell or terrain directly beneath it can trigger a local evaluation.

Use six-face connectivity inside a single structure. A connected component is supported when any occupied cell has a solid non-structure terrain cell immediately below it, or is anchored at the world floor. Components disconnected from these supports are detached. Evaluate a complete bounded structure before mutating it, so a partially evaluated connectivity search cannot collapse a valid support prematurely. Drain pending whole-structure evaluations on later simulation ticks. Ownership survives destruction for stable objective tracking; any future construction mechanism must explicitly define how ownership changes.

For each detached component, remove its occupied cells in an atomic batch and emit a deterministic fragment description containing its source structure ID, component cells/materials and bounds. Preserve the source structure identity for mission objectives even when fragments detach. The renderer and physics adapter can group or sample these fragments into a bounded pool of rigid bodies and GPU-driven smaller debris. All occupied world edits remain authoritative.

## Verification

- Material threshold, exact sphere boundaries, repeated blasts and chunk-edge changes.
- Supported roofs and overhangs connected to a grounded component.
- Detached components after severing a support, including across chunk boundaries.
- Terrain removal beneath an otherwise intact structure.
- Deterministic fragment identity and occupancy accounting.
- Terrain collision and line-of-sight changes are consistent with committed blast and collapse edits.
- Render and physics workloads remain bounded during repeated explosions.
