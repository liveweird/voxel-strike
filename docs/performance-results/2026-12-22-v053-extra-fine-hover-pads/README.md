# v0.53 Expanded Desert Extra fine hover pads

Generator 1.63 brings wider installation recovery pads to the existing 256×32×256 Desert Extra fine battlefield at 0.25-unit voxels. Rules 1.24 reuse historical Expanded rules 1.17 flight, combat, interaction and resource budgets. Earlier Fine and Extra fine generation/save identities remain available.

The shared planner resolves coordinates using the world's voxel size. The physical 9×9 flat core, complete 13×13 square rotor envelope, maximum two-unit upward grading, and 512 bounded candidate placements per site are unchanged. Extra fine cells have one eighth the physical volume of Fine cells, so the total write cap scales from 4,096 to 32,768 for the same maximum physical grading volume. Existing water, road, owned structure, actor footprint, route, supply, explosives and mission reservations are enforced, with original pickup and terrain retained if a site cannot fit. The exact complete historical 1.54 pipeline supplies captured pre-operation roads, original assets and convoy cargo exclusions, refreshed when a pickup moves.

## Representative placement and density cost

The eight representative Extra fine seeds accepted both sites (16/16) without relaxing placement or safety limits. The probe compared full prior and new generated worlds to measure distinct voxels whose material changed and the occupied delta. The planner separately caps the ordered edit batch at 32,768 entries, including any repeated top-surface write.

| Seed       | Rescue (x, y, z)   | Retrieve (x, y, z) | Changed voxels | Occupied delta |
| ---------- | ------------------ | ------------------ | -------------- | -------------- |
| 0          | 226.5, 4.25, 212.5 | 86.5, 7.25, 204.5  | 6,199          | 6,130          |
| 5          | 210.5, 6.75, 198.5 | 244.5, 5.75, 12.5  | 7,875          | 7,735          |
| 8          | 236.5, 4, 200.5    | 192.5, 8, 86.5     | 5,034          | 4,907          |
| 11         | 70.5, 4.75, 66.5   | 194.5, 6.25, 40.5  | 11,325         | 11,299         |
| 42         | 40.5, 6, 88.5      | 232.5, 5.75, 114.5 | 3,410          | 2,922          |
| 43         | 212.5, 7, 112.5    | 64.5, 5, 200.5     | 4,494          | 2,966          |
| 67         | 228.5, 4.5, 212.5  | 18.5, 6.5, 134.5   | 4,735          | 4,640          |
| 4294967295 | 106.5, 4.25, 214.5 | 248.5, 5, 20.5     | 5,464          | 5,460          |

The full comparison probe took 342 seconds. Its process RSS ranged from approximately 508 MiB to 1.55 GiB while holding and comparing two complete high-density worlds with roughly 22.5 million occupied voxels each. This is a generation/test workload, separate from the interactive single-world renderer. The exact pre-refactor 1.54 seed-42 metadata and voxel fingerprints are pinned along with its 22,521,148 occupied voxels.

The focused Extra fine suite passed 11 tests. Historical/shared planner coverage passed 39 tests, retaining the exact 1.53/1.59/1.61/1.62 identities and placements, and the registry suite passed 24 cases. Independent static review confirmed the density conversion, edit-budget scaling, exact profile gate, reservations, historical compatibility and application routing without actionable code findings.

## Ordinary flight and replay

The shared normal-command regression exercises Large 1.59, Expanded Desert Fine 1.61, Expanded Forest Fine 1.62 and Expanded Desert Extra fine 1.63 seed-42 Relaxed sorties. Each deliberately approaches the unlocked recovery targets 2.1 units from center, enables interaction only within the measured 1.7–2.5-unit horizontal band and checks low-hover clearance. All four passed, completing both pickups and extraction and restoring their exact snapshots, world statistics and airfield response. The Extra fine case took 59.9 seconds in the recorded container run.

## Ordinary keyboard and pointer browser acceptance

The seed-42 Extra fine Chromium candidate used ordinary controls to clear all three airfield defenders and rescue the crew while the existing enemy helicopter was airborne. The interaction remained within the measured 1.7–2.5-unit horizontal band. The completion HUD showed approximately (42.9, 88.6) relative to the pickup (40.5, 88.5), 3.3 m clearance, zero speed and Low hover. The terrain detail selector displayed Extra (0.25). The full browser case passed in 1.5 minutes. [Secured crew on Extra fine terrain](extra-fine-wide-hover-pad-secured.png).

## Reference sorties

All 24 calibrated Extra fine cases across the eight seeds and three difficulties completed successfully, with both upgraded landmarks in every case (48 of 48). Compared with the published 1.54 sweep, minimum remaining armor was 40 (previously 43), fuel 5,495 ticks (previously 5,757), cannon ammunition 27 (previously 31), and the longest completion was 2,902 ticks (previously 3,064). Existing Expanded resource tuning remains viable across these reference inputs. All cases retain the exact recovery objective IDs and coordinate correspondence. The shared validator accepts the original 3.5 radius for genuine safe per-site fallback and 9.25 for an upgraded pad. [Complete reference sweep](reference-sweeps/1.63.0-24.json).

## Matched 256-unit Extra fine CPU workloads

The project container uses Linux arm64, Node 24.24.0, Babylon NullEngine and Havok WASM. Both actual seed-42 Extra fine fixtures use the same eager geometry and residency traversal, reference pilot and explosive-chain seed.

| Generator | Generation and adapter | Eager startup | Occupied voxels | Reference step p95 / p99 |
| --------- | ---------------------- | ------------- | --------------- | ------------------------ |
| 1.54      | 21,445 ms              | 3,045 ms      | 22,521,148      | 8.66 / 17.36 ms          |
| 1.63      | 25,849 ms              | 3,680 ms      | 22,524,070      | 10.16 / 20.12 ms         |

Both allocate 37,912,576 authoritative voxel bytes with 172 structures. The seed-42 update adds 2,922 occupied cells; the surface cache increases from 1,116,160 to 1,120,256 bytes. Both retain 372 initial and 396 returned resident meshes and 12 initial threats. Observed peak projectiles were four and six respectively. Both explosive pairs detonated and the reference flights completed. The single observed p99 authoritative step rises by 2.76 ms; these individual timings were collected under concurrent container work and do not establish native GPU frame timing. Extra fine remains optional and Fine is recommended for the heavier battlefield workloads until native evaluation is available. [Complete CPU report](extra-fine-wide-hover-pads-cpu.json).
