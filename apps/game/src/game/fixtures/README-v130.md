# Generator 1.3 verification fixtures

`v130-ridge-rock-terrain.json` is a portable save-format `2.0.0` record using generator `1.3.0` and rules `1.2.0`. It was captured from authoritative core commit `fd876a078a7d4eed815026a8ed5e130652ac5beb` through the public runtime.

The recorded seed-43 ridge-outpost sortie applies accepted ordinary flight commands for 90 ticks, launches a rocket while continuing toward the ridge for 24 ticks, then idles through tick 270. The rocket removes the known ridge rock voxel at `(59, 11, 52)`, whose original material ID is stored in the fixture. The compatibility test restores and exactly re-exports the save, verifies branch identity, rock removal, patrol movement and the full authoritative signature, applies a fixed 120-tick continuation, verifies its save and signature, and restores the continued save again.

`v130-reference-pilot-goldens.json` freezes reference-pilot metrics for all twelve layout and target-pair branches, distributing relaxed, standard and veteran difficulty across each layout family. Every branch completes through the public runtime with the scout disabled and positive remaining armor, fuel and cannon ammunition.

Do not regenerate these records for later implementation changes. Add a new versioned fixture set when generator behavior intentionally changes.
