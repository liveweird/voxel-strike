# Generator 1.3 compatibility signatures

`v130-generator-goldens.json` freezes all twelve combinations of the four desert layouts and three required turret-target pairs for generator `1.3.0`. In addition to deterministic world, mission, combat and structure hashes, every record stores the patrol scout's ordered waypoint loop. The branch table explicitly identifies crosswind, crescent, diagonal and ridge-outpost before comparing full signatures.

The records were captured once from authoritative core commit `fd876a078a7d4eed815026a8ed5e130652ac5beb` through public generator output. World traversal is Z/Y/X and hashes use unsigned FNV-1a. Canonical object hashes sort keys and round non-integer numbers to nine decimal places. Later implementation changes must preserve these records. A future generator version requires a new fixture set.

The shared `generator-signature.test-helper.ts` owns this traversal and hashing implementation for both generator 1.2 and 1.3. The 1.3 fixture capture did not alter historical golden records.
