# Voxel Strike — milestone checklist

Source plan: [plan.md](plan.md). This checklist tracks the current implementation, acceptance evidence and remaining milestone gates. Each task includes a verification gate.

## Milestone 0 — Container and engineering foundation

- [x] **0.1 Reproducible development environment**
  - Establish the pinned Docker/Compose environment, pnpm workspace, lockfile, standard commands and minimal Babylon/Vite application.
  - Acceptance: a clean checkout launches a simple 3D scene in the existing browser using container commands; checks and production build run with containerized tooling.
  - Evidence: pinned Node/pnpm container, locked workspace dependencies, running local Vite service, eight voxel tests, strict type checking and production build passed. A clean multi-stage container build from the frozen lockfile also passed.
  - Dependencies: none. Scope: medium. Paths: root, `apps/game/`.
- [ ] **0.1a Validate the performance-sensitive stack**
  - Build a representative destruction and physics benchmark with Babylon, Havok WebAssembly, dynamic voxel chunk edits and colliders, GPU particles and a sweep of 100, 300, 500 and 1,000 active rigid bodies.
  - Acceptance: record frame-time percentiles, physics time, remeshing/collider latency, memory and destruction response on the target hardware; confirm the viable workload and document the stack decision. Evaluate a Rust/Wasm voxel kernel for measured CPU bottlenecks, and compare a native Godot/Jolt prototype if the browser cannot meet the desired load.
  - Progress: the browser prototype completed the initial 100/300/500/1,000-body runs at 1920×1080 on the target machine. The 192² profile, split physics/mesh/collider measurements, tracked memory and export have been implemented and verified using containerized Chromium and headless tests. The technical range now supports both 16³ and 32³ chunk edges, and its controlled 192² sweep passed production Chromium with identical scripted removal counts. Repeat real-GPU runs on the current workload remain pending (VS-007). See [measurements and remaining validation](../docs/performance-prototype.md).
  - Dependencies: 0.1. Scope: medium. Paths: `tests/scenarios/`, `docs/`.
