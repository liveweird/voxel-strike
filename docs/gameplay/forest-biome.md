# Forest biome

Forest sorties place the existing military installations, patrols and mixed objectives in a temperate woodland diorama. Rolling moss-covered terrain, dirt patrol loops, olive concrete, layered conifers and low understory establish the visual identity. Cool sky fill and a softer sun give woodland terrain a distinct atmosphere. The tactical map samples the same authoritative materials, and the vehicle silhouettes, objective markers and mission interface follow the established conventions.

## Deploy and replay

Choose **Forest** in the Biome selector and the desired Terrain detail, then Deploy. Fine and Extra fine use generators `1.22.0` and `1.23.0`, respectively. Both use the current rules `1.11.0`, including the calibrated Standard and Veteran economy. Try [seed 8 Fine](http://localhost:5173/?seed=8&difficulty=standard&generator=1.22.0&rules=1.11.0) or [seed 43 Extra fine](http://localhost:5173/?seed=43&difficulty=standard&generator=1.23.0&rules=1.11.0). The generator version in saved records and shared links determines the biome and voxel size. The Desert selector returns new deployments to the existing desert generator pair. Restart keeps the active sortie's identity.

## Destructible woodland

Trees and shrubs occupy the same voxel world as buildings and hills. Each conifer contains a face-connected trunk and stepped crown supported by the ground. Weapon impacts remove material according to blast resistance; unsupported fragments collapse through the existing structural support system. The collider and terrain trace are reconstructed from the committed voxel state. Aim through a clearing or destroy nearby cover when terrain blocks a target. Trees affect flight clearance and impact collision, so cruise above their crowns, and use the open mission approaches when collecting supplies, recovering the field objective or extracting.

New forest geometry is versioned independently of desert, with finite deterministic placement attempts, protected mission landmarks and route clearances. The initial density policy targets 88 trees and 32 shrubs per map across 14 groves. Placement can gracefully underfill constrained layouts. See the [matched screenshots, native destruction timings and reference sorties](forest-results/v034/README.md). [Architecture decision](../adr/0016-versioned-forest-biome.md).
