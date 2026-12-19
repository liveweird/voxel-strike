# ADR 0006 — Versioned ground patrols

Status: Accepted.

## Context

Generator 1.1 creates varied static encounters. A mobile ground scout adds an optional moving threat while preserving bounded deterministic simulation and the original minimum mission objectives. Published save streams must continue reconstructing their original terrain, actors and rules.

## Decision

Generator `1.2.0` and rules `1.2.0` introduce one scout with a four-waypoint loop, 45 armor, radius 1.25 and speed 0.06 world units per tick (3.6 units per second). The generator grades a flat, destructible road corridor before structure placement, chooses its starting corner and travel direction with a separate seeded stream, and retains the required pair of stationary turret targets and the field objective. The scout is optional.

Internal threat definitions carry a bounded `scout-loop` with 2–16 waypoints and speed at most 0.25 units per tick. The authoritative session validates bounds and route shape, copies the definitions and owns the next-waypoint cursor. The existing public threat snapshot carries the live position, armor and aiming state. Save format `2.0.0` and the serialized command/snapshot/event formats stay supported; the private route cursor is reconstructed by replay.

Threats validate current support after existing projectiles, player weapons and committed destruction. An unsupported scout is destroyed once before it can move or fire. A proposed move must stay on the original support level across the swept square footprint. A crater or obstacle blocks the move and retains the route cursor. The scout stops during a firing windup and can move during cooldown. It uses the established enemy projectile and difficulty tuning.

| Save format | Generator versions | Rules version | Difficulty |
| --- | --- | --- | --- |
| `1.0.0` | `1.0.0` | `1.0.0` | Implicit Standard |
| `2.0.0` | `1.0.0`, `1.1.0` | `1.1.0` | Explicit preset |
| `2.0.0` | `1.2.0` | `1.2.0` | Explicit preset |

New deployments select the 1.2 pair. Partial version links resolve their compatible counterpart, while exact incompatible pairs report an error. When a compatible local record exists, an invalid link restores it. Otherwise a protected preview preserves the original issue and waits for an explicit Save or Deploy before writing a local record.

## Consequences

- Historical generators and rules retain their explicit identities and regression fixtures.
- Ground movement follows the authoritative voxel terrain, independently of Havok's cosmetic fragment bodies.
- The model, tactical map and targeting indicators use the live authoritative scout position. Heading and wreck appearance remain presentation state.
- More complex navigation, pathfinding and vehicle physics can be evaluated when mission design requires them.
