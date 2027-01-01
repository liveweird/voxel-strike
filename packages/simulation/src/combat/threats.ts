import type { CombatEvent, FlightInput, WorldVector3 } from '@voxel-strike/contracts';

import { stepFlightWithImpact } from '../flight.js';
import { clamp, normalizeAngle } from '../math.js';
import { updateAerialHitPose } from './aircraft-pose.js';
import { resolveAirfieldResponse, updateAirfieldAircraft } from './airfield-response.js';
import { addScaled, directionBetween, distanceBetween } from './intersections.js';
import { activeRelayTarget, MISSILE_LOCK_TICKS } from './missile-targeting.js';
import { evaluateRoadConvoySupport, roadConvoySweepIsSupported } from './road-convoy.js';
import type { CombatConfig, CombatEnvironment, CombatState, MissileTarget, MutableThreat } from './types.js';
import { hasExplosionLineOfSight } from './weapons.js';
import { advanceThreatMuzzle, threatOrigin } from './muzzles.js';

type WithoutEventEnvelope<Event> = Event extends CombatEvent
  ? Omit<Event, 'formatVersion' | 'tick' | 'sequence' | 'eventId'>
  : never;
type EventPayload = WithoutEventEnvelope<CombatEvent>;
type EventEmitter = (event: EventPayload, formatVersion?: '1.0.0' | '2.0.0') => void;

/** Updates threats after player weapons, so destroyed threats never move or fire. */
export function updateThreats(
  state: CombatState,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): void {
  for (const threat of [...state.threats].sort((a, b) => a.id.localeCompare(b.id))) {
    if (threat.defensePhase === 'waiting' || threat.defensePhase === 'retired') continue;
    if (threat.armor <= 0) continue;
    const aerialMissileLoadout =
      config.missileTargeting && threat.aerial && threat.hostileWeapon === 'air-to-air-missile';
    const relay =
      aerialMissileLoadout && (threat.aerial!.relayMissilesLaunched ?? 0) < 2
        ? activeRelayTarget(state)
        : undefined;
    const previousPosition = threat.position;
    if (threat.aerial) {
      if (updateAirfieldAircraft(state, threat, environment, config, emit)) {
        if (threat.armor > 0 && threat.position !== previousPosition) {
          updateAerialHitPose(threat, previousPosition);
        }
        continue;
      }
      advanceAerialThreat(threat, state.flight.position, tick, environment, config, emit, relay);
      if (threat.armor <= 0) continue;
    } else if (threat.roadTravel) {
      const route = state.roadRoutes.find(({ id }) => id === threat.roadTravel!.routeId)!;
      if (!evaluateRoadConvoySupport(route, threat.roadTravel.distance, environment).supported) {
        destroyUnsupportedThreat(threat, emit);
        continue;
      }
    } else if (!hasCurrentSupport(threat, environment, config)) {
      destroyUnsupportedThreat(threat, emit);
      continue;
    }

    const { x: oldX, y: oldY, z: oldZ } = threat.position;
    if (threat.patrol && threat.windupTicksRemaining === 0) {
      advanceGroundPatrol(threat, environment, config);
    }
    if (threat.roadTravel && threat.windupTicksRemaining === 0) {
      advanceRoadConvoy(threat, state, environment);
    }
    const pose = threat.aerial ? undefined : threat.weaponHitBoxes;
    if (pose && (threat.patrol || threat.roadTravel)) {
      const dx = threat.position.x - oldX;
      const dz = threat.position.z - oldZ;
      const travel = Math.hypot(dx, dz);
      if (travel > 0) {
        pose.yaw = normalizeAngle(Math.atan2(dx, dz));
        if (threat.roadTravel) pose.pitch = clamp(Math.atan2(oldY - threat.position.y, travel), -0.35, 0.35);
      }
    }

    // Commit the firing pose before sampling an aircraft's rails. Older rules
    // settled the pose after the attack and retain that tick order on replay.
    if (threat.aerial && threat.weaponMuzzles) updateAerialHitPose(threat, previousPosition);
    updateThreatAttack(threat, state, tick, aerialMissileLoadout, relay, environment, config, emit);
    if (threat.aerial && !threat.weaponMuzzles) updateAerialHitPose(threat, previousPosition);
  }
  resolveAirfieldResponse(state, tick, environment, config, emit);
}

