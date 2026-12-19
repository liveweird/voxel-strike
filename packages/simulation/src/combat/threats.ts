import type { CombatEvent } from '@voxel-strike/contracts';

import { addScaled, directionBetween, distanceBetween } from './intersections.js';
import type { CombatConfig, CombatEnvironment, CombatState, MutableThreat } from './types.js';
import { hasExplosionLineOfSight } from './weapons.js';

type WithoutEventEnvelope<Event> = Event extends CombatEvent
  ? Omit<Event, 'formatVersion' | 'tick' | 'sequence' | 'eventId'>
  : never;
type EventPayload = WithoutEventEnvelope<CombatEvent>;

/** Updates threats after player weapons, so destroyed threats never move or fire. */
export function updateThreats(
  state: CombatState,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: (event: EventPayload) => void,
): void {
  for (const threat of [...state.threats].sort((a, b) => a.id.localeCompare(b.id))) {
    if (threat.armor <= 0) continue;
    if (!hasCurrentSupport(threat, environment, config)) {
      destroyUnsupportedThreat(threat, emit);
      continue;
    }

    if (threat.patrol && threat.windupTicksRemaining === 0) {
      advanceGroundPatrol(threat, environment, config);
    }

    const playerPosition = state.flight.position;
    const canSeePlayer =
      distanceBetween(threat.position, playerPosition) <= config.threat.detectionRange &&
      hasExplosionLineOfSight(environment, threat.position, playerPosition);
    if (!canSeePlayer || tick < threat.readyAtTick) {
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
      continue;
    }

    threat.aimingAt = { ...playerPosition };
    if (threat.windupTicksRemaining === 0) {
      threat.windupTicksRemaining = config.threat.windupTicks;
      continue;
    }
    threat.windupTicksRemaining -= 1;
    if (threat.windupTicksRemaining > 0) continue;

    const activeEnemyRounds = state.projectiles.filter(({ kind }) => kind === 'enemy-round').length;
    if (activeEnemyRounds >= config.threat.activeProjectileLimit) continue;

    const direction = directionBetween(threat.position, playerPosition);
    if (!direction) continue;
    const projectileId = `enemy-round-${state.nextProjectileSequence++}`;
    state.projectiles.push({
      id: projectileId,
      ownerId: threat.id,
      kind: 'enemy-round',
      position: { ...threat.position },
      velocity: addScaled({ x: 0, y: 0, z: 0 }, direction, config.threat.projectileSpeedPerTick),
      ticksRemaining: config.threat.projectileLifetimeTicks,
    });
    threat.readyAtTick = tick + config.threat.cooldownTicks;
    threat.aimingAt = null;
    emit({
      type: 'weapon-fired',
      shooterId: threat.id,
      weapon: 'enemy-round',
      origin: { ...threat.position },
      direction,
      projectileId,
    });
  }
}

function advanceGroundPatrol(
  threat: MutableThreat,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  const patrol = threat.patrol;
  if (!patrol) return;
  const target = patrol.waypoints[patrol.nextWaypointIndex]!;
  const dx = target.x - threat.position.x;
  const dz = target.z - threat.position.z;
  const distance = Math.hypot(dx, dz);
  const reachesWaypoint = distance <= patrol.speedPerTick;
  const scale = reachesWaypoint ? 1 : patrol.speedPerTick / distance;
  const proposed = {
    x: reachesWaypoint ? target.x : threat.position.x + dx * scale,
    z: reachesWaypoint ? target.z : threat.position.z + dz * scale,
  };
  if (!hasFlatSweptSupport(threat, proposed, environment, config)) return;
  threat.position.x = proposed.x;
  threat.position.z = proposed.z;
  if (reachesWaypoint) {
    patrol.nextWaypointIndex = (patrol.nextWaypointIndex + 1) % patrol.waypoints.length;
  }
}

function hasCurrentSupport(
  threat: MutableThreat,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): boolean {
  if (!threat.patrol) {
    const surface = environment.surfaceHeight(threat.position.x, threat.position.z);
    return surface !== undefined && surface >= threat.supportHeight - config.threat.supportTolerance;
  }
  return everyFootprintCell(
    threat.position,
    threat.position,
    threat.radius,
    environment,
    (surface) => surface >= threat.supportHeight - config.threat.supportTolerance,
  );
}

function hasFlatSweptSupport(
  threat: MutableThreat,
  proposed: Readonly<{ x: number; z: number }>,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): boolean {
  return everyFootprintCell(
    threat.position,
    proposed,
    threat.radius,
    environment,
    (surface) => Math.abs(surface - threat.supportHeight) <= config.threat.supportTolerance,
  );
}

function everyFootprintCell(
  from: Readonly<{ x: number; z: number }>,
  to: Readonly<{ x: number; z: number }>,
  radius: number,
  environment: CombatEnvironment,
  acceptsSurface: (surface: number) => boolean,
): boolean {
  const minX = Math.min(from.x, to.x) - radius;
  const maxX = Math.max(from.x, to.x) + radius;
  const minZ = Math.min(from.z, to.z) - radius;
  const maxZ = Math.max(from.z, to.z) + radius;
  if (
    minX < environment.bounds.minX ||
    maxX > environment.bounds.maxX ||
    minZ < environment.bounds.minZ ||
    maxZ > environment.bounds.maxZ
  ) {
    return false;
  }
  const cellSize = environment.terrainCellSize ?? 1;
  for (let z = Math.floor(minZ / cellSize); z < Math.ceil(maxZ / cellSize); z += 1) {
    for (let x = Math.floor(minX / cellSize); x < Math.ceil(maxX / cellSize); x += 1) {
      const surface = environment.surfaceHeight((x + 0.5) * cellSize, (z + 0.5) * cellSize);
      if (surface === undefined || !acceptsSurface(surface)) return false;
    }
  }
  return true;
}

function destroyUnsupportedThreat(threat: MutableThreat, emit: (event: EventPayload) => void): void {
  threat.armor = 0;
  threat.aimingAt = null;
  threat.windupTicksRemaining = 0;
  emit({ type: 'actor-destroyed', targetId: threat.id });
}
