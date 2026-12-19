# Generator 1.2 compatibility signatures

`v120-generator-goldens.json` freezes all nine combinations of the three desert layouts and three
required turret-target pairs for generator `1.2.0`. In addition to deterministic world, mission,
combat and structure hashes, each record stores the patrol scout's ordered waypoint loop so corner
and direction changes are detected directly.

The records are captured once from the integrated 1.2 core commit through public generator output.
World traversal is Z/Y/X and hashes use unsigned FNV-1a. Canonical object hashes sort keys and round
non-integer numbers to nine decimal places. Later implementation changes must not regenerate these
records; a new generator version requires a new fixture set.