function updateThreatAttack(
  threat: MutableThreat,
  state: CombatState,
  tick: number,
  aerialMissileLoadout: boolean | undefined,
  relay: MissileTarget | undefined,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): void {
  const attack = threat.attackConfig;
  if (!attack) {
    threat.aimingAt = null;
    threat.windupTicksRemaining = 0;
    return;
  }

  if (aerialMissileLoadout) {
    updateAerialMissileAttack(threat, state, tick, relay, environment, config, emit);
    return;
  }

  if (threat.burstShotsRemaining > 0) {
    if (tick >= threat.nextBurstShotAtTick && canLaunchHostileProjectile(state, config)) {
      launchTypedHostileProjectile(threat, state, environment, emit);
      threat.burstShotsRemaining -= 1;
      threat.nextBurstShotAtTick = tick + threat.hostileConfig!.burstIntervalTicks;
    }
    threat.aimingAt = null;
    threat.windupTicksRemaining = 0;
    return;
  }

  const playerPosition = state.flight.position;
  const canSeePlayer =
    distanceBetween(threat.position, playerPosition) <= attack.detectionRange &&
    hasExplosionLineOfSight(environment, threat.position, playerPosition);
  if (!canSeePlayer || (threat.aerial && threat.aerial.phase !== 'engage') || tick < threat.readyAtTick) {
    threat.aimingAt = null;
    threat.windupTicksRemaining = 0;
    return;
  }

  threat.aimingAt = { ...playerPosition };
  const pose = threat.aerial ? undefined : threat.weaponHitBoxes;
  if (pose) {
    const heading = Math.atan2(playerPosition.x - threat.position.x, playerPosition.z - threat.position.z);
    if (threat.aimsAtRoot) pose.yaw = heading;
    else pose.swivelYaw = normalizeAngle(heading - pose.yaw);
  }
  if (threat.windupTicksRemaining === 0) {
    threat.windupTicksRemaining = attack.windupTicks;
    return;
  }
  threat.windupTicksRemaining -= 1;
  if (threat.windupTicksRemaining > 0) return;

  if (!canLaunchHostileProjectile(state, config)) return;

  if (threat.hostileWeapon && threat.hostileConfig) {
    launchTypedHostileProjectile(threat, state, environment, emit);
    threat.burstShotsRemaining = threat.hostileConfig.burstCount - 1;
    threat.nextBurstShotAtTick = tick + threat.hostileConfig.burstIntervalTicks;
    threat.readyAtTick = tick + threat.hostileConfig.cooldownTicks;
    threat.aimingAt = null;
    return;
  }

  const origin = threatOrigin(threat);
  const direction = directionBetween(origin, playerPosition);
  if (!direction) return;
  const projectileId = `enemy-round-${state.nextProjectileSequence++}`;
  state.projectiles.push({
    id: projectileId,
    ownerId: threat.id,
    kind: 'enemy-round',
    position: origin,
    velocity: addScaled({ x: 0, y: 0, z: 0 }, direction, attack.projectileSpeedPerTick),
    ticksRemaining: attack.projectileLifetimeTicks,
  });
  threat.readyAtTick = tick + attack.cooldownTicks;
  advanceThreatMuzzle(threat);
  threat.aimingAt = null;
  emit({
    type: 'weapon-fired',
    shooterId: threat.id,
    weapon: 'enemy-round',
    origin,
    direction,
    projectileId,
  });
}

function advanceRoadConvoy(threat: MutableThreat, state: CombatState, environment: CombatEnvironment): void {
  const travel = threat.roadTravel;
  if (!travel || travel.parked) return;
  const route = state.roadRoutes.find(({ id }) => id === travel.routeId);
  if (!route) throw new Error(`Prepared road route ${travel.routeId} is unavailable.`);
  const predecessor = state.threats
    .filter(
      (candidate) =>
        candidate.id !== threat.id &&
        candidate.roadTravel?.routeId === travel.routeId &&
        candidate.roadTravel.distance > travel.distance,
    )
    .sort((a, b) => a.roadTravel!.distance - b.roadTravel!.distance || a.id.localeCompare(b.id))[0];
  const queueLimit = predecessor ? predecessor.roadTravel!.distance - route.spacing : route.totalDistance;
  const proposedDistance = Math.min(route.totalDistance, queueLimit, travel.distance + route.speedPerTick);
  if (proposedDistance <= travel.distance) return;
  if (!roadConvoySweepIsSupported(route, travel.distance, proposedDistance, environment)) return;
  const support = evaluateRoadConvoySupport(route, proposedDistance, environment);
  if (!support.supported) return;
  travel.distance = proposedDistance;
  travel.parked = proposedDistance >= route.totalDistance;
  threat.position = {
    x: support.position.x,
    y: support.position.y + threat.radius,
    z: support.position.z,
  };
  threat.supportHeight = support.position.y;
}

