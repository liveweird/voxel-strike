# ADR 0014 — Versioned strategic encounters

Status: Accepted for v0.24.

## Context

The existing ground roster provides deterministic infantry, recon, armor and mobile air-defense encounters. The remaining requested military miniature systems include longer-range air defenses, artillery and ballistic missile launchers. Additional procedural mission variety needs predictable resources and a stable replay identity.

## Decision

Generators 1.12 and 1.13 wrap the matching published ground generators. A separate salted seeded stream selects the original ground roster or a strategic encounter family. The ground family preserves its combat and objectives. The strategic family retains three fixed ground slots, one optional road slot and the optional aerial patrol. It assigns stationary infantry, one air-defense system and one passive launcher to the fixed slots, and a recon or armored vehicle to the existing road loop. The destroy objective identifies the defense system and launcher as its required targets. The underlying world, other objectives, supply capacities and locations remain those of the matching ground generator. Existing road insets carry forward.

Rules 1.7 extend the immutable rules-1.6 profile set with a slower, longer-range strategic-defense profile. Passive launchers are destructible mission actors through the existing attack-profile, weapon intersection, terrain support and actor-destroyed contracts. They use fictional armor and physical footprint values within the established arcade encounter budget. The browser maps the equipment metadata to original model geometry and descriptive mission/target labels. A defense and launcher objective uses the existing destroy-objective machinery and command stream.

New deployments use generator 1.12 (Fine) or 1.13 (Extra fine) with rules 1.7. Existing generator and rules identities remain exact. Rules-only 1.6 links select generator 1.10, and rules-only 1.7 links select 1.12. Save format 2.0 continues to regenerate the complete encounter and simulate the recorded input sequence. No additional serialized state is required.

## Consequences

The new encounter family adds tactical variety within the existing actor and supply budget. Models have visually distinctive launcher and radar geometry with presentation-only muzzle anchors, opaque shadow casters and borrowed scene materials. Generator goldens, replay continuation, resource-bounded reference sorties and ordinary browser operations guard the new family. See the [strategic combat guide](../gameplay/strategic-combat.md).
