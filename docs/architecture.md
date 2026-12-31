# Architecture handover

This document maps the current implementation. The accepted decisions and detailed invariants remain in the linked ADRs and package guides.

## Runtime and package map

| Area               | Public entry point                                           | Responsibility                                                                                             |
| ------------------ | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Browser sortie     | `apps/game/index.html` → `apps/game/src/game/sortie-main.ts` | Input sampling, fixed-step scheduling, save UI, Babylon scene, Havok, audio and presentation               |
| Flight range       | `apps/game/flight.html` → `apps/game/src/game/main.ts`       | Focused flight and low-hover training                                                                      |
| Technical range    | `apps/game/benchmark.html` → `apps/game/src/main.ts`         | Reproducible voxel, mesh, collider and debris workloads                                                    |
| Model Viewer       | `apps/game/models.html` → `apps/game/src/model-viewer.ts`     | On-demand model inspection, camera controls and biome paint previews                                      |
| Contracts          | `packages/contracts/src/index.ts`                            | Versioned commands, snapshots, events, missions and saves                                                  |
| Simulation         | `packages/simulation/src/index.ts`                           | Engine-independent flight, combat and mission rules at 60 ticks per second                                 |
| Voxels             | `packages/voxels/src/index.ts`                               | Authoritative sparse voxel occupancy, queries, blasts, support collapse and pure meshing                   |
| Generation         | `packages/generation/src/index.ts`                           | Deterministic world, mission and combat setup from a seed and generator version                            |
| Sortie composition | `apps/game/src/game/sortie-replay.ts`                        | Resolves a versioned descriptor, constructs the authoritative runtime, records commands and restores saves |
| Terrain bridge     | `apps/game/src/game/sortie-terrain.ts`                       | Connects simulation queries and destruction to voxel state and exposes chunk geometry                      |
| Engine adapter     | `apps/game/src/chunk-renderer.ts`                            | Replaces Babylon chunk meshes and matching static Havok colliders                                          |
| Terrain residency  | `apps/game/src/game/chunk-residency.ts`                      | Admits, preloads, rebuilds and evicts derived chunk meshes and colliders independently of authority        |

All HTML entries load the small shared `apps/game/src/startup.ts` bootstrap, which checks graphics availability and dynamically imports the page-specific runtime. Failed initialization opens a modal recovery action while the game surface is inert. The browser composes the generation, simulation, voxel and contract packages. Generation builds definitions with simulation, voxel and contract types. Simulation uses voxel-coordinate and contract primitives; voxels depend on contracts. Babylon, Havok, DOM, Web Audio and browser persistence stay in `apps/game`.

The Model Viewer loads the selected aircraft or ground asset through the same GLB loaders as sorties. Each GLB template owns its named opaque paint slots. The viewer previews those palettes under fixed lighting, and the game applies the generated mission’s biome when it installs a sortie. Loading assets for the next sortie can run while the current mission’s paint is still active. The viewer fits the camera to the visible model and the corners of its current weapon hit boxes in the neutral pose. Enabling **Hit volumes** draws the edges using those same corners, keeping the camera steady for comparisons.

```mermaid
flowchart TD
  Game[Browser application] --> Generation
  Game --> Simulation
  Game --> Voxels
  Game --> Contracts
  Generation --> Simulation
  Generation --> Voxels
  Generation --> Contracts
  Simulation --> Voxels
  Simulation --> Contracts
  Voxels --> Contracts
```

The canonical serialized contract is `packages/contracts/schema/contracts.schema.json`. Generated TypeScript and standalone validators are committed under `packages/contracts/src/`. Validation belongs at untrusted boundaries such as imported saves. Internal code uses narrowed types.

## Authoritative tick and terrain flow

The sortie loop in `sortie-main.ts` clamps wall time, accumulates it and runs at most eight fixed 60 Hz catch-up steps per rendered frame.