function canLaunchHostileProjectile(state: CombatState, config: Readonly<CombatConfig>): boolean {
  return (
    state.projectiles.filter(({ ownerId }) => ownerId !== state.flight.playerId).length <
    config.threat.activeProjectileLimit
  );
}

function updateAerialMissileAttack(
  threat: MutableThreat,
  state: CombatState,
  tick: number,
  relay: MissileTarget | undefined,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): void {
  const aerial = threat.aerial!;
  const tuning = threat.hostileConfig!;
  const targetId = relay?.id ?? state.flight.playerId;
  const target = relay?.position ?? state.flight.position;
  const unguided = relay !== undefined && aerial.relayMissilesLaunched === 1;
  const origin = threatOrigin(threat, unguided);
  const direction = directionBetween(origin, target);
  const heading = aerial.flight.yawRadians;
  const hold = aerial.missileTargetId === targetId;
  const horizontal = direction ? Math.hypot(direction.x, direction.z) : 0;
  const inReticle =
    direction !== undefined &&
    direction.x * Math.sin(heading) + direction.z * Math.cos(heading) >=
      horizontal * Math.cos(((hold ? 28 : 18) * Math.PI) / 180);
  if (
    aerial.phase !== 'engage' ||
    tick < threat.readyAtTick ||
    !direction ||
    !inReticle ||
    distanceBetween(threat.position, target) > tuning.detectionRange ||
    !hasExplosionLineOfSight(environment, origin, target)
  ) {
    aerial.missileTargetId = undefined;
    threat.aimingAt = null;
    threat.windupTicksRemaining = 0;
    return;
  }

  aerial.missileTargetId = targetId;
  threat.aimingAt = { ...target };
  const remaining = unguided ? 0 : hold ? threat.windupTicksRemaining - 1 : MISSILE_LOCK_TICKS - 1;
  if (remaining > 0) {
    threat.windupTicksRemaining = remaining;
    return;
  }
  if (!canLaunchHostileProjectile(state, config)) {
    threat.windupTicksRemaining = unguided ? 0 : 1;
    return;
  }

  if (relay) {
    const weapon = unguided ? 'air-to-ground-rocket' : 'air-to-ground-missile';
    const projectileId = `${weapon}-${state.nextProjectileSequence++}`;
    state.projectiles.push({
      id: projectileId,
      ownerId: threat.id,
      kind: weapon,
      position: origin,
      velocity: addScaled({ x: 0, y: 0, z: 0 }, direction, tuning.projectileSpeedPerTick),
      ticksRemaining: tuning.projectileLifetimeTicks,
      damage: unguided ? 8 : 12,
      trajectory: unguided ? 'straight' : 'guided',
      turnRateRadiansPerTick: tuning.turnRateRadiansPerTick,
      guidanceTarget: relay,
    });
    aerial.relayMissilesLaunched = (aerial.relayMissilesLaunched ?? 0) + 1;
    advanceThreatMuzzle(threat, unguided);
    emit(
      {
        type: 'weapon-fired',
        shooterId: threat.id,
        weapon,
        origin,
        direction,
        projectileId,
      },
      '2.0.0',
    );
  } else {
    launchTypedHostileProjectile(threat, state, environment, emit);
  }
  aerial.missileTargetId = undefined;
  threat.aimingAt = null;
  threat.windupTicksRemaining = 0;
  threat.readyAtTick = tick + tuning.cooldownTicks;
}

