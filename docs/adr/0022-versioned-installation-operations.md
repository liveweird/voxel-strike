# ADR 0022 — Versioned installation operations

Status: Accepted for the v0.40 technical preview.

## Context

Expanded battlefields now include two separate military installations, roads, water crossings and explosive props. Previously the same two required defense targets and one field pickup were dispersed across this geometry. The next increment should create meaningful site-level combat and recovery with a manageable resource budget and preserve deterministic replay.

## Decision

Expanded generators 1.40–1.43 pair exclusively with rules 1.13. Each site has three required defenses, including its original required target and two additional equipment-specific defenders. The airfield unlocks a crew rescue and the ground base unlocks intelligence retrieval. Either chain can be completed first. Existing optional threats, patrol, aircraft, supply identities and extraction remain part of the world. The new placement pass reserves the site interactions and defenders before adding paired explosive infrastructure. Registered prop placements respect explicit protected interaction footprints. Authoritative ground support and clear interaction space are validated across both physical voxel densities.

Mission definition schema revision 1.5 adds an optional label for each objective and an optional bounded, nonempty list of prerequisite destroy-objective IDs on rescue or retrieval. Semantic validation requires an existing destroy objective for each unique prerequisite. A shared `isObjectiveAvailable` helper accepts readonly objective definitions and progress. Prerequisite completion is captured before evaluating the tick's objective transitions, so an interaction cannot accrue progress until the tick after its defenses are cleared. Failure continues to take precedence and extraction requires every objective. Old definitions omit these fields and retain their behavior. Mission, save, and explosive snapshot format versions remain unchanged.

The HUD and map show each objective's label and availability, grey locked pickups, and expose interactions only when available. The new waypoint policy ranks the nearest available objective across both sites, with stable ID tie-breaking. Existing missions retain their published order. World markers read the same authoritative availability. The HUD uses compact mission rows to preserve map readability on smaller desktop viewports.

Rules 1.13 inherit flight, weapon, hostile and explosive behavior from 1.12 with a dedicated operations resource budget. The operations reference pilot uses ordinary fixed-tick commands, chooses weapons against the target's protection, follows available site objectives and can collect supply caches. The historical pilot and descriptors retain their behavior.

## Consequences

Multi-stage mission progression needs no new save state or timers beyond replay. Off-screen threats and destructible voxels remain authoritative. The scope is a bounded addition of actors to the current 256-unit battlefield, with measured workload and reference-sortie coverage preceding further expansion. Human difficulty and the native GPU workload remain playtest items. Convoy and reinforcement mechanics can be added as separately versioned content.
