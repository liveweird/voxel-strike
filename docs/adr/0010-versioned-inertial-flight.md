# ADR 0010 — Versioned inertial flight tuning

Status: Accepted for v0.19 preview.

## Context

The player requested stronger inertia and turning drift after playtesting the v0.18 game. The existing fixed-tick controller already maintains world-space horizontal velocity, bounds acceleration and probes the swept rotor footprint along actual velocity. Published sortie saves replay their original command stream from a versioned descriptor.

## Decision

Publish an immutable new gameplay profile, `INERTIAL_FLIGHT_CONFIG`, using the existing controller and public command and snapshot contracts. Reduce cruise acceleration from 18 to 14 world units/s², passive braking from 12 to 6 world units/s², and yaw rate from 270 to 180 degrees/s. Keep maximum cruise speed at 24, explicit hover acceleration/braking at 30, and hover speed at 4. Keep gameplay clearance, footprint, margins and vertical handling at their previous values. The flight training range uses the same profile.

Use new rules 1.3 for new generator 1.6 and 1.7 deployments. Both detailed generators accept published rules 1.2. Generators 1.2–1.5 default to rules 1.2, and older generator/rules families retain their established mappings. Explicit rules-only 1.2 links select historical generator 1.2, and rules-only 1.3 links select generator 1.6. A saved sortie reconstructs the exact recorded identity. No serialized contract shape or generator revision is needed.

Presentation derives bounded pitch and bank from heading-relative authoritative velocity. The model's root represents the authoritative position and heading, with a child attitude transform and a frame-rate-independent response. The reset lifecycle installs the new snapshot and resets presentation state on every deployment, reload and restart. Aim, camera basis, collision and terrain clearance continue to use their existing contracts.

## Consequences

The player must anticipate turns and coast-down. Explicit hover provides a stronger deliberate means of slowing for close maneuvering and interaction. The maximum passive stopping distance is significant within a 128-unit mission; test the feel with normal player controls before treating tuning as final.

The [flight calibration](../gameplay/flight-feel.md) records measured trajectories, reference-pilot results and browser verification. Later authoritative tuning needs a new rules version with the previous profile and replay fixtures retained.