function launchTypedHostileProjectile(
  threat: MutableThreat,
  state: CombatState,
  environment: CombatEnvironment,
  emit: EventEmitter,
): void {
  const weapon = threat.hostileWeapon;
  const tuning = threat.hostileConfig;
  if (!weapon || !tuning) throw new Error(`Typed hostile weapon tuning is unavailable for ${threat.id}.`);
  const target =
    tuning.trajectory === 'ballistic'
      ? {
          x: state.flight.position.x,
          y:
            environment.surfaceHeight(state.flight.position.x, state.flight.position.z) ??
            state.flight.position.y,
          z: state.flight.position.z,
        }
      : { ...state.flight.position };
  const origin = threatOrigin(threat);
  const direction = directionBetween(origin, target);
  if (!direction) return;
  const projectileId = `${weapon}-${state.nextProjectileSequence++}`;
  const velocity =
    tuning.trajectory === 'ballistic'
      ? ballisticVelocity(origin, target, tuning.projectileSpeedPerTick, tuning.gravityPerTick)
      : addScaled({ x: 0, y: 0, z: 0 }, direction, tuning.projectileSpeedPerTick);
  state.projectiles.push({
    id: projectileId,
    ownerId: threat.id,
    kind: weapon,
    position: origin,
    velocity,
    ticksRemaining: tuning.projectileLifetimeTicks,
    damage: tuning.projectileDamage,
    trajectory: tuning.trajectory,
    turnRateRadiansPerTick: tuning.turnRateRadiansPerTick,
    gravityPerTick: tuning.gravityPerTick,
    blastRadius: tuning.blastRadius,
  });
  threat.aimingAt = null;
  advanceThreatMuzzle(threat);
  // The session envelope upgrades only typed hostile launch and impact events.
  emit(
    {
      type: 'weapon-fired',
      shooterId: threat.id,
      weapon,
      origin,
      direction: directionBetween({ x: 0, y: 0, z: 0 }, velocity) ?? direction,
      projectileId,
    },
    '2.0.0',
  );
}

function ballisticVelocity(
  origin: Readonly<WorldVector3>,
  target: Readonly<WorldVector3>,
  horizontalSpeedPerTick: number,
  gravityPerTick: number,
): WorldVector3 {
  const dx = target.x - origin.x;
  const dz = target.z - origin.z;
  const horizontalDistance = Math.hypot(dx, dz);
  const flightTicks = Math.max(1, Math.ceil(horizontalDistance / horizontalSpeedPerTick));
  return {
    x: horizontalDistance === 0 ? 0 : (dx / horizontalDistance) * horizontalSpeedPerTick,
    y: (target.y - origin.y + (gravityPerTick * flightTicks * (flightTicks - 1)) / 2) / flightTicks,
    z: horizontalDistance === 0 ? 0 : (dz / horizontalDistance) * horizontalSpeedPerTick,
  };
}

function advanceAerialThreat(
  threat: MutableThreat,
  playerPosition: Readonly<WorldVector3>,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
  relay?: MissileTarget,
): void {
  const aerial = threat.aerial;
  const tuning = config.aerial;
  if (!aerial || !tuning) return;

  const home = aerial.waypoints[0]!;
  const playerDistance = distanceBetween(threat.position, playerPosition);
  const detectionRange = threat.hostileWeapon
    ? (threat.attackConfig?.detectionRange ?? config.threat.detectionRange)
    : config.threat.detectionRange;
  const canSeePlayer =
    playerDistance <= detectionRange && hasExplosionLineOfSight(environment, threat.position, playerPosition);
  const distanceFromHome = Math.hypot(threat.position.x - home.x, threat.position.z - home.z);

  if (relay) {
    aerial.phase = 'engage';
    aerial.engagementTicks = 0;
    aerial.lineOfSightLossTicks = 0;
  } else if (aerial.phase === 'patrol' && canSeePlayer) {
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
      aerial.missileTargetId = undefined;
    }
  } else if (distanceFromHome <= tuning.returnArrivalDistance) {
    aerial.phase = 'patrol';
    aerial.nextWaypointIndex = 1;
  }

  const attackPosition = relay?.position ?? playerPosition;
  const movementTarget = getAerialMovementTarget(threat, attackPosition, tuning);
  const movement = movementTarget
    ? normalizedHorizontalDirection(threat.position, movementTarget)
    : { x: 0, z: 0 };
  const aimTarget = aerial.phase === 'engage' ? attackPosition : movementTarget;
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
      aerial.missileTargetId = undefined;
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
    const water = environment.waterLevel?.(threat.position.x, threat.position.z);
    return (
      surface !== undefined &&
      surface >= (water ?? -Infinity) &&
      surface >= threat.supportHeight - config.threat.supportTolerance
    );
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
      const sampleX = (x + 0.5) * cellSize;
      const sampleZ = (z + 0.5) * cellSize;
      const surface = environment.surfaceHeight(sampleX, sampleZ);
      const water = environment.waterLevel?.(sampleX, sampleZ);
      if (surface === undefined || surface < (water ?? -Infinity) || !acceptsSurface(surface)) return false;
    }
  }
  return true;
}

function destroyUnsupportedThreat(threat: MutableThreat, emit: EventEmitter): void {
  destroyThreat(threat, emit);
}

function destroyThreat(threat: MutableThreat, emit: EventEmitter): void {
  threat.armor = 0;
  threat.aimingAt = null;
  threat.windupTicksRemaining = 0;
  emit({ type: 'actor-destroyed', targetId: threat.id });
}
