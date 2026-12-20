# ADR 0016 — Versioned forest biome

Status: Accepted.

## Context

The player approved a forest expansion following the calibration of the desert sorties. Woodland scenery needs to participate in the same authoritative destruction, sightline and flight-clearance model as military structures. New terrain, material definitions and support footprints affect replay outcomes, so they require independently versioned generation.

## Decision

Forest generators `1.22.0` and `1.23.0` map to Fine and Extra fine vegetation and terrain. They share the existing `desert-sortie-generator` family identifier as an opaque historical ID. Both use rules `1.11.0`, which already defines the accepted flight and difficulty model. Previous generator versions `1.0.0` through `1.21.0` remain available, and new deployments initially select desert. The mission definition's biome enum includes `desert` and `forest` from schema revision `1.3.0`. Save format 2.0.0 and URL identity continue to derive the biome from the generator version.

Generate the completed camp layout with the chosen biome palette, then use an independent seeded stream to place complete rooted vegetation structures. The existing hill and road elevations, camp and mission placements remain deterministic. Forest dirt, moss, foliage, trunk and understory materials are solid and destructible. Conifers and shrubs own their cells through the same structure support system as military structures. Keep placements bounded and protect the physical footprint of mission landmarks, road loops and approaches. Structural failure removes unsupported components through the existing collapse and debris budgets.

The runtime installs the appearance associated with `mission.biome`. The shared scene, terrain material, lights and shadow generator are reused across biome changes. Biome-specific debris and rotor-wash particle resources are disposed and recreated where needed. Foliage and structure materials are recorded as generated content and contribute to the existing tactical map and authoritative collider geometry.

## Consequences

- Previous replays resolve their original desert identity. Forest replays reconstruct their own terrain, vegetation and mission identity by generator version, with the existing save shape.
- Woodland cover and collision are real voxel occupancy. Destruction changes targeting, support and geometry consistently.
- Forest art density and placement can be calibrated before the new generator identities are published. Future changes to authoritative forest geometry require new generator versions.
- The new content reuses the established mission and combat roles. Woodland variation comes from terrain materials, clustered cover, the existing encounter composition and the selected seed.
