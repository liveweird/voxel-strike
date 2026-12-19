# ADR 0011 — Authoritative aircraft contact

Status: Accepted for the v0.19.1 collision correction.

## Context

The rules-1.3 flight controller consulted the highest terrain column through a conservative swept guidance footprint. It treated the desired cruising or hover clearance as a hard contact limit, cutting movement and setting both horizontal velocity components to zero when the desired margin was unavailable. The player observed this around buildings, and requested physical rebound and damage on impact.

## Decision

Use the existing column-surface lookahead to guide vertical velocity. In new rules 1.4, resolve actual contacts using the current authoritative occupied voxels and a swept axis-aligned gameplay box with physical half extents (2.6, 1.5, 2.6) world units. The envelope approximates the rotor and hull; cosmetic tail, pitch and bank do not change the collision shape. It is independent of the larger 3.75-unit guidance footprint. Sweeping against occupied cells preserves the effect of destroyed walls and openings at both fine resolutions.

Use deterministic first-contact time and outward normal, reflect the inward normal velocity with restitution 0.35 at meaningful impact speed, and keep tangential motion. The solver checks the remaining tick displacement with bounded contacts. Slow pressure is projected out without repeated energetic rebounds. Virtual map limits and the synthetic world floor are non-damaging safety boundaries. The highest-column lookahead remains a desired altitude, allowing movement while the aircraft climbs when the physical volume has room.

The flight step exposes the strongest actual inward normal-speed impact to combat as typed internal evidence. Combat applies the existing armor damage and event path above 4 units/s, using rounded 2 × (impact speed − 4) and a 40-armor cap. A 30-tick grace window after applied damage bounds corner and rebound bursts. Ordinary weapon damage remains independent. The training range uses the same physical controller without armor accounting.

Use rules 1.4 for new detailed generator 1.6/1.7 sorties; published 1.0–1.3 rules and saves retain exact behavior. The contact grace state is internal and deterministic, reconstructed through ordinary command replay. Serialized command, save, snapshot and damage event contracts retain their existing shapes.

## Consequences

The authoritative contact check runs on actual voxel occupancy, using a bounded candidate search and terrain broadphase. Rendered Havok colliders and dynamic debris do not drive authoritative flight. A future precisely oriented fuselage or rotor-blade contact simulation would require its own measured and versioned design.

See the [collision investigation](../gameplay/flight-collisions.md) for reproduction, physical response and verification.
