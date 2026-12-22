# Voxel Strike seeded sortie generation

`@voxel-strike/generation` builds a complete, engine-independent sortie from one unsigned
32-bit seed. Generator identity `desert-sortie-generator` and its version fix the terrain,
placements, materials, mission and combat setup needed to reproduce a sortie. Legacy version
`1.0.0` retains its published layout and random consumption. Version `1.1.0` introduces a three-layout
selection and chooses a pair of required turret targets using an independent seeded stream. Version
`1.2.0` adds one mobile scout on a graded four-waypoint road loop. Its initial corner and direction use
a separate seeded stream, so the published 1.1 layout, content stream and objectives remain unchanged.
Version `1.3.0` expands selection to four layouts. The new southeast-entry ridge outpost includes a low,
stepped destructible-rock ridge with a broad gap; the three earlier layouts remain unchanged within 1.3.
Version `1.4.0` reconstructs those same physical layouts with half-unit authoritative voxels. Version `1.5.0`
is an explicit quarter-unit comparison. Both finer generators
keep mission positions, distances, resources, structures and authored flat operational areas fixed. Untouched
terrain uses interpolated deterministic height noise quantized to the selected voxel edge, while roads,
tracks, pads, ridge rock and structure surfaces are subdivided exactly. Version `1.6.0` adds half-unit
recessed apertures, contrasting facade bands, roof vents and parapets, watchtower
rails and checkpoint end posts as authoritative destructible voxels. Version `1.7.0` scales the same physical
detail to the quarter-unit comparison. The details remain owned by their original structures and connect to
their roofs or walls for local support checks. Gameplay placement, patrol roads, mission rules, actors,
resources and operational paths remain those of 1.4/1.5. Version `1.8.0` wraps the
published half-unit 1.6 world and adds one optional helicopter patrol on a bounded route. Version `1.9.0`
applies the same additive encounter to the quarter-unit 1.7 comparison. Both aerial versions preserve their
base terrain, structures, ground actors, mission objectives and random streams exactly. Published generators
remain unchanged. Version `1.10.0` wraps 1.8 and replaces its four prepared ground
slots with one infantry, armored, air-defense and reconnaissance miniature. One non-infantry role follows the
existing road loop while the other roles occupy the three fixed pads. Version `1.11.0` applies the same roster
to 1.9. Equipment variants, the mobile role and fixed-slot distribution come from a dedicated salted stream,
so both versions preserve the wrapped terrain, structures, supplies, aircraft, objectives and published random
streams. Infantry, armored and air-defense actors select their matching attack profiles; reconnaissance keeps
the published global threat tuning. The optional road and aerial threats are not added to the required
fixed-target pair.

Version `1.12.0`, the latest deployment, wraps 1.10 with a separate balanced encounter-family stream.
Ground-family seeds preserve the complete 1.10 roster and objectives under the new identity. Strategic-family
seeds keep the same five-actor budget while assigning the three fixed pads to infantry, fictional strategic
defense and a passive launcher; an armored or reconnaissance miniature uses the already-inset road. The
strategic defense and launcher are the required target pair. Version `1.13.0` applies the same deterministic
family selection to the quarter-unit 1.11 comparison. Both versions preserve their wrapped world, structures,
supplies and aircraft exactly, and use only original arcade combat roles rather than operational specifications.

`generateSortie(seed, version)` returns the validated mission payload, authoritative `VoxelWorld`, stable
structure ownership definitions, combat definition, material palette and presentation landmarks.
The physical 128×32×128 world uses four destructible materials and constrained non-overlapping zones for a
bunker, warehouse, watchtower, checkpoint wall, service shelter, threats, resupply, a rescue or retrieval site,
spawn and extraction. Operational pads are flattened and kept clear. Helipad markings, tire tracks
and sandstone outcrops are actual voxel materials, and generated structures remain true occupied voxels.
The 1.2 and 1.3 scout roads are bounded, flat rock-surfaced corridors made from the same authoritative destructible
voxels; grading occurs before structure placement and does not overlap structures or operational pads.

The fixed zones bound generator failure modes while seeded jitter, terrain phases, wall orientation
and secondary objective selection provide repeatable variation. Six minutes of initial fuel and
two resupply points make the first balance pass deliberately generous. Mission pacing and material
resistance require playtesting after combat presentation is integrated.

