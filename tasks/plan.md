# Voxel Strike — proposed design and development plan

Status: Original design and development plan, retained as the product and architectural baseline. Follow the [current architecture](../docs/architecture.md), [milestone checklist](todo.md) and [backlog](../BACKLOG.md) for implemented behavior, measured decisions and remaining validation.

## 1. Game concept

Voxel Strike is a single-player, isometric helicopter action game for personal enjoyment. The goal is to deliver approachable tactical combat, satisfying flight, and visually striking miniature military environments where explosions change the actual geometry of the world. The first release emphasizes seeded, self-contained sorties with mixed objectives and extraction.

### Reference games

- **Desert Strike: Return to the Gulf (1992).** The open isometric battlefield, momentum-based helicopter controls, limited fuel, armor and ammunition, supply pickups, hover-based rescues, mission briefings and tactical map are the important design precedents. Its default control mode uses the helicopter's heading and momentum at a fixed low altitude. [Original Genesis manual, hosted by Sega](https://www.sega.jp/genesismini2/assets/manual/pdf/US_Desert-Strike.pdf)
- **Comanche: Maximum Overkill (1992).** Voxel Space created rich, continuous-looking terrain suitable for low-altitude helicopter flight. Hills and valleys could provide terrain masking. Its underlying terrain representation used elevation and color maps. Voxel Strike will extend that inspiration with a volumetric world in which terrain and structures can both be edited in three dimensions. [Technical reconstruction of Voxel Space](https://github.com/s-macke/VoxelSpace), [contemporary Computer Gaming World review](https://manuals.plus/m/5d3dcd65a868508ffe11ef7ddb54d9600516da0e52b08b57a640336b6bd8c770)
- **Modern genre context.** Cleared Hot demonstrates the contemporary appeal of isometric helicopter action and tactical physics interactions. Voxel Strike's distinctive mechanic will be permanent changes to the playable terrain and buildings during a mission. [Cleared Hot Steam page](https://store.steampowered.com/app/1710820/Cleared_Hot/)

### Design pillars

1. **Flight feel.** Independent movement and aiming, inertia, responsive steering, readable banking and smooth camera motion. Automatic terrain clearance and a contextual hover action make low-altitude flight and rescues approachable.
2. **Tactical choices.** Weapons have different ranges and ammunition costs. Players plan routes around threats, resupply points and objectives. Terrain changes can create new lines of sight and attack routes.
3. **Meaningful destruction.** Localized blasts remove actual 3D voxels. Walls open, hills develop craters, and collision and visibility update consistently.
4. **Visual character.** Stylized military dioramas with a coherent material palette, discernible silhouettes, dramatic lighting, rotor shadows, dust, smoke, and carefully controlled debris. The game uses an orthographic three-quarter camera, with zoom and camera easing.
5. **Replayable sorties.** Seeded battlefields, objective combinations, resource placements and enemy distribution offer variety. Each mission has an understandable goal and clear outcome.

### Proposed initial play loop

Generate a mission from a seed → brief the pilot → fly into the area → reconnoiter → fight, rescue or retrieve → resupply as needed → reach extraction → receive a debriefing → generate the next sortie.

The first end-to-end slice should exercise flight, one cannon and one explosive weapon, ground threats, limited fuel/ammo/armor, one rescue or pickup, ordered or optional objectives, failure/restart, extraction and a reproducible seed. A small authored fixture will serve as the development and test scenario before generalizing the content pipeline.

The confirmed direction includes independently controlled aiming, automatic terrain clearance and contextual rescue hover, one polished arid/desert biome, and localized destruction of 3D volumetric terrain and buildings. Unsupported structure fragments collapse locally, with hundreds of physically simulated fragments and objects during large explosions and smaller debris handled through GPU effects. Future cooperative multiplayer is a design constraint on the simulation boundary. Flight parameters, camera framing and rescue behavior will be tuned through playtesting.

## 2. Recommended stack

Browser-first desktop game served as a static application. The existing browser provides the interactive GPU runtime. All development, dependency installation, content conversion, automated testing and packaging run in containers. This is especially practical for a personal game on macOS, where Docker Desktop's documented Linux-container GPU passthrough is for Windows/WSL2. [Docker GPU documentation](https://docs.docker.com/desktop/features/gpu)

| Area                               | Proposed technology                                                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Language/runtime                   | TypeScript with strict compiler options, Node.js LTS for tool execution                                                        |
| Game rendering                     | Babylon.js, WebGL2 baseline, WebGPU evaluated during the performance prototype, orthographic camera                            |
| Build and package management       | Vite, pnpm workspaces, committed lockfile                                                                                      |
| Interface and audio                | Accessible HTML/CSS for menus/HUD, Babylon/Web Audio for spatial effects                                                       |
| World                              | Custom chunked voxel store, packed typed arrays, worker-based meshing and spatial queries                                      |
| Rigid-body physics                 | Havok WebAssembly via Babylon Physics V2, with a simulation-owned physics boundary                                             |
| Compute-intensive voxel operations | TypeScript baseline, with Rust-to-WebAssembly as an implementation option for profiled bottlenecks                             |
| Effects                            | GPU particles and instanced debris, bounded rigid-body pools for physical fragments and props                                  |
| Content                            | JSON Schema 2020-12 mission/material definitions, glTF 2.0 for original non-voxel models, deterministic asset/generation tools |
| Persistence                        | IndexedDB for local saves and settings, versioned import/export                                                                |
| Tests                              | Vitest, fast-check, Playwright with its pinned container image                                                                 |
| Quality                            | TypeScript checks, ESLint, Prettier, module-boundary checks, dependency/security scanning                                      |
| Delivery                           | OCI/Docker images, Docker Compose, GitHub Actions, versioned static builds                                                     |

Babylon.js supports WebGL and WebGPU rendering paths and custom mesh geometry. [Renderer documentation](https://doc.babylonjs.com/setup/support/webGPU/), [custom mesh documentation](https://doc.babylonjs.com/features/featuresDeepDive/mesh/creation/custom/custom)

Havok's browser implementation performs physics calculations in WebAssembly. Babylon's GPU particle system can move smaller effects' animation and rendering to the GPU. These are first-class components of the proposed stack because the desired combat workload includes hundreds of simulated fragments and objects. [Havok integration](https://doc.babylonjs.com/features/featuresDeepDive/physics/havokPlugin/), [GPU particles](https://doc.babylonjs.com/features/featuresDeepDive/particles/particle_system/gpu_particles)

The stack decision is conditional on a representative rendering, destruction and physics benchmark in the existing browser on target hardware. Keep the public simulation/voxel interfaces independent of engine types so we can change hot-path implementations. WebAssembly is a suitable compilation target for Rust and interoperates with JavaScript, with actual gains depending on the workload and data-transfer costs. [WebAssembly concepts](https://developer.mozilla.org/en-US/docs/WebAssembly/Guides/Concepts)

If native desktop distribution becomes a priority, evaluate Godot 4 with C# and its headless export workflow. The platform choice matters because Godot 4 C# currently cannot be exported to the browser. [Godot C# documentation](https://docs.godotengine.org/en/stable/tutorials/scripting/c_sharp/c_sharp_basics.html), [command line documentation](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html)

## 3. Architecture

A modular application with a portable simulation core and a browser presentation layer. The initial local authority owns the game's state. Every gameplay mutation takes place at a simulation tick. The renderer consumes snapshots, voxel updates and events, and interpolates movement. Rendering, input, and persistence depend on the simulation's public contracts.

```mermaid
flowchart LR
    Input[Input and controls] --> Commands[Typed commands]
    Commands --> Sim[Fixed-tick simulation]
    Content[Validated mission, seed, materials] --> Sim
    Sim <--> World[Authoritative voxel world]
    Sim --> View[Snapshots and events]
    World --> Changes[Revisioned chunk snapshots]
    Changes --> Workers[Meshing workers]
    Workers --> Render[Babylon renderer]
    View --> Render
    View --> UI[HUD and audio]
    Sim --> Save[Versioned save adapter]
```

| Proposed directory     | Responsibility                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `packages/contracts/`  | Public commands, snapshots, events, content and save schemas, worker messages      |
| `packages/simulation/` | Flight, combat, AI, rescue, logistics, mission lifecycle, seed and tick sequencing |
| `packages/voxels/`     | Material state, chunk addressing, blast edits, collision queries, mesh generation  |
| `packages/generation/` | Seeded terrain, encounter and mission generation, validation                       |
| `apps/game/`           | Input adapter, Babylon presentation, audio, HUD, lifecycle and storage adapters    |
| `content/`             | Original models, materials, mission templates, sounds, asset provenance            |
| `tools/content/`       | Content validation and conversion                                                  |
| `tests/scenarios/`     | Integration fixtures, recorded input sequences, generation and performance scenes  |
| `docs/`                | Product and technical documentation, ADRs, developer/agent guidance                |

The workspace starts small and these packages gain concrete boundaries as features are implemented. Prefer cohesive feature modules with typed value objects and explicit dependency direction. Reuse shared spatial queries, validation and rules. Avoid engine objects in the gameplay core. Use composition for behaviors and infrastructure adapters. Keep abstractions proportionate to concrete use cases.

### Voxel engine

- Bounded mission worlds with true integer-coordinate voxels, locally dense 8-bit material arrays in sparse chunks. Start benchmarking at 32³ cells per chunk and choose world dimensions and voxel resolution after measurement.
- Generate one renderable mesh per chunk from exposed faces. Add greedy merging for compatible faces as measurements warrant. Materials define solidity, blast resistance and appearance.
- On impact, the simulation edits the occupied voxels, increments affected chunk revisions, and invalidates affected neighboring boundaries. Collision and line-of-sight queries use the edited occupancy immediately. Use swept projectile collision to avoid tunneling through thin walls.
- Meshing can consume immutable snapshots including the required neighbor data. Results carry revisions, and stale results are discarded. Coalesce work and prioritize visible chunks within bounded update budgets.
- Store only authoritative state. Render geometry is reconstructible. Use bounded connectivity checks within affected structures to identify fragments disconnected from their foundation or other supports. Remove detached fragments from authoritative occupancy and create rigid bodies for selected larger fragments, with smaller fragments presented as GPU-driven debris. Define stable support rules around neighboring terrain and structure bounds so the check can handle blasts beneath foundations.
- Kinematic flight uses fixed-step acceleration, damping, yaw and terrain clearance with simple gameplay collision volumes. Seeded randomness and stable tick order enable reproducible scenarios. Render-only effects may use independent randomness.

### Rigid-body physics and effects

The physics workload includes hundreds of active fragments and objects during large explosions. Use the existing Havok WebAssembly solver for rigid bodies, simple colliders or compound shapes, reusable shapes and body pools, sleeping settled bodies, and bounded contact processing. Simulated fragments that affect gameplay belong to the simulation; cosmetic particles and small debris run on the GPU. Terrain occupancy is authoritative for voxel queries, and the physics adapter must keep rigid-body terrain colliders synchronized with committed edits. Test collision behavior during simultaneous blast, mesh and collider updates. [Babylon physics performance guidance](https://doc.babylonjs.com/features/featuresDeepDive/physics/perfTips/)

Move mesh generation to workers, use transferable buffers for geometry, and profile voxel editing, connectivity and spatial queries before deciding whether to implement a Rust/Wasm kernel. Batch data exchanges across that boundary. [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)

### Procedural generation

Generate terrain from a seed, place structures and encounter zones using constrained templates, then select and position compatible objectives, resources and extraction points. Validate world bounds, references, accessibility, threat/resource budgets, and objective dependencies. Include the generator and content version alongside the seed. Capture failed seeds as regression fixtures. The initial release uses one visually consistent arid/desert biome and a small set of objective templates.

### Contract-first interfaces

Use explicit contracts before implementing each boundary. External serialized data uses JSON Schema Draft 2020-12, schema-derived TypeScript types and runtime validation. Internal calls use strongly typed functions and domain interfaces. Worker messages separate typed-array payloads from versioned metadata. [JSON Schema specification](https://json-schema.org/draft/2020-12)

Document coordinates, units, commands, preconditions, event ordering, errors, payload limits, compatibility and migration behavior. Example representative messages are `FlightInput`, `FireWeapon`, `Interact`, `WorldSnapshot`, `VoxelChunkChanged`, and `ObjectiveCompleted`. Content and saves carry explicit format versions. CI validates schemas, examples and generated types. The simulation applies commands in a defined order and reports events through stable public contracts.

Single-player can operate entirely offline after loading the game. If future network interfaces warrant HTTP or asynchronous specifications, use OpenAPI or AsyncAPI respectively, for their actual interface types. Retain the local authority boundary so a future cooperative session can use an authoritative host, remote command inputs, state snapshots and revisioned chunk changes. Multiplayer synchronization, prediction, reconnect and bandwidth behavior deserve their own implementation milestone.

## 4. Engineering and quality

### Container-first workflow

- Pin toolchain and base image versions, install dependencies from the lockfile, and track container configuration in Git. Build dev, test and production images using multi-stage Dockerfiles. Use Compose for local services and isolated volumes for dependency caches.
- Keep toolchains, package managers, engines, test browser binaries, and content utilities inside containers. The host needs an existing container runtime and browser. Any extra native tools need explicit approval. Keep the checkout and declared output directories as the host-visible working files.
- Standardize a short set of documented container commands for development, formatting, checking, testing, content validation, benchmarking and building. CI runs the same commands and tests production artifacts.
- Keep Git changes small and reviewable. Require successful checks before merging. Record architecture decisions that affect public contracts, performance, data compatibility or ownership boundaries.

### Test pyramid

| Layer                                   | Example checks                                                                                                                                               | Execution                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Unit and property tests (largest layer) | Flight invariants, damage bounds, chunk indexing and boundary edits, spatial queries, deterministic generation, resource accounting, objective transitions   | Vitest and fast-check in containers                    |
| Contract tests                          | Current and supported legacy save fixtures, schema validation, generated-type drift, invalid data rejection, worker message compatibility                    | CI and local container commands                        |
| Integration tests                       | Fire → impact → voxel edit → immediate line-of-sight change, objective completion, stale mesh rejection, seed + commands replay, save/load after destruction | Headless simulation and adapters                       |
| End-to-end tests (small critical set)   | Launch, controls, combat/rescue, mission outcome, save recovery, restart                                                                                     | Playwright in a matching versioned container image     |
| Visual checks                           | Fixed-seed, fixed-camera screenshots with controlled time; inspect HUD, terrain seams, lighting, debris and damage                                           | Controlled browser rendering in CI and real-GPU review |
| Performance and playtesting             | Frame budget, explosion latency, worker queue, memory, generated mission pacing, controller/mouse feel                                                       | Repeatable benchmarks plus real-hardware playtests     |

CI should check formatting, types, lint, dependency boundaries, contracts, relevant tests, build, E2E smoke tests, security and dependency findings. Use risk-based coverage reporting, especially explicit tests for critical mutation rules. Store Playwright failure traces and benchmark reports. Treat screenshots as controlled visual regression fixtures. Playwright's Docker image supplies browsers and their operating system dependencies. [Playwright Docker guidance](https://playwright.dev/docs/docker)

Proposed initial performance targets are 60 FPS at 1080p on the agreed target machine, p95 frame time at or below 16.7 ms, p99 at or below 33.3 ms, and p95 visible destruction response at or below 100 ms under a documented representative workload. Run an early benchmark with a representative diorama, moving camera, repeated chunk-boundary explosions, updated collision shapes, lighting and GPU particles. Sweep active rigid-body counts through 100, 300, 500 and a 1,000-body stress tier; calibrate the expected normal and peak workloads from the results. Record hardware, browser, renderer, physics step, mesh/collider update times, frame-time percentiles and memory. Compare TypeScript and Rust/Wasm voxel kernels only where profiles establish a relevant CPU bottleneck. If the browser path misses the workload with insufficient headroom after bounded optimization, compare the same workload in a native Godot/Jolt prototype before committing to the production stack. Container software rendering can test correctness. GPU performance should be measured on target hardware.

### Documentation

Use Markdown, Mermaid diagrams and machine-readable schemas. Keep `README.md` focused on running and developing the project, `AGENTS.md` focused on repo conventions and workflow, and `docs/` focused on gameplay rules, architecture, sequence diagrams, contracts, voxel operations, generation, content authoring, testing and performance. Maintain short numbered ADRs for consequential decisions with context, tradeoffs and outcome. Link code and tests to their documented invariants. Update docs and contracts in the same change as behavior.

## 5. Delivery plan

The detailed work list is in [todo.md](todo.md). Milestones follow dependency order and address high-uncertainty work early.

| Milestone                          | Outcome                                                                                                                                         | Acceptance gate                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 0. Foundation and stack validation | Minimal container workflow, representative destruction/physics benchmark, then repo conventions, baseline contracts and automated quality gates | Documented measured stack decision; a fresh checkout builds and tests using container commands    |
| 1. Playable flight prototype       | Orthographic camera, acceleration and braking, independent aim, terrain clearance, contextual hover                                             | A small course is fun and responsive to fly; flight parameters are tuned via playtest             |
| 2. Destructible-world prototype    | Volumetric chunks, dynamic meshes, blast edits, collision and lighting                                                                          | Real destruction across chunk boundaries, no stale mesh regressions, repeatable performance scene |
| 3. Integrated combat sandbox       | Flight, weapons, basic targets and ground threats, voxel interactions                                                                           | Destroying cover changes gameplay; resources, hit detection, and enemy behavior are tested        |
| 4. Mission slice                   | Briefing, objectives, logistics, rescue, extraction, failure, local save/restart                                                                | A complete mission can be played from launch through debriefing                                   |
| 5. Seeded replayability            | Procedural terrain, encounter/objective templates, solvability and seed regression checks                                                       | Diverse seeded sorties can be completed; failing generators report reproducible seeds             |
| 6. Art and game feel               | Cohesive biome, model/asset pipeline, audio, lighting, VFX, accessible HUD                                                                      | Visually polished playable build with stable performance and readable action                      |
| 7. First release                   | Balance, settings, save robustness, documentation, release packaging                                                                            | Fresh runs, mission completion, restart, procedural variation and benchmark acceptance pass       |

## 6. Risks to resolve early

| Risk                                                   | Mitigation                                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Chunk remeshing or GPU uploads cause frame stalls      | Measure on the target machine during the destruction prototype, bound queues, prioritize visibility and tune mesh resolution |
| Visual damage diverges from collision                  | One authoritative voxel model with revisioned derived meshes and integration tests                                           |
| Procedural missions become repetitive or unplayable    | Constrained authored templates, validation, stable generation versions and seed-focused property tests                       |
| Structural collapse grows into a costly physics system | Define gameplay semantics, cap local connectivity/debris work and profile representative explosions                          |
| Flight feels awkward despite correct mechanics         | Early camera/input variants and frequent manual playtests                                                                    |
| Content production becomes a bottleneck                | One polished art reference scene and repeatable containerized conversion workflow                                            |

## 7. Open decisions

- Input bindings for keyboard/mouse and controller, movement tuning, terrain-clearance and contextual hover behavior.
- Exact local support and debris behavior after collapse.
- Hardware and browser support targets, world dimensions, visual voxel resolution and performance budgets.
- First-release objective and enemy archetypes, play session length and difficulty progression.

Next checkpoint is to confirm these design choices, then establish the container and CI foundation. This is a proposal; the technology choices and numerical performance targets still require validation in the prototypes.

## 8. Forest biome expansion (v0.34)

Following the v0.33 playtest calibration, introduce a temperate woodland using the established desert layouts, mission roles, military installations and rules 1.11. Version the forest generators as 1.22 (Fine) and 1.23 (Extra fine). The generator version selects the biome in authoritative state, links and saved records. Desert remains the default deployment and every published generator retains its original content.

Use the existing hills and graded patrol roads with new earthy ground, stone, muted concrete and camouflage materials. Add clustered, face-connected conifers and shrubs rooted in the voxel world. Begin with 48–64 trees and 16–32 low shrubs, with 4–6-unit tree heights and a maximum 2-unit crown radius; refine the budget using seeded mission and visual/performance results. Protect full vegetation footprints against structures, mission landmarks, road loops, helicopter approaches and necessary firing gaps. Preserve the existing collapse and physical debris limits.

Delivery order is the versioned schema and generator, biome deployment and atmospheric presentation, then integrated replay, collision, ordinary-control mission and resupply checks. Validate both densities, compare matched forest/desert geometry and native frame/destruction measurements, review the result and publish a container-built prerelease. The implementation and evidence are tracked under milestones 6.20 and 6.21.

## 9. Larger battlefields and environmental expansion

The player wants more room for epic fights, including water, roads, fences, military buildings, airports and bases, and explosive infrastructure. Current worlds use a 128×32×128 physical area. At Fine (0.5) and Extra fine (0.25), both voxel grids preserve that scale. The existing renderer builds render meshes and physics colliders for all occupied chunks during deployment. A 256×32×256 map has four times the horizontal area, and a 512×32×512 map has sixteen times the area. Enlarging a similarly populated map while retaining all existing resident meshes and colliders would raise initialization work and storage significantly. The [v0.34 evidence](../docs/gameplay/forest-results/v034/README.md) records approximately 34.4 MB of tracked Extra fine woodland buffers and frame-time headroom that needs improvement.

### Scale and residency

- Maintain the current physical aircraft, weapon, structure and voxel scales. Use versioned generators for new battlefield sizes and retain published small-map identities.
- Profile current desert and forest scenes first, including large tree or camp collapse. Introduce a bounded presentation and physics working set based on camera visibility, aircraft travel, projectile reach and dynamic debris. Preload nearby chunks ahead of movement with hysteresis and measured update budgets. Keep authoritative terrain queries and structural damage independent of visibility. Preserve synchronous geometry/collision correctness for active chunks and reconstruct previously edited chunks from authoritative occupancy when they become active again.
- Begin with 256×32×256 maps, retaining compact layouts and multiple distinct sites within the larger area. Keep the existing chunked voxel storage resident initially if measurements support it. Evaluate demand-generated or compressed terrain storage and coarse distant terrain presentation if profiling warrants them. Measure 512×32×512 as a later expansion candidate, including Extra fine. Calibrate any distance-aware encounter processing with deterministic versioned rules.
- Validate actual target GPU frame percentiles against the existing 16.7 ms p95 and 33.3 ms p99 goals, and destruction response against the 100 ms goal. Record startup time, active and total chunk counts, collision, visible triangles, tracked memory, and repeated traversal/destruction/reset resources. Verify crossing chunk residency boundaries while flying, firing, losing support, saving and restoring. Run representative reference-pilot and ordinary-control tests. Treat 256 and 512 as experimental sizes pending measured results.

### Environmental content and operations

Generate a seeded network of roads and connected sites, with intact and destructible gates, fences, barriers, bridges and supply points. Introduce rivers and lakes with stable water level and depth, non-solid water rendering and simple explicit traversal and landing semantics. Keep terrain and bridge destruction authoritative. Use modular original military buildings to form defended installations, vehicle parks, radar sites, ammunition depots and airfields, including hangars, aprons, runways and taxiways. Add fuel tanks and other explosive infrastructure with bounded deterministic secondary blasts and localized collapse. Design multi-stage missions around distributed objectives, opposing defenses, patrols, air encounters, resupply and extraction, calibrating travel distances and resources for larger areas.

The proposed release sequence is v0.35 performance and residency, v0.36 first larger maps with connected roads and perimeter barriers, v0.37 water and crossings, v0.38 bases and airfields, v0.39 explosive structures, and v0.40 larger operations and playtest calibration. The [backlog](../BACKLOG.md) tracks VS-031 through VS-036, with release sizing subject to measurement and playtesting.

### v0.36 implementation

Introduce optional Expanded battlefields at 256×32×256 in both biomes and voxel densities. Keep Compact as the default until target-GPU traversal is validated. The generator version determines the dimensions, biome and resolution: 1.24/1.25 for expanded desert, 1.26/1.27 for expanded forest. Existing compact generators and rules retain their published results. Expanded maps use rules 1.11 initially, with resource and travel feasibility verified by reference-pilot runs. Spread the existing operational sites through continuous seeded terrain while retaining physical building, aircraft and weapon scales. Connect them with graded voxel roads, and use short, independently supported destructible fence panels and open gate approaches. Exclude vegetation from the new corridors and operational clearances.

Validate generation and collision invariants, ordinary deployment and replay flows, and actual generated 256-unit CPU residency workloads at both densities and biomes. Measure authoritative allocation, generation, startup, traversal and edit costs independently of the synthetic tiled fixture. Record native desktop performance when the browser is available. Preserve the existing residency policy and keep 512-unit generation, water, airfield modules, convoys and secondary detonations in their respective backlog items.

### v0.37 implementation

Generate fixed-level rivers and lakes in the optional expanded worlds (1.28–1.31). Reserve dry operational locations and vegetation clearances, integrate solid voxel banks and supported destructible bridge crossings with existing roads, and maintain the published compact and earlier expanded identities. Use water for aircraft clearance while maintaining solid collision authority. Require dry support for ground actors and helicopter interactions. Render animated water with bounded surface meshes, shoreline accents, lighting highlights and hover feedback. Verify water exposure after bridge destruction, ordinary input, restoration, and comparative residency and GPU measurements. Moving water and generalized ford/convoy traversal remain backlog items.

### v0.38 implementation

Introduce expanded installation generator versions 1.32–1.35 for desert and forest at both voxel densities. Derive a deterministic dry site layout after the existing rivers and crossings and before vegetation placement. Use independently supported voxel building modules, marked paved surfaces, connected access roads and protective perimeter works. Retain the current mission and resource contracts and integrate existing encounter/supply roles with the sites. Preserve every published generator and the opt-in expanded deployment selection. Keep the 0.39 explosive-infrastructure behavior separate.

Validate seed coverage, full building support, dry placement, road and airfield clearances, localized destruction, deterministic replay, mission feasibility and comparative CPU residency. Inspect the ordinary browser deployment and presentation at the current expanded scale. Record release evidence before packaging and deployment.

### v0.39 implementation

Introduce expanded explosive-installation generators 1.36–1.39 and combat rules 1.12. Populate the dry installation sites with original voxel-owned fuel tanks and ammunition stores. Keep previous generator/rules pairings and save format 2.0. Derive damage from removed owned voxels, queue one-shot ignition on the fixed-tick clock and process secondary detonations in deterministic ready-tick/ID order. Limit simultaneous work to one detonation per tick with eight ticks of spacing. Remove the detonating source structure before computing collateral line of sight so surviving cover still matters. Preserve the existing rocket behavior and use the authoritative voxel edit and bounded support paths for all destruction.

Add format-3 combat and sortie snapshots and explicit infrastructure ignition/detonation events to the canonical contract while retaining prior variants. The new rules inherit 1.11 resource budgets, flight and hostile tuning and specify fictional game-only prop damage parameters. Render persistent burning from the snapshot with bounded scene-owned effects, show intact/burning hazards on the tactical map, and reuse the existing explosion/debris/audio infrastructure for localized detonations. Validate chain order, terrain edits, actor collateral damage, compatibility, burning-state restoration, ordinary commands, actual generated-site blast workload and production browser behavior.

### v0.40 implementation

Expand the existing installations with independently staged airfield defense and crew rescue, and ground base defense and intelligence retrieval. Preserve both authored sites and existing optional enemies. Each site has three required defenses; both chains and extraction use the shared authoritative objective progression. Add schema 1.5 optional labels and destroy prerequisites with next-tick unlock semantics and historical replay compatibility. New generators 1.40–1.43 use rules 1.13; retain the physical 256-unit world, densities, weapon/flight configuration and versioned resource capacities. Validate safe interaction and defender footprints, optional patrol behavior, both site chains, resource detours, save continuation, ordinary browser controls and comparable combat workload. [ADR 0022](../docs/adr/0022-versioned-installation-operations.md).

### v0.41 proposed implementation

Measure synchronous terrain admission and separate derived Havok collider installation from visible greedy geometry. Keep the existing render residency union and authoritative simulation queries. Install physical terrain colliders in complete columns around every active or resting launched debris region before physics. Retain a small margin around those regions, preserve dirty geometry and independent activation, and measure eager versus debris-region modes on identical generated worlds and fixed camera paths. Validate first blast, remote debris, reset and exact historical command results. The native generated workload will provide repeatable phase reports. Enable debris-region colliders in normal flight when measured and tested; retain an eager diagnostic fallback. Defer actual 512-unit generation until representative performance supports the larger physical world. A separate convoy increment addresses terrain-following route and bridge traversal semantics.

### v0.42 through v0.45 implementation

Layer deterministic convoy movement, recoverable cargo and finite airfield response onto versioned Expanded worlds. Generators 1.44–1.47 with rules 1.14 add optional road convoys whose authoritative support checks cover their full swept footprint, with bounded spacing, wreck behavior and destroyed bridge blockage. Generators 1.49–1.52 with rules 1.16 add one support-aware cargo cache per eligible convoy, reusing supply collection and existing resource limits. Generators 1.53–1.56 with rules 1.17 add a validated parked aircraft with a six-second warning, exact swept launch, and permanent pre-lift cancellation. Keep all earlier identities and reconstruct each new lifecycle from deterministic ordinary commands. Verify generated geometry, mission feasibility at each difficulty, ordinary controls and save continuation.

The v0.43 experiment independently introduces Desert Fine generator 1.48 with rules 1.15 for a continuous 512×32×512 voxel battlefield, longer fuel reserves and the same two site operation chains. Measure actual generated 256- and 512-unit CPU workloads and software-browser traversal, and preserve the bounded presentation/collider working set. Retain the experimental designation until native real-GPU traversal and human playtesting are available. The [release evidence](../docs/performance-results/) records the calibrated sweeps and measured workload for each increment.

### v0.46 planned implementation

Add a new experimental Large operations generator 1.57 with rules 1.18, reusing the 1.48 terrain and mission. Author at most one optional pair of ground defenders on safe access-road positions in each world half, with exact runtime ground support, clear vertical volumes and reservations for structures, operation sites, resources, explosives and existing routes. Layer the existing cargo and airfield response after the garrisons so later placement respects them. Retain historical Large and Expanded identities and resource budgets. Verify bounded placement, ordinary initial support and combat, replay, representative seed sweeps and comparative CPU and browser measurements. Keep a third required installation and native Large promotion separate until their scope and measured workload justify them.

### v0.47–v0.49 implementation increments

Extend Large operations with independently owned checkpoint huts and barriers where exact route and actor reservations permit, then add a paused tactical overview usable at all supported battlefield sizes. Widen the two Large installation recovery areas through a versioned final generation pass with bounded upward grading, exact square rotor clearance, safe per-site omission and refreshed cargo exclusion areas. Keep the existing flight and interaction tuning, verify actual off-center completion and replay, and measure representative seed, browser and CPU workloads before extending the pads to other profiles. The [checkpoint](../docs/performance-results/2026-12-22-v047-checkpoint-infrastructure/README.md), [tactical overview](../docs/performance-results/2026-12-22-v048-tactical-overview/README.md) and [wide hover pad](../docs/performance-results/2026-12-22-v049-wide-hover-pads/README.md) evidence records the completed acceptance checks.

### v0.50 strategic battery increment

Broaden experimental Large sorties with one complete third operation where a bounded roadside battery fits. Reuse the current S-300PS air-defense and Scud-B target profiles, the authored radar and barriers, exact support and protected route/mission reservations, and the existing Large resource tuning. Apply placement after the original two installations, convoy, checkpoint, airfield and pickup passes. Verify the complete optional omission path, all prior occupied cells, ordinary objective completion and replay, required-target sweep coverage, measured radar damage and the six-row mission HUD before shipping. [Evidence](../docs/performance-results/2026-12-22-v050-strategic-battery/README.md).

### v0.51 Expanded hover-pad increment

Reuse the established wide-pad geometry and unchanged Expanded resource tuning for the Desert Fine 256-unit profile. Retain the original captured road network through the generation pipeline, preserve original published profiles, verify per-site safe fallback and cargo exclusion correspondence, and calibrate the actual generated placements, ordinary interactions, reference sorties, replay and measured residency workload. The remaining forest and Extra fine profiles need independent feasibility and resource checks. [Evidence](../docs/performance-results/2026-12-22-v051-expanded-hover-pads/README.md).

### v0.52 Expanded Forest Fine hover-pad increment

Apply the same physical pad dimensions and bounded grading to the existing Expanded Forest Fine world. Reserve owned vegetation and protected mission assets, retain exact previous woodland and desert generation identities and the existing Expanded tuning, then calibrate ordinary off-center recovery, reference seeds, replay and matched working-set/geometry measurements. Extra fine remains a separately scaled density and edit-budget increment. [Evidence](../docs/performance-results/2026-12-22-v052-forest-hover-pads/README.md).

### v0.53 Expanded Desert Extra fine hover-pad increment

Resolve the same physical pad and rotor-clearance geometry at 0.25-unit voxel density, scaling the deterministic maximum edit count with voxel volume while retaining the two-unit grading height and exact reservations. Preserve all prior Fine and Extra fine generation/save identities and the Expanded resource tuning. Verify actual 16-site placement and bounded edits, ordinary off-center recovery and replay, reference sortie viability, and matched Extra fine generation, geometry, collider and residency workload. Extra fine forest remains a separately measured extension. [Evidence](../docs/performance-results/2026-12-22-v053-extra-fine-hover-pads/README.md).

### v0.54 Expanded Forest Extra fine hover-pad increment

Apply the 9×9 flat core, 13×13 rotor envelope and two-unit grading limit to the 256-unit Forest Extra fine profile using 0.25-unit voxels. Reuse the density-scaled write cap and retain vegetation ownership, protected assets and the historical generation and rules identities. Verify actual placement across reference seeds, off-center recovery and replay, comparable CPU geometry and residency, and keyboard and pointer recovery against the packaged preview. [Evidence](../docs/performance-results/2026-12-25-v054-forest-extra-fine-hover-pads/README.md).

### v0.55 Battlefield traversal performance

Measure the current Expanded Forest Extra fine and experimental Large Desert Fine profiles with repeatable camera paths and production debris-region collider activation. Record required and optional chunk construction, render mesh updates and collider activation separately. Compare the fixed reference route with a faster stress route before deciding what to optimize. Keep visible and swept-debris coverage complete, preserve current voxel geometry and saved sorties, and verify both profiles through the browser traversal and existing correctness gates. Use native frame times to assess GPU performance.

## 10. Supply, combat feedback and sortie objectives

Playtesting confirmed the core sortie loop and identified ammunition shortages as the first gameplay issue to address. The [sortie objective catalog](../docs/gameplay/sortie-objectives.md) records all eight requested goals and how each fits the current mission system. Extend the existing seeded operations with a few objectives per sortie and use extraction to close the loop.

| Target | Player-facing increment | Release check |
| --- | --- | --- |
| v0.56 · VS-038 | Parachute ammo drops at a marked resupply point. Additional crates arrive after collection and a cooldown, within a mission reserve. | Deploy, observe arrival, collect, run down ammo, collect a later drop and continue a reference sortie. |
| v0.57 · VS-039 | Flames and smoke on trees and wooden structures after a damaging hit leaves material standing. | Compare damaged wood and other materials. Verify burn lifetime, save/restore and a bounded effect count in a woodland blast. |
| v0.58 · VS-040 | A dedicated countermeasure charge deploys a short-lived arcade decoy for selected guided enemy projectiles. | Verify inventory, cooldown, warning, distraction, and restored projectile and decoy state through normal controls. |
| v0.59 · VS-041 | Required aircraft groups, named ground targets and convoys, and named sector clearance. | Complete one reachable seed per objective and confirm briefing, remaining count and extraction. |
| v0.60 · VS-042 | Mission targets tied to the integrity of named bridges, fuel infrastructure, communications posts and radars. | Partial damage leaves the correct objectives active. Test direct destruction and an applicable collapse or secondary blast, including replay. |
| v0.61 · VS-043 | POW and downed-pilot rescue sites and crash-wreck salvage such as black-box recovery. | Locate and collect each pickup through ordinary controls, then extract. Verify deterministic site validity and pickup state. |
| v0.62 · VS-044 | Photo and area reconnaissance through the existing independent aim controls. | Valid aim accumulates progress, cover blocks it, and replay restores partially scanned sites. |
| v0.63 · VS-045 | Timed allied-target defense against bounded successive waves. | Finish a successful defense and a target-loss case. Verify a mid-wave save and a late breach near the time limit. |

### v0.56 resupply behavior

Start with one proven, marked drop zone on Expanded sorties. The first crate descends visibly. A later crate becomes available after collection and a fixed-tick cooldown. Keep one crate inbound or ready per zone and a difficulty-tuned reserve of future drops. Reuse the existing stable-hover collection and capacity clamping for cannon rounds and rockets. Ground caches retain their established roles. The HUD shows where to go, when a crate will arrive and when the reserve is exhausted. Validate a landing point against current terrain support and clearance, with a prevalidated backup point when a crater blocks the primary zone.

Define the supply lifecycle and replay boundary in `packages/contracts/schema/contracts.schema.json` before wiring the simulation and presentation. Resolve arrivals and collection on the fixed tick. Check ground support again at touchdown. If both landing points are blocked, defer the same delivery and show its status. Key the parachute, crate visibility, map symbol and guidance to the delivery cycle so a collected crate can visibly return on the next cycle. Validate the timer before and after a save, one-time collection, cap enforcement, the blocked-zone fallback, and enough ammunition to complete a representative Standard sortie. Calibrate reserves across difficulty and seed cases before expanding deployment to other profiles.

### Combat and mission boundaries

- Start fire presentation from authoritative damage to registered surviving wood or vegetation. Register timber explicitly on authored buildings. Use a short fixed-tick lifetime and a bounded set of effects restored from state. Track terrain consumption and spreading fire for later evaluation against the woodland frame budget.
- Start countermeasures with one shared charge pool and one control. Use distinct arcade flare or chaff effects for the guide classes selected by game rules. Charge spending, expiry and target selection are deterministic. Ground and air projectile effects continue following their own game contracts.
- Use existing destroy roster and rescue/retrieve interaction contracts where they fit. Define typed structure, scan and defense progress when they first ship. Share owned-structure damage tracking between fire and structure objectives. Recon applies an authoritative range, sightline and aim check. Defense owns wave timing, pursuer targeting and target state. A target destroyed on the expiry tick counts as a defense loss.
- Keep published generator and rules combinations replayable. Run the existing unit and integration gates in Compose, check current and historical save fixtures for every new rule, and play a normal browser sortie for each release. Measure active effects or actor bounds for gameplay with additional persistent work.

## 11. Arctic tundra

Add a third biome for Compact 128×32×128 sorties. Use the existing camp missions and flight rules with snow over exposed rock, pale daylight and cold dust. Scatter small conifer groves between open snowfields, with varied sizes and shapes and snow on the crowns. Snow occupies the destructible voxel surface and supplies the same material information to rendering, collision and the tactical map. Support both terrain densities with generator versions 1.73.0 and 1.74.0. Preserve all earlier generator and rules combinations in links and replays.

## 12. Background voxel streaming

Use the existing 512-unit Desert Fine battlefield to validate [bounded decoded voxel storage](../docs/adr/0024-large-terrain-pages.md). Preserve published worlds and command replays. Build terrain off the main thread, prepare pages ahead of flight and retain exact distant collision, destruction and tactical-map queries. Compare the seed 8 traversal with the dense baseline. Before proposing a larger playable profile, measure the remaining whole-map planning cost, peak memory and ordinary flight with a real renderer.