1. `FlightControls` samples focused keyboard, pointer and gamepad state. The browser adapter converts camera-relative movement and pointer picking into a world-space `SortieCommand` for the next tick.
2. `AuthoritativeSortieRuntime.step` checks command sequencing and passes the command to the engine-independent sortie session.
3. Flight, combat and mission rules advance. Their synchronous terrain queries read authoritative voxel occupancy through `SortieTerrain`, never a render mesh or Havok collider.
4. Explosions atomically edit the voxel world. Structure support may remove unsupported fragments immediately or continue bounded collapse work on later ticks. The returned frame contains the new snapshot, ordered events, destruction commits and dirty chunk keys.
5. The browser dispatches events to visuals and audio. It unions dirty chunks across all catch-up ticks.
6. Before the next `scene.render()` physics step, `ChunkResidency` synchronously updates dirty resident terrain through `ChunkRenderer`, and ensures coverage of the camera, relevant shadow casters and retained physical debris. Absent chunks are rebuilt from current voxel state when admitted. Fine-grid render and merged collision geometry share a padded-snapshot traversal while preserving their independent greedy partitions. The invisible collision mesh follows the same physical cell boundaries. The tactical map is invalidated from the authoritative dirty set.
7. Physical debris and particles are derived presentation. They do not become authoritative occupancy and are not saved.

This ordering keeps newly edited occupancy, gameplay queries, visible geometry and terrain collision aligned. [ADR 0017](adr/0017-bounded-terrain-residency.md) records bounded presentation and debris collider residency, preload policy, and historical geometry compatibility. A future worker mesher must preserve the world-generation and chunk-revision checks described in [ADR 0003](adr/0003-voxel-storage-and-revisions.md), plus an explicit collider-freshness policy before physics advances.

[ADR 0024](adr/0024-large-terrain-pages.md) describes the separate voxel cache used by Large Desert. Deployment and replay generate the world in a worker. During flight the game prefetches terrain pages and reads cold chunks synchronously when needed. Mesh extraction and collision updates retain their existing timing.

## Grid resolution and physical world coordinates

The voxel store, chunk keys, structure ownership and removed-cell coordinates use integer grid indices. `VoxelWorld.voxelSize` determines the physical edge length. `getColumnSurfaceHeight` returns grid height; `surfaceHeight`, segment hits, explosions, visible/collision positions, and mission coordinates use world units. The flight environment exposes terrain cell width for its conservative swept footprint. Tactical maps normalize by `mission.worldSize` and convert material samples back into grid coordinates. See [ADR 0008](adr/0008-versioned-voxel-resolution.md).

Rules 1.4 separate the column-based altitude guidance from the swept physical aircraft box. `SortieTerrain.sweepTerrain` delegates to the shared solid-voxel query and reflects current world edits immediately. Combat consumes the strongest inward contact speed in the tick and applies deterministic armor damage with an internal grace window. Both query and flight-step result are engine-independent; the existing damage event reaches HUD, audio and presentation through the normal sortie frame.

The aerial threat uses its own immutable flight configuration through the same swept-voxel solver. Internal patrol, engagement, recovery and collision-grace state is regenerated through the ordinary fixed-tick command replay. Weapon intersection remains three-dimensional and authoritative. Presentation consumes snapshots and ordered events, and the right-stick assist records its selected aim point in the existing command.

Ground combat definitions can include a typed attack profile and physical support footprint. Immutable rules configure the attack cadence and projectile damage; the round retains its shooter ID so damage resolves consistently after the shooter is destroyed. Footprint support queries use authoritative occupancy across stationary actors and swept patrol movement. The generator provides separate equipment metadata for presentation, which the runtime preserves on each deployment. [ADR 0013](adr/0013-versioned-ground-encounters.md).

Strategic generator 1.12/1.13 adds an independently seeded encounter family that selects a defense and passive launcher as required destroy targets while retaining the wrapped ground worlds and combat budgets. Rules 1.7 add the strategic defense attack profile. Passive launchers use the same authoritative actor, occupancy, weapon intersection, objective and replay contracts. [ADR 0014](adr/0014-versioned-strategic-encounters.md).

Current rules 1.11 resolve a difficulty-specific resource-budget policy alongside the combat and mission configurations. `applySortieResourceBudget` derives the effective combat definition from the generated one before simulation and presentation creation, keeping starting resources, capacities and supply contents consistent across the runtime, HUD and restoration. Previous rules retain the original generated definition. [ADR 0015](adr/0015-versioned-resource-calibration.md).

## Diorama presentation

The flight and sortie adapters assign a single repeatable 64² grayscale texture to terrain. UVs are projected by face normal from absolute physical world coordinates, so a merged rectangle, chunk seam or voxel resolution cannot change the texture scale. The visible geometry's UV bytes count toward tracked buffers; collision geometry keeps only position and index buffers. Babylon screen-space ambient occlusion uses scene depth and normals and is owned by the gameplay scene, independent of fixed-tick terrain and physics. The optional pause preference can release the postprocess and its owned prepass. The technical performance range retains its reference rendering path.

