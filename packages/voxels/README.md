# Voxel Strike voxel core

`@voxel-strike/voxels` owns finite, authoritative voxel state independently of the rendering and
physics engines. Worlds are split into sparse 16³ or 32³ chunks; material ID `0` is air and IDs
`1..255` come from immutable `MaterialDefinition` contracts.

## State and edits

Construct `VoxelWorld` with positive origin-zero half-open dimensions and a material registry.
`applyEdits` validates an entire batch before changing state. Duplicate coordinates use the last
write, and a batch that produces no net change does not advance the world revision. Changed chunks
and affected face neighbors receive the same revision so mesh consumers can rebuild shared faces.
Allocated chunks remain allocated after being cleared, making memory accounting and reuse explicit.

`initializeTerrain(fill)` builds an empty world in horizontal chunk tiles. The callback receives
one zeroed column per horizontal coordinate and writes material IDs into the reusable column
buffer. Air gaps are preserved, and a successful build commits the occupied cells together.

Set `residentChunkLimit` to opt into bounded dense residency. Least recently used chunks retain
their voxel data in run-length or raw pages, and synchronous reads restore a dense chunk as needed.
`getStats().allocatedVoxelBytes` counts retained dense and encoded voxel buffers, and
`getStreamingStats()` reports residency, encoded bytes, evictions and accepted worker results.
The same tile limit bounds the derived surface cache.

`getChunkPage(key)` supplies an independent cold page for `decodeChunkPage(page)` in a worker.
`acceptChunkPage` takes a trusted decoder result if the page is still cold and the revision still
matches. `exportPages()` and `VoxelWorld.fromPages()` support a trusted off-thread handoff of the
entire streaming world, including edits and chunk revisions. The receiving world starts cold and
owns its buffers.

`sampleSurface(x, z)` returns the highest solid cell's height and material for a voxel column
without promoting a chunk or filling the surface cache.

## Meshing boundary

Grid coordinates remain integer storage and structure-ownership coordinates. `voxelSize` defines the
physical edge length of each cell and defaults to one world unit for published content. Surface and
segment queries, blast centers and radii, mesh positions, collision geometry and debris positions use
physical world units. Removed voxel records continue to identify integer grid coordinates.

`captureMeshSnapshot(key)` returns an independent `(chunkSize + 2)³ byte buffer. Interior voxel
`(0,0,0)` is at padded coordinate `(1,1,1)`, and indices are X-fastest:
`x + edge * (y + edge * z)`. Six adjacent face slabs are included; outside-world cells and halo
edges/corners remain air. The snapshot can be transferred to a worker without mutating world state.

`surfaceHeight` and `traceSegment` query the `VoxelReadView` abstraction. `VoxelWorld` accelerates
repeated surface reads with a sparse, lazy cache per horizontal chunk; committed edits invalidate
only affected columns. `getSurfaceCacheBytes()` reports this derived allocation separately, so
surface cache bytes stay independent of voxel buffer accounting. Other `VoxelReadView`
implementations continue to use the generic top-down scan. `meshChunk` consumes only a snapshot,
keeping query and geometry work independent of storage and engine adapters. `hasAllocatedChunk`
provides constant-time storage membership for bounded residency planning. `meshGreedyChunkPair`
extracts the dense material-preserving render surface and material-agnostic collision surface
from one snapshot with exact independent buffer layouts.
`sweepVoxelBox(world, start, end, halfExtents)` finds the earliest solid cell contacted by an
axis-aligned box following a world-space center segment. It returns the center travel fraction,
outward normal and voxel identity, including an explicit positive-volume starting-overlap flag.
Pure tangencies and moving-away contacts are ignored. Candidate cell scans are bounded and invalid
queries throw; authoritative edits immediately affect contact results. An optional column-height
cache skips empty or low columns without treating overhead cells as solid columns.
`meshMergedSurface` consumes the same halo snapshot and emits deterministic position/index
buffers for the exact union of exposed voxel faces. Greedy rectangles merge coplanar faces across
material boundaries without changing occupancy or winding. The visible mesh retains its
per-voxel colors and detail. Collision adapters can select the merged surface independently.

## Destruction

`applyBlast(world, {center, radius, strength}, maxDebrisPositions)` commits material-aware spherical
removals atomically. It returns sorted removed cells, dirty chunks, revision and bounded debris
samples. `StructureSupport` registers stable structure ownership and evaluates affected structures as
complete six-connected components. Unsupported fragments are removed from occupancy; the results
carry a stable fragment ID and source structure ID. Call `collapseAffected([])` on later ticks to
drain pending work. See the [destruction rules](../../docs/gameplay/destruction.md).

Run package checks through the repository container workflow:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/voxels check
```
