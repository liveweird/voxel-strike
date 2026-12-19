# ADR 0007 — Independent generator evolution and ridge-outpost layout

Status: Accepted.

## Context

The three published desert layouts share deterministic terrain, structure templates, target-pair choices and patrol behavior. A fourth layout adds replayable geography within the same desert biome. Published saves must continue to recreate their original world, exact command outcomes and mission identities.

## Decision

Generator `1.3.0` introduces the southeast-entry ridge-outpost layout alongside the existing crosswind, crescent and diagonal arrangements. Its narrow stepped rock ridge occupies two segments at x46–59 and x72–85, z51–53, with a 12-cell gap at x60–71 and an absolute top of 12. The ridge is authored as ordinary material-resisting voxel occupancy before the shared assembler creates the operational pads, structures and scout corridor. Its footprint avoids their complete jitter envelopes. The fourth layout uses existing structures, the stationary turret target pairs, one optional scout, two supplies, the rescue/retrieval objective and extraction.

Name each published generator explicitly. `PATROL_GENERATOR_VERSION` identifies 1.2.0, `RIDGE_GENERATOR_VERSION` identifies 1.3.0, and `LATEST_GENERATOR_VERSION` selects the named current version. The shared patrol assembler selects the frozen three-layout table for 1.2 and the separate four-layout table for 1.3. Their layout-selection and content random streams keep the established draw order. Only the ridge-outpost branch adds the new terrain edits. Historical mission identities retain their exact prefixes; the new version uses `desert-sortie-v13-<seed>`.

Save format `2.0.0` and combat rules `1.2.0` continue to describe the same serialization and gameplay behavior. A content-only change can advance the generator independently of the rules.

| Save format | Generator versions | Rules version | Difficulty |
| --- | --- | --- | --- |
| `1.0.0` | `1.0.0` | `1.0.0` | Implicit Standard |
| `2.0.0` | `1.0.0`, `1.1.0` | `1.1.0` | Explicit preset |
| `2.0.0` | `1.2.0`, `1.3.0` | `1.2.0` | Explicit preset |

New unversioned deployments select generator 1.3.0. Exact links, saves and restarts retain their versioned identity. An explicit generator 1.2 or 1.3 implies rules 1.2. A rules-only 1.2 link retains its historical generation default of 1.2 when constructing a new runtime, while its unspecified generator field can match a compatible existing 1.3 save. Unsupported explicit combinations continue to report the existing protected-link error.

## Consequences

- Published 1.0, 1.1 and 1.2 worlds and replay results remain supported by their immutable goldens and continuation fixtures.
- Generator 1.3 requires independent branch signatures, replay fixtures and seeded playability evidence before its public release.
- The version-selectable reference-pilot sweep can reproduce both the established 1.2 workload and the expanded 1.3 workload. Generated content may vary across versions for the same seed.
- Placement and ridge edits remain authoritative. The renderer and Havok collision adapters derive the new terrain through the existing presentation boundary.
