# ADR 0013 — Versioned ground encounters

Status: Accepted for v0.23.

## Context

The four existing ground-threat slots use generic defense and scout behavior. The user requested varied miniature infantry, armored vehicles and mobile air-defense systems. These equipment identities need readable encounter roles and reliable terrain support across both fine grids. Published aerial and earlier sortie identities must remain reproducible.

## Decision

Generators 1.10 and 1.11 wrap the corresponding aerial generators (1.8 and 1.9). A dedicated seeded stream assigns one infantry, armor, air-defense and recon variant to the existing slots. One of the three vehicle roles uses the optional road patrol, with corner waypoints inset by half a world unit for the wider footprints. The original voxel world, objective IDs, supplies and optional aircraft remain stable. Only the new generated encounter receives the equipment metadata, physical support footprints and updated hit radii, armor and locomotion speeds. Equipment names are presentation metadata maintained separately from simulation definitions.

Rules 1.6 retain the flight, aerial and resource configuration and add immutable specialized infantry, armored and air-defense attack profiles. The existing base profile applies to recon and earlier ground definitions. Each profile has its own detection range, windup, cooldown, projectile speed and damage within the earlier difficulty damage budget. A passive attack mode is supported by the simulation for future objective equipment. The authoritative simulation resolves profile damage using the original shooter ID retained by each enemy projectile. Support checks cover the entire footprint at rest and along a swept patrol segment, with current authoritative voxel occupancy after blasts. Historical definitions retain their original support checks.

The equipment catalog maps generated IDs to original model factories and descriptive target labels. The shared ground view owns weapon yaw, actual muzzle attachments, targeting indicator, shadow casters and wreck presentation. It derives visual round and flash origins from a presentation-only event copy, and rounds converge to their committed positions. The canonical event and saved input stream remain unchanged. Generator and rules compatibility is exact, with rules-only 1.6 links resolving to generator 1.10. Save format 2.0 regenerates metadata and combat state through ordinary replay.

## Consequences

The deployment retains four ground actors and one optional aircraft while introducing recognizable roles and a wider mix of road patrols. The versioned roster, full footprint path, previous generator signatures, immutable profile configurations and replay checkpoints receive targeted regression coverage. See the [ground-combat guide](../gameplay/ground-combat.md) for visual provenance and validation evidence.
