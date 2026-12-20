import type { CombatEvent, FlightInput, WorldVector3 } from '@voxel-strike/contracts';

import { stepFlightWithImpact } from '../flight.js';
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
    if (threat.aerial) {
      advanceAerialThreat(threat, state.flight.position, tick, environment, config, emit);
      if (threat.armor <= 0) continue;
    } else if (!hasCurrentSupport(threat, environment, config)) {
      destroyUnsupportedThreat(threat, emit);
      continue;
    }

    if (threat.patrol && threat.windupTicksRemaining === 0) {
      advanceGroundPatrol(threat, environment, config);
    }

    const attack = threat.attackConfig;
    if (!attack) {
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
      continue;
    }

    const playerPosition = state.flight.position;
    const canSeePlayer =
      distanceBetween(threat.position, playerPosition) <= attack.detectionRange &&
      hasExplosionLineOfSight(environment, threat.position, playerPosition);
    if (!canSeePlayer || (threat.aerial && threat.aerial.phase !== 'engage') || tick < threat.readyAtTick) {
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
      continue;
    }

    threat.aimingAt = { ...playerPosition };
    if (threat.windupTicksRemaining === 0) {
      threat.windupTicksRemaining = attack.windupTicks;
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
      velocity: addScaled({ x: 0, y: 0, z: 0 }, direction, attack.projectileSpeedPerTick),
      ticksRemaining: attack.projectileLifetimeTicks,
    });
    threat.readyAtTick = tick + attack.cooldownTicks;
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

function advanceAerialThreat(
  threat: MutableThreat,
  playerPosition: Readonly<WorldVector3>,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: (event: EventPayload) => void,
): void {
  const aerial = threat.aerial;
  const tuning = config.aerial;
  if (!aerial || !tuning) return;

  const home = aerial.waypoints[0]!;
  const playerDistance = distanceBetween(threat.position, playerPosition);
  const canSeePlayer =
    playerDistance <= config.threat.detectionRange &&
    hasExplosionLineOfSight(environment, threat.position, playerPosition);
  const distanceFromHome = Math.hypot(threat.position.x - home.x, threat.position.z - home.z);

  if (aerial.phase === 'patrol' && canSeePlayer) {
    aerial.phase = 'engage';
    aerial.engagementTicks = 0;
    aerial.lineOfSightLossTicks = 0;
  } else if (aerial.phase === 'engage') {
    aerial.engagementTicks += 1;
    aerial.lineOfSightLossTicks = canSeePlayer ? 0 : aerial.lineOfSightLossTicks + 1;
    if (
      aerial.engagementTicks >= tuning.engagementTicks ||
      aerial.lineOfSightLossTicks >= tuning.lineOfSightLossTicks ||
      distanceFromHome >= tuning.leashDistance
    ) {
      aerial.phase = 'return';
      aerial.engagementTicks = 0;
      aerial.lineOfSightLossTicks = 0;
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
    }
  } else if (distanceFromHome <= tuning.returnArrivalDistance) {
    aerial.phase = 'patrol';
    aerial.nextWaypointIndex = 1;
  }

  const movementTarget = getAerialMovementTarget(threat, playerPosition, tuning);
  const movement = movementTarget
    ? normalizedHorizontalDirection(threat.position, movementTarget)
    : { x: 0, z: 0 };
  const aimTarget = aerial.phase === 'engage' ? playerPosition : movementTarget;
  const aim = aimTarget ? normalizedHorizontalDirection(threat.position, aimTarget) : movement;
  const input: FlightInput = {
    move: movement,
    aim,
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  };
  const result = stepFlightWithImpact(aerial.flight, input, environment, tuning.flight);
  aerial.flight = result.snapshot;
  threat.position = { ...result.snapshot.position };

  if (result.impact) {
    // A patrol that repeatedly selects an obstructed leg must not become a permanent blocked loop.
    if (aerial.phase === 'patrol') {
      aerial.nextWaypointIndex = (aerial.nextWaypointIndex + 1) % aerial.waypoints.length;
    } else if (aerial.phase === 'engage') {
      aerial.phase = 'return';
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
    } else {
      aerial.phase = 'patrol';
      aerial.nextWaypointIndex = 1;
    }
  }

  if (aerial.phase === 'patrol') {
    const waypoint = aerial.waypoints[aerial.nextWaypointIndex]!;
    if (
      Math.hypot(threat.position.x - waypoint.x, threat.position.z - waypoint.z) <=
      tuning.waypointArrivalDistance
    ) {
      aerial.nextWaypointIndex = (aerial.nextWaypointIndex + 1) % aerial.waypoints.length;
    }
  }

  if (result.impact && tick >= aerial.collisionDamageReadyAtTick) {
    const damage = Math.min(
      tuning.collisionDamage.maxDamage,
      Math.round(
        (result.impact.speed - tuning.collisionDamage.minimumSpeed) * tuning.collisionDamage.damagePerSpeed,
      ),
    );
    if (damage > 0) {
      const actual = Math.min(threat.armor, damage);
      threat.armor -= actual;
      emit({
        type: 'damage-applied',
        targetId: threat.id,
        amount: actual,
        armorRemaining: threat.armor,
      });
      aerial.collisionDamageReadyAtTick = tick + tuning.collisionDamage.graceTicks;
      if (threat.armor === 0) destroyThreat(threat, emit);
    }
  }
}

function getAerialMovementTarget(
  threat: MutableThreat,
  playerPosition: Readonly<WorldVector3>,
  tuning: NonNullable<CombatConfig['aerial']>,
): Readonly<{ x: number; z: number }> | undefined {
  const aerial = threat.aerial;
  if (!aerial) return undefined;
  if (aerial.phase === 'patrol') return aerial.waypoints[aerial.nextWaypointIndex];
  if (aerial.phase === 'return') return aerial.waypoints[0];
  const distance = Math.hypot(playerPosition.x - threat.position.x, playerPosition.z - threat.position.z);
  if (distance > tuning.standoffDistance + tuning.standoffTolerance) return playerPosition;
  if (distance < tuning.standoffDistance - tuning.standoffTolerance) {
    return {
      x: threat.position.x * 2 - playerPosition.x,
      z: threat.position.z * 2 - playerPosition.z,
    };
  }
  return undefined;
}

function normalizedHorizontalDirection(
  from: Readonly<{ x: number; z: number }>,
  to: Readonly<{ x: number; z: number }>,
): { x: number; z: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dz);
  return length > 0 ? { x: dx / length, z: dz / length } : { x: 0, z: 0 };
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
    if (threat.groundFootprintRadius !== undefined) {
      return everyFootprintCell(
        threat.position,
        threat.position,
        threat.groundFootprintRadius,
        environment,
        (surface) => surface >= threat.supportHeight - config.threat.supportTolerance,
      );
    }
    const surface = environment.surfaceHeight(threat.position.x, threat.position.z);
    return surface !== undefined && surface >= threat.supportHeight - config.threat.supportTolerance;
  }
  return everyFootprintCell(
    threat.position,
    threat.position,
    threat.groundFootprintRadius ?? threat.radius,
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
    threat.groundFootprintRadius ?? threat.radius,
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
  destroyThreat(threat, emit);
}

function destroyThreat(threat: MutableThreat, emit: (event: EventPayload) => void): void {
  threat.armor = 0;
  threat.aimingAt = null;
  threat.windupTicksRemaining = 0;
  emit({ type: 'actor-destroyed', targetId: threat.id });
}
