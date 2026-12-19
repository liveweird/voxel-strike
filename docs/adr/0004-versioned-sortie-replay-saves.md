# ADR 0004 — Versioned sortie replay saves

Status: Accepted for the initial local persistence implementation.

## Context

The game generates terrain and mission setup from a deterministic seed and uses fixed-tick commands to drive combat, destruction, supplies and objective progress. Gameplay authority is independent of Babylon and Havok. A local save must reproduce edited voxel occupancy, live projectiles, cooldowns, structure-support queues, mission progress and resources. Saving only a presentation snapshot would omit internal authoritative state needed to continue the sortie.

## Decision

Store the initial generator identity and its version, the seed, the mission/player identities, the deterministic rules version, the final tick, and a run-length encoded stream of accepted `SortieInput`s. Each run represents identical inputs for consecutive ticks. Schema and semantic validation enforce the command and save formats, run counts, tick bounds and identities. On restore, construct a new world and session and replay the recorded commands through their ordinary authoritative entry point. Commit the replacement runtime to the UI only after successful reconstruction. Cosmetic physics fragments, GPU effects, camera and audio are derived afresh.

The initial replay budget is 72,000 ticks (20 minutes at 60 Hz), exceeding the first sortie's fuel supply and resupply budget. The browser stores one active local record using IndexedDB, which accommodates larger command logs without synchronous main-thread storage writes. Save automatically at periodic gameplay boundaries and allow manual export/import of a portable JSON record. A malformed import or incompatible rules/generator version must leave the running sortie intact and display an actionable error.

The local record has a storage-only revision token. Each write compares its expected revision and replaces the record in one IndexedDB read-write transaction. A tab with an obsolete revision cannot overwrite a newer record. Explicit seed links to a different layout suspend autosaving until the pilot saves or deploys. Invalid local records also suspend autosave until that explicit action. Import accepts JSON files up to 32 MiB, and only validated replay state can replace a live runtime. Long replays run in 120-tick batches with progress indication and cancellation during disposal.

Generator and rules versions identify deterministic behavior. Changes to terrain placement/materials, gameplay tuning or tick semantics after a release require a version increment. The first implementation accepted one exact source combination. The versioned runtime now resolves both the original v0.5 format and the newer explicit difficulty format according to [ADR 0005](0005-versioned-difficulty-and-layouts.md). Compatible presentation and engineering changes do not require a rules-version change. Preserve older reconstruction behavior and fixtures as gameplay versions evolve.

## Consequences

- Save state includes all authoritative outcomes through replay without maintaining a parallel serialization of mutable internals.
- Replay cost grows with recorded tick count. Measure larger records and move replay into a worker or add authoritative checkpoints if loading latency warrants it.
- Autosave records are local to the browser profile and origin. Exported JSON enables backup and portability across installations of the compatible game version.
- Gameplay determinism is checked with reconstructed world occupancy and snapshots. Browser tests verify persistence through normal controls and reload.
