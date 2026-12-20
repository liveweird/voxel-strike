# ADR 0015 — Versioned resource calibration

Status: Accepted.

## Context

The player reported that v0.32 Standard sorties felt too easy, including resource management, and confirmed the current keyboard/pointer flight tuning. The prior 96-case reference sweep consumed a small fraction of the generated starting fuel and cannon ammunition and never collected a cache. New difficulty thresholds change authoritative command-stream outcomes and must preserve published save identities.

## Decision

Rules `1.11.0` are the default for generators `1.20.0` and `1.21.0`, which also continue to support their published rules `1.9.0` and `1.10.0`. The generator still supplies the map, spawn, equipment, objectives and supply positions. Rules 1.11 attach an immutable resource-budget policy for Standard and Veteran. Relaxed inherits its generated budget. The policy provides starting resources, capacities and supply contents keyed by the two stable supply IDs. The runtime applies it to a derived combat definition before creating the simulation session and the immutable presentation metadata. Historical rules without a resource policy use their original generated combat definitions.

Standard and Veteran shorten typed hostile weapon windup and cooldown in rules 1.11. Damage, trajectories, flight, impacts, player weapon effectiveness and mission interactions use the previous definitions. Detailed values are in the [difficulty guide](../gameplay/difficulty.md#current-balance-rules-111).

The existing save format `2.0.0` already records the rules version, generator version, seed and difficulty. The versioned policy is reconstructed by that descriptor, so no additional public save field or generator version is required. Explicit 1.10 links, saved records, replay and restart continue to resolve their historical configuration.

## Consequences

- The simulation, HUD capacity meters and supply guidance use the same effective resource definition.
- Terrain, objective placement, equipment and geometry remain reproducible across balance versions.
- Current and historical reference-pilot sweeps, pressure tests, replay fixtures and ordinary resupply scenarios establish compatibility and machine-verifiable mission accessibility. Player difficulty judgments continue to inform future revisions.