- [x] **0.2 Quality gates and repository conventions**
  - Add strict type checks, formatting/lint, initial test runner, GitHub Actions, browser smoke tests and `README.md`/`AGENTS.md`/architecture documentation.
  - Acceptance: CI and local container commands run equivalent checks; deliberate failing checks cause a failed pipeline; built artifacts are verified.
  - Evidence: full `pnpm check` passed against fresh Compose dependency volumes, the same multi-stage Docker build used by CI passed, production dependency audit found no known vulnerabilities, and containerized Chromium verified both production-build benchmark profiles and downloaded result integrity. Static reviews and deliberately failing lint/contract regression checks were resolved. Both jobs in the [first hosted Quality workflow](https://github.com/liveweird/voxel-strike/actions/runs/50420451888) passed.
  - Dependencies: 0.1a. Scope: medium. Paths: root, `.github/`, `docs/`, `tests/`.
- [x] **0.3 Initial public contracts**
  - Specify coordinates, ticks, input commands, material and mission definitions, simulation snapshots and events. Set up schema validation and generated types.
  - Acceptance: valid sample content passes, malformed data is rejected, generated types are checked for drift, unit and ordering conventions are documented.
  - Evidence: schema-derived package in `packages/contracts`, 27 validation tests passed, TypeScript and generated-type drift checks passed; semantic rejection tests cover impossible objective counts, duplicate IDs, out-of-bounds positions, invalid source version identities, unsafe coordinates and event sequence requirements. Independent review findings resolved.
  - Dependencies: 0.1a. Scope: medium. Paths: `packages/contracts/`, `docs/`.

**Checkpoint:** The performance workload and stack decision are documented. Fresh-checkout container workflow, production build and automated checks pass. The first architecture decisions and contracts are recorded.

## Milestone 1 — Flight and camera

- [x] **1.1 Fixed-tick flight controller**
  - Implement independent aiming and horizontal acceleration, inertia, damping, yaw and automatic terrain clearance on a small fixture.
  - Acceptance: deterministic input fixtures give reproducible motion; movement range, braking and clearance invariants pass tests.
  - Evidence: `packages/simulation` exposes pure fixed-tick flight functions and centralized configuration. Fifteen containerized tests passed, including generated command streams, bounded acceleration, independent aim, exact footprint coverage, zero-lookahead climbing, hover transitions, snapshot contracts and malformed tuning. Typecheck and lint passed after independent review and regression fixes.
  - Dependencies: 0.3. Scope: medium. Paths: `packages/simulation/`, `tests/scenarios/`.
- [x] **1.2 Playable camera and input**
  - Connect the controller to an original helicopter placeholder, eased orthographic camera, keyboard/mouse and gamepad input. Prototype contextual rescue hover.
  - Acceptance: a pilot can fly a course, aim independently, hover over a marked pickup and pause/restart. Playtest movement and camera readability.
  - Evidence: production Chromium completed the pickup exercise through normal keyboard and pointer input after testing independent aim, pause focus containment, hover and restart (27.8 s container software rendering). Screenshots exposed a camera-angle and face-culling defect, corrected and covered by the browser scenario and a Babylon NullEngine integration test. Synthetic Gamepad API browser coverage verifies Start pause/resume, focus and connection rearming, held-weapon suppression and analog movement. Render-scale selection is keyboard accessible and its browser coverage verifies 50/75/100% settings and pointer aim at device-pixel ratio 2. Desktop hardware playtesting remains pending alongside VS-007.
  - Dependencies: 1.1. Scope: medium. Paths: `apps/game/`, `tests/scenarios/`.

**Checkpoint:** Input and flight tests pass, and the course feels responsive during playtesting.

## Milestone 2 — Voxel world and destruction

- [x] **2.1 Chunk and spatial-query model**
  - Introduce integer coordinates, material IDs, chunk storage, terrain generation fixture, occupancy, surface height, and ray/swept queries.
  - Acceptance: property tests cover indexing, world/chunk boundaries, material queries and representative ray hits.
  - Evidence: the independent `packages/voxels` implementation passed 45 tests and lint/type checks for storage, chunk coordinates, meshing, surface heights and segment hits. Both technical-range fixtures use the shared store and passed existing occupancy, mesh and blast tests.
  - Dependencies: 0.3. Scope: medium. Paths: `packages/voxels/`, `tests/scenarios/`.
- [x] **2.2 Chunk geometry and revisions**
  - Integrate exposed-surface mesh generation and chunk rendering, dirty revisions, neighbor invalidation and worker jobs as measurements warrant.
  - Acceptance: adjacent chunks have correct shared-face geometry, visible edits propagate and outdated mesh jobs cannot overwrite newer geometry.
  - Evidence: atomic edits invalidate face neighbors with revision stamps; meshing consumes independent halo snapshots. Shared Babylon renderer synchronously replaces meshes and optional colliders. Production Chromium verified both performance workloads, reset and exported burst results after integration (34.4 s). Worker jobs remain a measured optimization.
  - Dependencies: 2.1. Scope: medium. Paths: `packages/voxels/`, `apps/game/`.
- [x] **2.3 Blast and collapse behavior**
  - Implement material-aware localized blasts and structure support rules, with Havok rigid bodies for selected larger fragments and props, GPU debris effects, pooled bodies and synchronized terrain colliders.
  - Acceptance: blasts remove correct voxels across chunk edges, collision and sightlines change consistently with the committed edit, and affected structure fragments collapse according to support rules. Large debris collides appropriately with the edited terrain, and measured workloads respect the calibrated physics and effects budgets.
  - Evidence: material resistance, atomic spherical blasts, deterministic local support checks, bounded scheduling and detached fragments implemented in the voxel package (59 tests). The technical range and gameplay share bounded Havok/GPU debris effects. A real sortie terrain integration test confirms committed support failure changes both mesh and ray occupancy; production Chromium fires weapons and registers terrain damage. Actual Havok WASM integration tests verify rays through rebuilt holes, retained adjacent terrain, fragment settling across chunk seams, and falling through terrain after support removal. Real-GPU workload calibration remains in 2.4.
  - Dependencies: 2.1, 2.2. Scope: medium. Paths: `packages/voxels/`, `packages/simulation/`, `apps/game/`.
- [ ] **2.4 Integrate and benchmark real flight over destructible terrain**
  - Combine flight and voxel prototypes in a representative scene. Measure frame times, memory, mesh latency and blast queues; calibrate chunk size, voxel resolution and budgets.
  - Acceptance: reproducible performance scene and recorded hardware metrics; repeated blasts and flight interactions meet revised budgets.
  - Progress: the browser sortie now uses the same authoritative terrain, synchronous dirty-mesh/collider replacement and bounded physical/GPU debris, with successful production browser gameplay. Native repeated measurements reduced recorded combat tick time to about 0.104 ms per tick, with exact legacy and modern replay fixtures preserved. Opt-in live diagnostics and a container browser profiling runner report separate timings and resource observations. The v0.8 representative container sweep completed 16 runs at both chunk sizes and all four body targets, with matching removed counts and full moving-body peaks. The follow-up 32-run full/merged A/B and eight isolated repeats demonstrated a 3.8× reduction in summed 300-body/16³ collision work and 10.8× fewer initial collider triangles, preserving exact visible triangles and removals. Merged colliders are enabled for sorties (VS-011 completed). Target-hardware frame-time calibration remains pending (VS-007).
  - Dependencies: 1.2, 2.3. Scope: medium. Paths: `tests/scenarios/`, `docs/`.

**Checkpoint:** Voxel destruction, spatial queries and flight work together with stable visuals and acceptable performance on the agreed hardware. Tasks 1.1–1.2 and 2.1–2.2 can proceed in parallel after contract agreement.

## Milestone 3 — Combat sandbox

- [x] **3.1 Weapons, damage and supplies**
  - Implement a cannon, an explosive weapon, ammo and fuel usage, armor and supply interactions. Connect impacts to voxel damage.
  - Acceptance: weapons respect cooldown/ammo constraints, hit tests reflect current occupancy, damage and resources are accounted for consistently.
  - Evidence: the deterministic combat session passed 17 dedicated tests, including command validation, cooldown, sweeping, blast ordering, self-damage, supply stability, terminal handling and queued destruction. The production sortie browser test fires cannon and rockets through normal input, verifies real terrain changes and restores resources and occupancy after restart.
  - Dependencies: 2.4. Scope: medium. Paths: `packages/simulation/`, `apps/game/`, `content/`.
- [x] **3.2 Ground threats and encounter logic**
  - Add a small number of enemy archetypes, patrol or guard behavior, detection, targeting and attack logic.
  - Acceptance: enemies react to the pilot, cover blocks appropriate line-of-sight queries, destroying cover changes engagement behavior.
  - Evidence: stationary turret targeting, line-of-sight cancellation, windup and bounded swept enemy rounds implemented. Headless regression tests cover support loss, no firing after destruction and hostile projectile caps. Three generated sorties and a production-browser sortie defeat real threats and complete the mission.
  - Dependencies: 3.1. Scope: medium. Paths: `packages/simulation/`, `content/`.

**Checkpoint:** A small encounter is playable with meaningful weapon, resource and terrain decisions. Automated simulation integration tests pass.

## Milestone 4 — End-to-end mission

- [x] **4.1 Objective lifecycle and rescue**
  - Implement mission briefing, objective transitions, rescue hover and extraction, failure and debriefing using an authored scenario fixture.
  - Acceptance: recorded input sequences exercise success, failure and rescue; objectives cannot complete twice; the HUD reflects simulation outcomes.
  - Evidence: mission wrapper and runtime contracts implemented; 11 dedicated mission tests plus 21 runtime contract tests cover real combat-objective progression, stable rescue/retrieve and extraction, failure precedence, reference and ground-position validation, and mutation isolation. Chromium completed seed 42 using actual keyboard and pointer controls, reached the success debrief, and separately reached an enemy-fire failure debrief. Both terminal flows restart successfully.
  - Dependencies: 3.2. Scope: medium. Paths: `packages/simulation/`, `apps/game/`, `content/`.
- [x] **4.2 Saves, restart and mission E2E**
  - Implement versioned local saves, imported/exported state, resilient storage and restart. Cover the complete mission with browser tests.
  - Acceptance: reload restores edited chunks, resources and mission progress; invalid saves are handled; a browser test reaches the debriefing.
  - Evidence: canonical replay contracts and private authoritative recording reconstruct exact voxel occupancy, snapshots and terminal status. Asynchronous batches report progress and cancel on disposal. IndexedDB uses transactional revision checks across tabs. Production Chromium verified rocket damage and ammunition across reload and import, portable command counts, malformed record preservation, seed link safeguards, conflicting tabs and successful terminal restoration. The complete eight-scenario browser suite passed in 2.2 minutes.
  - Dependencies: 4.1. Scope: medium. Paths: `packages/contracts/`, `apps/game/`, `tests/scenarios/`.

**Checkpoint:** A complete small mission works through the ordinary game entry point, including destruction, rescue, extraction, failure and restart.

## Milestone 5 — Procedural sorties

- [x] **5.1 Seeded desert terrain and structures**
  - Generate bounded landscapes and place original structure templates, with deterministic seeds and a generator version.
  - Acceptance: repeat generation yields equivalent state for the same version/seed; generation checks cover bounds and template placement.
  - Evidence: the `packages/generation` package passed eight tests for deterministic world and mission reconstruction, seed variation, valid placements, open pads, disjoint ownership, material resistance and repeated rocket craters. Independent generation review resolved the rock-resistance boundary issue.
  - Dependencies: 2.4. Scope: medium. Paths: `packages/generation/`, `content/`.
- [x] **5.2 Mission generation and validation**
  - Generate mixed compatible objectives, threats, resupply, rescue and extraction placements. Validate objective dependencies, accessibility and resource budgets.
  - Acceptance: a seed suite produces valid missions, failures report reproducible seeds, and sample sorties are playable end-to-end.
  - Evidence: generated mission and combat definitions share stable turret, objective-subject and supply identities. Seed suite confirms contract validity, reference integrity and distance constraints. Complete headless sorties for seeds 0, 42 and 4294967295 succeeded using fixed-tick weapon, flight and interaction commands against actual voxel terrain. The production browser completed seed 42 and redeployed seed 99 through the UI.
  - Dependencies: 4.2, 5.1. Scope: medium. Paths: `packages/generation/`, `packages/contracts/`, `content/`, `tests/scenarios/`.
- [ ] **5.3 Replayability and balance**
  - Add difficulty and encounter parameterization, seed selection and mission generation from the UI; playtest multiple seeds.
  - Acceptance: players can complete diverse generated sorties and replay specified seeds; resource requirements and session duration are calibrated.
  - Progress: explicit versioned seed links, random seed generation, restart with the original descriptor and Relaxed/Standard/Veteran are implemented. Generator 1.1 introduced the three-layout selection; its deterministic reference pilot completed all nine layout and required-target pair branches across the three presets, and controlled hostile exposure verified progressively earlier armor failure at higher difficulty. Generator/rules 1.2 add a deterministic optional mobile scout. Their reference pilot completed all nine branches and both uint32 boundary seeds, and production Chromium verified moving-target destruction and restored wreck state. See [balance evidence](../docs/gameplay/difficulty.md). Three broad generator 1.2 sweeps completed all 357 cases each (119 seeds across all three presets) with an identical deterministic result digest. Generator 1.3 adds a fourth ridge-outpost layout with a destructible rock ridge and separated scout road; a historical 1.2 repeat reproduced the established digest after shared assembly changes, and two independent 1.3 sweeps completed 357/357 each with identical result digests. Desktop playtesting and human-session/resource calibration remain pending.
  - Dependencies: 5.2. Scope: medium. Paths: `packages/generation/`, `apps/game/`, `content/`.

- [x] **5.4 Flying enemies and air-to-air combat (VS-023, v0.22)**
  - Implement deterministic helicopter movement with terrain/structure avoidance, target selection, bounded attack and retreat behavior, weapon hits in three dimensions, armor and crash/destruction effects. Integrate airborne threats into difficulty, tactical map and seeded objectives. Start with one playable enemy helicopter and broaden the roster using shared behavior and model contracts.
  - Acceptance: the player can track, evade and destroy an airborne opponent using ordinary controls; flight, hits and destruction remain spatially consistent; fixed-tick and browser tests cover movement, target selection, damage, cover, failure, replay and save restoration. Version new gameplay identities and preserve historical sorties.
  - Evidence: generator 1.8/1.9 and rules 1.5 pin exact initial actor/mission/world signatures. Deterministic patrol, engagement/return, voxel clearance, rebound, collision grace and actor death paths passed simulation tests. The 357-case Fine reference-pilot sweep completed with zero failures, and a separate run completed with the optional aircraft alive. Ordinary pointer and synthetic gamepad aim, airborne destruction and save restoration passed both densities. The [air-combat guide](../docs/gameplay/air-combat.md) records the original aircraft, model lineup, browser and balance evidence. Desktop controller and native performance calibration remain VS-008 and VS-007.
  - Dependencies: 3.1–3.2, 5.2, 6.6 and the first model batch in 6.8. Scope: large.

- [x] **5.5 Ground enemy and strategic-objective variety (VS-024, target v0.23–v0.24)**
  - Expand encounter and objective templates with infantry rocket soldiers, light and armored patrols, mobile air defense and strategic systems using the planned [miniature roster](../docs/gameplay/art-direction.md#military-miniature-roster). Choose simplified attack, mobility and durability profiles appropriate for the arcade game.
  - Acceptance: encounters have readable, meaningfully distinct threat roles, compatible map placements and resource budgets; generated missions are completable at all difficulties and maintain exact versioned replay compatibility. Validate representative missions and the ordinary browser combat loop.
  - Progress: v0.23 delivers deterministic infantry, recon, armored and mobile air-defense roles with specialized combat profiles and support footprints, and preserves earlier generator/rules and replay identities. See [ground combat](../docs/gameplay/ground-combat.md). v0.24 adds an independently seeded strategic family with required defense/launcher targets, exact compatibility fixtures and [strategic combat evidence](../docs/gameplay/strategic-combat.md).
  - Dependencies: 5.2, 6.8 model batches. Scope: large.

**Checkpoint:** Authored fixtures and seeded missions pass the same gameplay contracts. Seed regression suite and mission playtests show meaningful variety.

## Milestone 6 — Art, audio and game feel

- [x] **6.1 Desert diorama art direction**
  - Establish a reference scene and original model/material pipeline, lighting, miniature silhouettes and consistent scale.
  - Acceptance: original reference scene demonstrates readability and art direction, asset source and license information is recorded, conversion is reproducible in containers.
  - Evidence: original procedural helicopter, turrets, supplies, subjects, rockets, terrain palette, destructible helipads and staging structures, directional lighting, HUD and tactical markers are integrated. Container screenshots of start, destruction, low hover and debrief were reviewed. Art direction and asset provenance are documented, and runtime license notices are copied into every static build. Further presentation polish and desktop validation remain in 6.2.
  - Dependencies: 2.4. Scope: medium. Paths: `content/`, `tools/content/`, `apps/game/`.
- [ ] **6.2 Presentation polish**
  - Add impact effects, bounded debris, rotor wash, spatial audio, camera feedback, objective markers and accessible HUD.
  - Acceptance: representative visual scenes and audio events are reviewed, controls and status are legible, performance remains within calibrated budgets.
  - Progress: original threat/projectile/subject visuals, bounded physical and GPU blast effects, low-hover rotor dust, map/waypoint guidance, resource and objective status, passive nonblocking HUD and modal debrief integrated. Original synthesized Web Audio provides a motion-dependent rotor, spatial hostile-fire/explosion sounds, warning and mission cues. Fifteen audio unit tests cover graph cleanup, voice caps, spatial mix and unlock retry, and nine rotor-wash policy tests cover clearance, motion and bounded effects. Audio preferences and terminal/save flows passed production browser checks. Refined rotor silhouettes, warm gameplay dust and bounded player-hit feedback were reviewed in production screenshots, and browser coverage verifies terminal and restart feedback reset. Exact v0.11 production Chromium visual/containment review captured ordinary flight, pause and debrief at six desktop sizes down to 760×600 without panel clipping or overlap. The tactical map now highlights the active waypoint, paired shapes distinguish markers, live hostile cannon line feedback reflects committed geometry, and Close/Standard/Wide framing preserves the existing movement basis and pointer combat at 50% render resolution and DPR 2. Published v0.15 adds deterministic low-resource guidance, accessible supply direction/distance, terminal cache counts and keyboard-operated Controls disclosures. Actual production Chromium verifies compact low-armor guidance, terminal/restart clearing, expanded pause settings and focus restoration. Audible desktop and target-hardware review remain pending.
  - Dependencies: 5.3, 6.1. Scope: medium. Paths: `apps/game/`, `content/`.

- [x] **6.3 Finer destructible terrain and initial lighting**
  - Implement physically smaller cells and material-aware greedy surfaces for newly generated sorties, preserving published exact replay identities. Compare 1, 0.5 and 0.25 world-unit voxel sizes at identical map scale, camera and seed.
  - Acceptance: fine clearance, aim, blasts, collapse, Havok collision and replay tests pass; visually inspect matched landscapes and craters; record workload, startup, geometry, memory, frame and destruction costs.
  - Progress: checked production comparison passed all three resolution scenarios (ordinary input/destruction, save restoration and reset). Actual Havok fine seam rays and historical generation/replay fixtures pass. Both densities completed the seed 42/43 Standard reference-pilot runs. [Measured and visual evidence](../docs/performance-results/2026-12-19-voxel-resolution/README.md) supports Fine as the default and Extra fine as opt-in.
  - Evidence: immutable fine-generator and full edited-world replay signatures pin both new versions. The initial lighting pass removed greedy-rectangle grain streaks and adjusted sun, sky, shadows and matte terrain; both fine resolutions passed the post-lighting production destruction/save comparison. Extra-to-Fine redeployment and reset passed. Additional continuous sloped surfaces and ambient/contact occlusion remain tracked in VS-017/018; representative native GPU explosion testing remains VS-007.

- [x] **6.4 Diorama surface depth and building details (v0.18)**
  - Implement measured ambient/contact shading and coherent world-space terrain grain; enrich the original destructible buildings using versioned generation.
  - Acceptance: shading respects current geometry after craters, no seams or large stripe artifacts; terrain grain remains continuous across merged rectangles; architectural details use real voxel occupancy, ownership and support. Preserve existing generator/replay fixtures and measure representative Fine and Extra fine scenes.
  - Player feedback: v0.17 and v0.18 look much better. Steering inertia and turning drift are scheduled in VS-019.
  - Evidence: matched visual screenshots, eight destruction/restoration runs, four native AO comparisons and four native 192² physics runs are recorded in the [diorama comparison](../docs/performance-results/2026-12-19-diorama-detail/README.md). Versioned generator and edited-world replay goldens pin actual detailed-cell destruction. The eight Standard reference-pilot runs completed with all threats disabled and full armor. Further full-size live gameplay performance remains VS-007.

- [x] **6.5 Helicopter flight feel (v0.19)**
  - Increase horizontal momentum, coast distance and lateral drift on changing direction; provide distinct low-hover handling and visual pitch/banking cues.
  - Acceptance: fixed-tick coast-down and turn trajectories quantify the change, explicit hover and rotor clearance remain safe, and the same new flight tuning is usable in training and a fresh sortie. Version the gameplay rules, preserve exact prior replay identities, verify deterministic mission completion and ordinary keyboard/pointer/gamepad scenarios.
  - Evidence: [flight calibration](../docs/gameplay/flight-feel.md) records measured coast and turn trajectories, 24 successful rules-1.3 reference-pilot runs, both new exact replay continuation fixtures and browser training screenshots. Production Chromium verified the training pickup, paired old/new steering tests, normal controls completing two sorties, failure/restart, synthetic gamepad and historical replay protections. A compact pause-control label was shortened after an initial layout failure, and both compact menus passed the follow-up browser test. Human calibration remains VS-008.

- [x] **6.6 Helicopter collision response (VS-020, v0.19.1)**
  - Diagnose abrupt stationary contact under automatic clearance and implement a bounded physical response for impacts against terrain and destructible structures.
  - Acceptance: normal clearance recovery and moving away from an obstacle remain responsive; a real high-speed impact deflects the helicopter without penetration and reduces armor through the combat event pipeline. Slow contact, map boundaries, both fine grid sizes, edited geometry, old replays and ordinary mission completion receive regression checks.
  - Evidence: [investigation](../docs/gameplay/flight-collisions.md) records the exact false stop in rules 1.3, both rules-1.4 warehouse impacts (52 → 47 armor, outward rebound), exact replay continuation, all 24 successful reference-pilot cases and the browser import/keyboard impact and damage feedback. The physical rotor/hull envelope remains an axis-aligned approximation for desktop flight-feel calibration under VS-008.

- [x] **6.7 Combat effects and directional aircraft shadows (VS-021, v0.20)**
  - Improve explosions, smoke, fire, weapon trails and impact feedback. Investigate the existing helicopter shadow and replace the dominant elliptical footprint with readable airframe and rotor silhouettes cast onto destructible geometry from the scene sun.
  - Acceptance: compare matched fixed-seed screenshots at multiple headings, banks and altitudes; shadow geometry follows aircraft pose, terrain relief, buildings and craters, with stable rotor filtering and no duplicate dark ground footprint. Measure shadow and effects GPU cost at both fine densities; preserve gameplay readability, settings, lifecycle and the fixed benchmark workload.
  - Evidence: selected 2048 medium-PCF shadows and wider rotor blade chord pass matched visual and native idle comparisons. Combat events drive bounded impact, blast, exhaust and wreck effects. Matched Fine and Extra fine scenes retain identical authoritative damage and geometry. WebGL2 verifies emission, pause, expiry and resource reset; the technical benchmark retains its workload. [Visual comparisons and measurements](../docs/performance-results/2026-12-20-combat-presentation/README.md) document the selected configuration. The combined native combat-effects performance comparison is pending under VS-007 because the desktop browser window became unavailable.
  - Dependencies: 6.4, 6.6. Scope: medium.

- [x] **6.8 Recognizable military miniature asset program (VS-022, target v0.21–v0.24)**
  - Establish reusable original model construction, shared materials, animation and presentation attachment conventions. Deliver the AH-64D Longbow and initial ground models in v0.21, then helicopter, armored ground and strategic-system batches with their corresponding gameplay milestones. Record the full [miniature roster](../docs/gameplay/art-direction.md#military-miniature-roster).
  - Acceptance: recognizable silhouettes and characteristic features at ordinary camera scale, consistent miniature scale and muted palette, bounded mesh/material/draw-call budgets, correct moving-part and shadow registration, aim/impact marker alignment and collision-envelope calibration. Review matched views of each batch in both fine terrain modes; document asset provenance and preserve prior replay behavior.
  - Progress: v0.21 delivers the AH-64D Longbow in training and ordinary sorties, even-seed BTR-80 and odd-seed armed UAZ-469 scouts, and original Igla/Strela infantry factories. The [miniature evidence](../docs/gameplay/military-miniatures.md) records paired Fine and Extra fine screenshots, references, model contracts, eight browser regressions and geometry/lifecycle tests. The v0.22 [hostile aircraft batch](../docs/gameplay/air-combat.md) delivers Hind, Havoc and Ka-50 factory/attachment, lifecycle and browser visual verification. v0.23 deploys Igla/Strela infantry and adds the original BMP-2, T-72, T-80, Shilka and Tunguska-M [ground models and combat](../docs/gameplay/ground-combat.md). v0.24 delivers Osa, Buk, S-300PS, Scud-B and Grad with exact weapon attachments, caster shadows and wrecks. See [strategic miniature review](../docs/gameplay/strategic-combat.md).
  - Dependencies: 6.1, 6.6, 6.7. Scope: large, delivered in small batches.

- [x] **6.9 Responsive enemy health feedback (VS-027, v0.25)**
  - Show a world-projected enemy HP bar on real damage. Retain the current target marker and aerial lock, hold the bar briefly, fade during active play without further hits, conceal occluded/destroyed threats and reset the transient presentation when starting or restoring a sortie.
  - Acceptance: focused presentation-policy tests cover initial, repeated damage, fade, pause and reset behavior; browser combat confirms the damaged bar, its proportional fill and disappearance.
  - Evidence: `target-indicators.test.ts` verifies the hold, gradual fade, repeated hit, destruction and restoration policy. Chromium ground combat verified initial concealment, damage, accessible values, pause freeze and restart through ordinary controls. Independent review confirmed the aerial marker and common reset paths. See [combat feedback](../docs/gameplay/combat.md#ground-threats).
- [x] **6.10 Weapon effectiveness by armor (VS-026, v0.26)**
  - Calibrate cannon and rocket damage by target equipment role, with the cannon useful against infantry and light armor and rockets preferred for heavy armor. Preserve exact historical rules/replays and test reference mission completion, ammunition economy and damage feedback.
  - Evidence: rules 1.8 and generator 1.14/1.15 preserve earlier identities. All 870 local tests and audit, four ordinary-control Chromium scenarios and [714 paired-grid reference sorties](../docs/gameplay/balance-results/armor-1.8/README.md) passed.
- [x] **6.11 Hostile weapon differentiation (VS-028, v0.27)**
  - Add distinct hostile weapon damage/behavior and readable visuals for machine guns, MANPADS, mortars and air-to-air missiles, with appropriately distinct air-defense and cannon fire. Verify damage, targeting, collision, projectile expiry and presentation resource bounds.
  - Evidence: 921 local tests, typed contracts and audit passed. [Browser evidence](../docs/gameplay/hostile-weapon-results/README.md) records guided SAM and ballistic mortar launches and reset. The [96-case reference-pilot sweep](../docs/gameplay/balance-results/hostile-1.9/README.md) passed both fine grids and three difficulty presets.
- [x] **6.12 Military installation detail (VS-025, v0.28)**
  - Build recognizable desert camps and military structures with deliberate architecture and supporting details, preserving destructibility, deterministic generation, support and collision. Compare matching scenes and verify both Fine and Extra fine grids and historical generation.
  - Evidence: 941 local tests, static checks and dependency audit passed. [Matched browser evidence](../docs/gameplay/camp-architecture-results/README.md) records both densities and Fine warehouse damage restored from a save. Direct roof and cargo destruction tests and [96 reference sorties](../docs/gameplay/balance-results/camp-1.18/README.md) passed both fine grids.
- [x] **6.13 Biome-specific environment detail (VS-029, v0.29)**
  - Add sparse desert vegetation and biome-appropriate environmental features with deterministic placement and bounded geometry/rendering cost. Retain the forest vegetation proposal for a future biome.
  - Acceptance: placement avoids mission-critical paths, objectives and structures, matching seeds reproduce detail, and both fine density presets pass visual, destruction, lifecycle and resource checks.
  - Evidence: 963 local tests, static checks and dependency audit passed. [Matched browser diagnostics](../docs/gameplay/desert-detail-results/v029/README.md) verified 35 shrub clusters, 9 grass tufts and 7 rock clusters in seed 8 with about 6% more render and collision triangles. Generation tests cover placement, destruction and ownership; [96 reference sorties](../docs/gameplay/balance-results/desert-1.20/README.md) passed both fine grids. Native GPU and forest calibration remain separate backlog items.

- [x] **6.14 Controller and audio calibration support (VS-008, v0.30)**
  - Add independently persisted stick deadzones, readable live controller diagnostics and safe pause on active controller loss. Keep game audio activation and retry explicit, allow preflight mute, distinguish hostile missile launch cues and preserve published flight and difficulty rules.
  - Acceptance: keyboard-accessible compact pause controls, pointer exit, synthetic device loss/reconnection, held-fire suppression, preference persistence, audio startup and mute/retry regressions pass. Exercise current warehouse geometry and controlled hostile pressure in both terrain densities.
  - Evidence: [v0.30 calibration results](../docs/gameplay/calibration-results/v030/README.md) record current flight/collision and difficulty scenarios, controller settings and audio behavior. Physical controller, audible desktop and ordinary-player pacing checks remain open under VS-008 and the related milestone acceptance items.

- [x] **6.15 Stable contact response at building corners (VS-030, v0.30.1)**
  - Correct the reproducible numerical contact miss that can leave the aircraft overlapping a solid wall and stationary on subsequent ticks. Preserve previous replay identities and keep flight and damage tuning.
  - Acceptance: both fine grids rebound from the exact corner reproduction with outward movement, no penetration, appropriate collision damage, and a valid escape trajectory. Verify tangential motion, outward separation, true overlap, current generated camp clearance, deterministic restoration and mission completion.
  - Evidence: exact two-wall regression passes both grids, with legacy freeze pinned and corrected outward motion plus actual armor damage and grace-period tests. Current generated camp clearance, both identities on replay, and [96 reference sorties](../docs/gameplay/balance-results/collision-1.10/README.md) pass with results identical to the earlier rule baseline. Four targeted Chromium scenarios passed after updating the one prior default-rule URL expectation. Follow-up personal playtest remains VS-008.

- [x] **6.16 Current-content performance and resource validation (VS-007, VS-014, v0.31)**
  - Record the target machine's current real-GPU range matrix and combined gameplay, compare repeated idle and destruction sessions at both fine densities, and instrument destruction latency through render completion. Resolve a measured rebuild bottleneck with a bounded change, preserving geometry and replay identities.
  - Acceptance: workload identities, removals, body limits and tracked reset invariants remain exact. Explicitly record actual render buffer, renderer, sample conditions, timing and resource limits. Compare candidate against published v0.30.1. Retain the proven quality settings and keep outstanding hardware acceptance work in the backlog.
  - Baseline: [native v0.31 measurements](../docs/performance-results/2026-12-20-v031-performance/README.md) include eight representative 1080p range runs and full-window current gameplay at the measured 1488 × 840 render size.
  - Evidence: all six candidate technical 1080p samples reach body targets with exact geometry and removals, and meet the proposed range frame/response budgets. The measured four-chunk greedy geometry phase is 38–41% shorter with exact arrays. The 64 paired baseline resets and 16 candidate resets pass tracked-resource and save invariants; candidate blast telemetry resets exactly. Fine matched gameplay blast CPU time is 51–68 ms; Extra fine full-window reaches 149 ms. Combined exact-1080p gameplay and Extra fine edit/collider latency remain VS-007.

- [x] **6.17 Extra fine destruction latency and native gameplay validation (VS-007, v0.32)**
  - Profile existing authoritative blast and edit work, frame ownership, synchronous mesh/collider replacement and real 1080p gameplay. Retain the proven improvements with exact collision, geometry, resources and historical replay identities.
  - Acceptance: demonstrate isolated measured CPU gains and record matched native 1920 × 1080 responses in both densities, plus representative concurrent combat and debris. Verify real-Havok rebuild/reset behavior and deterministic reference-pilot parity. Document the remaining significant workload limitations.
  - Evidence: [v0.32 performance report](../docs/performance-results/2026-12-20-v032-performance/README.md) records repeatable CPU gains including a 12.6% shorter synthetic 4,096-voxel collapse median, matched Extra fine blast CPU times of 76–83 ms versus 93–117 ms, and a strategic combat sample reaching 11,721 removals and 300 moving debris bodies. All 96 reference sorties retain their published deterministic digests, and 16 repeated strategic destruction/restart cycles pass exact reset invariants. Both exact Extra fine candidate samples meet the proposed 100 ms response and frame budgets; active combat spikes, generated-camp collapse timing, and broader target-machine calibration remain VS-007.

- [x] **6.18 Player-facing control and audio calibration (VS-008, v0.33)**
  - Review current flight input and audio lifecycle for reproducible problems. Give the player independent rotor, combat and alert/mission audio levels, retaining the current mix as the default. Refresh the desktop calibration guidance and verify the current flight and difficulty baseline.
  - Acceptance: old preferences retain their meaning, independent mix settings persist locally, audio recovery remains explicit and bounded, and calibration controls remain reachable in the compact pause menu. Verify focused input, audio and ordinary-play browser scenarios, replay compatibility and the current difficulty ordering. Record actual desktop feedback when available.
  - Player feedback: v0.32 keyboard/pointer flight feels good; retain its flight tuning. Standard sorties feel too easy, including resource management. Listening and physical controller feedback remain pending.
  - Evidence: both pointer-fire regressions reproduced erroneous cannon and rocket consumption while dragging over the HUD and pass on the corrected captured-pointer handling. The active-flight focus regression verifies sound/save/export pointer actions and keyboard navigation. The 23 audio unit tests and compact 760×600 browser migration and preference scenario pass. Review findings on Web Audio suspension and initial bus gain have been resolved. [Calibration evidence](../docs/gameplay/calibration-results/v033/README.md).

- [x] **6.19 Sortie difficulty and resource calibration (VS-008, v0.33)**
  - Introduce rules 1.11 with tighter Standard and Veteran starting resources and supply budgets, and shorter hostile weapon aiming and recovery intervals. Keep the current flight tuning and familiar Relaxed budget. Maintain the historical versioned rules, generator and save identities.
  - Acceptance: representative missions complete at each preset and both fine densities, resource capacity and supply amounts match the authoritative runtime and HUD, normal resupply/restart and save restoration work, and the pressure probe distinguishes presets. Verify historical rules 1.10 replay and reference-pilot outcomes.
  - Evidence: 133 focused unit/integration tests passed, including explicit rules compatibility, budget policy, replay and hostile launch timing. Six browser scenarios verify all new starting budgets, the historical Standard budget, and current/historical one-time resupply with save restoration. All 96 current and 96 historical reference sorties pass; both historical digests and all Relaxed result values match. [Measured results](../docs/gameplay/calibration-results/v033/README.md). Independent review found no actionable defects. Manual difficulty feedback on the new tuning remains VS-008.

- [x] **6.20 Versioned forest terrain and destructible vegetation (VS-002, v0.34)**
  - Add Fine and Extra fine forest generator versions 1.22/1.23 derived from the existing supported camp layouts, with woodland materials, graded dirt patrol roads, clusters of rooted conifers and shrubs, and clear mission approaches. Preserve historical generator and save identities.
  - Acceptance: deterministic forest layouts, disjoint supported structure ownership, bounded vegetation cells/placements, valid flight/road/pad clearances, localized blast damage and unsupported tree collapse with synchronized collision. Both voxel densities pass generation, compatibility and reference-pilot checks.
  - Evidence: 109 generation tests include both physical densities and complete root severance on varying terrain; 108 contract tests, 17 focused gameplay/presentation tests, all 96 forest and 96 desert reference sorties pass. Historical desert deterministic digests match v0.33. Independent generation review resolved support and placement-failure findings. [Measured results](../docs/gameplay/forest-results/v034/README.md).

- [x] **6.21 Forest deployment and diorama presentation (VS-002, v0.34)**
  - Expose Desert/Forest selection independently of terrain detail; restore mission biome from the versioned generator descriptor. Apply cooler woodland lighting, fog, terrain materials and dust on deployment, retaining the current desert appearance and calibrated rules.
  - Acceptance: selection, explicit links, restart, save and reload retain the proper biome and density; repeated biome switches reuse scene resources coherently. Inspect ordinary control and HUD readability screenshots and current forest gameplay at both resolutions, compare geometry/resource counts and measure target-GPU workload before releasing.
  - Evidence: five focused production Chromium scenarios passed, including repeated scene resource resets, full forest seed 42 through ordinary controls, and one-time seed 2 resupply and save restoration. Matched native 1488 × 840 Firefox tests confirm both densities remove actual conifer and shrub cells and retain the 300-body cap. Extra fine tree-blast CPU response is 101 ms; the forest frame p95 remains above the target. Further profiling and human playtesting remain VS-002 and VS-007. [Screenshots and native reports](../docs/gameplay/forest-results/v034/README.md).

- [x] **6.22 Battlefield residency foundation and destruction performance (VS-007, VS-031, v0.35)**
  - Record matched eager-rendering baselines for the current desert and forest scenes and a representative 256-unit workload. Introduce bounded chunk residency at the presentation and physics adapter boundary based on the camera, movement and transient physical debris. Keep the terrain, structure support, projectile, aircraft and replay rules authoritative across the entire map.
  - Acceptance: resident geometry follows the current terrain, including dirty edits while a chunk is absent, reentry, neighboring seams, restart and saved replay restoration. Keep visible coverage at each camera framing and protect live physical debris support. Verify resource release and bounded resident work through repeated traversal. Measure startup, chunk counts, tracked bytes, frame percentiles and destruction costs at both densities, with measured scaling evidence before widening the generated maps. Preserve historical generator and rule identities and complete the full quality and release gates.
  - Evidence: 33 focused renderer, terrain and residency tests, 12 camera/debris adapter tests, real-Havok edited seam reentry at both resolutions, all 192 reference sorties with exact v0.34 digests, and five focused Chromium production-style scenarios passed. The [measured CPU fixture](../docs/performance-results/2026-12-20-v035-residency/README.md) shows 51%/67% lower initial startup time and 59%/65% less tracked resident geometry at tiled 256 Fine/Extra fine versus paired eager meshing. Paired extraction is 12–26% shorter in the bundled four-generator CPU fixture. Browser traversal recorded 185 evictions and preserved destruction on return and save restoration. Native Firefox was unavailable to computer control. The real-GPU comparison, large-map traversal and tail spikes remain VS-007 and VS-031 before wider playable maps are accepted.

- [x] **6.23 Expanded battlefields and connected infrastructure (VS-031, VS-033, v0.36)**
  - Generate optional 256×32×256 desert and woodland sorties in both fine densities, distributing operational sites through continuous terrain and preserving physical scale. Connect sites by graded roads and introduce destructible, supported perimeter panels and open gates.
  - Acceptance: all four expanded generator identities produce reproducible worlds, valid mission and patrol clearances, connected approaches and bounded supported geometry. Compact historical signatures remain exact. Reference-pilot completion and resource budgets are measured across difficulty presets.
  - Evidence: six generation tests pass across all four layout families, including supported fence ownership, open gate approaches, road surfaces and preservation of pad markers. All 192 expanded reference sorties pass. All 192 compact reference sorties retain exact v0.35 digests. Normal-command rockets destroy fence cells and restore matching render/collider geometry and subsequent snapshots in desert Fine and forest Extra fine. [Evidence](../docs/performance-results/2026-12-20-v036-expanded/README.md).

- [x] **6.24 Expanded deployment and performance validation (VS-031, VS-033, v0.36)**
  - Add independent battlefield size selection and restore size through links and replay descriptors. Compare actual generated expanded world CPU residency, storage and generation with compact workloads.
  - Acceptance: ordinary deployment, selection, restart, save, restoration and traversal maintain authoritative edits and bounded resident work. Run container gates, independent review and representative browser tests. Document native GPU evidence or its availability limitation and publish the optional expanded-map prerelease.
  - Evidence: all 1,081 automated package and tooling tests, static checks, contracts, production build and dependency audit pass. Final production-style Chromium validates independent size, biome and density selection, restart, saved restoration and movement across the expanded midpoint. Compact viewport and woodland reentry tests pass. Occupied-height and leading-edge priority refinements reduce the 0.4-axis diagonal Extra-fine CPU residency p95 from 23.4 to 10.0 ms; final expanded Fine native flight reaches 18/21 ms frame p95/p99. Extra fine native traversal and large blasts still miss targets, so expanded maps remain opt-in and VS-007/VS-031 stay open. [Full measurements and native exports](../docs/performance-results/2026-12-20-v036-expanded/README.md).

- [x] **6.25 Expanded deployment HUD and hosted browser reliability (v0.36.1)**
  - Correct the mission panel's overlap with the tactical map at 1280×720 found in the v0.36 hosted Chromium shard. Retain the size selector, generator status and expanded playability. Give the three-view training layout test a bounded total timeout consistent with hosted software-renderer evidence while retaining every existing assertion.
  - Acceptance: reproduce the v0.36 overlap, verify tactical map and HUD panels at relevant viewport sizes and both battlefield settings, and rerun the training layout scenario. Complete the patch checks, annotated tag and packaging without changing the published v0.36.0 tag.
  - Evidence: the deployed v0.36.0 reproduces the hosted failure at 1280×720; the patch passes both tactical-map tests (both battlefield sizes at both viewports) and the training scenario. All 1,081 automated tests, static checks, build and dependency audit pass. [Patch evidence](../docs/gameplay/calibration-results/v0361/README.md).

- [x] **6.26 Expanded river, lake and crossing generation (VS-032, v0.37)**
  - Introduce four explicit expanded hydrology generator identities, fixed-level connected water bodies, carved solid beds and banks, and destructible voxel bridge decks and supports. Preserve all published generator identities and the compact selection. Reserve dry operational footprints and maintain level patrol support.
  - Acceptance: determinism, coherent spans, dry objective/structure/vegetation clearances, bridge ownership and localized destruction at both densities and biomes. Validate ordinary flight over water, dry interaction support and save reconstruction.
  - Evidence: all 17 water generation tests and 158 focused runtime and presentation tests pass. All 96 new reference sorties and 48 historical outcomes pass. Independent re-review confirms complete wet corridor coverage and protected banks. [Evidence](../docs/performance-results/2026-12-21-v037-water/README.md).

- [x] **6.27 Water presentation and validation (VS-032, v0.37)**
  - Render bounded animated water surfaces and shore feedback, reflect exposed water on the tactical map, and provide water-specific hover feedback. Dispose all water resources on redeployment. Use voxel collision authority for destructible crossings and static water domains regenerated from the seed.
  - Acceptance: browser deployment, traversal, bridge damage and restoration; comparative CPU residency measurements and native GPU observations, independent reviews and release gates.
  - Evidence: 1,113 automated tests, static/contract checks, build and dependency audit pass. Three production-style Chromium scenarios include an actual rendered-water pixel assertion. Native desert Fine crossing reports 272,568 bytes of surface buffers, 154/256 peak admitted chunks, and exploratory 31/44 ms frame p95/p99 during concurrent workloads. Extra fine remains optional due startup and fast traversal tails. [Full report](../docs/performance-results/2026-12-21-v037-water/README.md).

- [x] **6.28 Destructible installation modules and dry site planning (VS-034, v0.38)**
  - Implement modular military architecture, paved runways and access roads on dry reserved terrain, with deterministic site placement and independently rooted structures. Keep previous operational clearances and hydrology intact.
  - Acceptance: both densities and biomes generate recognizable installations with valid ownership, support, paving, road connections and vegetation exclusions across representative seeds. Local blasts edit the authoritative structures and do not leave unsupported pieces.
  - Evidence: eight module tests, 23 installation-generation tests and ordinary-command rocket/replay regression pass. Review findings on watchtower support, placement fallback and road grading were resolved. [Evidence](../docs/performance-results/2026-12-22-v038-installations/README.md).

- [x] **6.29 Versioned deployment and installation validation (VS-034, v0.38)**
  - Route new expanded deployments to 1.32–1.35, preserve old links and saves, validate site traversal and replay. Measure generation, residency and practical browser rendering; check reference-sortie completion and publish the verified static preview.
  - Acceptance: version selection, historical compatibility, ordinary deployment/flyover, replay reconstruction, comparative workloads, focused tests and full release checks pass. Record remaining playtest and performance items in the backlog.
  - Evidence: 1,149 automated tests and static/build/audit gates, all 96 reference sorties, three production-style Chromium scenarios and comparative CPU site blast/residency measurements passed. Native startup was verified; controlled site flyover measurements remain VS-007. [Evidence](../docs/performance-results/2026-12-22-v038-installations/README.md).

- [x] **6.30 Versioned explosive infrastructure and deterministic chains (VS-035, v0.39)**
  - Add generation identities 1.36–1.39, rooted fuel tanks and ammunition stores, rules 1.12, versioned hazard snapshots/events and deterministic structure integrity, ignition and spaced detonations.
  - Acceptance: all authored props occupy safe site footprints, trigger once from actual loss of owned voxels, preserve cover semantics and actor damage, and keep global chain work bounded. Prior replay identities remain exact. Unit and integration tests cover thresholds, scheduling and collapse.
  - Evidence: contract, deterministic chain, terrain ownership, placement and older generator/replay regressions pass. Independent reviews corrected the explicit-ID index and redundant removal copy. [Evidence](../docs/performance-results/2026-12-22-v039-explosives/README.md).

- [x] **6.31 Burning feedback, ordinary replay and release validation (VS-035, v0.39)**
  - Render bounded persistent burning from snapshots, larger secondary blasts and spatial sound, tactical map hazard markers and diagnostics. Verify generated chain damage through ordinary commands and a restored burning save; measure site workloads and release.
  - Acceptance: pooled scene lifetime and pause/reload behavior hold; container checks, reference sorties, browser smoke and release packaging pass.
  - Evidence: 1,184 automated tests, 96/96 reference sorties, four Chromium preview scenarios, CPU chain fixture and release checks pass. Native GPU and audio playtesting remain open. [Evidence](../docs/performance-results/2026-12-22-v039-explosives/README.md).

- [x] **6.32 Versioned installation operation objective chains (VS-036, v0.40)**
  - Implement four new generator identities, two independent defense and pickup chains, six required defenders, protected recovery placements, versioned resource budgets and authoritative next-tick availability.
  - Evidence: objective contract, simulation, generation, replay, and historical compatibility pass. Independent reviews found no unresolved functional issues; a broader pickup clearance improvement is parked as VS-037.

- [x] **6.33 Operation navigation, ordinary flight and comparative workload (VS-036, v0.40)**
  - Implement compact objective HUD, locked map/world markers and nearest available guidance; verify full operation, resupply, extraction, save restoration and desktop viewport separation.
  - Evidence: four Chromium browser scenarios and comparative real-Havok-WASM CPU fixture pass. Fine reference step cost remains similar with four additional threats. [Evidence](../docs/performance-results/2026-12-22-v040-operations/README.md).

- [x] **6.34 Independent debris-region collider residency and measurement (VS-031, v0.41)**
  - Keep visible terrain and prepared greedy geometry intact. Install Havok terrain colliders around all physical debris, synchronize full required coverage and dirty edits, and release departed shapes independently.
  - Evidence: real-Havok renderer and residency regressions pass after an independent review corrected empty-chunk request lifetime semantics. Twenty-four matched CPU runs demonstrate lower initial and diagonal admission cost, identical initial geometry and blast counts, bounded first-blast cost and exact disposal. [Evidence](../docs/performance-results/2026-12-22-v041-residency/README.md).

- [x] **6.35 Repeatable generated traversal benchmark and performance report (VS-007, v0.41)**
  - Add a fixed 1080p generated-world route, ordinary voxel blasts, real physical debris, complete phase samples and report version 3 for gameplay. Preserve a documented eager diagnostic fallback.
  - Evidence: generated workload and manual collider gameplay browser scenarios pass. Native GPU hardware access was unavailable; controlled desktop comparison remains VS-007. [Evidence](../docs/performance-results/2026-12-22-v041-residency/README.md).

- [x] **6.36 Terrain-following optional convoys (VS-033, VS-036, v0.42)**
  - Add versioned deterministic road routes, bounded vehicle simulation and authoritative support invalidation, with protected operation pads and safe fallback.
  - Evidence: exact ordinary-command intact travel/bridge interdiction/replay, 96 calibrated reference sorties, three ordinary software-browser scenarios, and measured four-profile CPU workload. [Evidence](../docs/performance-results/2026-12-22-v042-convoys/README.md).

- [x] **6.37 Experimental 512-unit Desert Fine battlefield (VS-031, v0.43)**
  - [x] Implement the actual continuous 512×32×512 generator, preserve historical identities, and expose explicit experimental selection with its own rules.
  - [x] Verify real-world generation, hydrology, installation support, 24 ordinary reference sorties, distant destruction and replay.
  - [x] Compare matched 256/512 CPU traversal workloads. Verify actual Large selection, midpoint flight, and save restoration in a software browser.
  - [ ] Repeat the 512-unit traversal on native target hardware before promoting it to a recommended normal size.

- [x] **6.38 Optional convoy cargo recovery (VS-036, v0.44)**
  - Add a finite versioned recovery opportunity with exact dry support, bounded candidate placement and nearby terrain invalidation. Reuse the existing supply interaction, resources and command replay.
  - Evidence: real ordinary-command collection and loss through terrain destruction, exact lifecycle replay, 96 calibrated reference sorties, browser interception and collection/reload, and separate measured drop/loss step costs. [Evidence](../docs/performance-results/2026-12-22-v044-cargo/README.md).

- [x] **6.39 Finite airfield response (VS-036, v0.45)**
  - Trigger a deterministic six-second warning, one-shot swept vertical launch, or permanent pre-lift cancellation, retaining the existing optional aircraft and combat rules.
  - Evidence: exact generated pad and patrol validation, ordinary-command phase and replay tests, all 96 calibrated reference sorties, browser warning/launch and grounded destruction/reload, responsive HUD geometry. [Evidence](../docs/performance-results/2026-12-22-v045-airfield/README.md).

- [x] **6.40 Experimental Large operations (VS-031, VS-036, v0.46)**
  - Author bounded roadside garrisons, cargo recovery and finite airfield response on the continuous 512-unit Fine world. Preserve the historical Large identity and exact replay.
  - Evidence: full square support, corridor and sector placement regressions, initial idle actor survival, ordinary combat/cargo/launch and save replay, 24 calibrated reference sorties, matched actual CPU geometry and combat measurements. [Evidence](../docs/performance-results/2026-12-22-v046-large-operations/README.md).

- [x] **6.41 Destructible Large checkpoint scenery (VS-033, VS-036, v0.47)**
  - Add independently rooted original guard huts and barriers using versioned safe roadside placement with bounded owned voxels and intact convoy passage.
  - Evidence: full historical voxel/metadata fingerprints, exact new-owned-cell regression, support and omission tests, actual rocket destruction/render/collision and replay, 24 Large reference cases, matched CPU workload and normal browser checkpoint combat. [Evidence](../docs/performance-results/2026-12-22-v047-checkpoint-infrastructure/README.md).

- [x] **6.42 Expanded tactical map overview (VS-031, v0.48)**
  - Reuse the existing authoritative map and markers in a larger paused overview, preserve simulation input ownership and restore the responsive minimap on resume/reset/load.
  - Evidence: bounded viewport/DPR/cache tests, pause and resize regression tests, ordinary browser coverage in Compact/Expanded/Large including actual map redraw and save identity. [Evidence](../docs/performance-results/2026-12-22-v048-tactical-overview/README.md).

- [x] **6.43 Wide Large installation hover pads (VS-037, v0.49)**
  - Use a versioned post-generation pass to reserve and grade two independent pickup areas, preserve previous generator identities, and support ordinary off-center low-hover interactions while protecting operation routes and targets.
  - Evidence: all 16 actual pickup placements, exact previous voxel/metadata fingerprints, cargo exclusion consistency, ordinary off-center authoritative simulation and all 24 reference sorties. Ordinary off-center browser retrieval and matched CPU/geometry workloads also passed. [Evidence](../docs/performance-results/2026-12-22-v049-wide-hover-pads/README.md).

- [x] **6.44 Large strategic battery operation (VS-036, v0.50)**
  - Add at most one complete seeded S-300PS/Scud-B operation with an independently owned radar and barriers, protecting original installations, roads, actor routes and mission assets. Omit the site atomically when unsafe.
  - Evidence: seven of eight sites, exact prior-world additive compatibility, ordinary battery completion and mid-operation replay, corrected omission validation, all 24 reference cases and measured CPU/radar destruction. Integrated ordinary browser combat, tactical map, replay and responsive six-row HUD acceptance also passed. [Evidence](../docs/performance-results/2026-12-22-v050-strategic-battery/README.md).

- [x] **6.45 Expanded Desert Fine wide hover pads (VS-037, v0.51)**
  - Reuse the bounded wide-pad planner after the existing Expanded installation, convoy cargo and airfield response world, retaining the original captured roads and exact historical identities.
  - Evidence: 16/16 sites across eight seeds, exact prior 1.53/1.59 compatibility, ordinary off-center rescue/retrieval and save restore, all 24 reference sorties, real browser pickup and matched CPU workload. [Evidence](../docs/performance-results/2026-12-22-v051-expanded-hover-pads/README.md).

- [x] **6.46 Expanded Forest Fine wide hover pads (VS-037, v0.52)**
  - Extend the existing bounded grading planner to the exact Expanded woodland profile, retaining existing vegetation ownership, protected route/mission assets and historical world identity.
  - Evidence: 16/16 sites, exact 1.55 baseline and preserved vegetation cells, all three ordinary off-center runtime cases, all 24 forest reference sorties, real browser woodland rescue and matched CPU/geometry workloads. [Evidence](../docs/performance-results/2026-12-22-v052-forest-hover-pads/README.md).

- [x] **6.47 Expanded Desert Extra fine wide hover pads (VS-037, v0.53)**
  - Resolve the existing physical hover-pad geometry at 0.25-unit voxels, scale the edit limit with cell volume, preserve all earlier profiles and protect the complete installation and route reservations.
  - Evidence: 16/16 sites, exact earlier profile compatibility, all four ordinary off-center runtime cases, all 24 Extra fine reference sorties and real browser recovery. Matched Extra fine CPU, geometry, collider and residency workload also completed; native GPU validation remains open. [Evidence](../docs/performance-results/2026-12-22-v053-extra-fine-hover-pads/README.md).

- [x] **6.48 Expanded Forest Extra fine wide hover pads (VS-037, v0.54)**
  - Reuse the density-scaled planner on the historical Expanded Extra fine woodland mission pipeline, protecting vegetation ownership and existing route and mission assets.
  - Evidence: 16/16 placements across eight seeds, all 24 reference sorties, ordinary off-center recovery and replay, browser deployment and restoration, and matched Extra fine CPU, geometry, collider and residency workloads. [Evidence](../docs/performance-results/2026-12-25-v054-forest-extra-fine-hover-pads/README.md).

- [x] **6.49 Current expanded and large battlefield traversal (VS-031, v0.55)**
  - Profile the latest woodland and large desert fixtures with repeatable reference and stress paths, quantify the largest CPU work, and compare the candidate against the same workload.
  - Evidence: 24 paired CPU runs, exact voxel geometry and Havok behavior tests, and four native 1080p traversals with matching voxel blasts, complete geometry admission and collider cleanup. The faster woodland diagnostic reduced CPU sync p99 from 11.43 to 5.73 ms. [Evidence](../docs/performance-results/2026-12-26-v055-terrain-traversal/README.md). Ordinary large-sortie performance and playtesting remain open under VS-007 and VS-031.

- [x] **6.50 Renewable parachute ammo (VS-038, v0.56)**
  - Define the drop zone, cycle, reserve and availability contract. Test countdown, inbound, ready and exhausted transitions, cap enforcement and replay between rounds.
  - Integrate a marked Expanded drop zone, support-checked landing, parachute view and HUD guidance. Test pickup and repeat delivery through ordinary browser hover after running low on cannon rounds and rockets.
  - Calibrate across reference sorties and difficulty. Verify Standard can complete a representative sortie while using a replacement drop.
  - All 24 reference sorties passed. Seed 42 depleted cannon and rockets, restored the replacement schedule and extracted after collecting a second crate. Chromium verified descent, collection and a repeated pickup after reload. [Evidence](../docs/performance-results/2026-12-26-v056-ammo-drop/README.md).

- [x] **6.51 Damage-triggered fire (VS-039, v0.57)**
  - Tag authored timber and vegetation explicitly. Ignite surviving owned material from committed damage and expose bounded fixed-tick fire state to the existing effects adapter.
  - Isolated Chromium preserved the anchor and deadline across a save reload and released both particle systems on expiry. Terrain tests covered selective wood damage beneath a real barracks overhang. All 24 reference sorties passed. [Evidence](../docs/performance-results/2026-12-26-v057-scenery-fire/README.md).

- [x] **6.52 Arcade countermeasures (VS-040, v0.58)**
  - Define the dedicated input, charge accounting, cooldown and deterministic decoy state. Replenish charges through the existing ground-cache interaction.
  - Seed 42 diverted a live missile, restored every subsequent frame through expiry and cooldown, and refilled from a ground cache. Isolated Chromium verified the warning, C input and reload. All 24 reference sorties passed. [Evidence](../docs/performance-results/2026-12-26-v058-countermeasures/README.md).

**Checkpoint:** Play Expanded Desert Fine with replacement ammunition and countermeasures, and Expanded Forest Fine with damage-started fire. Verify resource guidance, Compose checks and historical replay before versioning each increment.

- [x] **6.53 Named actors and sector clearance (VS-041, v0.59)**
  - Expanded Desert Fine assigns a helicopter or squadron, a named ground actor, a moving convoy or a sector with three defenders using the existing destroy contract.
  - All 27 reference sorties reached extraction. Chromium verified the briefing and live roster for each assignment, plus a partial convoy intercept and save reload. The runtime verifies sector support at deployment and exact convoy replay through extraction. [Evidence](../docs/performance-results/2026-12-26-v059-field-objectives/README.md).

- [x] **Sortie HUD aiming (v0.59.1)**
  - Fade corner panels when the flight pointer crosses their passive areas. Chromium verifies live fire through the mission panel, map pause restoration, save and label clicks, and reduced motion at a narrow viewport. [Browser regression](../tests/browser/pointer-fire.spec.ts).

- [x] **6.54 Named terrain targets (VS-042, v0.60)**
  - Expanded Desert Fine can assign a bridge, fuel tank, communications post or radar alongside the existing actor variants. Completion uses the target’s authoritative voxel count after combat and issues one objective event.
  - All 42 reference sorties reached extraction. Runtime tests cover collapse and replay from a partly damaged command post. Chromium verified the name, map marker, live fuel tank damage, completion and reload. [Evidence](../docs/performance-results/2026-12-26-v060-structure-objectives/README.md).

- [x] **6.55 POW, pilot and crash-site recovery (VS-043, v0.61)**
  - Expanded Desert Fine generator 1.70.0 and rules 1.31.0 select a named recovery at a validated installation pickup. Black-box assignments include a destructible wreck outside the rotor clearance.
  - All 51 reference sorties extracted. Chromium verified all three briefings and an off-center pilot pickup with confirmation after reload. Runtime tests restored a partially completed pilot evacuation through extraction. [Evidence](../docs/performance-results/2026-12-27-v061-recovery/README.md).

- [x] **6.56 Photo and area reconnaissance (VS-044, v0.62)**
  - Expanded Desert Fine generator 1.71.0 and rules 1.32.0 can assign one photo or three area observations. The briefing tracks valid framing, obstruction and captured progress through existing aim and interact controls.
  - All 48 reference sorties reached extraction. Fixed-tick tests verified blocked sight, partial progress across interruptions and loss before capture. Runtime replay reproduced both partial acquisitions through extraction and a photo-subject failure after weapon damage. Chromium saved during photo acquisition, restored the earned ticks and completed the capture through ordinary controls. [Evidence](../docs/performance-results/2026-12-27-v062-reconnaissance/README.md).

- [x] **6.57 Hold a target through waves (VS-045, v0.63)**
  - Expanded Desert Fine generator 1.72.0 and rules 1.33.0 can assign a 30-second defense of Allied Relay Cedar against three waves of two raiders. The briefing tracks relay health, time remaining and the next arrival.
  - Verified survival and lethal breach on the expiry tick, exact mid-wave replay through extraction, all six raiders and 28 added meshes, and the eight-tick frame catch-up cap. Native Firefox measured 17 ms frame p95 and 20 ms p99 at 1512×864. [Evidence](../docs/performance-results/2026-12-27-v063-defense/README.md).

**Checkpoint:** Verify one reference sortie per goal in the [objective catalog](../docs/gameplay/sortie-objectives.md), including exact progress and extraction after save/reload. Keep representative seeded combinations playable in Standard and Veteran.

- [x] **6.58 Helicopter missile loadouts**
  - Offer guided air-to-air, guided air-to-ground and unguided rockets on the current battlefield selections. Verify lock timing and loss, cockpit and audio feedback, CPU air combat and relay attack, and replay with a partial lock or active missile. [Controls and behavior](../docs/gameplay/combat.md#helicopter-missiles).
  - Rules 1.34.0 passed 12 reference runs across Relaxed, Standard and Veteran on Compact Desert and Expanded Desert Fine. Seed 42 restores a partial air-to-ground lock and its subsequent in-flight missile. In defense seed 41, the hostile helicopter reaches Allied Relay Cedar and hits with both ground-attack types. Save restoration reproduces both scenarios.
  - Chromium verified keyboard and gamepad mode selection, visible lock progress, loss, reacquisition and an ordinary launch against a named structure in seed 18. Simulation and audio tests cover hostile lock warnings and one-shot confirmation sounds.
  - Hosted Chromium exposed an extra Explosive legend key in Compact seed 67. The legend and map label now follow the sortie's explosive roster. Both tactical map viewports and historical explosive infrastructure after reload passed against the checked production build.

- [x] **6.59 Independent ammunition stocks**
  - Give each helicopter weapon its own stock with a larger cannon reserve. Verify launch accounting, replenishment, compact HUD and historical replay. [Ammunition budgets](../docs/gameplay/combat.md#helicopter-missiles).
  - Rules 1.35.0 passed 12 reference sorties across the three difficulty presets. Simulation tests cover stock isolation, empty launch attempts and cache limits. Seed 42 preserves exact guided-shot replay for rules 1.34.0 and 1.35.0. Chromium verifies separate launch deductions, compact stock rows and the historical shared-stock display.

- [x] **6.60 Blender-compatible model pilot**
  - Export the UAZ and Apache as reproducible GLBs. Load the UAZ in the sortie renderer and document the Blender workflow. [Asset sources and editing](../docs/assets.md#editing-models-in-blender).
  - Verified byte-identical exports, UAZ silhouette, material colors, weapon pivots, shadows and independent wreck presentation. Chromium in seed 43 loaded the GLB and rendered the scout. The production build reports a 221.52 kB gzip glTF 2.0 loader chunk.

- [x] **6.61 Editable helicopter models**
  - Load the Apache in sorties and training and the Mi-24 Hind in its seeded sorties. Verify the animated pivots, shadows, weapon effects and wreck lifecycle. Repaint and re-export the UAZ in Blender and verify the edited asset renders in-game.
  - Verified byte-identical exports, right-handed rotor and turret poses, opaque shadow casters, both Apache launch anchors and independent Hind wreck materials. Chromium completed the Apache launch and guided-missile checks, training flight, and the Hind engagement and crash. Blender 4.0.2 re-exported a repainted UAZ while preserving its pivots and anchors. Chromium verified the repainted variant without using the fallback.

- [x] **6.62 Load enemy helicopter models on demand**
  - Request the Hind template only if the generated sortie includes a Hind. Verify that a legacy sortie makes no request and deployment and restart share one load. Exercise a failed load and a tab switch while deployment is waiting for the model.
  - Chromium verified zero Hind requests in generator 1.6.0 with seed 42, then one request on deployment that was reused after restart. A hidden tab paused at the end of loading, and a corrupt file fell back to the procedural aircraft.

- [x] **6.63 Editable Havoc model**
  - Load the Mi-28 GLB in Havoc sorties. Compare animated bounds, rotor pivots, shadows and muzzle alignment against the original. Verify on-demand loading when switching variants, combat damage and an exact wreck reload.
  - The 143,088-byte export is reproducible and passed rig and wreck parity tests. Chromium switched from Hind to Havoc and back with one download per variant. Seed 43 completed the Havoc engagement, crash and exact reload.

- [x] **6.64 Editable Ka-50 model**
  - Load the Ka-50 GLB in its seeded sorties. Verify the two counter-rotating pivots, both rotor blur meshes, muzzle alignment and damage presentation. Confirm combat, an exact wreck reload and isolation of the Ka-50 request.
  - Two pinned exports reproduced all five tracked GLBs byte-for-byte, including the 89,436-byte Ka-50. Chromium verified that seed 8 requested only the Ka-50 and restored its destroyed aircraft at the exact saved position. Blender 4.0.2 repainted both the Havoc and Ka-50 while preserving their rig names, and the runtime rig tests passed against those edited files.

- [x] **6.65 GLB-only aircraft, ground actors and mission props (VS-046)**
  - Load the remaining ground equipment and infantry from editable GLBs. Include legacy turrets and scouts, defense models and supply and pickup models. Require valid GLBs in flight training, sortie deployment and save restoration.
  - Two pinned exports reproduced all 26 assets byte for byte. Rig and presentation checks cover weapon pivots, shadows, wrecks, dynamic supply and defense actors, and legacy replays. Chromium verified aircraft asset selection, UAZ rendering, Osa template reuse on restart, and recovery from corrupt or unavailable GLBs. [Model inventory and authoring workflow](../docs/assets.md#editing-models-in-blender).

- [x] **6.66 AH-64D Longbow miniature refinement**
  - Rebuild the centered airframe and paired stores using the supplied high-detail reference. Preserve rotor animation and both weapon origins.
  - Two exports matched byte for byte. The Apache tests cover mirrored bounds, centered radar, animated pivots and weapon origins. Desktop Chrome displayed the revised helicopter in flight training. See the [model comparisons and provenance](../docs/assets.md#apache-miniature).

- [x] **6.67 Arctic tundra biome (VS-002)**
  - Add a selectable compact biome with destructible snow, exposed rock, irregular snow-covered conifer groves, cold dust and a readable tactical map at both terrain densities.
  - Seed 8 generated 38 Fine and 37 Extra fine trees in at least four populated groves at each density. The tests verified crown variation, snow caps, root support, collapse and crater geometry. Reference pilots completed seeds 8 and 42 at both densities. Chromium deployed both profiles and restored an edited Extra fine sortie after reload. Desktop Chrome displayed seed 8 with snow-covered conifers and a readable tactical map.

- [x] **6.68 Background voxel streaming for Large Desert (VS-031)**
  - Build terrain in a worker, keep at most 192 decoded chunks, prepare terrain ahead of flight and retain exact damage, collision and replay across eviction.
  - The seed 8 traversal retained 7.38 MiB of material buffers, down from 32 MiB. Historical Large fixtures passed. Production Chromium verified both workers, a live rocket crater and saved restoration. [Checks and measurements](../docs/performance-results/2026-12-30-large-streaming/README.md).

- [x] **6.69 Mi-24 Hind miniature refinement**
  - Rebuild the Hind from the supplied model’s proportions with a straight tail boom and mirrored engines, wings, stores and landing gear. Keep both rotor pivots animated and preserve the gun muzzle position.
  - Repeat exports matched byte for byte. The GLB tests check symmetry, rotor attachment, gun clearance and muzzle position. Production Chromium verified pointer and gamepad targeting through the crash. See the [model comparisons and provenance](../docs/assets.md#hind-miniature).

- [x] **6.70 Mi-28 Havoc miniature refinement**
  - Rebuild the stepped cockpits, paired nacelles, stores and landing gear around a centered airframe using the supplied high-detail reference. Preserve the gun muzzle position and independent rotor pivots.
  - Two exports matched byte for byte. The GLB tests check symmetry, rotor attachments and muzzle position. Desktop Chrome displayed the comparison and production Chromium verified pointer targeting, gamepad lock and the crash on seed 43. See the [model comparisons and provenance](../docs/assets.md#havoc-miniature).

- [x] **6.71 Large Desert scale benchmark (VS-031)**
  - Compare 512- and 1,024-unit Desert Fine terrain in the traversal range with the same seed, view and blast parameters. Measure deployment, decoded residency, encoded backing, CPU and real-GPU traversals.
  - Three CPU samples per size and two native Chrome workloads completed. The 1,024-unit worker deployment took 12.21 s and ended with 11.07 MiB of voxel buffers. The CPU profile attributes two-thirds of sampled generation to convoy planning and hydrology. [Scale results](../docs/performance-results/2026-12-30-terrain-scale/README.md).

- [x] **6.72 Index water lookups during generation (VS-031)**
  - Reuse convoy water-row indexes, bridge river spans and river road proximity. Preserve published terrain, convoy routes, and generated metadata.
  - Complete seed 8 material-page and metadata signatures matched at both fixture sizes. Native Chrome deployment improved from 3.95 to 2.09 s at 512 units and from 12.21 to 5.15 s at 1,024 units. [Before and after](../docs/performance-results/2026-12-30-terrain-scale/README.md#indexed-water-planning).

- [x] **6.73 Ka-50 Black Shark miniature refinement**
  - Rebuild the single-seat cockpit, centered boom and paired engines, wings, stores and main gear from the supplied model’s proportions. Keep the two rotors independently animated and preserve the side cannon’s muzzle position.
  - Two exports matched byte for byte. GLB tests check symmetry, rotor spacing, tail clearance and the cannon position. Desktop Chrome displayed the comparison and production Chromium verified pointer targeting, gamepad lock and the crash on seed 8. See the [model comparisons and provenance](../docs/assets.md#black-shark-miniature).

- [x] **6.74 Materialize natural Large Fine terrain on demand (VS-031)**
  - Store natural tiles as compact heightfields. Support cold point and surface reads, regular worker prefetch, and promotion to edited material pages after destruction.
  - Complete decoded terrain, metadata and revisions match the baseline at 512 and 1,024 units for seeds 8 and 42. The 1,024-unit native traversal ended with 10.47 MiB of retained voxel buffers, down from 11.07 MiB. See the [deployment and traversal results](../docs/performance-results/2026-12-30-demand-terrain/README.md).

- [x] **6.75 Armed UAZ-469 miniature refinement**
  - Rebuild the open scout with four grounded wheels, matching fenders and a spare against the tailgate. Keep the driver at the wheel and turn the gunner with the pintle while preserving both weapon anchors.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check wheel symmetry, spare orientation, crew movement, muzzle alignment and independent wrecks. Desktop Chrome displayed the comparison and Chromium rendered the production GLB on seed 43. See the [model comparisons and provenance](../docs/assets.md#uaz-469-miniature).

- [x] **6.76 BTR-80 miniature refinement**
  - Rebuild the scout with sloped armor and eight grounded wheels. Mirror the wheel arches and leave space for the troop doors between the inner axles. Preserve the turret pivot, muzzle and windup positions.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check wheel symmetry, ground contact, axle spacing and muzzle alignment as the turret turns. Desktop Chrome displayed the comparison. Chromium verified patrol movement, combat and wreck restoration in the production build on seed 42. See the [model comparisons and provenance](../docs/assets.md#btr-80-miniature).

- [x] **6.77 BMP-2 miniature refinement**
  - Rebuild the tracked hull with six low road wheels per side, raised sprockets and idlers, a ribbed bow and twin rear doors. Turn the roof launcher with the turret and preserve the autocannon muzzle.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check ground contact, mirrored running gear, wheel spacing and turret rotation. Desktop Chrome displayed the comparison. Chromium verified gamepad damage and pointer targeting through destruction on seed 0 in the production build. See the [model comparisons and provenance](../docs/assets.md#bmp-2-miniature).

- [x] **6.78 T-72 miniature refinement**
  - Rebuild the hull with six spoked road wheels per side and a rounded turret. Keep the barrel straight and turn the sights, stowage and machine gun with the turret on the original pivot.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check mirrored tracks, six evenly spaced wheel pairs and muzzle alignment through turret rotation. Desktop Chrome displayed the comparison. Chromium identified the T-72 patrol on desert seed 43, completed the mission and restored the debrief. See the [model comparisons and provenance](../docs/assets.md#t-72-miniature).

- [x] **6.79 T-80 miniature refinement**
  - Align the tracks and six road wheels per side. Add a tiled bow, slatted turbine deck and paired fans of wedge armor that turn with the gun on the original pivot.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check ground contact, mirrored wheel pairs, cheek armor rotation and muzzle alignment. Desktop Chrome displayed the comparison. Chromium verified targeting, destruction and wreck restoration on seed 1 with generator 1.11.0 and rules 1.6.0 in the production build. See the [model comparisons and provenance](../docs/assets.md#t-80-miniature).

- [x] **6.80 ZSU-23-4 Shilka miniature refinement**
  - Align the tracks and six road wheels per side. Turn the concave radar dish and four parallel autocannons with the turret, retaining the original pivot and muzzle positions.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check the tracks, wheel pairs, radar and all four barrels through turret rotation. Desktop Chrome displayed the comparison. Chromium verified targeting, destruction and wreck restoration on seed 1 with generator 1.11.0 and rules 1.6.0 in the production build. See the [model comparisons and provenance](../docs/assets.md#zsu-23-4-shilka-miniature).

- [x] **6.81 Model Viewer**
  - Open the viewer from the main navigation and inspect the shipped aircraft and ground models with orbit, zoom and front, side and top framing. Compare original paint and the Desert, Forest and Arctic palettes.
  - Chromium loaded all 19 models and verified navigation during sortie startup, pointer and keyboard camera controls, paint restoration, mobile pinch and a failed model retry. Desktop Chrome displayed the Arctic Shilka. The static package checks include the viewer entry.

- [x] **6.82 Biome paint in sorties**
  - Apply the Model Viewer palette for the loaded mission’s biome on deployment, restart and restore. Keep authored skin colors and markings intact.
  - GLB and sortie presentation tests cover all three palettes, paint restoration in the viewer, and repainting cached models across biome changes without fetching them again.
  - Desktop Chrome displayed the Longbow in the Desert, Forest and Arctic Tundra sorties with the matching paint in flight.

- [x] **6.83 2K22 Tunguska-M miniature refinement**
  - Rebuild the tracked hull and swiveling turret from the concept and supplied GLB reference. Align both four-tube launchers and retain the original autocannon firing positions.
  - Two exports reproduced all 26 assets byte for byte. Tests cover tube geometry, mirrored running gear, radar and launcher rotation and all four barrels. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium verified movement, targeting, destruction and wreck restoration on seed 3 with generator 1.10.0 and rules 1.6.0 in the production build. See the [model comparisons and provenance](../docs/assets.md#2k22-tunguska-m-miniature).

- [x] **6.84 Igla infantryman refinement**
  - Rebuild the figure from the concept and supplied GLB reference. Ground both boots and straighten the launcher while keeping the original muzzle and whole-body aiming.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check the stance, launcher alignment, rotation and skin color across biomes. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium verified targeting and disabling the infantryman in the production build on seed 0 with generator 1.11.0 and rules 1.6.0. See the [model comparisons and provenance](../docs/assets.md#igla-infantryman).

- [x] **6.85 Strela infantryman refinement**
  - Rebuild the figure from the concept and supplied GLB reference. Fit both hands to the shorter launcher, align its flared rear bell and preserve the original muzzle and whole-body aiming.
  - Two exports reproduced all 26 assets byte for byte. GLB tests check both soles, the bell taper, muzzle alignment through rotation and biome paint. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium verified targeting and disabling the Strela infantryman in the production build on seed 1 with generator 1.11.0 and rules 1.6.0. See the [model comparisons and provenance](../docs/assets.md#strela-infantryman).

- [x] **6.86 9K33 Osa refinement**
  - Rebuild the amphibious hull and six wheels from the supplied model and concept. Center the two radars and mirror both three-canister banks while retaining the original swivel and firing point.
  - Two exports reproduced all 26 assets byte for byte. Tests cover upper assembly symmetry, clearance through a full turn, grounded tires and muzzle alignment. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium verified GLB reuse on restart, targeting, destruction and restored objective progress on seed 67 with generator 1.12.0. See the [model comparisons and provenance](../docs/assets.md#9k33-osa-miniature).

- [x] **6.87 9K37 Buk refinement**
  - Level the tracked chassis, center the radar cover and align the four missiles using the supplied model and concept. Preserve the swivel pivot and raise the visual launch point to the second missile tip.
  - Two exports reproduced all 26 assets byte for byte. Tests cover mirrored geometry, clearance through a full turn and launch effects after rotation. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium verified asset loading, targeting, destruction and persistence after reload on seed 16 with generator 1.12.0. See the [model comparisons and provenance](../docs/assets.md#9k37-buk-miniature).

- [x] **6.88 S-300PS refinement**
  - Keep the offset cab and vented engine cover. Level the eight wheels and center four parallel canisters in a square over the rear axles using the supplied model and concept.
  - Two exports reproduced all 26 assets byte for byte. Tests cover mirrored tires, upper assembly symmetry, swivel clearance and four lid-centered launch points through rotation. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium completed and restored the S-300PS and Grad sortie on seed 10 with generator 1.13.0. See the [model comparisons and provenance](../docs/assets.md#s-300ps-miniature).

- [x] **6.89 Scud-B refinement**
  - Rebuild the split cab and eight-wheel truck using the supplied model and concept. Center the raised rocket and its cradle over the deck while retaining the passive objective and wreck behavior.
  - Two exports reproduced all 26 assets byte for byte. Tests cover mirrored geometry, grounded tires, separate cab halves and alignment of the anchor with the nose tip. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium disabled the Scud-B and Osa and restored objective progress after reload on seed 67 with generator 1.12.0. See the [model comparisons and provenance](../docs/assets.md#scud-b-miniature).

- [x] **6.90 BM-21 Grad refinement**
  - Rebuild the six-wheel truck from the supplied model and concept. Center the forty-tube rack above the rear axles and keep all four rows visible above the cab.
  - Two exports reproduced all 26 assets byte for byte. Tests cover axle spacing, mirrored wheels, the upright spare, rack symmetry and all forty openings. Desktop Chrome displayed Original and Arctic paint in Model Viewer. Chromium completed and restored the S-300PS and Grad sortie on seed 10 with generator 1.13.0. Both targets remained disabled after reload. See the [model comparisons and provenance](../docs/assets.md#bm-21-grad-miniature).

- [x] **6.91 Shared scale and detail pass**
  - Refine the original 18 miniatures together, preserve simulation rules and ground placement, and compare the shipped GLBs at a shared scale and at standard flight framing.
  - Two exports reproduced all 26 assets byte for byte. All 18 packaged GLBs matched their sources. The combined checks and 11 Chromium cases passed, covering Model Viewer, ground combat, aircraft takeoff, wrecks and restored missions. The [roster comparison](../docs/assets.md#shared-miniature-scale) records the changes and measured geometry.

- [x] **6.92 Hind and Havoc hit volumes**
  - Fit the spherical weapon targets to the rigid GLBs in [rules 1.36.0](../docs/gameplay/combat.md#enemy-helicopter-hits). Preserve prior replays, the Ka-50 and all flight clearances.
  - The 2.43-unit Hind and 2.42-unit Havoc spheres contain the banked airframes. Version checks, the combined checks and four Chromium cases passed, including pointer hits, gamepad lock, destruction and restoration for both helicopters.

- [x] **6.93 Remaining miniature hit volumes**
  - Fit the Apache, Ka-50 and 14 ground models to the shipped GLBs in [rules 1.37.0](../docs/gameplay/combat.md#apache-and-ground-model-hits). Keep flight and ground placement separate from weapon hits and preserve older saves.
  - The GLB checks cover turret rotation, road slopes and aircraft banking. The version preflight and combined checks passed. Chromium completed and restored desert seed 42 with five disabled threats and verified deployment, save protection and link handling.

- [x] **6.94 Compound vehicle hit volumes**
  - Fit the 12 original vehicles with [posed hit boxes](../docs/gameplay/combat.md#vehicle-hit-boxes) under rules 1.38.0. Preserve earlier replays and compare all 18 models at a common scale.
  - All 160,788 rendered vehicle triangles fit their respective hull or swivel boxes in the neutral pose. The coverage check recursively subdivided triangles spanning multiple boxes until each piece lay in a single box.
  - Version preflight and combined checks passed. GLB tests cover turns and both road pitch limits. Chromium completed and restored desert seeds 42 and 43 with all five threats disabled in each.

- [x] **6.95 Compound helicopter hit volumes**
  - Fit the four helicopters with [63 posed hit boxes](../docs/gameplay/combat.md#helicopter-hit-boxes) under rules 1.39.0. Preserve earlier replays and compare all 18 models against the previous helicopter spheres.
  - Recursive subdivision confirmed coverage of all 26,256 rigid airframe and gun triangles in the neutral pose. The GLB regressions check bank, pitch, yaw, gun swivel and clear shots beside each tail. Rotating blades and blur discs are excluded.
  - All 384 sortie version checks and the combined checks passed. Chromium verified pointer and gamepad targeting against the Ka-50 and completed and restored desert seeds 42 and 43 with all five threats disabled in each.

- [x] **6.96 Compound infantry hit volumes**
  - Fit the Igla and Strela soldiers and their launchers with [15 boxes each](../docs/gameplay/combat.md#infantry-hit-boxes) in rules 1.40.0. Keep historical saves and show the [complete roster](../docs/gameplay/miniature-results/roster/infantry-hit-volumes.png).
  - Recursive subdivision confirmed coverage of all 10,660 GLB triangles. Tests cover yaw, clear shots between the boots and under the launcher, distinct launcher ends, firing after skipped frames and restored aim.
  - All 386 version checks and the combined checks passed. Chromium confirmed a clear cannon cue and disabled the Igla on desert seed 0 and the Strela on seed 1 using pointer aim from hover.

- [x] **6.97 Model Viewer hit volumes**
  - Add an optional [Hit volumes overlay](../README.md#model-viewer) using the same neutral geometry as current sorties. Keep the camera steady when toggling and remember the setting across model changes. Explain the mortar team's mission-specific sphere separately.
  - The combined checks passed. The geometry test counted 148 boxes, checked the raised Scud-B missile and verified that switching models releases the line meshes and materials. Chromium confirmed all 18 overlays fit the default, front, side and top views at 100% zoom.

- [x] **6.98 Mortar team hit volumes**
  - Fit [16 boxes](../docs/gameplay/combat.md#mortar-team-hit-boxes) to both crew members and the mortar in rules 1.41.0. Enable the Model Viewer overlay for the full roster of 19 models and retain earlier replay geometry.
  - All 920 GLB triangles were covered. Tests verified both placement heights, clear shots through gaps, rotation and save restoration. All 399 version checks passed. Chromium verified all four camera presets across the roster and targeted and disabled the mortar team on compact desert seed 42. The original tube alignment is tracked in [VS-047](../BACKLOG.md).

- [x] **6.99 Mortar tube alignment and muzzle marker**
  - Seat the tube in the baseplate, align the bipod and tube with the exported muzzle, and update the [Model Viewer overlay](../docs/gameplay/miniature-results/roster/mortar-alignment-side.png). Preserve the earlier hit geometry in saved sorties.
  - Two exports matched across all 26 assets. The new boxes covered all 920 triangles. Tests confirmed both tube ends through four headings at both placement heights and restored rules 1.40, 1.41 and 1.42. All 401 version checks passed. Chromium verified all four presets and pointer targeting on seed 42. Desktop Chrome showed the marker at the tube tip.

- [x] **6.100 Roster muzzle and launch markers**
  - Check all 28 firing points on the other 18 models, align the Apache, T-72, T-80 and Grad markers and expose all 29 [rig points](../docs/assets.md#muzzle-and-launch-markers) independently of hit volumes in Model Viewer.
  - Two exports matched across all 26 assets. The combined checks passed with 2,055 tests. GLB tests check the attachment points and marker disposal. Chromium verified all four presets across the roster, independent controls, mobile layout and retry. Desktop Chrome showed both Apache points at 126% zoom. Both legacy scout variants use the loaded muzzle for the beam and firing effects.
- [x] **6.101 Fire from the modeled weapon mounts**
  - Rules 1.43.0 use the firing tick’s pose and [ordered rig markers](../docs/assets.md#muzzle-and-launch-markers) for cannon traces, launched rounds, warnings and effects. Each shooter advances only after firing. Historical rules retain their original trajectories.
  - The sortie version preflight passed 403 tests. Combined checks passed 2,070 tests and the production build. Two exports matched across all 26 assets. Controlled firing through one cycle and back to the first point matched all 66 hostile and 28 Apache shots to the loaded GLBs within 0.000004 game units. This covered all 16 active enemy models and the Apache. Scud-B and Grad stayed passive.
  - Regression tests check the Apache mid-cycle save, separate pod and rail sequences, delayed bursts, relay strikes, gamepad clearance, and the Osa warning and first missile frame. Desktop Chrome showed all 25 Apache markers in Front view at 116% zoom. Chromium passed eight production checks, including all four views across the [19-model roster](../docs/gameplay/miniature-results/roster/muzzles.png), guided lock reacquisition, a completed and restored sortie, and a loss to enemy fire.
- [x] **6.102 Preview weapon fire in Model Viewer**
  - Use **Fire once** or **Auto fire** to step through 31 weapon groups across all 19 models. The [white ring](../docs/gameplay/miniature-results/roster/firing-preview.png) and position counter identify the last barrel, tube or rail. Each weapon keeps its own sequence. **Reset view** clears all sequences and stops firing.
  - The [184 firing points](../docs/gameplay/miniature-results/roster/muzzles.png) include 50 viewer-only points on the BMP-2, T-72, T-80, Tunguska-M and Grad. Tests compare them with the loaded mesh rims and check shot origins, sequence order, wraparound and disposal across the roster. Scud-B and Grad remain passive in sorties.
  - Desktop Chrome showed Apache rockets and alternating Shilka barrels. Seven production Chromium checks passed, including narrow-screen controls, the full marker roster and two consecutive rocket launches from opposite Apache pods.
  - The combined run passed 2,112 of 2,114 tests. Two replay tests timed out. Both suites passed all 27 tests with one worker and unchanged time limits, and the workspace production build passed.
- [x] **6.103 Restore browser test discovery for the release**
  - The collision replay imported a terrain worker module through CommonJS, stopping Chromium discovery with zero tests. The browser test package now uses ES modules. The rebuilt browser image listed 126 Chromium tests across 57 files with generated traversal excluded, plus all four Firefox smoke tests.
  - The restored checks exposed a stale HUD selector. The sortie test now measures the wrapper around both navigation groups. The sortie and training scenarios passed against the packaged game at 1440×900, 1024×600 and 760×600.

**Checkpoint:** One coherent desert biome, representative missions, and the final VFX/audio pipeline feel polished and satisfy real-GPU checks. Art preparation can overlap mission and generation work.

## Milestone 7 — First release

- [ ] **7.1 Release validation and packaging**
  - Finish input/settings, save migration fixtures, difficulty tuning, performance test reports, original asset licensing and versioned static release packaging.
  - Acceptance: clean production build launches; critical E2E flows, seed checks and compatibility fixtures pass; documented performance targets and playtest gates are met.
  - [v1.0 validation](../docs/performance-results/2026-12-27-v1-release-validation/README.md) records current native performance, production, replay and seed evidence for the v0.63.0 baseline. The [MIT license](../LICENSE) covers the original game code and assets. The [v1.0.0 release](https://github.com/liveweird/voxel-strike/releases/tag/v1.0.0) carries the stable package. Human desktop calibration remains open under VS-008.
  - Progress: published v0.13, v0.14 and v0.15 passed their production audits, 24/24, 28/28 and 30/30 local Chromium scenarios against pinned unprivileged NGINX, and all three hosted Quality jobs. Independent builds were byte-identical; extracted Compose runners served all three entry points with CSP. Annotated GitHub tags, release archives and SHA-256 checksums were verified. The v0.15 production build also passed four headed Firefox compatibility scenarios using the pinned virtual display, and repeated-session diagnostics verified exact gameplay resource resets. Published v0.16 passed 539 package/tooling tests, 30 local Chromium and four local Firefox production scenarios, all four hosted Quality jobs, independent byte-identical static packages and the extracted runner smoke. The timing assertion was corrected after an initial local failure at browser timer precision. The v0.20–v0.24 previews extend the production validation to directional shadows, combat effects, original military miniatures, air combat, ground encounters and strategic objectives. See the [release history](../CHANGELOG.md), the corresponding gameplay evidence, and the [production packaging workflow](../docs/production-release.md). The v0.42–v0.44 hosted Chromium shard encountered full generated-traversal timeouts; v0.47 isolates the complete 256- and 512-unit traversals in dedicated jobs with all assertions retained. Both dedicated local cases and both hosted jobs passed. [Hosted Quality](https://github.com/liveweird/voxel-strike/actions/runs/50973172341).
  - Dependencies: 6.2. Scope: medium. Paths: `apps/game/`, `tests/`, `docs/`, release configuration.
- [x] **7.2 Developer and player handover**
  - Refine the controls/help, architecture documentation, container commands, content authoring guide and troubleshooting notes.
  - Acceptance: a fresh checkout can build and run with the documented commands; how to play, replay a seed, and diagnose failures is clear.
  - Evidence: clean tagged container builds and extracted-release smoke tests pass. [Current architecture](../docs/architecture.md) maps the entry points, authoritative tick and replay boundaries; [troubleshooting](../docs/troubleshooting.md) covers container startup, local save recovery, input, audio, diagnostics and release extraction. The README links both guides and the verifiable container commands.
  - Dependencies: 7.1. Scope: small. Paths: `README.md`, `AGENTS.md`, `docs/`, `apps/game/`.

**Release checkpoint:** Personal first release is playable through its standard entry point and tested from generation to extraction. Future biome and cooperative features can be planned from the tested baseline.
