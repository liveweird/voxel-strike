# Helicopter collision investigation (v0.19.1)

## Reproduction on the published v0.19 rules

The player reported an abrupt halt near constructions. A containerized fixed-tick diagnostic reproduced it with the normal rules-1.3 spawn of seed 43, Relaxed, generators 1.6 and 1.7. The service shelter spans x=[112,119), z=[76,81) and reaches y=12 in both generators. Holding ordinary non-hover movement toward (115.25, 80.75) produced the following state at tick 150.

| Observation | Before tick 150 | After tick 150 |
| --- | --- | --- |
| Position (x, y, z) | (113.94593, 20.545, 84.88576) | (113.98874, 20.61, 84.750002) |
| Velocity (x, y, z) | (7.21728, 4.2, −22.88910) | (0, 3.9, 0) |
| Horizontal speed | 24 | 0 |
| Armor | 100 | 100 |

The aircraft was 8.61 units above the shelter roof and its center was 3.75 units from the wall. The old 9-unit desired cruise clearance was therefore short by 0.39 units. The old controller interpreted that shortage as a hard stop, canceling both horizontal velocity components. The same guard rejected movement from low hover until normal cruise clearance was restored, even on flat ground. The collision system emitted no damage event on the halt.

The affected path used the highest solid cell in a swept column envelope. This remains useful for anticipatory climb. An actual collision requires contact between the aircraft's physical envelope and occupied voxels; Havok simulates derived static colliders and physical debris while helicopter motion is authoritative and deterministic.

## Corrected response

New rules 1.4 keep the inertial steering and vertical guidance. A swept axis-aligned box with half extents (2.6, 1.5, 2.6) approximates the rotor and hull against current solid cells. The physical shape ignores cosmetic tail overhang and banking. Desired terrain clearance guides altitude; it does not prevent horizontal movement when the physical volume is clear. The vehicle rebounds from a genuine inward contact, while remaining tangential velocity allows glancing contacts to slide.

Combat converts the largest actual inward impact speed in a tick into armor damage above 4 units/s. The amount is rounded 2 × (speed − 4), capped at 40, followed by a 30-tick grace period after damage. Slow scrapes and virtual boundaries do not drain armor. A damaging contact uses the ordinary armor/damage event, audio cue and damage overlay. Training exercises the response without an armor resource.

Both detailed generators accept rules 1.2, 1.3 and 1.4. New deployments and the training range select 1.4. Existing saves/restarts and explicit links select their original rule identity; deploy a fresh sortie for the collision correction.

A separate seed-43 Relaxed route approaches the occupied warehouse wall in low hover, then accelerates toward it. The exact rules-1.4 replay fixture strikes at tick 1265 in both densities and applies 5 armor damage (52 → 47 after earlier enemy fire). The post-impact horizontal Z velocity is +2.298333 units/s, away from the wall, while the upward velocity remains +6.9 units/s. The position at contact is outside the wall's current occupied voxels. Reconstructing the saved sortie at that tick and continuing 29 ticks matches the pinned world and replay signatures with armor still at 47.

The production-style Chromium regression prepares the same command history, imports it through the ordinary save control, flies toward the wall with keyboard input and observes the rebound, 52 → 47 armor, no penetration and positive damage-overlay opacity. The [warehouse impact screenshot](collision-results/warehouse-impact.png) records the flight immediately following that contact. Manual desktop calibration of the rotor/hull approximation remains part of VS-008.

## Mission balance

The unchanged deterministic reference pilot completed four mission layouts (seeds 8, 42, 1, 43), all three difficulties, and both detailed densities under rules 1.4. Every case completed all objectives, disabled all four threats and retained 100 armor.

| Generator | Success | Completion ticks | Deterministic SHA-256 |
| --- | ---: | ---: | --- |
| 1.6 Fine | 12/12 | 923–1,124 | `f7ab4348789eb98b4ece85ec13a36d4e6b25f9447b5349890cdb505f04083d4d` |
| 1.7 Extra fine | 12/12 | 923–1,124 | `8dfeee993c341a4a1131f44d7b612c59516d3735c9e5463108bbf1da8a92fada` |