Existing callers that omit `version` retain `1.0.0` behavior. New runtime deployments select
the exported `LATEST_GENERATOR_VERSION` explicitly. Mission IDs and seeded source metadata
identify the generator version. Unsupported versions are rejected before world construction.
The legacy and current versions share deterministic assembly code while retaining version-specific
placement and target-selection streams. `VARIED_GENERATOR_VERSION` identifies published 1.1 content,
`PATROL_GENERATOR_VERSION` pins published 1.2 content, `RIDGE_GENERATOR_VERSION` identifies 1.3,
`HALF_RESOLUTION_GENERATOR_VERSION` identifies 1.4, and `QUARTER_RESOLUTION_GENERATOR_VERSION`
identifies 1.5. `DETAIL_HALF_GENERATOR_VERSION` identifies 1.6 and
`DETAIL_QUARTER_GENERATOR_VERSION` identifies 1.7. `AERIAL_FINE_GENERATOR_VERSION` identifies 1.8 and
`AERIAL_EXTRA_FINE_GENERATOR_VERSION` identifies 1.9. `GROUND_FINE_GENERATOR_VERSION` identifies 1.10 and
`GROUND_EXTRA_FINE_GENERATOR_VERSION` identifies 1.11.
`STRATEGIC_FINE_GENERATOR_VERSION` identifies 1.12 and `STRATEGIC_EXTRA_FINE_GENERATOR_VERSION` identifies
1.13. `LATEST_GENERATOR_VERSION` selects the strategic-family-capable half-unit 1.12 world while 1.13 remains
the explicit extra-fine comparison.
Immutable compatibility fixtures protect previous behavior.

Versions `1.22.0` (Fine) and `1.23.0` (Extra fine) are opt-in forest deployments. They wrap the
exact `1.18.0`/`1.19.0` camp layouts, equipment and mission positions with a woodland palette,
then add fourteen deterministic grove clusters, including two staging-area groves. The initial bounded
budget is 88 stepped conifers and 32 low shrubs. Placement uses a finite deterministic attempt
budget and gracefully retains the accepted detail on unusually constrained seeds rather than
invalidating the sortie. Coherent lighter understory patches distinguish grove floors from
the brighter mossy terrain without changing terrain geometry or protected operational routes.
Each plant is a separate rooted, face-connected authoritative structure: Fine trees are limited
to 512 cells and Extra-fine trees to 4,096, while shrubs are limited to 32/256 cells. Spawn,
extraction, objectives, supplies, camp bounds, patrol roads and direct mission/combat approaches
remain clear. Forest mission IDs use `forest-sortie-v122-*` or `forest-sortie-v123-*`; seeded
source identity retains the compatibility generator ID and pins the new version. The exported
`isForestGenerator` helper identifies these versions. Historical latest aliases deliberately
remain the desert-detail `1.20.0`/`1.21.0` pair until forest performance and playability evidence
supports changing deployment defaults.

Versions `1.24.0` (desert Fine), `1.25.0` (desert Extra fine), `1.26.0` (forest Fine) and
`1.27.0` (forest Extra fine) add the first opt-in expanded battlefield. The authoritative physical
world is 256×32×256 units, four times the horizontal area of compact sorties, while aircraft,
weapons, installations and voxel edge lengths retain their established physical scale. The generator
extends the deterministic terrain field continuously and spreads the existing mission sites across the
larger area without duplicating the encounter roster.

Expanded sites are joined by a destructible, graded road network at least five units wide. Access roads
join the existing level patrol loop without changing its support height and approach the warehouse through
a cardinal gate. The warehouse perimeter consists of short, separately owned and terrain-anchored fence
panels, leaving four broad open gates with one connected warehouse approach. Roads, gate approaches, mission pads and patrol
corridors are protected from later desert or forest vegetation placement. Generator version remains the
sole persisted size identity, so existing compact save and link contracts require no migration. The
`isExpandedGenerator` helper identifies the expanded versions, while historical latest aliases and all
published compact outputs remain unchanged.
Expanded vegetation uses a bounded two-times compact budget: forest deployments place up to 176 trees and
64 shrubs across 24 groves, while desert shrubs, grass and rock targets retain their seeded ranges at twice
the compact count.

Versions `1.28.0`–`1.31.0` extend expanded desert Fine, desert Extra fine, forest Fine and forest Extra fine respectively with fixed-level hydrology. `GeneratedSortie.waterBodies` contains immutable `WaterBody` descriptors with integer world-space row spans. The generation pass protects operational sites, creates solid beds and banks, installs supported destructible bridges along roads, and reserves water footprints during vegetation placement. These and subsequent installation versions generate water. Save restoration regenerates the exact water metadata from the seed and generator version. See [ADR 0019](../../docs/adr/0019-versioned-battlefield-hydrology.md).

