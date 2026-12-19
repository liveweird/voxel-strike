# Published replay compatibility fixtures

These records were captured from Voxel Strike v0.5.0 candidate `850324801b715379ddd0693d6b209745823c7c42` using pinned container Node and the ordinary recorded fixed-tick runtime. The five portable saves use generator and rules version `1.0.0` and save format `1.0.0`. They intentionally retain the original accepted command streams and resulting authoritative state.

| Record | Seed | Verified outcome |
| --- | --- | --- |
| `v050-active.json` | 91 | Initial state, rocket-damaged terrain and ammunition after 24 ticks, then 60 idle ticks of continuation |
| `v050-partial.json` | 42 | Active sortie after completing an objective |
| `v050-supply.json` | 42 | Successful low-hover resupply through ordinary controls |
| `v050-terminal.json` | 42 | Successful extraction after defeating threats and completing the field objective |
| `v050-failure.json` | 42 | Enemy-fire terminal failure |

The expected signatures store snapshots, exact occupied and removed voxel counts, and a 32-bit FNV-1a digest of material IDs in Z/Y/X traversal order. Tests compare resource accounting, progression and voxel state exactly and normalize fractional snapshot coordinates to six decimal places for platform rounding. Legacy export and continuation retain the source version identity.

`legacy-rules-v050.json` records the effective flight, combat and mission tuning of the same source revision, including the values originally inherited from simulation defaults. The legacy rules regression compares the complete resolved configuration against this fixed fixture.

Keep these fixtures immutable as gameplay changes. For a new generator or rules version, add newly captured fixtures with their own provenance and expected state using the same recording approach. The complete generated headless scenario in `sortie-terrain.test.ts` provides a reference for creating accepted command streams.
