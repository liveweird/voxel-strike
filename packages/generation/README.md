# Voxel Strike seeded sortie generation

`@voxel-strike/generation` builds a complete, engine-independent desert sortie from one unsigned
32-bit seed. Generator identity `desert-sortie-generator` version `1.0.0` fixes the terrain,
placements, materials, mission and combat setup needed to reproduce a sortie.

`generateSortie(seed)` returns the validated mission payload, authoritative `VoxelWorld`, stable
structure ownership definitions, combat definition, material palette and presentation landmarks.
The 128×32×128 world uses four destructible materials and constrained non-overlapping zones for a
bunker, warehouse, watchtower, checkpoint wall, service shelter, threats, resupply, a rescue or retrieval site,
spawn and extraction. Operational pads are flattened and kept clear. Helipad markings, tire tracks
and sandstone outcrops are actual voxel materials, and generated structures remain true occupied voxels.

The fixed zones bound generator failure modes while seeded jitter, terrain phases, wall orientation
and secondary objective selection provide repeatable variation. Six minutes of initial fuel and
two resupply points make the first balance pass deliberately generous. Mission pacing and material
resistance require playtesting after combat presentation is integrated.

Run checks through the repository container workflow after integration:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/generation check
```
