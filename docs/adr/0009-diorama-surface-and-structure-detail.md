# ADR 0009 — Diorama surface depth and versioned structure details

Status: Accepted for v0.18 preview.

## Context

Smaller voxel edges improve silhouettes and craters, but large greedy faces require coherent shading and grain. The existing single warm directional light and sky fill provide a stable baseline. The player approved the first finer terrain and lighting preview and requested more visual depth.

## Decision

Use a gameplay-only screen-space ambient occlusion pipeline over the existing orthographic camera with the pinned Babylon.js SSAO2 implementation. The scene owns one pipeline and its prepass, reuses it across sortie restart and releases the owned render targets when switched off. The pause display preference applies to training and sorties, with explicit `ao=0` or `ao=1` comparison links. Actual mode and numeric configuration appear in optional performance exports. Existing PCF sunlight and helicopter grounding remain complementary contact cues. Ambient shading consumes browser rendering data and does not influence simulation, terrain occupancy, commands or collision.

Use a deterministic 64² seamless grayscale procedural texture with mipmaps, repeating every 12 physical world units. Project UV coordinates by face normal from absolute physical positions. This gives horizontal and vertical surfaces stable grain across chunk boundaries, greedy partitions and voxel sizes. UVs are counted in presentation geometry storage. The technical range uses its original untextured, non-AO presentation for comparable historical workloads.

Keep generator versions 1.0–1.5 exact. Select generator 1.6 for new Fine deployments and expose generator 1.7 explicitly for Extra fine. Both derive from their corresponding 1.4/1.5 worlds, adding occupied voxel roof equipment, parapets, posts, rails, contrasting facade bands and carved apertures. Structure support, material resistance and collision derive from those cells. Mission placement, rules 1.2, physical scale and save format 2 remain consistent. Exact generator links and saves select the original version.

## Consequences

Screen-space AO updates naturally when destruction changes depth and normals. It adds full-resolution scene prepass/color work plus scaled AO/blur targets; hardware cost must be measured and the effect can be disabled. Project-tracked buffer counts cover voxel, visible geometry, collision and instance arrays; they exclude GPU render targets and driver allocations. Baked corner AO would require diagonal halo and dirty-neighbor contracts and AO-aware greedy merging, so it remains a separate potential approach.

The detailed generator creates more cells and material boundaries, with deterministic signatures and replay fixtures independent of presentation. The texture and AO can be improved in future without changing authoritative generator or rules identities.