Run checks through the repository container workflow after integration:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/generation check
```

Versions `1.32.0`–`1.35.0` add a military airfield and a ground base to the expanded hydrology worlds. Each site has deterministic dry bounds, a paved connector to the existing road network, independent voxel structure ownership, and an existing required stationary threat on an open defense pad. Site templates rotate in quarter turns, and a shorter runway/compact base template provides a bounded fallback when the existing network and water leave less free space. `GeneratedSortie.installations` describes site bounds, access road, module IDs and objective target ID. The generator excludes vegetation from the complete site and connector, registers installation-specific material IDs 20–24, and retains the original mission, supply and resource contracts. Historical generators retain their existing layouts and palettes. See [ADR 0020](../../docs/adr/0020-versioned-military-installations.md).

Versions `1.36.0`–`1.39.0` wrap the corresponding expanded installation generators with four bounded, connected explosive props. Palette IDs 25–27 provide fuel cladding, hazard markings and ammunition-store cladding. Each site's two structures have dry, level footprints clear of the runway, taxiway, modules and full actor footprints, with nearby placement for deterministic chain reactions. Matching registered structure IDs appear in `combat.explosives` and the installation's structure list. Rules 1.12 define ignition and detonation behavior; previous versions retain their published worlds and metadata. [ADR 0021](../../docs/adr/0021-versioned-explosive-infrastructure.md).

Versions `1.40.0`–`1.43.0` add independent airfield and ground-base operations to the same four biome and density combinations. Each site keeps its original required target and gains two explicitly equipped defenders. Destroying all three site defenders unlocks a site-specific rescue or intelligence retrieval objective on the next simulation tick. Interaction footprints are dry, level, clear of structures and road materials, contained by the installation bounds, and reserved ten world units from explosive geometry. The original optional patrols, aircraft, supplies, terrain, water and installation structures remain present. Historical generator identities and default explosive placement behavior remain unchanged.

Versions `1.44.0`–`1.47.0` add one optional two- or three-vehicle road convoy to the four
operation biome and density combinations. Generation captures the original connected road network
before operation objectives replace its historical landmark, including the exact half-unit-corrected
installation access roads. It then validates 48–160 world-unit open runs against the completed terrain,
water, actors, player and interaction pads, site reservations, modules and vegetation using the same support evaluator as runtime.
Unsafe or overly steep spans split the network; water is accepted only where an intact dry deck supports
the full vehicle footprint, and safe river crossings rank ahead of ordinary road runs. The convoy uses
existing UAZ-469, BTR-80 and BMP-2 equipment and combat profiles, remains outside mission targets and
does not alter supplies or player resources. When no feasible minimum run exists, the operation
remains playable without a convoy. Published `1.40.0`–`1.43.0` output remains unchanged.

Version `1.48.0` is an explicit desert Fine experiment with a continuous 512×32×512 physical
battlefield backed by a 1024×64×1024 authoritative half-unit voxel grid. It spreads the existing
mission landmarks across the larger extent while retaining established physical sizes for aircraft,
weapons, structures, roads and vehicles. Hydrology crosses all 512 rows, military installations occupy
separate large-map sectors, and the complete operation, explosive infrastructure and bounded optional
convoy pipeline remains active. Desert detail uses a bounded three-times compact placement budget.
`isLargeBattlefieldGenerator` identifies this version. Existing defaults and published generators remain
unchanged while renderer and native-GPU measurements determine whether this size becomes a normal option.

Versions `1.49.0`–`1.52.0` preserve the four 256-unit convoy profiles and add one finite cargo
contract to the convoy leader when a safe convoy exists. Disabling that carrier can create the stable
`supply-convoy-cargo` cache with 30 seconds of fuel, 30 cannon rounds and one rocket. Spawn,
extraction and recovery footprints retain their authored clearance. Sorties without a safe convoy
remain unchanged and receive no cargo opportunity. `isCargoGenerator` identifies these exact
identities; the compact defaults and the experimental `1.48.0` identity remain unchanged.

Versions `1.53.0`–`1.56.0` wrap those four cargo profiles with an optional defended-airfield
response. When the existing runway or apron contains a deterministic dry, level and vertically open
launch site, the existing `helicopter-patrol` actor is parked there and retains its armor, aircraft
protection, weapon and actor identity. Damaging that aircraft or any of the airfield operation's three
required ground defenders starts a 360-tick scramble delay. The three-unit launch footprint remains
clear of operation hover pads, actors, supplies, explosive blast envelopes and the complete convoy
corridor; the resulting four-waypoint patrol is inset within the airfield and begins at the launch pad.
Candidate search is finite and does not grade or reserve new terrain. If no complete pad and route pass
validation, generation preserves the ordinary airborne patrol and omits response metadata without
changing actor count, objectives or voxel allocation. `isAirfieldResponseGenerator` identifies exactly
these four profiles; all published identities through `1.52.0`, compact defaults and `1.48.0` remain
unchanged.

Version `1.57.0` turns the exact `1.48.0` 512-unit desert Fine battlefield into an explicit Large
operations profile. Before cargo and airfield-response selection, it inspects at most 256 deterministic
candidate pair arrangements in each map half along the installations' authored access roads, adding at
most one atomic UAZ-469 and Igla/Strela garrison pair per half. Candidates use the runtime's complete
square-footprint cells (including corners), requiring dry, level support and empty vertical volume, and
keep the entire footprint in its map half and clear of structures, installation bounds,
existing actors, supplies, explosive blast envelopes, mission pads, a conservative 50-unit player
spawn and extraction area, and the complete selected convoy corridor. An infeasible pair is omitted as
a unit without terrain edits, new structures, objectives, resources, routes or respawning.
`isLargeOperationsGenerator` identifies exactly `1.57.0`; the experimental
`isLargeBattlefieldGenerator` predicate remains exact to `1.48.0`, and all earlier identities and
defaults remain unchanged.
