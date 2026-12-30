# ADR 0024 — Background voxel streaming for Large Desert

## Why

[ADR 0017](0017-bounded-terrain-residency.md) bounds render meshes and [ADR 0023](0023-debris-region-terrain-colliders.md) bounds debris colliders. A 512-unit Fine sortie still allocated 32 MiB for voxel materials alone. Flight, weapons, support checks and convoy planning can query locations outside the camera footprint on any tick.

## Decision

Use the same seeded terrain, roads, water, installation and encounter planners for every published Large Desert generator. During deployment and save restoration, a short-lived module worker builds the world in horizontal chunk tiles. It returns mission data and an independent snapshot of encoded chunks. The game terminates the worker and starts with all pages cold. If workers are unavailable or the planner fails to load, the same planner can run synchronously. Compact and Expanded use the same tiled initializer and retain their existing dense storage.

The initializer commits the initial material columns as a single transaction on every size. As a result, world-local revision numbers now start lower than when initialization committed one batch per row. These values identify freshness within one world, as described in [ADR 0003](0003-voxel-storage-and-revisions.md). They are absent from saved commands and published generator identities.

The voxel store keeps up to 192 decoded 32³ chunks (6 MiB) and independently caps its surface cache at 192 horizontal tiles (384 KiB). On eviction, chunks without an existing backing page are losslessly encoded as material runs, falling back to raw bytes where compression would grow the page. A changed chunk drops its old encoding. Its next eviction encodes the edited materials, including cleared cells. An empty chunk retains its identity. Mesh snapshots read all six neighboring faces from current occupancy.

For wholly natural Large Fine tiles, the planner stores sampled column heights and the rock or sand cap choice in a compact heightfield page. Mixed tiles use the existing material initializer. The heightfield is authoritative until the first actual edit, which materializes the chunk and discards its original heightfield. Single voxel and surface queries can sample a cold heightfield directly. Meshes, colliders and other bulk reads materialize the complete chunk on demand or use the existing prefetch result.

A second worker decodes likely future pages during flight. The third ring around the camera extends beyond the render preload and its one-cell halo. Direction of travel sets priority. At most 64 candidate keys and four outstanding requests are tracked. Responses must still belong to the same worker, request, working set and chunk revision. A required read always has a synchronous path. Neither waiting for a worker nor treating a missing dense page as air is allowed during a simulation tick.

The tactical map reads the top solid material directly from each sampled column, including cold runs. It caches up to 4,096 colors, invalidates the dirty horizontal chunk columns after destruction and clears all colors on world replacement. Opening the overview reuses the same samples. Save files still contain the descriptor and command history. A restored map samples the replayed world.

## Limits and measurement

The planner still visits the whole battlefield, classifies coarse columns and samples natural Fine heights to track exact occupancy. Heightfields, compressed pages, the coarse planning grid and world metadata scale with area. The decoded cache limit does not bound total browser memory. Measure the remaining coarse planning and classification work before increasing the maximum playable size. The current orthographic view still requires exact geometry throughout its footprint.

With `?perf=1`, pause and export performance JSON. `terrain.allocatedVoxelBytes` includes the retained dense and encoded material buffers. `terrain.streaming` identifies the generation thread, decoded count and limit, encoded bytes, evictions and successful prefetch admissions. `prefetchHits` counts accepted worker results, including pages that might never be queried. The CPU traversal runs without browser workers and exercises synchronous page faults.