New generator 1.6/1.7 details remain ordinary occupied structure cells; old generator versions retain their original world signatures. See [ADR 0009](adr/0009-diorama-surface-and-structure-detail.md).

## Saves, replay and compatibility

A save stores a versioned sortie descriptor and canonical run-length encoded `SortieInput` values. It does not store meshes, colliders, particles, cosmetic debris, camera or audio. Restore validates the record, selects an exact supported descriptor, regenerates the initial world and replays commands through the normal authoritative entry point. The live runtime is replaced only after reconstruction succeeds.

| Save format | Generator versions | Rules version | Difficulty                            |
| ----------- | ------------------ | ------------- | ------------------------------------- |
| `1.0.0`     | `1.0.0`            | `1.0.0`       | Implicit Standard                     |
| `2.0.0`     | `1.0.0`, `1.1.0`   | `1.1.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.2.0`–`1.7.0`    | `1.2.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.6.0`, `1.7.0`   | `1.3.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.6.0`, `1.7.0`   | `1.4.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.8.0`, `1.9.0`   | `1.5.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.10.0`, `1.11.0` | `1.6.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.12.0`, `1.13.0` | `1.7.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.14.0`, `1.15.0` | `1.8.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.16.0`–`1.21.0` | `1.9.0`       | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.20.0`, `1.21.0` | `1.10.0`      | Explicit Relaxed, Standard or Veteran |
| `2.0.0`     | `1.20.0`–`1.31.0` | `1.11.0`      | Explicit Relaxed, Standard or Veteran |

The current application emits format `2.0.0` and rules `1.11.0` with the current desert or forest generators selected for new sorties and retains strict support for published legacy records. Compatibility is guarded by the v0.5 fixtures under `apps/game/src/game/fixtures/` and versioned generator and replay fixtures documented beside them. [ADR 0007](adr/0007-versioned-ridge-outpost-generation.md) records independent generator 1.3 and rules 1.2 compatibility. [ADR 0010](adr/0010-versioned-inertial-flight.md) records the flight tuning boundary; [ADR 0011](adr/0011-authoritative-aircraft-contact.md) records the physical contact response. Patrol route progress and the private aerial controller are reconstructed by normal command replay. [ADR 0012](adr/0012-versioned-aerial-encounters.md) records the aerial identity and presentation boundary. Unknown descriptor combinations are rejected before world generation.

Treat these versions independently.

- `formatVersion` describes the serialized shape.
- `generatorVersion` identifies deterministic generated content.
- `rulesVersion` identifies deterministic gameplay behavior.
- Repository SemVer identifies the application release.

Forest generators 1.22/1.23 select the mission biome and both densities through the generator version. Rooted conifers and understory share the terrain and structure support contracts. The application installs biome lighting, terrain appearance and dust from the generated mission, reusing scene resources between deployments. [ADR 0016](adr/0016-versioned-forest-biome.md).

Expanded generators 1.24–1.27 select the 256×32×256 physical world, biome and density using the existing generator identity. They use continuous seeded terrain, separated installations of the established physical scale, connected voxel roads and independently supported perimeter panels. The flat patrol loop remains compatible with its fixed support-height rules. Expanded descriptors require rules 1.11. The battlefield-size selector resolves to one of the explicit generator versions; save format 2.0 and normalized world-coordinate projections already support the larger world. Residency continues to manage derived geometry while the authoritative world remains fully allocated. [ADR 0018](adr/0018-versioned-expanded-battlefields.md).

Expanded hydrology generators 1.28–1.31 add regenerated fixed-level river and lake domains. Solid voxels determine bank and bridge geometry and destruction. The optional water-level query informs flight clearance and dry support rules. Water meshes, map color and hover feedback are presentation resources; saved command streams regenerate and edit the same terrain. [ADR 0019](adr/0019-versioned-battlefield-hydrology.md).

A presentation-only fix can ship without a rules bump. Any change that alters generated occupancy, placement or random consumption needs a new generator version. Any change that changes an existing command stream's authoritative result needs a new rules version, with the old implementation and fixtures retained. A breaking serialized-shape change needs a new format and an explicit compatibility path. Evaluate additive fields against the existing strict schema and consumers before extending the format.

Expanded installation generators 1.32–1.35 compose the existing camp and hydrology passes with dry site planning before biome vegetation. A pure voxel module planner defines building geometry and ownership. Site bounds and dry connectors constrain terrain grading and decoration; the two required stationary ground targets occupy open defense pads. Immutable site metadata feeds the tactical map and performance export. Save restoration regenerates the same sites and subsequently replays ordinary commands. [ADR 0020](adr/0020-versioned-military-installations.md).

Explosive installation generators 1.36–1.39 add independently owned fuel tanks and ammunition stores to the existing sites. Rules 1.12 add deterministic loss thresholds, fixed-tick ignition and a bounded detonation schedule, with registered structure removal and radial damage flowing through the same authoritative destruction commits and derived collider refresh. Combat and sortie snapshots use format 3 for hazard state; the save descriptor and command stream retain format 2.0. The terrain adapter tracks only explicit explosive ownership, and presentation derives burning, map indicators and secondary effects from snapshots and events. [ADR 0021](adr/0021-versioned-explosive-infrastructure.md).

Expanded operation generators 1.40–1.43 and rules 1.13 add two independent site defense and recovery chains. The mission definition owns optional labels and destroy prerequisites; mission progression captures prerequisite completion at tick start, then HUD, world markers, tactical map and waypoint selection derive availability from authoritative progress. The previous generator/rule pairs and replay formats retain their behavior. [ADR 0022](adr/0022-versioned-installation-operations.md).

Derived terrain collider activation can follow physical debris regions independently of the visible render residency. The renderer retains prepared paired greedy surfaces, refreshes dirty geometry synchronously and installs Havok shapes only for requested debris coverage. The authoritative simulation retains voxel-based collision and line-of-sight queries. The generated benchmark range and extended performance export measure required/preload admissions and explicit collider transitions. [ADR 0023](adr/0023-debris-region-terrain-colliders.md).

## Future co-op boundary

The command, snapshot and ordered event boundary is the intended seam for future co-op. Stable player IDs and tick-addressed commands already exist. The current runtime is single-player and local. There is no transport, replication, rollback, host migration or network authority implementation.

Authoritative voxel edits and gameplay state belong behind the future session authority. Babylon meshes, Havok debris, particles, camera and audio remain client-derived. Cross-platform determinism and physics replication have not been established. Co-op remains parked in backlog item `VS-001` until the single-player command and state contracts are stable.

## Making a safe change

For gameplay, generation or destruction behavior:

1. Decide whether the change alters a published command stream or generated world. Select a new rules or generator version when it does.
2. Change engine-independent behavior in `packages/simulation`, `packages/voxels` or `packages/generation`. Keep Babylon and Havok out of those packages.
3. Add focused invariant and deterministic replay coverage. Preserve all published compatibility fixtures.
4. If the public boundary changes, edit the canonical schema and regenerate committed artifacts through the container.

   ```sh
   docker compose run --rm game pnpm --filter @voxel-strike/contracts generate
   ```

5. Update the relevant gameplay guide, ADR when a decision changes, `tasks/todo.md`, `CHANGELOG.md` and `BACKLOG.md` when work is parked.

For rendering, audio, HUD or effects:

1. Consume snapshots, ordered events and read-only terrain views in `apps/game`.
2. Keep visual state out of saves and authoritative decisions.
3. When changing terrain presentation, rebuild visible geometry and collision from the same voxel revision and dirty set.
4. Cover pure adapter behavior with unit or integration tests, then reserve browser tests for critical engine and user flows.

Run the complete gate from the repository root:

```sh
docker compose run --rm game pnpm check
```

Use the test pyramid and release procedure in [Engineering quality](quality.md) and the root `AGENTS.md`.

## Detailed references

- [Project plan](../tasks/plan.md) and [milestone checklist](../tasks/todo.md)
- [Simulation authority and contracts](adr/0002-simulation-authority-and-contracts.md)
- [Voxel storage and revisions](adr/0003-voxel-storage-and-revisions.md)
- [Bounded terrain presentation residency](adr/0017-bounded-terrain-residency.md)
- [Versioned expanded battlefields](adr/0018-versioned-expanded-battlefields.md)
- [Versioned replay saves](adr/0004-versioned-sortie-replay-saves.md)
- [Versioned difficulty and layouts](adr/0005-versioned-difficulty-and-layouts.md)
- [Versioned ground patrols](adr/0006-versioned-ground-patrols.md)
- [Contract package](../packages/contracts/README.md), [simulation package](../packages/simulation/README.md), [voxel package](../packages/voxels/README.md) and [generation package](../packages/generation/README.md)
- [Performance prototype and diagnostics](performance-prototype.md)
- [Production packaging](production-release.md)
