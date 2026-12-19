# ADR 0005 — Versioned difficulty and encounter layouts

Status: Accepted.

## Context

Version 0.5.0 published canonical deterministic replay saves. Difficulty tuning and new procedural arrangements change the outcomes of a command stream. The saved source identity must select the original world and rules throughout restore, continuation and restart.

## Decision

The runtime resolves a frozen descriptor containing seed, generator identity/version, rules version, difficulty and save format before constructing the world. The legacy save format `1.0.0` selects generator `1.0.0`, rules `1.0.0` and implicit Standard tuning. Its full original flight, combat and mission configuration is pinned independently of future simulation defaults. Legacy continuation and restart retain that descriptor and re-export the original closed save shape.

Save format `2.0.0` requires an explicit `difficulty` enum. It selects rules version `1.1.0` and generator version `1.0.0` or `1.1.0`. Commands, snapshots and events retain their existing format. Schema revision `1.1.0` accepts both strict save variants. The runtime rejects unsupported descriptor combinations before generating terrain.

| Preset | Hostile damage per hit | Windup ticks | Cooldown ticks |
| --- | ---: | ---: | ---: |
| Relaxed | 8 | 75 | 120 |
| Standard | 12 | 45 | 90 |
| Veteran | 16 | 35 | 75 |

These are initial tuning values at 60 simulation ticks per second. Other flight, weapon, resource and objective parameters retain the established rules. The player chooses difficulty when deploying a new sortie. A replay carries its own immutable preset.

Generator `1.1.0` uses three bounded arrangements of the same desert assets and chooses two required turret targets from three alternatives. A dedicated seeded selection stream retains deterministic content jitter and the rescue/retrieval choice. Both versions use explicit stable source identities and share identical assembly helpers.

The later generator/rules 1.2 pairing is specified in [ADR 0006](0006-versioned-ground-patrols.md).

## Consequences

- Published v0.5 replay fixtures and the pinned effective-rule fixture verify compatibility independently of current implementation defaults.
- Seed links can reproduce a particular layout and difficulty when they include the versioned descriptor.
- Expanding or tuning gameplay requires selecting a new version while retaining previous supported descriptors and their regression fixtures.
- Difficulty and layout validation establish automated solvability. Human playtesting remains necessary for enjoyment and balance.
