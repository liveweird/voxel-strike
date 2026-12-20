# Desert biome detail browser evidence

Seed 8 was flown with normal controls to the same staging-area viewpoint in pinned Chromium at 1280 × 720. The historical and detailed generators use identical mission inputs and camera framing. Both comparisons passed their browser assertions without page or console errors.

| Terrain    | Historical generator | Detailed generator | Added owned voxels |  Render triangles | Collider triangles |
| ---------- | -------------------- | ------------------ | -----------------: | ----------------: | -----------------: |
| Fine       | 1.18.0               | 1.20.0             |                386 |   26,354 → 28,040 |    25,266 → 26,934 |
| Extra fine | 1.19.0               | 1.21.0             |              2,827 | 100,576 → 106,742 |   98,878 → 105,000 |

Each detailed world contains 35 shrub clusters, 9 grass clusters and 7 rock clusters. Every cluster has authoritative owned voxels, and every owned voxel remained present during capture. The increases in occupied voxels, render geometry and collision geometry confirm that the visible props are part of the destructible voxel world.

## Fine terrain

![Fine terrain before desert detail](fine-before.png)

![Fine terrain after desert detail](fine-after.png)

Raw diagnostics are recorded in [fine-before.json](fine-before.json) and [fine-after.json](fine-after.json).

## Extra-fine terrain

![Extra-fine terrain before desert detail](extra-fine-before.png)

![Extra-fine terrain after desert detail](extra-fine-after.png)

Raw diagnostics are recorded in [extra-fine-before.json](extra-fine-before.json) and [extra-fine-after.json](extra-fine-after.json).

The pinned browser used SwiftShader. These captures validate deterministic content, geometry and visual integration. They do not measure native GPU performance.
