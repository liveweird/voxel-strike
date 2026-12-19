# Generator and rules 1.1 replay fixtures

The three `v110-<difficulty>.json` records were captured from commit
`df07cf833f63215cfdba1be6cf7ac83ca0553bf6` through the public authoritative runtime. Each is a
portable save-format `2.0.0` record using generator and rules version `1.1.0` and one of the three
published difficulty presets.

Every command was accepted and recorded normally. The compact scenario flies west, launches a
rocket into live terrain, saves, then continues with a fixed ordinary input. Stored expectations
include complete authoritative snapshots, occupied and removed voxel counts, and a Z/Y/X FNV-1a
material digest. Fractional snapshot values are normalized to six decimal places by the test only.

The test reconstructs each save, verifies exact re-export, applies the recorded continuation,
verifies its second immutable signature and save, and reconstructs that continued save again. Do not
regenerate these records when later implementations change; introduce a new versioned fixture set.
