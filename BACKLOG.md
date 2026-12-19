# Voxel Strike backlog

This is the persistent register of deferred decisions, ideas and work. The [milestone checklist](tasks/todo.md) tracks active delivery work. When an item is parked, record its reason and what would justify revisiting it. Move an item into the milestone checklist when its work is scheduled, and update its status here.

| ID | Status | Item | Reason parked / revisit condition |
| --- | --- | --- | --- |
| VS-001 | Parked | Cooperative multiplayer | Establish the single-player simulation and public command/state contracts first. Revisit after a complete sortie is playable and decide the multiplayer scope. |
| VS-002 | Parked | Additional biomes | Polish the first desert biome and its procedural sortie generation. Revisit after the first playable release. |
| VS-003 | Parked | Rust/WebAssembly voxel processing | Native TypeScript profiling identified and resolved surface-query and chunk-snapshot bottlenecks. The recorded combat batch runs about 7.3× faster; revisit when current representative workloads identify another voxel CPU bottleneck. |
| VS-004 | Parked | WebGPU rendering path | The prototype uses WebGL2. Revisit if the representative benchmark or visual features justify a comparison. |
| VS-005 | Parked | Native desktop build with Godot and Jolt | Browser-first development is convenient for the personal game. Revisit if the browser misses calibrated performance goals or native distribution becomes desired. |
| VS-006 | Completed | Production bundle-size optimization | Targeted Babylon imports reduce the largest chunk from 5,726 kB to 1,265 kB and total JavaScript output from 8,191 kB to 2,582 kB. Explicit engine registrations and a lint restriction preserve needed runtime features. |
| VS-007 | Waiting for GPU access | Representative 192² real-hardware benchmark and 16³/32³ chunk-size sweep | The benchmark now supports controlled selection of both chunk edges and has passed the representative-profile sweep in container Chromium. Re-run both profiles and compare chunk sizes on the target GPU before final world-scale budgeting. |
| VS-008 | Waiting for desktop playtest | Flight feel, audible audio and physical gamepad validation | Keyboard and pointer flight, pickup and audio activation/preferences passed container browser checks. Standard gamepad Start and render-scale preferences have synthetic browser coverage. Calibrate movement, camera framing, HUD at alternate viewport sizes, audible balance and actual controller handling with the desktop browser available. |
| VS-009 | Parked | Worker-based replay or authoritative save checkpoints | Bounded asynchronous replay preserves the authoritative simulation. Nine v0.10 container browser imports measured five-minute records at 1.70–1.74 s, including a 2.93 MB high-entropy record, with visible progress. Revisit after target-hardware or longer combat-heavy measurements show a latency or responsiveness need. |
| VS-010 | Completed | Mobile ground patrol archetype | Generator/rules 1.2 implement bounded deterministic road-loop traversal, crater obstruction and support loss. Moving and destroyed scout replay fixtures, all nine balance branches and an ordinary-control targeting/destruction/reload browser scenario pass. |
| VS-011 | Completed | Reduce static collider reconstruction cost | 32 paired container A/B runs plus eight isolated repeats support merged colliders: 300-body/16³ four-stage collision work fell from 17.50 to 4.60 ms (3.8×), with identical removals and visible triangles. Full/merged actual Havok tests preserve surface contact. Gameplay uses merged; benchmark retains both modes. |

## Next active work

- Finish stack validation using production-scale scenes, separate physics and collision profiling, memory and repeated benchmark runs.
- Refine game feel, audio, difficulty and production packaging. The [milestone checklist](tasks/todo.md) records verified gameplay and persistence work alongside outstanding acceptance checks.
