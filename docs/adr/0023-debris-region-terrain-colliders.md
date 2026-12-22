# ADR 0023 — Debris-region terrain colliders

Status: Accepted for the v0.41 technical preview.

## Context

Terrain admission constructs greedy visible geometry and Havok mesh shapes synchronously. The expanded v0.38 CPU fixtures attribute 38–44% of eager startup time to collider installation. The authoritative flight, weapon, line-of-sight and ground support systems use voxel queries; the normal sortie needs Havok terrain bodies for presentation debris. Reducing the number of derived shapes in the wider camera footprint can improve construction and traversal cost without changing gameplay.

## Decision

`ChunkRenderer` supports eager (the established default for standalone callers) and manual collider activation. Both modes use the same paired greedy extraction and retain the same prepared collision surfaces. In manual mode, renderer state remembers a requested collider even when a chunk is empty. Creating or disposing an actual Havok shape is separate from changing the request. Dirty rebuilds refresh prepared arrays, recreate active shapes synchronously and preserve visible mesh identity. Removing a chunk clears its shape, geometry and requested state.

`ChunkResidency` keeps the existing required render coverage across the camera, upstream shadow casters and all physical debris regions. In manual mode it activates every allocated layer in each required debris column before physics. Existing requested shapes retain a one-column margin to avoid oscillation, and departed requests clear independently of visible meshes. Requests are tracked independently from actual shape-transition counters, so geometry becoming empty or newly exposed cannot create a stale collider state. The original optional admission count/time budget remains intact. Authoritative terrain, support collapse, actor positions and command replay never depend on presentation residency.

The normal sortie enables debris-region colliders by default after matched CPU and gameplay browser validation. `?colliders=eager` selects the eager diagnostic fallback. Its versioned performance export distinguishes prepared collision geometry from active shape geometry, tracks both required and optional construction phases and reports collider transition timings. Existing dirty rebuild and destruction measurements retain their meaning. The benchmark range includes a generated-world fixed-camera traversal with live Havok debris, phase-by-phase frame samples, visible-tab validation and complete resource cleanup. A separately repeatable NullEngine fixture compares construction modes using real shapes and fixed debris regions.

## Consequences

Manual collider admission trades eager construction work for a bounded first-blast activation cost. The CPU fixture verifies lower initial and diagonal admission costs together with identical prepared geometry and authoritative blast counts. Native hardware performance, including GPU frame tails, remains a distinct gate. Eager mode provides a small rollback surface and continues to support the technical destruction range. No changes to mission generation, simulation, rules or save versions are necessary.
