# Ground roster generator goldens

`ground-generator-goldens.json` pins all four layouts for generator `1.10.0` at half-unit resolution
and generator `1.11.0` at quarter-unit resolution. Each signature includes the complete mission,
combat, wrapped-world, structure, equipment and ground-landmark hashes. The shared identity corpus
also records each equipment-to-actor mapping and the matching landmark positions and hit radii.

The baseline release identifies the published aerial generators that these versions wrap. The signatures
use the shared canonical generator traversal and hash helper. Update them only under a new generator version;
published `1.10.0` and `1.11.0` identities are compatibility contracts.