Raw [Fine](collision-results/pilot-1.6-rules-1.4.json) and [Extra fine](collision-results/pilot-1.7-rules-1.4.json) reports were captured before the package version bump. They demonstrate that ordinary approach, rescue and extraction remain possible with physical contacts. Historical rules keep their original reference-pilot and replay behavior.

## Current warehouse calibration (v0.30)

The new military warehouse in generator 1.20/1.21 was exercised at seed 43 with the published rules 1.9 flight and collision configuration. The test creates a combat session against the actual generated terrain, with hostile actors omitted so damage from the aircraft's terrain contact can be evaluated independently. A cruise pass from six units behind the warehouse clears it with full armor and forward velocity above 12 units per second in both terrain densities. A normal low-hover approach followed by acceleration into cruise also clears the warehouse with full armor.

A separate close-wall run-up places a valid nonpenetrating flight box at the back wall with 12 units per second of inward velocity. The swept-flight step reports a solid contact normal, inward impact speed greater than the four-unit damage threshold, outward rebound and a center position outside the wall. The run-up is a controlled flight-state fixture for contact geometry; the earlier combat-session regressions continue to verify applied armor loss, grace periods and exact restored replay.

Both current-density regressions pass with the actual half- and quarter-unit warehouse occupancy. Reproduce in the project container:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game exec vitest run src/game/sortie-collision.current.test.ts
```

## Building-corner sticking follow-up (v0.30.1)

Desktop feedback during v0.30 identified abrupt stops or sticking near buildings while cruising with keyboard and mouse. The earlier straight-wall and automatic clearance regressions exercise different contact geometry. A separate controlled numerical fixture reproduces a permanent stop at two perpendicular wall faces in both Fine (0.5) and Extra fine (0.25) occupancy grids. The specific player sortie and command history have not been captured. The regression uses actual wall-column heights for terrain guidance.

The fixture begins outside solid occupancy at center `(5.300000000000001, 9, 5.3)`, with velocity `(12, 0, 12)`, diagonal cruise input and perpendicular walls beginning at `x = 8` and `z = 8`. With the 2.6-unit horizontal half extents, the simultaneous contact belongs at `(5.4, 9, 5.4)`. Floating-point reconstruction of the first contact places the center at `x = 5.400000000000001`. The next horizontal sweep classifies that near-face start as nonoverlapping but rejects the negative entry fraction, which allows the aircraft to advance through the second wall. The next tick detects genuine overlap and the existing exceptional-overlap safeguard zeroes motion indefinitely. This is a deterministic contact precision defect independent of normal cruise acceleration or collision damage tuning.

The stable sweep policy normalizes each slab-local starting coordinate to an expanded voxel face within the existing machine-precision coordinate tolerance. The original displacement, actual flight position, velocity response, simultaneous-contact ordering and contact iteration bounds remain in use. Both grids rebound along both horizontal axes and allow continued movement away from the contacted corner. A genuine positive-volume overlap still uses the exceptional-overlap safeguard.

New sorties on generators 1.20 and 1.21 select rules 1.10. Training uses the same corrected player contact policy. Explicit rules 1.9 saves and links retain their prior trajectory, and a fresh deployment is required to exercise the correction. The actual generated warehouse straight-wall and cruise-clearance scenarios continue to exercise current flight rules.

The full collision damage pipeline applies armor loss and grace periods with the corrected flight configuration in both fine densities. The current warehouse tests and both current/historical replay identities pass. The [96-case reference-pilot sweep](balance-results/collision-1.10/README.md) has identical deterministic results to the published rules 1.9 sweep, with 71 as the lowest remaining armor. Chromium verifies warehouse impact feedback, fresh deployment and save protection, and historical replay import. A stale default-rule URL expectation was adjusted and the affected browser scenario passed its follow-up run.
