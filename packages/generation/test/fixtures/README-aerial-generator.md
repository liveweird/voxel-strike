# Aerial generator compatibility goldens

`aerial-generator-goldens.json` freezes all four layout branches for generators `1.8.0` and
`1.9.0`. Each record uses the existing canonical generator-signature helper to pin the complete
mission and combat definitions, authoritative voxel traversal, structures, target pair and ground
patrol. The aircraft's initial world position is recorded separately so terrain-dependent spawn
altitude remains reviewable instead of being visible only through the combat hash.

The records were captured from the integrated v0.22 generator through public `generateSortie`
output. Seeds 8, 11, 5 and 43 select crosswind, crescent, diagonal and ridge-outpost respectively.
World traversal is Z/Y/X and hashes use unsigned FNV-1a after canonical key ordering and
nine-decimal numeric normalization. Published records are immutable; any intended world, mission,
combat, structure or aircraft-spawn change requires a new generator version and fixture set.
