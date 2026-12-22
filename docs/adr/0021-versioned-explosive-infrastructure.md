# ADR 0021 — Versioned explosive infrastructure

Status: Accepted for the v0.39 technical preview.

## Context

Military installations include fuel storage and ammunition stores. A damaged prop should ignite and later detonate, destroying nearby voxel structures and affecting combat actors. Fixed-tick command replay, authoritative voxel ownership, synchronous dirty geometry and collision rebuild, and bounded support/debris workloads remain the core architecture.

## Decision

Expanded explosive generator versions 1.36.0–1.39.0 wrap the corresponding existing installation worlds and use independently seeded, dry, bounded placement of four original destructible props at the two sites. The marks, roof, shell and support use registered solid voxel materials. Their registered IDs are also explosive definitions. Published generator versions and palettes retain their behavior. The new versions use rules 1.12.0, inheriting 1.11 resource budgets, flight and hostile settings.

The canonical contract adds format-3 combat and sortie snapshots with explosive structure integrity and a deterministic lifecycle (`intact`, `burning`, `detonated`), plus explicit ignition and detonation events. Save format 2.0.0 continues to store the versioned descriptor and command stream. All current hazard state, fuse ordering and voxel edits reconstruct through ordinary commands.

A prop ignites once when its cumulative owned-voxel loss reaches its configured threshold. Fuel and ammunition profiles use fictional game units for loss percentage, fuse ticks, blast radius, blast strength and maximum actor damage. The current profiles are 20%, 60 ticks, radius 6, strength 1, damage 110 for fuel and 25%, 30 ticks, radius 6.5, strength 1, damage 150 for ammunition. Those values belong to rules 1.12 and can be tuned in future versioned rules.

Each tick processes at most one due prop, ordered by ready tick and stable ID with eight ticks of global spacing. Mark the source spent, remove its remaining owned voxels with a regular destruction commit, compute collateral line of sight against surviving terrain, apply the area blast as another commit, then apply deterministic actor damage. Subsequent loss can ignite another prop after its own fuse. Observe ordinary blast and deferred support removals. The terrain indexes and counts only the explicitly registered explosive structures, so the historical terrain adapter does not allocate another ownership map for older sorties or vegetation. Support, dirty chunks, derived meshes and colliders retain existing authority.

The presentation derives ignition fire from the current snapshot, caps active fire slots at four, scales existing bounded explosion effects, uses spatial combat audio, and marks fuel/ammunition targets and burning states on the HUD and tactical map. Physical debris uses the existing capped pool. Rendering is transient and never modifies the world.

## Consequences

The new identities support deterministic chains without adding real-time timers or save migration. Direct cannon/rocket and support removals can ignite props; existing hostile ammunition terrain behavior is retained. The source removal bypasses its own shell as collateral cover while surviving neighboring terrain still occludes actor damage. The configured interval limits secondary bursts even in eight-tick catch-up processing. Human balancing and more varied infrastructure remain follow-up work. Validate exact chain restoration, old generator/rule identity, generated safe footprints, actual paired blasts at both densities and runtime performance before release.
