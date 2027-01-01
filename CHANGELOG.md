# Changelog

Notable changes to Voxel Strike are documented here. Releases follow [Semantic Versioning](https://semver.org/) and use annotated Git tags in the form `vMAJOR.MINOR.PATCH`.

## [Unreleased]

### Added

- Turn on **Hit volumes** in Model Viewer to inspect the weapon hit boxes on all 19 miniatures. The overlay stays on as you switch models, paints and camera angles.
- Turn on **Muzzles** in Model Viewer to inspect all 184 muzzle and launch markers, with or without hit boxes.
- Preview weapon fire on all 19 models. Step through individual barrels, tubes and rails with **Fire once**, or watch **Auto fire** cycle through them. A white ring marks the last shot.

### Changed

- In new sorties, cannon traces and projectiles start at the modeled weapon tip. Shilka and Tunguska alternate barrels, and helicopters and SAM systems cycle through tubes and rails. Resuming a sortie keeps the firing order.

- The Tunguska-M now has two matched banks of four missile tubes, twin guns on each side of the tracking dome, a curved search radar and six road wheels per track.
- The Igla infantryman now holds a straight, banded launcher with both hands. The helmet, face, webbing, cargo pockets and boots are visible up close in Model Viewer.
- The Strela infantryman now stands on both boots and holds a shorter khaki launcher with two open sights and a flared rear bell. A moustache and sleeve pocket distinguish him from the Igla soldier up close.
- The 9K33 Osa now has a six-wheeled amphibious hull, a glazed cab and two matching banks of three canisters. A curved search radar sits above the circular tracking antenna. Both turn with the launcher.
- The 9K37 Buk now carries four parallel, finned missiles on a raised rack above a rounded radar cover. Its tracked hull has six road wheels on each side, guarded headlights and tow rings.
- The S-300PS now has four banded canisters in a compact square over the rear axles, an offset cab beside a vented engine cover and eight treaded tires.
- The Scud-B now carries a single finned rocket on an open cradle above a split cab. Its eight treaded tires, side lockers and sloped windshields are visible in Model Viewer.
- The BM-21 Grad now has four straight rows of ten tubes above a long-hood truck with six treaded wheels, a split windshield and an upright spare behind the cab.
- The original 18 miniatures now share more consistent proportions and detail. The Hind and Apache are closer in size, the UAZ crew match the infantry, and the T-80 has a more distinct segmented turret. The S-300PS and Scud-B stand taller beside the Grad.

### Fixed

- Shots that graze the enlarged Mi-24 Hind and Mi-28 Havoc tail fins now register in new sorties. Existing saves retain their original hit detection.
- The Apache tail, Ka-50 fin and exposed parts of the original 14 ground models now register weapon hits. Tanks account for turret rotation and convoy vehicles account for road slopes.
- Shots over the 12 original vehicles now clear their roofs. Separate hit boxes follow the hull and weapons through turns and slopes. Pointer fire can hit exposed turrets over cover, and guided missiles track the hull.
- Shots can now pass beside the tails and above the wings of all four helicopters. Hit boxes follow each aircraft as it turns and banks, including the Apache's swiveling gun. Earlier saves keep their original hit volumes.
- Igla and Strela infantry now turn with their launchers and hit boxes. Shots can pass between their boots and below the launcher. Hits on the tube, sights or grip still damage the soldier.
- The mortar tube now sits on the baseplate and meets its muzzle marker. The bipod and hit boxes follow the corrected tube. Earlier saves keep their original hit geometry.
- The Apache’s launch marker, both tank muzzle markers and the Grad’s rack marker now sit flush with their openings. In older sorties, the UAZ and BTR aiming beams and shots now start at the visible gun tips.

## [1.5.0] - 2026-12-31

### Added

- Open Model Viewer from the main navigation to inspect aircraft and ground equipment up close. Orbit, zoom, switch viewing angles and compare Original, Desert, Forest and Arctic paint.

### Changed

- Aircraft, ground units and painted mission equipment automatically use the Desert, Forest or Arctic paint from the Model Viewer in each sortie.
- The UAZ-469 scout now has a driver and a rear gunner who turns with the mounted gun. The open cabin, split windscreen, rounded fenders and tailgate spare make it easier to recognize on patrol.
- The BTR-80 scout now has a sloped armored hull, eight treaded wheels in matched pairs, split windscreens and a more detailed rotating turret.
- The BMP-2 now has six road wheels per side inside continuous tracks, a ribbed wedge-shaped bow and a roof launcher that turns with the autocannon.
- The T-72 now has a rounded cast turret, a straight banded gun, curved fenders and six spoked road wheels inside each track.
- The T-80 now has a fan of wedge-shaped turret armor, a tiled bow, a slatted turbine deck and six solid-faced wheels per side.
- The Shilka now has four parallel autocannons in a recessed mount, a raised concave radar dish and six road wheels inside each continuous track.

### Fixed

- The Longbow’s painted trim now changes with the Desert, Forest and Arctic presets in Model Viewer.

## [1.4.1] - 2026-12-30

### Changed

- The Ka-50 Black Shark now has a single framed cockpit, a straight tail and matching wing stores. Two three-bladed rotors spin in opposite directions on a shared mast.

### Performance

- Large Desert Fine sorties build dense voxels for untouched natural tiles on demand, reducing terrain preparation work during deployment.

## [1.4.0] - 2026-12-30

### Added

- The terrain traversal benchmark can compare 512- and 1,024-unit Desert Fine worlds with the same worker pipeline, camera pattern and blast settings.

### Changed

- Large Desert sorties now prepare terrain in the background and keep distant voxel chunks compressed. Craters and collapsed structures persist when you fly away and return.
- Larger sorties reuse water lookups for convoy routes, bridges, and rivers to reduce deployment time.
- The Mi-24 Hind now has a slimmer cabin, framed tandem canopies, paired engine intakes, and a three-bladed tail rotor. Its wings and rocket pods line up on both sides.
- The Mi-28 Havoc now has stepped armored cockpits, a projecting nose with an optical sight, and matching rocket pods and missile racks. Its main rotor and landing gear now visibly connect to the airframe.

## [1.3.0] - 2026-12-30

### Added

- Choose Arctic Tundra for compact Fine and Extra fine sorties over destructible snowfields, exposed rock, and scattered groves of snow-covered conifers. The terrain, sky, and tactical map use a cold-weather palette.

## [1.2.1] - 2026-12-30

### Changed

- The AH-64D Longbow now has a stepped cockpit, paired missile racks and rocket pods, a wider radar dome and painted rotor tips in sorties and flight training.

## [1.2.0] - 2026-12-29

### Changed

- All aircraft, ground equipment, infantry, and standalone mission props use editable GLB models. Sorties load their own roster and reuse loaded models on restart. If a required model cannot load, deployment reports the asset and can be retried.

## [1.1.0] - 2026-12-29

### Added

- New sorties equip the player with guided air-to-air missiles, guided air-to-ground missiles and unguided rockets. Guided weapons show lock progress and play a confirmation tone. Enemy helicopters warn the player before launching guided air-to-air missiles and can use guided missiles or rockets against the allied relay during defense.
- Added Blender-compatible GLB assets for the UAZ-469, Apache, Mi-24 Hind, Mi-28 Havoc and Ka-50. The game loads the editable models and animates their named pivots. Apache cannon and missile effects originate at the modeled mounts.

### Changed

- Each helicopter weapon has its own ammunition stock in newly deployed sorties. Guided missiles are scarce, unguided rockets are more plentiful, and the cannon carries a larger reserve.
- Sorties download each enemy helicopter model only when it is present and reuse it across restarts.

### Fixed

- The tactical map lists explosive infrastructure only in sorties that contain it.

## [1.0.0] - 2026-12-28

### Added

- First stable single-player release. Fly seeded sorties across destructible desert and forest battlefields, complete field assignments, and extract. Portable replays preserve the original generator, rules and difficulty.
- The original Voxel Strike code and procedural assets are available under the MIT License. The release archive includes the first-party license alongside the runtime dependency notices.
- The static download includes the prebuilt game, training and benchmark, a standalone Compose runner, and a SHA-256 checksum.

## [0.63.0] - 2026-12-27

### Added

- Expanded Desert Fine sorties can assign defense of Allied Relay Cedar. Approach the relay, intercept incoming raiders and keep it alive until the timer runs out. The briefing shows relay health, time remaining and the next wave. Saves resume an active defense.

## [0.62.0] - 2026-12-27

### Added

- Expanded Desert Fine sorties can assign an infrastructure photo or three area observations. Frame each marker with the usual aim controls and hold **E** or the gamepad west button. The briefing tracks acquisition, blocked sightlines and captured observations. Saves restore partial captures.

## [0.61.0] - 2026-12-27

### Added

- Expanded Desert Fine sorties can assign a POW rescue, a downed-pilot evacuation, or a crash-site black box recovery. The mission list confirms who or what is aboard before extraction.

## [0.60.0] - 2026-12-26

### Added

- Expanded Desert Fine sorties can assign a named bridge, fuel tank, communications post or radar. The briefing tracks damage to the target’s own voxels, and direct hits, support collapse and secondary blasts all count toward completion.
- Bridge breach assignments launch with six rockets on Standard and Veteran.

## [0.59.1] - 2026-12-26

### Fixed

- Sortie HUD panels fade under the aiming cursor. Aim and fire through passive panel areas while buttons, fields and their labels stay clickable.

## [0.59.0] - 2026-12-26

### Added

- Expanded Desert Fine sorties now include one seeded field assignment. Intercept a named helicopter or squadron, destroy a designated ground target, stop a moving convoy, or clear a marked sector. The briefing and tactical map show the live roster and remaining targets.

## [0.58.0] - 2026-12-26

### Added

- Expanded Desert Fine sorties warn of incoming guided missiles. Press **C** to deploy a combined flares-and-chaff charge. Ground supply caches refill charges, and saves restore active decoys and missile diversion.

## [0.57.0] - 2026-12-26

### Added

- Cannon and rocket damage can leave trees and timber barracks burning in new Expanded Forest Fine sorties. Fires follow surviving scenery and resume at the same point in their lifetime after a save reload.

## [0.56.0] - 2026-12-26

### Added

- New Expanded Desert Fine sorties receive repeat parachute deliveries of cannon ammunition and rockets. The cockpit and tactical map show arrival and pickup status, and a damaged landing site can divert the delivery to a backup pad.

## [0.55.0] - 2026-12-26

### Added

- The traversal range can run the current Expanded Forest Extra fine and experimental Large Desert Fine battlefields with live debris. Earlier benchmark fixtures remain available for repeat comparisons.

### Performance

- Terrain chunk construction skips paired render and collision rectangle scans on layers that contain no exposed faces. This reduces CPU spikes while flying across larger battlefields, especially in Extra fine woodland.

## [0.54.0] - 2026-12-25

### Added

- Expanded Forest Extra fine now has wider, graded rescue and intelligence pickup areas where the terrain allows. The new sortie profile preserves woodland vegetation, routes and mission assets. Earlier saves and links keep their original generation and rules versions.

## [0.53.0] - 2026-12-22

### Added

- Expanded Desert Extra fine generator 1.63 with rules 1.24 extends the wider installation recovery pads to 0.25-unit voxels. The same physical core, rotor envelope and bounded fill are resolved at the finer density; the edit cap scales with voxel volume. Earlier Fine and Extra fine generation/save identities and Expanded resource tuning remain supported.

## [0.52.0] - 2026-12-22

### Added

- Expanded Forest Fine generator 1.62 with rules 1.23 brings the wider installation recovery pads to woodland battlefields. The deterministic grading and full rotor clearance reserve existing destructible vegetation, structures, water and routes, with safe per-site omission when necessary. Existing Expanded flight and resource tuning is retained.
- Earlier Forest, Desert, Large and Compact generator and save identities remain supported.

## [0.51.0] - 2026-12-22

### Added

- Expanded Desert Fine generator 1.61 with rules 1.22 brings the wider grade-supported installation recovery pads to the 256-unit desert battlefield. The proven flat core and protected rotor envelope apply to both rescue and intelligence retrieval when safe placement is available, preserving the existing Expanded resource and flight tuning.
- Earlier Expanded, Large and Compact generator and save identities remain supported.

## [0.50.0] - 2026-12-22

### Added

- Experimental Large Desert Fine generator 1.60 with rules 1.21 adds a third strategic missile battery operation where a complete safe site fits: neutralize an S-300PS air-defense system and a Scud-B launcher near a destructible radar installation before extracting. The site uses existing weapon and vehicle profiles, bounded independently owned scenery and a tactical map label.
- Earlier Large generators and save identities remain supported.

## [0.49.0] - 2026-12-22

### Added

- Experimental Large Desert Fine generator 1.59 with rules 1.20 introduces wider grade-supported installation rescue and intelligence pickup pads where placement is safe. A flat core and protected rotor clearance area allow more forgiving settled off-center hover interactions while preserving the flight model and combat/resource tuning.
- Earlier Large generators and save identities remain supported.

## [0.48.0] - 2026-12-22

### Added

- Open a larger north-up tactical map with the Map button or M from the flight canvas. The overview pauses flight, uses the current authoritative map and waypoint, and restores normal gameplay through Resume flight, M or Escape. It works across Compact, Expanded and Large sorties.
- Scale the existing map canvas and terrain cache for the available viewport and capped high-density displays. Preserve current save identities and combat behavior.

## [0.47.0] - 2026-12-22

### Added

- Experimental Large Desert Fine generator 1.58 with rules 1.19 adds optional destructible roadside checkpoint infrastructure alongside safe garrison pairs. Original guard huts and concrete barriers use owned voxels with localized collapse, preserve road and convoy passage, and retain the existing combat budget.
- Earlier Large identities and replay behavior remain supported.

## [0.46.0] - 2026-12-22

### Added

- Experimental Large Desert Fine generator 1.57 with rules 1.18 adds up to two optional roadside garrisons, each with a utility truck and a MANPAD operator, as well as recoverable road convoy cargo and a finite airfield scramble where safe placement permits.
- Large operations retain the existing 512-unit destructible terrain, objectives and resource budget. Earlier Large, Expanded and Compact save identities remain supported.
- Shorten the Large battlefield selection label to fit the compact deployment control. The mission mode continues to identify the experimental profile.

## [0.45.0] - 2026-12-22

### Added

- Expanded generators 1.53–1.56 and rules 1.17 introduce a finite airfield scramble. The existing optional enemy helicopter starts parked on a validated launch pad, issues a six-second warning when attacked or when a required airfield defender is hit, and takes off into a local patrol.
- Preemptive destruction of the aircraft or its launch support cancels the response permanently. The grounded aircraft remains targetable; launch countdown, takeoff, active and destroyed presentation use authoritative replay-derived state. Existing objective, weapon, resource and actor budgets remain unchanged.

## [0.44.0] - 2026-12-22

### Added

- Expanded generators 1.49–1.52 and rules 1.16 introduce optional convoy cargo recovery. Intercept a marked carrier and recover a finite fuel, cannon and rocket cache through existing hover-and-interact controls when the wreck has suitable dry support.
- Authoritative cargo placement and loss account for destroyed terrain, water, other actors and protected pads. Available, collected and lost cues use the current snapshot and survive replay. Existing sortie objectives and starting resources remain unchanged.

## [0.43.0] - 2026-12-22

### Added

- Explicit experimental Large battlefield selection for Desert Fine. Generator 1.48.0 creates a genuinely continuous destructible 512×32×512 world with half-unit voxels, spread landmarks, full waterways, installations, objectives and optional road convoy.
- Exclusive rules 1.15.0 extend fuel reserves for longer sorties, retaining the current combat and ammunition tuning. Existing Compact and Expanded selections and saves retain their identities.
- Generated traversal benchmark includes actual 512-unit terrain and a matched 256-unit convoy comparison, with a distinct workload identity and identical physical camera travel speed.

## [0.42.0] - 2026-12-22

### Added

- Expanded generators 1.44–1.47 and rules 1.14 introduce optional road convoys of two or three UAZ, BTR or BMP vehicles with deterministic terrain-following movement. Convoys use validated roads, queue behind wrecks and stop at destroyed crossings.
- Tactical markers and vehicle models follow authoritative convoy position, heading and slope. Existing operations and resource budgets remain unchanged.

## [0.41.0] - 2026-12-22

### Added

- Optional debris-region terrain collider activation with independent prepared greedy geometry, synchronous dirty updates, and separate admission/activation diagnostics.
- Repeatable generated-world traversal benchmark with matched eager/manual CPU diagnostics, live Havok debris, complete phase reports and resource cleanup.

### Changed

- Normal sorties enable debris-region terrain colliders by default; `?colliders=eager` retains the diagnostic fallback. Exported gameplay performance reports distinguish prepared and active collider geometry.

## [0.40.1] - 2026-12-22

### Fixed

- Allow bounded time for the expanded-world waypoint regression during concurrent container quality checks. Gameplay, generator and rules identities are unchanged.

## [0.40.0] - 2026-12-22

### Added

- Optional mission objective labels and prerequisite defense objectives. Rescue and intelligence retrieval can unlock after site defenses are neutralized, preserving prior mission definitions and fixed-tick replay.
- Installation operation HUD labels, locked map and world markers, and nearest available mission navigation. Versioned links identify the expanded operation rules and generator independently.
- Expanded generators 1.40–1.43 place two independent installation operations, each with three required defenses and a protected recovery site, retaining the existing optional patrols and explosive infrastructure.
- Rules 1.13 calibrate Standard and Veteran resources for larger operations. The reference pilot uses available objectives, armor-appropriate weapons, and supply detours when resources run low.

### Changed

- New Expanded deployments select the operation generators. Existing saves and shared links retain their versioned identity.

## [0.39.0] - 2026-12-22

### Added

- Versioned explosive infrastructure snapshots and events, deterministic ignition thresholds, fixed-tick fuse scheduling and bounded secondary detonation chains with terrain-aware collateral damage.
- Four expanded generator versions (1.36–1.39) with paired original destructible fuel tanks and ammunition stores safely placed in military installations.
- Rules 1.12 connect explosive props to the existing authoritative terrain and damage pipeline, preserving earlier save identities and resource calibration.
- Snapshot-driven ignition flames and smoke, stronger secondary blast effects, spatial sound and fuel/ammunition targeting and tactical map indicators.

### Changed

- New Expanded deployments select the explosive installation generators and their versioned rules. Previous saves and links retain their defined generator/rule pair.

## [0.38.0] - 2026-12-22

### Added

- Eight original voxel installation modules, including hangars, barracks, command and radar buildings, depots, watchtowers, hardened shelters and perimeter panels. Each supports localized damage and independent structural collapse.
- Expanded generators 1.32–1.35 build dry military bases and airfields with runway markings, taxiways, aprons, connected graded access roads and open combat positions for the existing required ground targets. The tactical map identifies each site.

### Changed

- New Expanded deployments select installations while previous saved or linked generator identities retain their established content.

### Validation

- All 1,149 automated tests, static checks, generated contract verification, production build and production dependency audit passed. All 96 reference sorties passed with the four new generator identities. Three production-style Chromium scenarios passed, including ordinary site approach and save restoration. [Evidence](docs/performance-results/2026-12-22-v038-installations/README.md).

## [0.37.0] - 2026-12-22

### Added

- Four expanded hydrology generator versions (1.28–1.31) introduce continuous rivers, separate lakes, graded voxel banks and connected, destructible road bridges with physical piers. Both biomes and voxel densities retain their physical scale and older sortie identities.
- Water-aware flight clearance and dry-ground interaction rules. Water supplies an altitude reference while voxel terrain and bridges remain the solid collision and structural support authority.
- Animated biome-specific water surfaces, curved highlights, shoreline accents, low-hover ripples and live tactical-map water shading. Performance exports include surface mesh and buffer counts.

### Changed

- New Expanded deployments select the water generators. Restart and saved or linked sorties retain their exact prior generator.

### Validation

- All 1,113 automated package and tooling tests, static checks, contract verification, production build and dependency audit passed. All 96 new and 48 paired historical reference sorties passed; historical outcome records match v0.36 exactly.
- Four historical suites have explicit bounded execution time allowances after whole-world hash tests exceeded five seconds under concurrent CPU workloads. Their compatibility assertions are unchanged.
- Final production-style Chromium verifies the actual rendered water surface, tactical map, ordinary flight, deployment selection, saved restoration and CSP. Native Firefox confirms the desert river appearance and bounded water geometry. [Evidence](docs/performance-results/2026-12-21-v037-water/README.md).

## [0.36.1] - 2026-12-20

### Fixed

- Condense the battlefield size text in the mission briefing header to retain separation from the tactical map at common desktop viewport sizes.
- Preserve all three training viewport checks while allowing a 90-second total test timeout following hosted software-renderer trace evidence.

### Validation

- All 1,081 automated package and tooling tests, static checks, contract verification, production build and dependency audit passed.
- Pinned Chromium reproduces the v0.36.0 failure at 1280×720. The patch passes map containment and separation for Compact and Expanded at both tested viewports, as well as the training viewport scenario. [Evidence](docs/gameplay/calibration-results/v0361/README.md).

## [0.36.0] - 2026-12-20

### Added

- Four optional expanded 256×32×256 battlefield generators with continuous desert or forest terrain, dispersed military sites, connected graded voxel roads, a level patrol loop and destructible warehouse perimeter panels with open approaches. Fine and Extra fine retain their existing physical voxel sizes.
- Expanded landscapes retain denser seeded biome detail with bounded vegetation budgets. Existing compact generator identities and rules remain available.
- Independent battlefield size selection, restored from saved and shared sortie identities, with a higher-resolution tactical map on expanded worlds. Compact remains the initial selection.

### Changed

- Prioritize optional chunk admissions by predicted camera intersection during flight. Expanded terrain camera coverage uses the highest occupied voxel bound to reduce invisible geometry and collider work without changing authoritative dimensions.

### Validation

- All 1,081 automated package and tooling tests, contract and static checks, production build and dependency audit passed. All 384 compact and expanded reference sorties completed across both biomes, densities and three difficulties, with exact compact deterministic digests.
- Production-style Chromium verifies selection and restoration, ordinary expanded traversal, compact woodland eviction and reentry, and desktop HUD layout. Native Firefox verifies the expanded worlds, local destruction and the optimized Fine traversal at 1488×840.
- Actual generated Extra-fine woodland CPU diagonal residency p95 drops from 23.4 to 10.0 ms at 0.4 units per axis; initial and peak resident geometry remain bounded. Native Fine reaches 18/21 ms frame p95/p99 in one observation. Extra fine still exhibits fast-traversal stalls and longer blast response, so Expanded remains opt-in. [Measured results](docs/performance-results/2026-12-20-v036-expanded/README.md).

## [0.35.0] - 2026-12-20

### Changed

- Terrain rendering and debris physics colliders load around the tactical camera and retained physical fragments, with bounded directional preloading and eviction. Committed destruction remains authoritative throughout the world.
- Fine and Extra fine render and collision meshes share a greedy extraction pass with exact geometry. Stable shadow framing is independent of resident chunks.
- Gameplay performance diagnostics now use schema 2 with resident geometry scope and chunk residency counts and timings.

### Validation

- All 1,045 automated package and tooling tests, contract and static checks, the production build and dependency audit passed.
- All 192 desert and woodland reference sorties completed with exact v0.34 deterministic digests. Focused Chromium verifies deployment, schema-2 diagnostics, ordinary flight, eviction/reentry, pause framing and save restoration.
- Synthetic tiled 256-unit CPU fixture reduces initial resident geometry buffers by 59% Fine and 65% Extra fine versus paired eager geometry. Native desktop capture was unavailable and real-GPU validation remains in the backlog.

## [0.34.0] - 2026-12-20

### Added

- Forest sorties with seeded conifer groves, shrubs, moss-covered hills, dirt roads and camouflaged camps at both Fine and Extra fine terrain resolutions. Vegetation participates in voxel damage, visibility, aircraft collision and structural collapse.
- Independent Biome and Terrain detail deployment selection, woodland lighting, fog and dust, with biome identity preserved across shared links, restart and saves.

### Validation

- All 1,026 automated package and tooling tests, contract and static checks, the production build and dependency audit passed.
- All 96 forest and 96 desert reference sorties completed across the three difficulty presets and both terrain densities. Both existing desert result digests match v0.33.
- Five focused production Chromium scenarios passed, including a complete woodland mission, one-time resupply and biome switching with exact tracked-resource resets. Native Firefox tests verify destructive tree and shrub impacts at both densities.

## [0.33.0] - 2026-12-20

### Added

- Independent persistent rotor, combat effects, and alerts/mission audio levels in the pause menu, with compatible v0.32 preference migration.

### Changed

- New sorties select rules 1.11. Standard begins with 180 seconds of fuel, 120 cannon rounds and six rockets, with tighter cache quantities; Veteran uses a smaller budget. Standard and Veteran shorten hostile windup and cooldown. Relaxed retains the established resource budget and timing, and published rules remain available to saved and shared sorties.

### Fixed

- Stop held pointer weapons when the pointer leaves the battlefield and require a fresh in-bounds press; return keyboard flight focus after pointer-activated nonmodal sortie actions.
- Refresh the Sound control when the browser suspends audio and retry activation through the explicit Resume flight gesture.

### Validation

- All 1,010 automated tests, contract and static checks, production build and dependency audit passed.
- All 96 current-rule and 96 historical-rule reference sorties passed. Both historical result digests and all Relaxed result values match their previous versions. Focused Chromium regressions verify pointer safety, keyboard focus, audio preferences, resource deployment, resupply and save restoration.

## [0.32.0] - 2026-12-20

### Changed

- Avoid a redundant deep copy of each destruction commit when returning combat frames, preserving the existing ownership boundaries and mutation isolation.
- Reuse terrain meshes and registered static Havok bodies when updating nonempty dirty chunks, replacing collision shapes synchronously and disposing superseded resources.
- Accelerate authoritative voxel blast scans and edit batches using bounded chunk traversal and precomputed write locations. Repeated Extra fine CPU roundtrips preserve exact removals and geometry while taking approximately half the previous blast time. A synthetic 4,096-voxel detached structural fragment also collapses 12.6% faster at the median.

### Validation

- All 997 automated tests, contract and static checks, production build and dependency audit passed. Independent review, a focused production browser scenario and 16 repeated destruction/restart cycles confirm the geometry, collision and resource lifecycle invariants.
- At native 1920 × 1080, matched 6,049-voxel Extra fine blasts complete in 76–83 ms versus 93–117 ms in v0.31.0. All 96 reference sorties retain their published deterministic digests. The measured combat workload and remaining frame-time calibration are recorded in the performance report.

## [0.31.0] - 2026-12-20

### Added

- Opt-in gameplay diagnostics retain bounded destruction-batch samples, including authoritative tick range, voxel and chunk counts, separate rebuild phases and CPU-side time through render completion. The live performance panel shows blast CPU percentiles and sample count.

### Changed

- Optimize greedy visual and merged collision meshing with direct linear voxel strides. Matched four-dirty-chunk CPU geometry benchmarks reduce the measured phase by 38–41%, with exact render and collision geometry signatures at both current voxel densities.

### Validation

- All 993 automated tests, contract and static checks, the production build and dependency audit passed. The focused gameplay diagnostics browser scenario passed.
- Six candidate native 1920×1080 representative range samples meet the proposed timing targets, retaining exact geometry, removal counts and body peaks. The current gameplay blast samples and 80 repeated baseline/candidate resets document tracked-resource bounds, comparable early page-heap growth and the remaining Extra fine destruction-response budget.

## [0.30.1] - 2026-12-20

### Fixed

- Prevent a missed simultaneous wall contact from wedging the helicopter inside a building corner. New sorties and training use stabilized contact response, with the established rebound and impact damage tuning. Published sortie identities remain supported.

### Validation

- Both fine voxel densities pass the exact corner and armor-damage regressions, current warehouse contact tests and replay compatibility checks. All 96 reference sorties succeeded with unchanged deterministic outcomes. Four targeted Chromium scenarios passed after correcting a stale expected default-rule URL.

## [0.30.0] - 2026-12-20

### Added

- Independent movement and aim deadzone settings, live stick readings and persisted controller calibration in the pause-menu Controls panel. An active controller disconnect pauses flight and announces the loss; resuming requires an explicit action and a fresh release of held gameplay buttons.
- Distinct synthesized launch cues for MANPAD, ground SAM and air-to-air missiles, with the established spatial mix and voice limits.
- Current-generation warehouse flight collision and controlled typed-weapon difficulty calibration evidence across both fine grids.

### Fixed

- The Sound control starts enabled-but-locked audio with one explicit gesture and reports pending or failed activation with a retry. The pause menu offers an independently reachable preflight mute preference.
- Pointer aim clears when the pointer leaves the flight canvas.

### Validation

- All 974 local automated tests, contract and static checks, the production build and dependency audit passed. Four targeted controller and compact pause-menu Chromium scenarios and the audio activation/mute browser scenario passed. Current physical-stick and audible listening calibration remain desktop playtest items.

## [0.29.0] - 2026-12-20

### Added

- Generator 1.20/1.21 adds seeded destructible desert shrubs, weathered scrub wood, dry grass tufts and rock clusters with biome-specific materials. Placement avoids the rebuilt military plots, mission landmarks, supply and extraction pads and patrol routes. Earlier generator palettes and exact terrain content remain immutable.

### Validation

- All 963 local automated tests, contract and static checks, the production build and dependency audit passed. Both matched biome browser scenarios and all 96 paired-grid reference sorties succeeded. Seed 8 adds 51 supported props with approximately 6% more render and collider triangles.

## [0.28.0] - 2026-12-20

### Changed

- Generator 1.18/1.19 rebuilds the five desert camp structures as purpose-built miniature military architecture with gabled roofs, usable loading entrances, reinforced recessed bunker details, observation cabins, checkpoint gates, and independently destructible cargo and field stores. Existing mission locations, hostile combat rules, and historical generators are preserved.

### Validation

- All 941 local automated tests, contract and static checks, the production build and dependency audit passed. Both matched military-installation Chromium scenarios and all 96 paired-grid reference sorties succeeded.

## [0.27.0] - 2026-12-20

### Added

- New generator 1.16/1.17 and rules 1.9 give hostile ground and airborne equipment distinct machine-gun, autocannon, tank-shell, MANPAD, SAM, air-to-air missile and mortar attacks. Missile guidance, ballistic mortar splash, weapon-specific visuals, sounds, and original mortar team miniatures are bounded and deterministic.
- Typed hostile projectile snapshots and attributed launch/impact events use format 2.0.0, while all historical replay identities retain their published payloads.

### Validation

- All 921 local automated tests, contract and static checks, the production build and dependency audit passed. Both typed-weapon Chromium scenarios and all 96 paired-grid reference sorties succeeded.

## [0.26.0] - 2026-12-20

### Changed

- New generator 1.14/1.15 and rules 1.8 distinguish unarmored, light, heavy and aircraft protection. The cannon is effective against infantry and light vehicles; a direct rocket is favored against tanks. Splash, cover and self-damage retain their existing behavior. Historical generator/rules identities remain reproducible.

### Validation

- All 714 armor-calibrated reference sorties across both fine terrain densities passed. All 870 local automated tests, the dependency audit and four ordinary-control Chromium scenarios passed.
- Four historical replay and authored-visual integration scenarios now use explicit 30-second correctness-test timeouts. Their state, collision and presentation assertions remain unchanged; the bounded timeouts accommodate concurrent container build and seed validation workloads.

## [0.25.0] - 2026-12-20

### Added

- Enemy health bars show remaining armor after a hit, hold for 2.5 seconds of active play and fade over the following 1.5 seconds. Existing target markers and airborne locks remain visible when the health bar fades. Restart and save restoration clear transient damage feedback.

## [0.24.1] - 2026-12-20

### Fixed

- Seed-sweep version validation derives supported identities from the authoritative generator and rules contracts. Collision-resistant temporary report names allow a new container run to survive stale files from interrupted sweeps.
- The lifecycle profiler pins the seed and generator/rules pair, requires complete presentation telemetry on capable builds, preserves routed URLs and captures exact tick-zero reset states through the ordinary controls. Failed-cycle samples are retained for diagnosis.

### Validation

- Extended strategic Extra fine seed sweep completed 357/357 with zero failures, for 714 successful strategic-generation reference sorties across both fine grids.
- All 128 exact-spawn ground/strategic lifecycle cycles passed, including paired extended Extra fine runs. Eight representative 192² software-renderer workloads reached their 300/1,000 moving-body targets. Reports record the renderer, exact resource reset and post-GC memory observations.

## [0.24.0] - 2026-12-20

### Added

- New seeded strategic encounter family with a required longer-range defense and passive launcher objective, infantry, road patrol and optional airborne enemy. The existing varied ground family remains available.
- Original 9K33 Osa, 9K37 Buk, S-300PS, Scud-B and BM-21 Grad miniatures with distinct silhouettes, launcher anchors, shadow casters and destroyed-actor views.
- Immutable strategic generation signatures, required objective and passive target regressions, and exact replay compatibility checks.

### Changed

- New Fine and Extra fine sorties select generator 1.12 and 1.13 with rules 1.7. Mission guidance identifies the defense-and-launcher objective and names individual targets. Earlier generated identities and saves remain supported.

## [0.23.0] - 2026-12-20

### Added

- Four procedural ground roles introduce Igla/Strela infantry, recon vehicles, armored units and mobile air defenses. One optional vehicle uses the road loop and the other original objective slots remain intact.
- Original BMP-2, T-72, T-80, ZSU-23-4 Shilka and Tunguska-M miniatures join the deployed UAZ-469, BTR-80 and infantry models, with equipment labels, pose-aware weapon attachments, caster shadows and wrecks.
- Distinct deterministic attack profiles and full-footprint terrain support account for destruction and moving ground vehicles. Earlier sortie identities retain their exact generation and behavior.

### Changed

- New Fine and Extra fine sorties select generator 1.10 and 1.11 with rules 1.6. The HUD, tactical map, targeting markers and debrief show the actual generated equipment role. Target indicators and reticle render beneath the instrument panels to preserve HUD readability.

## [0.22.0] - 2026-12-20

### Added

- One optional hostile helicopter patrol in new generator 1.8 (Fine) and 1.9 (Extra fine) sorties under rules 1.5. Enemy aircraft engage, return to patrol, maintain terrain clearance, rebound and take damage through deterministic swept-flight contacts.
- Original Mi-24 Hind, Mi-28 Havoc and Ka-50 miniatures selected by the mission seed, with separate rotor/attitude presentation, model-aligned weapon fire, directional shadows, crash descent and smoke following the wreck.
- Three-dimensional pointer air targeting, limited right-stick aim assistance with an AIR LOCK cue, and distinct airborne tactical-map and target markers.
- Immutable aerial generator signatures, exact save continuation, ordinary pointer/controller air-combat scenarios at both fine densities, and a 357-case reference-pilot sweep with zero failures.

### Changed

- Newly deployed sorties select the aerial identities. Published generator, rules and save combinations retain their exact mappings, including historical rules-only links.

## [0.21.0] - 2026-12-20

### Added

- Original Igla and Strela shoulder-fired missile infantry miniatures establish a reusable model foundation for future infantry encounters.

### Changed

- The player helicopter uses an original, articulated AH-64D Longbow miniature with tandem cockpit, separated engines, mast radar, stub-wing weapons and chin turret. The existing flight, aim, rotor and collision rules remain compatible with historical sorties.
- Ground scouts use original BTR-80 and armed UAZ-469 miniatures selected by mission seed, with aligned weapon attachment points, opaque shadow casters and destroyed-vehicle presentation.

## [0.20.0] - 2026-12-20

### Added

- Bounded combat effects add cannon flashes and tracers, impact sparks, rocket exhaust, fiery blasts with rising smoke and temporary wreck fires. Effects follow committed combat events, pause with flight and release their resources after expiry or redeployment.
- Gameplay performance exports include shadow-map dimensions and presentation resource and particle counters.

### Changed

- Helicopter shadows use the directional sun and the live airframe and rotor geometry across destructible terrain and structures. The former elliptical footprint is removed; medium PCF, stronger shadow contrast and slightly broader miniature rotor blades improve silhouette readability.

## [0.19.1] - 2026-12-20

### Fixed

- Clearance guidance no longer stops cruise movement when the helicopter has room to fly. New rules 1.4 resolve swept contacts against occupied voxels, rebound on impacts, preserve tangential motion and apply speed-dependent armor damage with a short grace period. Training uses the same contact response; earlier replay identities retain their published behavior.

## [0.19.0] - 2026-12-19

### Changed

- New sorties and training use a more inertial flight model with slower cruise acceleration, longer passive coast-down, more drift through turns and slower heading changes. Explicit Space-hover braking remains responsive. The mission panel identifies the active steering profile; new rules 1.3 coexist with published versions and replay identities.
- The helicopter's visual pitch and bank respond more strongly to heading-relative momentum with bounded, frame-rate-independent easing and an explicit reset lifecycle.

## [0.18.0] - 2026-12-19

### Added

- Optional screen-space ambient occlusion adds contact shading around terrain relief, buildings, objects and freshly exposed craters. Pause settings share the preference across game and training.
- Deterministic, mipmapped world-space material grain adds surface detail across both fine grids and merged rectangles.
- Generator 1.6 (Fine) and 1.7 (Extra fine) add original destructible building silhouettes, facade details and roof equipment. Prior generator and replay identities remain available.

## [0.17.0] - 2026-12-19

### Added

- Fine and Extra fine terrain detail choices for new sorties, with 0.5- and 0.25-unit destructible cells in generator versions 1.4 and 1.5. The world footprint and mission coordinates retain their original physical scale.
- Matched terrain-resolution browser scenes with destruction, save restoration and geometry/performance diagnostics. Immutable fine-generator signatures and edited-world replay continuation fixtures pin both new versions.

### Changed

- Newly deployed sorties use Fine terrain (generator 1.4), with smaller sand relief, finer blast cuts and scale-matched physical fragments. Dense chunks use material-preserving greedy meshes and matching occupancy-derived collision. Published generator identities and saves remain supported.
- Warm directional lighting, cooler sky fill, stronger soft shadows and matte terrain surfaces improve the diorama presentation. Normal-based tint removes grain streaks on long greedy faces; the mission HUD names the active terrain detail.

## [0.16.1] - 2026-12-19

### Fixed

- Production and packaged Compose servers use a loopback-published bridge so their local browser port works with Docker runtimes that suppress published ports on internal-only networks. Production smoke checks now verify the host endpoint.

## [0.16.0] - 2026-12-19

### Added

- Technical range exports separate synchronous rigid-debris pool/relaunch and GPU dust emit/start setup timings, with backward-compatible validation of previous workload exports.
- Focused Firefox production compatibility smoke using the pinned browser image's virtual display, alongside the full Chromium quality suite.

- Eight representative merged-collider runs record the new debris setup phases. Paired 16-cycle idle and destruction lifecycle runs preserve exact reset resources and saved ticks.

## [0.15.0] - 2026-12-19

### Added

- Contextual low-resource guidance points to the nearest available cache that replenishes the priority resource, with a directional arrow, distance and tactical-map emphasis.
- Pause-menu Controls disclosures in both entries explain the actual keyboard, pointer and standard-gamepad bindings. Supply usage appears in terminal debriefs.
- Repeatable repeated-sortie lifecycle profiling with partial report recovery, exact current/peak resource reset assertions, post-GC page memory counters and an idle comparison mode. Four isolated v0.14 runs recorded 88 successful destruction/restart cycles.

## [0.14.0] - 2026-12-19

### Added

- Shared Close, Standard and Wide orthographic camera-framing preference for training and sorties, with the original default view and existing render-resolution settings.
- Cannon-specific clear, blocked and out-of-range cues for selected live threats, based on the committed current aircraft and terrain state.

### Changed

- Tactical map highlights the current mission waypoint and uses distinct shapes for supplied resources, field objectives, extraction and mobile scouts.
- Extend desktop layout regression coverage to training instruments and pause controls.

## [0.13.0] - 2026-12-19

### Added

- Generator 1.3 introduces a fourth southeast-entry ridge-outpost desert layout with a destructible stepped rock ridge, wide gap, distinct scout loop and existing objective types. Two independent 357-case broad sweeps pass with identical digests, and the historical 1.2 sweep reproduces its exact established result digest.
- Frozen compatibility fixtures cover all twelve layout/required-target combinations and ordinary rocket damage to ridge rock. Chromium completes both seed 42 and ridge seed 43, restores successful debriefs and restarts through the ordinary controls.

### Changed

- New deployments select generator 1.3 with existing rules 1.2 and save format 2.0. Named generator identities and the expanded compatibility matrix preserve all published historical worlds and partial links. The seed diagnostic accepts explicit 1.2 or 1.3 generation.
- Isolate browser-test artifact directories by container to preserve Playwright traces across concurrent local runs.

## [0.12.0] - 2026-12-19

### Added

- Repeatable broad seed-sortie diagnostic using the authoritative reference pilot, with three matching 357-case sweeps and raw result evidence.
- Material-colored physical voxel fragments use one opaque shared thin-instance color buffer, preserving the original fixed physics budget and technical-range workload.
- Desktop HUD and pause-layout regression coverage at 1440×900, 1024×600, and 760×600, with six-size viewport review evidence.
- Shape-and-color pointer selection feedback for terrain, live hostile and empty ray hits, with pointer reticle suppression during active gamepad aiming.

### Changed

- Consolidated stationary and mobile hostile presentation lifecycle with focused windup, damage, wreck-pose and disposal checks.
- Split hosted production Chromium verification into two isolated shards, preserving all cases and separate browser-failure artifacts.

## [0.11.0] - 2026-12-19

### Added

- Exact greedy-merged collision surface geometry with full exposed-face equivalence, all-axis halo coverage and actual Havok ray, seam-contact and collider-disposal checks at both supported chunk sizes.
- Selectable full/merged collider topology in the technical range, interleaved paired profiling and geometry, setup-time, per-burst generation and tracked-memory evidence.
- Repeatable browser replay-import profiling with short and five-minute compact/high-entropy command streams.
- Accessible startup recovery for all three entry points, with actual graphics/WASM failure injection and restored edited-terrain save verification.

### Changed

- Adopt merged colliders for sorties after controlled measurements show a 3.8× reduction in 300-body/16³ summed collision work and a 3.7× reduction in initial chunk construction. Live diagnostics include separate collision geometry generation, peak timing and tracked buffer bytes.

## [0.10.0] - 2026-12-19

### Added

- Detailed sortie debrief showing seed, active difficulty, resources, disabled threats, edited terrain and the optional scout outcome.

- Refined original helicopter panels and translucent rotor sweeps, warmer soft-edged gameplay blast dust, and bounded reduced-motion-aware player damage feedback.

- Standard gamepad Start pause/resume with edge-triggered input, connection/focus handling and held-action suppression across resume.
- Persistent 100%, 75% and 50% render resolution settings for training and sorties, with corrected CSS-coordinate pointer picking and accessible pause-menu selection.

## [0.9.0] - 2026-12-19

### Added

- Generator and rules 1.2 introduce a deterministic optional mobile scout on destructible road loops, with swept terrain support checks, crater obstruction, firing windup stops, original wheeled presentation and distinct tactical markers. Historical rules and replays retain their exact versions. New immutable patrol replays, generator branch signatures and automated balance runs cover both active and destroyed scout states.

### Fixed

- Incompatible explicit sortie links preserve their error and local-save protection through preview restarts. Explicitly invalid seeds report an actionable link issue.

## [0.8.0] - 2026-12-19

### Added

- Opt-in live sortie diagnostics with a bounded timing window, phase-specific CPU and physics summaries, dropped simulation time, resource observations and local JSON export.
- Containerized browser profiling runner for repeatable technical-range workload sweeps and validated native result exports.
- Actual Havok WASM integration checks for raycasts, committed collider holes, rigid fragments on chunk seams and collider replacement/disposal.

### Fixed

- Enable Babylon physics timing after Havok initializes the scene observables, so technical-range and gameplay reports contain actual physics measurements.

### Changed

- Narrow Babylon module imports and explicit physics, picking and particle registrations reduce production JavaScript output and startup download size. ESLint guards against reintroducing the full engine barrel.

- Direct chunk-row and neighbor-face copies, lazy invalidated column-height caching, and allocation-free hot voxel reads substantially reduce measured snapshot and authoritative simulation costs while preserving replay outcomes. Technical-range memory reporting includes surface-cache allocation.

## [0.7.0] - 2026-12-19

### Added

- Repeatable bundled native CPU microbenchmarks for voxel surface queries, 16³/32³ chunk snapshots and meshes, and authoritative flight/combat ticks using immutable reference inputs.
- Strict legacy/current save-format contracts, immutable versioned sortie descriptors and three deterministic difficulty presets, with preserved v0.5 replay and continuation behavior. Generator 1.1.0 adds three constrained desert arrangements and alternative turret target pairs.
- Three selectable difficulty presets, versioned shareable sortie links and restarts that preserve the deployed generator and rules identities.
- Reference-pilot completion and hostile-exposure scenarios across all three layouts and difficulty presets, with immutable generator 1.1 and format 2 replay fixtures.

### Fixed

- Protected local saves survive transient sortie restarts, including malformed stored values. Recovery export reads the latest available local record without refreshing the exporting tab’s write authority.

## [0.6.0] - 2026-12-19

### Added

- Selectable 16³ and 32³ chunk edges in the technical range, with stable workload IDs, equivalent fixture/blast validation, and a controlled representative-profile browser sweep.
- Immutable v0.5 replay fixtures covering initial, edited, partial, resupplied, successful and failed states, with exact voxel digests and continuation regression checks.
- Original motion-dependent rotor audio, spatialized explosion and hostile fire effects, threat warnings, resource and objective cues, and terminal feedback. Sound settings persist locally and active sorties pause when the tab is hidden.
- Canonical standalone JSON Schema validators generated at build time with drift checks and typed public boundaries, eliminating runtime schema compilation and enabling stricter production CSP.
- Subtle bounded GPU rotor dust responding to actual terrain clearance and low-hover movement, with safe cancellation on pause, reset and terminal states.
- Pinned unprivileged production container, immutable static asset caching, WASM MIME and CSP checks, reproducible tag-bound static archive packaging with standalone Compose runner, checksums and runtime license notices.

### Fixed

- Local save revision tokens also work on HTTP container service origins where the browser's UUID convenience API is unavailable.

## [0.5.0] - 2026-12-19

### Added

- Versioned canonical sortie save contract with bounded run-length encoded command streams, generator and rules identities, UTC capture time and semantic validation for replay reconstruction.
- Private authoritative sortie runtime with accepted-command recording, deterministic world and mission replay, read-only presentation views, compatibility checks and bounded asynchronous restore batches.
- Revision-safe IndexedDB autosave, restoration on reload, manual save and portable JSON replay import/export. Conflicting tabs, different seed links and malformed data preserve the existing record until an explicit compatible write.

## [0.4.0] - 2026-12-19

### Added

- Engine-independent deterministic combat session with cannon fire, swept rockets and hostile rounds, resource accounting, stable hover supplies, turret detection and windup, cover and support loss, and ordered combat/destruction events.
- Contract-first mission progress, extraction, terminal sortie snapshots and completion events, with structural and cross-field validation.
- Deterministic mission lifecycle with stable actor-based destroy objectives, rescue/retrieval hover and extraction, once-only completion and terminal failure precedence.
- Seeded 128-square desert sortie generation with four destructible materials, original structure templates, turret emplacements, resource pads, mixed objectives and extraction. Stable generator and objective subject identities allow repeatable reconstruction.
- Authoritative sortie terrain adapter connects live voxel edits, support continuation and dirty chunk geometry to gameplay. Full generated sortie integration scenarios complete three boundary and reference seeds through ordinary fixed-tick commands.
- Original destructible helipads, tire tracks, rocky outcrops and a service shelter give the desert staging area a clearer miniature-diorama identity.
- Playable seeded sorties as the main entry, with original turret, rescue, retrieval and supply visuals, real cannon and rocket destruction, tactical map and threat indicators, mission HUD, extraction debrief, seed selection and restart. The flight training and performance ranges remain separate entries.
- Production browser scenarios fly the ordinary controls to a successful generated sortie, reach an enemy-fire failure debrief, and exercise both weapons, changed terrain, pause, restart and redeployment.

## [0.3.0] - 2026-12-19

### Added

- Engine-independent 60 Hz helicopter flight simulation with arcade acceleration and braking, independent aim, automatic terrain clearance, and contextual low-altitude hover. Includes deterministic and property-based tests.
- Authoritative sparse voxel storage with atomic material edits, chunk revisions, face-halo geometry snapshots, surface-height queries and solid-voxel segment tracing.
- Playable desktop flight range with an original low-poly helicopter, eased isometric follow camera, independent pointer/gamepad aim, a directional pickup beacon, and a complete low-hover exercise with pause and restart.
- Material-aware spherical blasts, deterministic removed-cell records, and bounded local structure-support evaluation that detaches unsupported voxel components. The technical range uses the shared blast implementation.
- Contract-first sortie commands, combat snapshots, player resources, projectile and actor data, supply state and ordered combat events. Shared stable-ID validation is available for internal world identities.
- Shared bounded physical debris and GPU dust effects, with reusable fragment bodies for gameplay. The benchmark reports its updated workload revision and fragment size.

### Changed

- The technical range uses the shared voxel store and a reusable Babylon chunk renderer with synchronized optional physics colliders.
- The flight range is now the main entry. The performance range has moved to `/benchmark.html` and remains available through the game UI.

### Fixed

- Explicit outward voxel face culling, stable camera-relative movement during follow, and accessible modal pause focus. The flight HUD uses the same clearance query as the simulation.
- The pickup browser test corrects overshoot with ordinary flight input, using measured HUD coordinates to accommodate different rendering speeds.

## [0.2.0] - 2026-12-19

### Added

- Expanded representative desert benchmark, simultaneous blast stages, detailed physics and mesh/collider timing, tracked buffer memory and local JSON result export.
- Contract-first JSON Schema and generated TypeScript package for flight, mission, material and game event boundaries, including runtime shape and semantic mission validation.
- Containerized formatting, lint, workspace tests, production dependency audit and Playwright browser checks with a GitHub Actions quality workflow.
- Architecture decision records and the flight prototype design.

### Changed

- Pinned TypeScript 6.0.3 for compatibility with the current TypeScript ESLint ecosystem.
- Release-version checks now cover all workspace packages and include regression tests.

### Fixed

- Benchmark completion waits for every scripted burst and render measurement, with run-local frame sampling and frozen measurement exports.
- Fresh container checks initialize locked dependencies through the project entrypoint, and browser tests share the pinned Node runtime.

## [0.1.0] - 2026-12-19

### Added

- Browser-based destruction and physics performance range with a deterministic desert voxel world and destructible structures.
- Interactive blasts, chunk mesh and collision updates, Havok rigid-body debris, GPU particle effects and an isometric orbit camera.
- Repeatable 100, 300, 500 and 1,000-body benchmark presets at a fixed 1920×1080 render resolution, with frame-time and destruction telemetry.
- Container-only Node.js and pnpm development workflow, strict TypeScript, unit tests and reproducible production build.
- Initial game design, architecture proposal, development milestones, deferred-work backlog and benchmark methodology and results.

This is the initial technical prototype. The benchmark report records the measured workload and the remaining production-scale validation work.

[Unreleased]: https://github.com/liveweird/voxel-strike/compare/v1.1.0...master
[1.1.0]: https://github.com/liveweird/voxel-strike/releases/tag/v1.1.0
[1.0.0]: https://github.com/liveweird/voxel-strike/releases/tag/v1.0.0
[0.63.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.63.0
[0.60.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.60.0
[0.59.1]: https://github.com/liveweird/voxel-strike/releases/tag/v0.59.1
[0.59.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.59.0
[0.58.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.58.0
[0.57.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.57.0
[0.32.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.32.0
[0.31.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.31.0
[0.30.1]: https://github.com/liveweird/voxel-strike/releases/tag/v0.30.1
[0.30.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.30.0
[0.29.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.29.0
[0.28.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.28.0
[0.27.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.27.0
[0.26.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.26.0
[0.25.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.25.0
[0.24.1]: https://github.com/liveweird/voxel-strike/releases/tag/v0.24.1
[0.24.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.24.0
[0.23.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.23.0
[0.22.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.22.0
[0.21.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.21.0
[0.20.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.20.0
[0.19.1]: https://github.com/liveweird/voxel-strike/releases/tag/v0.19.1
[0.19.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.19.0
[0.18.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.18.0
[0.17.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.17.0
[0.16.1]: https://github.com/liveweird/voxel-strike/releases/tag/v0.16.1
[0.16.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.16.0
[0.15.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.15.0
[0.14.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.14.0
[0.13.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.13.0
[0.12.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.12.0
[0.11.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.11.0
[0.10.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.10.0
[0.9.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.9.0
[0.8.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.8.0
[0.7.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.7.0
[0.6.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.6.0
[0.5.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.5.0
[0.4.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.4.0
[0.3.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.3.0
[0.2.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.2.0
[0.1.0]: https://github.com/liveweird/voxel-strike/releases/tag/v0.1.0
