# Voxel Strike

An isometric tactical helicopter game in a fully destructible voxel world. Fly seeded desert sorties, disable marked defenses and launchers, rescue or retrieve a field objective, and extract while managing fuel, armor and ammunition. Explosions edit real voxels and unsupported structures can collapse.

![Seed 42 in Voxel Strike, with the Longbow player miniature, hostile Hind and air-target lock cue](docs/gameplay/miniature-results/v022/fine-gamepad-air-lock.png)

[v0.22.0 preview](https://github.com/liveweird/voxel-strike/releases/tag/v0.22.0), captured during its ordinary-control production Chromium air-combat scenario.

Download the static archive and its SHA-256 checksum, extract it, and follow `RUN.md` to play with Docker Compose. [Latest stable release](https://github.com/liveweird/voxel-strike/releases/latest)

## Development

Requirements are an existing Docker-compatible container runtime with Docker Compose and a desktop browser. The Node.js toolchain, dependencies, tests and builds run in containers.

```bash
docker compose up --build -d
```

Open [http://localhost:5173](http://localhost:5173) in your browser. The server binds to the local machine. The browser uses its graphics hardware for interactive rendering.

Run the checked production build locally with `docker compose --profile production up --build --wait production` and open [http://localhost:4173](http://localhost:4173). The production image serves the static game through pinned unprivileged NGINX.

## Play a sortie

Choose **Biome**, **Battlefield size** and **Terrain detail** before deploying a new sortie. Compact Desert remains the initial selection. Choose Expanded for a 256×32×256 battlefield with connected roads, destructible perimeter fences and gates, rivers, lakes, destructible bridges, a marked airfield, a military base and destructible fuel/ammunition stores. Compact worlds are 128×32×128; Fine uses 0.5-unit cells and Extra fine uses 0.25-unit cells at either size. Desert and Forest each support both sizes and densities. Choose Deploy to start an expanded sortie with military installations. The tactical map identifies AIRFIELD and BASE, each containing three required defenders, and marks explosive infrastructure. Clear the airfield to unlock its crew rescue and the ground base to unlock intelligence retrieval. Secure both before extracting. Hover steadily over the recovery marker, then hold Space + E to interact; Expanded Desert and Forest at both terrain densities, and Large Desert Fine, use wider graded recovery areas where placement permits. Damage to fuel tanks and ammunition stores can ignite delayed secondary explosions and nearby chains. Restart, links and saved records retain the original generator identity. Fine is recommended for expanded playtesting. Try seed 42 in [Compact Desert](http://localhost:5173/?seed=42&generator=1.20.0), [Expanded Desert Fine](http://localhost:5173/?seed=42&generator=1.40.0) or [Expanded Forest Fine](http://localhost:5173/?seed=42&generator=1.42.0). See the [forest biome guide](docs/gameplay/forest-biome.md), [battlefield scaling measurements](docs/performance-results/2026-12-20-v036-expanded/README.md), [water and crossing measurements](docs/performance-results/2026-12-21-v037-water/README.md), [military installation measurements](docs/performance-results/2026-12-22-v038-installations/README.md), [explosive infrastructure measurements](docs/performance-results/2026-12-22-v039-explosives/README.md) and [installation operation measurements](docs/performance-results/2026-12-22-v040-operations/README.md).

Choose **Arctic Tundra** for a compact sortie over open snowfields, dark rock ridges, and irregular groves of snow-covered conifers. Both terrain detail settings are available. Snow is part of the voxel terrain, so impacts leave craters that appear on the tactical map. Try [seed 8 in Arctic Tundra](http://localhost:5173/?seed=8&generator=1.73.0&rules=1.35.0).

New **Expanded · Desert · Fine** sorties combine installation operations, a seed-selected field assignment, and a named recovery. Try [seed 41 to defend Allied Relay Cedar](http://localhost:5173/?seed=41&rules=1.33.0), [seed 0 for photo reconnaissance](http://localhost:5173/?seed=0&rules=1.32.0), or [seed 32 for area reconnaissance](http://localhost:5173/?seed=32&rules=1.32.0). For named recoveries, try [seed 42 for POW rescue](http://localhost:5173/?seed=42&rules=1.31.0), [seed 16 for a downed pilot](http://localhost:5173/?seed=16&rules=1.31.0), or [seed 17 for a crash-site black box](http://localhost:5173/?seed=17&rules=1.31.0). The [sortie objective catalog](docs/gameplay/sortie-objectives.md) covers the assignments and their controls.

Choose **Large (512)** with Desert and Fine terrain to try the experimental 512×32×512 battlefield. It includes the expanded installation objectives, optional roadside garrisons with destructible guard huts and barriers, recoverable convoy cargo, and an airfield helicopter scramble when suitable placements are available. Where a third missile battery fits, neutralize its S-300PS and Scud-B targets before extraction and locate MISSILE SITE on the tactical map. Larger sorties use extended resource budgets and the existing bounded terrain residency. New Large sorties also have wider grade-supported recovery areas when suitable terrain is available, making settled low-hover pickups more forgiving. See the [Large operations evidence](docs/performance-results/2026-12-22-v046-large-operations/README.md) and [checkpoint infrastructure evidence](docs/performance-results/2026-12-22-v047-checkpoint-infrastructure/README.md).

- **WASD** — camera-relative flight and automatic terrain clearance. New sorties use inertial steering, with longer coasting and drift when changing direction.
- **Pointer** — independent aiming against terrain, ground threats and airborne enemies. A dashed circle marks an empty ray, an amber square marks terrain, and a coral diamond marks a selected live threat. The cannon cue reports the current line of fire and range. **Left click** fires the cannon and **right click** launches the selected missile. Press **V** to cycle between rockets, guided air-to-air and guided air-to-ground in a new sortie. Hold your aim over a valid target for about one second to lock a guided missile. Corner panels fade under the aiming cursor, and passive information lets aim and fire reach the battlefield. Buttons, fields and their labels stay clickable.
- **Space** — brake into low hover. Hold **E** while hovering steadily to collect supplies, rescue or retrieve a field objective, and extract.
- **P / Esc** — pause or resume. **M** or **Map** — pause with an enlarged tactical map and check the current waypoint and distance. Close it to resume flight. **R** — restart.
- **Sound** toggles the original synthesized audio. Adjust game volume or mute it before flight in the pause menu. Open **Audio mix** to balance rotor noise, combat effects, and alerts and mission cues independently (100% retains the original mix). Start sound with the visible control or a keyboard/pointer flight input. Browser suspension or rejected activation exposes an activation or retry control. Preferences are stored locally. Leaving the tab pauses an active sortie.
- A standard-layout gamepad uses the left stick for movement, right stick for aim, right trigger or south face button for cannon, left trigger or east face button for the selected missile, and left bumper for low hover. **D-pad Up** cycles missiles in a new sortie. Hold the west face button while hovering for interactions. **Start** pauses or resumes. Disconnecting the controller used in flight pauses the game. Use keyboard or pointer for the surrounding menus, restart and deployment.
- In the pause menu, choose Close, Standard or Wide camera framing and 100%, 75% or 50% render resolution. Ambient occlusion can be toggled in the same pause menu. These preferences apply to the training and sortie entries.
- Open **Controls** in either pause menu for a quick keyboard, pointer and gamepad reference. The movement and aim deadzone sliders show live stick magnitude and store independent settings locally. If resources become low and a compatible cache remains, follow the supply arrow and distance or the highlighted cache on the tactical map. The advisory reports when eligible supplies are exhausted.

Choose Relaxed, Standard or Veteran and deploy a seed to replay a generated layout, or choose the random seed button for a fresh operation. Relaxed offers generous fuel and ammunition; Standard and Veteran have tighter resources and faster enemy response. New sorties use four desert layouts, including the ridge outpost (try seed 43). The shared URL carries the layout generator, rules and difficulty. Restart keeps the current sortie's versions and preset. Follow the mission waypoint, highlighted by an amber outer ring on the tactical map. The seed selects a varied ground encounter or a strategic operation with a required air-defense system and launcher target. [Strategic encounters](docs/gameplay/strategic-combat.md). An optional road patrol is marked with a coral diamond, and the optional hostile helicopter uses the air marker. [Ground-combat guide](docs/gameplay/ground-combat.md). [Air-combat guide](docs/gameplay/air-combat.md). Complete the objectives before returning to extraction. Use the [flight training range](http://localhost:5173/flight.html) to practice movement and low hover, and the [performance range](http://localhost:5173/benchmark.html) for interactive destruction and benchmark profiles.

New Desert and Forest deployments select rules 1.11, with the calibrated resource economy and enemy fire cadence. Armor-specific weapon effectiveness, differentiated hostile weapons and stabilized corner-contact response are available. The mission panel displays Inertia + impacts for the current sortie. Automatic terrain clearance guides altitude while occupied voxel geometry, including trees, determines physical contacts. A hard impact deflects the helicopter and damages armor. Previous rules remain available in saved or shared identities, including [the v0.32 balance](http://localhost:5173/?seed=42&generator=1.20.0&rules=1.10.0) and [generator 1.6 with classic steering](http://localhost:5173/?seed=42&generator=1.6.0&rules=1.2.0). Choose Deploy to begin with the current difficulty settings. See the [fixed-tick flight calibration](docs/gameplay/flight-feel.md), [collision investigation](docs/gameplay/flight-collisions.md) and [desktop calibration scenarios](docs/gameplay/difficulty.md#desktop-calibration-session).

## Model Viewer

Open **Model Viewer** from the main navigation to inspect the aircraft and ground equipment used in sorties. Drag to orbit and scroll or pinch to zoom. With the viewport focused, use the arrow keys to orbit and **+** or **−** to zoom. Choose a front, side or top view for a closer look. Switch between the original paint and Desert, Forest or Arctic palettes under the same lighting. Each sortie applies its biome’s palette automatically, including when you restart or load a save.

Turn on **Hit volumes** beside the model name to see where direct shots register. Bright lines mark visible edges and faint lines continue behind the model. Turn on **Muzzles** to see [amber crosses at the model’s gun and launch points](docs/assets.md#muzzle-and-launch-markers). Both controls work independently and keep their settings across all 19 models. Try **Front** on the Shilka to see all four barrels or **Top** on the S-300PS to inspect the canister lids.

Choose a weapon below the model and press **Fire once** to step through its barrels, tubes or rails. **Auto fire** repeats the sequence at a slower pace for inspection. Press **Stop** and orbit around the white ring to see the last firing point. Each weapon remembers its place until you change models or press **Reset view**. The [firing preview](docs/gameplay/miniature-results/roster/firing-preview.png) includes weapons that stay inactive in sorties.

## Gameplay diagnostics

Open [a sortie with performance diagnostics](http://localhost:5173/?perf=1) to collect a bounded rolling frame sample and deployment totals. The panel separates game/render CPU, authoritative tick work, Havok physics, terrain rebuilds and debris setup. A separate bounded blast sample records authoritative edits through CPU-side render completion. Export a JSON report during flight, from the pause menu or at debrief. The option remains off during ordinary play. Terrain colliders follow physical debris by default; append `&colliders=eager` to a diagnostic URL to compare the previous eager path. The [generated terrain traversal range](http://localhost:5173/benchmark.html?workload=generated) runs a repeatable camera route and two live blasts, exporting complete phase samples. [Collider residency measurements](docs/performance-results/2026-12-22-v041-residency/README.md). See [the profiling methodology](docs/performance-prototype.md#live-sortie-diagnostics) for measurement definitions and the repeatable container profiling command. The optional [broad seed sweep](docs/gameplay/difficulty.md#broad-deterministic-seed-sweep) evaluates generated sorties with the deterministic reference pilot.

## Save and resume

The game stores one local sortie in your browser. It autosaves every two seconds of simulated flight, when paused, and on completion. **Save** requests an immediate save and displays its status. Reloading the game with the same seed or opening its base URL reconstructs the mission, resources and edited terrain. A seed link for a different layout leaves the existing local record available until you choose Save or Deploy.

**Export** downloads a portable JSON replay, which **Import** validates and reconstructs. You can also export from the debrief. Imported saves retain their compatible generator, rules and difficulty, including the original v0.5 format. If a link selects a different sortie or an existing record cannot be reconstructed, **Export existing local record** lets you back it up before replacing it. If storage is unavailable or another tab owns a newer save, the game reports the issue and you can still export your progress. Keep a portable export for any sortie you want to retain independently of the browser's local storage.

Run checks from the repository root:

```bash
docker compose run --rm game pnpm check
```

Other project commands:

```bash
docker compose run --rm game pnpm test
docker compose run --rm game pnpm typecheck
docker compose run --rm game pnpm build
docker compose run --rm game pnpm perf:cpu
docker compose run --rm game pnpm format
docker compose run --rm game pnpm lint
docker compose run --build --rm e2e
docker compose logs -f game
docker compose down
```

The Compose development service installs dependencies from the committed lockfile into project-specific volumes. After dependency changes, recreate the lockfile with the project container:

```bash
docker compose run --rm game pnpm install
```

## Planning and architecture

- [Project design and architecture](tasks/plan.md)
- [Current implementation architecture](docs/architecture.md)
- [Troubleshooting and player handover](docs/troubleshooting.md)
- [Development milestones](tasks/todo.md)
- [Performance prototype and reproducible benchmark](docs/performance-prototype.md)
- [Persistent backlog](BACKLOG.md)
- [Changelog](CHANGELOG.md)
- [Repository and release workflow](AGENTS.md)
- [Engineering quality and CI](docs/quality.md)
- [Rendering stack decision](docs/adr/0001-browser-rendering-stack.md)
- [Simulation and contract decision](docs/adr/0002-simulation-authority-and-contracts.md)
- [Public contract package](packages/contracts/README.md)
- [Flight design](docs/gameplay/flight.md)
- [Flight simulation package](packages/simulation/README.md)
- [Authoritative voxel package](packages/voxels/README.md)
- [Seeded sortie generator](packages/generation/README.md)
- [Voxel world design](docs/adr/0003-voxel-storage-and-revisions.md)
- [Versioned sortie saves](docs/adr/0004-versioned-sortie-replay-saves.md)
- [Difficulty and encounter layout versions](docs/adr/0005-versioned-difficulty-and-layouts.md)
- [Versioned mobile ground patrols](docs/adr/0006-versioned-ground-patrols.md)
- [Independent generator evolution and ridge-outpost layout](docs/adr/0007-versioned-ridge-outpost-generation.md)
- [Versioned resource calibration](docs/adr/0015-versioned-resource-calibration.md)
- [Versioned forest biome](docs/adr/0016-versioned-forest-biome.md)
- [Versioned battlefield hydrology](docs/adr/0019-versioned-battlefield-hydrology.md)
- [Bounded terrain presentation residency](docs/adr/0017-bounded-terrain-residency.md)
- [Difficulty and balance evidence](docs/gameplay/difficulty.md)
- [Production container and release artifact](docs/production-release.md)
- [Original assets and runtime license notices](docs/assets.md)
- [Desert diorama art direction](docs/gameplay/art-direction.md)

The performance prototype's test scene and workload are designed for repeatable comparison on the same hardware/browser configuration. The larger real-GPU validation remains listed in the backlog.
