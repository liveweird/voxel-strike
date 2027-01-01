import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  HOSTILE_COMBAT_FORMAT_VERSION,
  assertContract,
  validateContract,
  type CombatEvent,
  type CombatSnapshot,
  type ExplosiveKind,
  type HostileWeaponKind,
  type PlayerResources,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';

import { createFlightSnapshot, getFlightClearance, stepFlightWithImpact } from '../flight.js';
import { normalizeAngle } from '../math.js';
import { initializeAerialHitPose, updatePlayerHitPose } from './aircraft-pose.js';
import { DEFAULT_COMBAT_CONFIG } from './config.js';
import { cannonOrigin, launchOrigin, validateMuzzles } from './muzzles.js';
import {
  createAirfieldResponse,
  observeAirfieldTerrainRemoval,
  parkAirfieldAircraft,
  snapshotAirfieldResponse,
  validateAirfieldResponse,
} from './airfield-response.js';
import { cloneCargoDrops, updateCargoDrops } from './cargo.js';
import {
  COUNTERMEASURE_INTERCEPT_RADIUS,
  countIncomingProjectiles,
  processCountermeasureDeployment,
  pruneCountermeasureLocks,
  replenishCountermeasures,
} from './countermeasures.js';
import {
  ammoDropHasCapacity,
  createAmmoDrop,
  finishAmmoDropCollection,
  updateAmmoDrop,
} from './ammo-drop.js';
import { addScaled, directionBetween, distanceBetween, intersectSegmentSphere } from './intersections.js';
import {
  activeRelayTarget,
  GUIDED_AMMO_KEYS,
  missileAmmoResource,
  MISSILE_LOCK_TICKS,
  RELAY_HIT_RADIUS,
  resolveMissileTargetPosition,
  updateMissileTargeting,
} from './missile-targeting.js';
import {
  evaluateRoadConvoySupport,
  prepareRoadConvoyRoute,
  roadConvoyDirectionAtDistance,
} from './road-convoy.js';
import { updateSceneryFires } from './scenery-fire.js';
import { updateThreats } from './threats.js';
import {
  beginDefenseTick,
  createDefense,
  finishDefenseTick,
  snapshotDefense,
  validateDefense,
} from './defense.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  CombatFrame,
  CombatSession,
  CombatState,
  DestructionCommit,
  MutableProjectile,
  PreparedRoadConvoyRoute,
  ThreatAttackConfig,
  ThreatAttackProfileId,
  ThreatDefinition,
  ThreatProtectionClass,
} from './types.js';
import {
  findPlayerOrTerrainImpact,
  findWeaponImpact,
  hasExplosionLineOfSight,
  resolveAimDirection,
} from './weapons.js';

const RESOURCE_KEYS = ['armor', 'fuelTicks', 'cannonAmmo', 'rockets'] as const;
const RESUPPLY_RESOURCE_KEYS = [...RESOURCE_KEYS, ...GUIDED_AMMO_KEYS] as const;
const MAX_ACTORS = 1_024;
const MAX_COMBAT_DISTANCE = 4_096;
const MAX_COMBAT_TICKS = 216_000;
const MAX_DAMAGE = 1_000_000;
const MAX_PROJECTILES = 256;
const MAX_RESOURCE = 1_000_000_000;
const MAX_SPEED_PER_TICK = 256;
const MAX_EXPLOSIVES = 16;
const MAX_EXPLOSIVE_VOXELS = 4_096;
const MAX_ROAD_ROUTES = 64;
const MAX_CARGO_EXCLUDED_AREAS = 64;
const MAX_COUNTERMEASURE_CHARGES = 8;

export function createCombatSession(
  definition: CombatDefinition,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig> = DEFAULT_COMBAT_CONFIG,
): CombatSession {
  validateDefinition(definition, config);
  const preparedRoadRoutes = (definition.roadRoutes ?? []).map((route) =>
    prepareRoadConvoyRoute(route, environment),
  );
  validateRoadTravelRequirements(definition, preparedRoadRoutes, environment);
  validateConfig(config);
  validateThreatProfileRequirements(definition, config);
  validateAerialRequirements(definition, environment, config);
  validateExplosiveRequirements(definition, environment, config);
  validateAmmoDropRequirements(definition, environment, config);
  validateCountermeasureRequirements(definition, config);
  validateMissileGroundTargets(definition, environment, config);
  validateActorBounds(definition, environment, config);
  validateAirfieldResponse(
    definition.airfieldResponse,
    definition.threats ?? [],
    environment,
    config.aerial?.flight,
    MAX_COMBAT_DISTANCE,
    MAX_COMBAT_TICKS,
  );
  validateDefense(
    definition.defense,
    definition.threats ?? [],
    environment,
    MAX_COMBAT_DISTANCE,
    MAX_COMBAT_TICKS,
  );
  for (const {
    id,
    position: { x, z },
  } of definition.supplies ?? []) {
    const water = environment.waterLevel?.(x, z);
    if (water !== undefined && (environment.surfaceHeight(x, z) ?? -Infinity) < water) {
      throw new RangeError(`Supply ${id} must start on dry ground.`);
    }
  }
  if (definition.flightSpawn.playerId !== definition.playerId) {
    throw new RangeError('Combat player identity must match the flight spawn.');
  }

  const sessionConfig = cloneCombatConfig(config);
  const combatFormatVersion =
    !sessionConfig.missileTargeting &&
    definition.explosives === undefined &&
    definition.ammoDrop === undefined &&
    definition.defense === undefined &&
    sessionConfig.sceneryFire === undefined &&
    sessionConfig.countermeasures === undefined &&
    sessionConfig.threat.playerHitBoxes === undefined
      ? sessionConfig.hostileWeapons === undefined
        ? CONTRACT_FORMAT_VERSION
        : HOSTILE_COMBAT_FORMAT_VERSION
      : EXPLOSIVE_COMBAT_FORMAT_VERSION;
  const playerFlight = createFlightSnapshot(definition.flightSpawn, environment, sessionConfig.flight);
  const playerHitBoxes = sessionConfig.threat.playerHitBoxes;
  if (playerHitBoxes) updatePlayerHitPose(playerHitBoxes, playerFlight, true);
  const state: CombatState = {
    flight: playerFlight,
    ...(playerHitBoxes ? { playerHitBoxes } : {}),
    resources: cloneResources(definition.resources),
    threats: [...(definition.threats ?? [])]
      .map((threat) => ({
        ...threat,
        ...(threat.weaponMuzzles
          ? { weaponMuzzles: structuredClone(threat.weaponMuzzles), nextMuzzleIndex: 0 }
          : {}),
        ...(threat.weaponHitBoxes ? { weaponHitBoxes: structuredClone(threat.weaponHitBoxes) } : {}),
        position: { ...threat.position },
        aimingAt: null,
        windupTicksRemaining: 0,
        readyAtTick: 1,
        supportHeight: threat.position.y - threat.radius,
        attackConfig: resolveThreatAttackConfig(threat.attackProfile, threat.hostileWeapon, sessionConfig),
        hostileConfig: resolveHostileWeaponConfig(threat.hostileWeapon, sessionConfig),
        burstShotsRemaining: 0,
        nextBurstShotAtTick: 1,
        patrol: threat.patrol
          ? {
              kind: threat.patrol.kind,
              waypoints: threat.patrol.waypoints.map((waypoint) => ({ ...waypoint })),
              speedPerTick: threat.patrol.speedPerTick,
              nextWaypointIndex: 1,
            }
          : undefined,
        roadTravel: threat.roadTravel
          ? {
              routeId: threat.roadTravel.routeId,
              distance: threat.roadTravel.initialDistance,
              parked:
                threat.roadTravel.initialDistance >=
                preparedRoadRoutes.find(({ id }) => id === threat.roadTravel!.routeId)!.totalDistance,
            }
          : undefined,
        aerial: threat.aerial
          ? {
              kind: threat.aerial.kind,
              waypoints: threat.aerial.waypoints.map((waypoint) => ({ ...waypoint })),
              nextWaypointIndex: 1,
              phase: 'patrol' as const,
              engagementTicks: 0,
              lineOfSightLossTicks: 0,
              collisionDamageReadyAtTick: playerFlight.tick + 1,
              flight: createFlightSnapshot(
                {
                  playerId: threat.id,
                  position: { ...threat.position },
                  tick: playerFlight.tick,
                },
                environment,
                sessionConfig.aerial!.flight,
              ),
            }
          : undefined,
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    projectiles: [],
    roadRoutes: preparedRoadRoutes,
    supplies: [...(definition.supplies ?? [])]
      .map((supply) => ({
        id: supply.id,
        position: { ...supply.position },
        radius: supply.radius,
        requiredInteractionTicks: supply.interactionTicks,
        interactionTicks: 0,
        collected: false,
        resources: { ...supply.resources },
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    cargoDrops: cloneCargoDrops(definition.cargoDrops ?? []),
    ammoDrop: createAmmoDrop(definition.ammoDrop, sessionConfig.ammoDrop, playerFlight.tick),
    ...(sessionConfig.sceneryFire ? { sceneryFires: [] } : {}),
    explosives: [...(definition.explosives ?? [])]
      .map((explosive) => {
        const initialVoxelCount = environment.structureVoxelCount!(explosive.id)!;
        return {
          id: explosive.id,
          kind: explosive.kind,
          position: { ...explosive.position },
          initialVoxelCount,
          remainingVoxelCount: initialVoxelCount,
          status: 'intact' as const,
          readyAtTick: null,
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id)),
    status: definition.resources.armor === 0 || definition.resources.fuelTicks === 0 ? 'failed' : 'active',
    failureReason:
      definition.resources.armor === 0
        ? 'armor-depleted'
        : definition.resources.fuelTicks === 0
          ? 'fuel-exhausted'
          : null,
    cannonReadyAtTick: 1,
    rocketReadyAtTick: 1,
    collisionDamageReadyAtTick: 1,
    nextProjectileSequence: 1,
    nextDetonationAtTick: 1,
    ...(sessionConfig.missileTargeting
      ? {
          missileTargeting: {
            mode: 'rocket' as const,
            target: null,
            acquiredTicks: 0,
            groundTargets: structuredClone(definition.missileGroundTargets ?? []),
          },
        }
      : {}),
    ...(sessionConfig.countermeasures
      ? {
          countermeasures: {
            charges: sessionConfig.countermeasures.initialCharges,
            maxCharges: sessionConfig.countermeasures.maxCharges,
            readyAtTick: playerFlight.tick + 1,
            decoy: null,
          },
        }
      : {}),
  };
  for (const threat of state.threats) {
    if (threat.weaponHitBoxes && !threat.aerial) {
      const { roadTravel, patrol, position } = threat;
      const next = patrol?.waypoints[1];
      if (roadTravel) {
        const route = state.roadRoutes.find(({ id }) => id === roadTravel.routeId)!;
        const direction = roadConvoyDirectionAtDistance(route, roadTravel.distance);
        threat.weaponHitBoxes.yaw = normalizeAngle(Math.atan2(direction.x, direction.z));
      } else if (next) {
        threat.weaponHitBoxes.yaw = normalizeAngle(Math.atan2(next.x - position.x, next.z - position.z));
      }
    }
    if (definition.airfieldResponse?.aircraftId === threat.id) {
      parkAirfieldAircraft(threat, definition.airfieldResponse);
    } else if (threat.aerial) {
      threat.position = { ...threat.aerial.flight.position };
    }
    if (threat.aerial) initializeAerialHitPose(threat);
  }
  state.airfieldResponse = createAirfieldResponse(definition.airfieldResponse, state.threats);
  state.defense = createDefense(definition.defense, state.threats);
  const capacities = cloneResources(definition.resourceCapacities);

  return {
    getSnapshot: () => snapshotOf(state, combatFormatVersion, sessionConfig, environment),
    getAirfieldResponse: () => snapshotAirfieldResponse(state.airfieldResponse, state.flight.tick),
    getClearance: () => getFlightClearance(state.flight, environment, sessionConfig.flight),
    step(command): CombatFrame {
      validateCommand(command, state);
      validateCountermeasureCommand(command, sessionConfig);
      if (
        !sessionConfig.missileTargeting &&
        (command.input.missileMode !== undefined || command.input.missileAimPoint !== undefined)
      ) {
        throw new RangeError('Guided missile input requires missile targeting combat tuning.');
      }
      const events: CombatEvent[] = [];
      const dirtyChunks = new Set<string>();
      const destructionCommits: DestructionCommit[] = [];
      let eventSequence = 0;
      const emit = (
        event: EventPayload,
        formatVersion:
          | typeof CONTRACT_FORMAT_VERSION
          | typeof HOSTILE_COMBAT_FORMAT_VERSION
          | typeof EXPLOSIVE_COMBAT_FORMAT_VERSION = CONTRACT_FORMAT_VERSION,
      ): void => {
        if (!Number.isSafeInteger(eventSequence)) {
          throw new RangeError('Combat event sequence exhausted the safe integer range.');
        }
        const sequence = eventSequence++;
        events.push({
          ...event,
          formatVersion,
          tick: command.tick,
          sequence,
          eventId: `${event.type}-${command.tick}-${sequence}`,
        } as CombatEvent);
      };
      const commitDestruction = (commit: DestructionCommit): void => {
        destructionCommits.push(cloneCommit(commit));
        for (const key of commit.dirtyChunks) dirtyChunks.add(key);
        if (commit.removedVoxels.length > 0) {
          observeAirfieldTerrainRemoval(
            state.airfieldResponse,
            commit.removedVoxels,
            environment.terrainCellSize ?? 1,
          );
          observeExplosiveDamage(state, environment, sessionConfig, command.tick, emit);
        }
      };

      const { snapshot: nextFlight, impact } = stepFlightWithImpact(
        state.flight,
        command.input.flight,
        environment,
        sessionConfig.flight,
      );
      state.flight = nextFlight;
      if (state.playerHitBoxes) updatePlayerHitPose(state.playerHitBoxes, nextFlight);
      state.resources.fuelTicks = Math.max(0, state.resources.fuelTicks - 1);
      if (impact) applyCollisionDamage(state, impact.speed, command.tick, sessionConfig, emit);

      const continuedDestruction = environment.continueDestruction();
      if (continuedDestruction) commitDestruction(continuedDestruction);
      processCountermeasureDeployment(state, command, environment, sessionConfig);
      beginDefenseTick(state, command.tick);
      advanceProjectiles(state, environment, sessionConfig, emit, commitDestruction);
      processCannon(state, command, environment, sessionConfig, emit, commitDestruction);
      processExplosiveDetonation(state, command.tick, environment, sessionConfig, emit, commitDestruction);
      if (state.sceneryFires && sessionConfig.sceneryFire) {
        updateSceneryFires(
          state.sceneryFires,
          destructionCommits,
          command.tick,
          sessionConfig.sceneryFire,
          environment,
        );
      }
      updateMissileTargeting(state, command, environment, sessionConfig);
      processRocketLaunch(state, command, environment, sessionConfig, emit);
      updateThreats(state, command.tick, environment, sessionConfig, emit);
      finishDefenseTick(state, command.tick, emit);
      updateCargoDrops(state, environment, sessionConfig, command.tick, destructionCommits);
      updateAmmoDrop(state, environment, sessionConfig, command.tick, destructionCommits);
      processSupplies(state, command, environment, sessionConfig, capacities, emit);
      finishAmmoDropCollection(state, sessionConfig, command.tick);
      applyFailure(state, emit);

      return {
        snapshot: snapshotOf(state, combatFormatVersion, sessionConfig, environment),
        events: events.map((event) => structuredClone(event)),
        dirtyChunks: [...dirtyChunks].sort(),
        destructionCommits,
      };
    },
  };
}

function processCannon(
  state: CombatState,
  command: SortieCommand,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
  commitDestruction: CommitDestruction,
): void {
  if (
    !command.input.flight.firePrimary ||
    state.resources.cannonAmmo <= 0 ||
    command.tick < state.cannonReadyAtTick
  )
    return;
  const origin = cannonOrigin(state.flight.position, state.playerHitBoxes, config);
  const direction = resolveAimDirection(
    environment,
    origin,
    command.input.aimPoint,
    state.flight.aimRadians,
    config.defaultAimDistance,
  );
  state.resources.cannonAmmo -= 1;
  state.cannonReadyAtTick = command.tick + config.cannon.cooldownTicks;
  emit({
    type: 'weapon-fired',
    shooterId: state.flight.playerId,
    weapon: 'cannon',
    origin,
    direction,
    projectileId: null,
  });
  const impact = findWeaponImpact(
    environment,
    origin,
    addScaled(origin, direction, config.cannon.range),
    state.threats,
  );
  if (!impact) return;
  emit({
    type: 'impact',
    weapon: 'cannon',
    position: impact.point,
    normal: impact.normal,
    targetId: impact.kind === 'threat' ? impact.threatId : null,
  });
  if (impact.kind === 'threat') {
    const threat = state.threats.find(({ id }) => id === impact.threatId);
    const damage =
      threat?.protectionClass === undefined || config.playerDamageByProtection === undefined
        ? config.cannon.damage
        : config.playerDamageByProtection[threat.protectionClass].cannon;
    damageThreat(state, impact.threatId, damage, emit);
  } else {
    commitDestruction(
      environment.destroyTerrain({
        center: impact.point,
        radius: config.cannon.terrainBlastRadius,
        strength: config.cannon.terrainBlastStrength,
      }),
    );
  }
}

function processRocketLaunch(
  state: CombatState,
  command: SortieCommand,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): void {
  if (!command.input.flight.fireSecondary) return;
  const targeting = state.missileTargeting;
  const ammoResource = missileAmmoResource(state.resources, targeting?.mode ?? 'rocket');
  const ammo = state.resources[ammoResource];
  if (
    ammo === undefined ||
    ammo <= 0 ||
    command.tick < state.rocketReadyAtTick ||
    state.projectiles.filter(({ ownerId }) => ownerId === state.flight.playerId).length >=
      config.rocket.activeLimit
  ) {
    return;
  }
  const guided = targeting !== undefined && targeting.mode !== 'rocket';
  const target = guided ? targeting.target : null;
  if (guided && (!target || targeting.acquiredTicks < MISSILE_LOCK_TICKS)) return;
  const origin = launchOrigin(state, config, guided);
  const direction = target
    ? directionBetween(origin, target.position)
    : resolveAimDirection(
        environment,
        origin,
        command.input.aimPoint,
        state.flight.aimRadians,
        config.defaultAimDistance,
      );
  if (!direction) return;
  const kind =
    targeting?.mode === 'guided-a2a'
      ? 'air-to-air-missile'
      : targeting?.mode === 'guided-a2g'
        ? 'air-to-ground-missile'
        : 'rocket';
  const id = `${kind}-${state.nextProjectileSequence++}`;
  state.projectiles.push({
    id,
    ownerId: state.flight.playerId,
    kind,
    position: origin,
    velocity: addScaled({ x: 0, y: 0, z: 0 }, direction, config.rocket.speedPerTick),
    ticksRemaining: config.rocket.lifetimeTicks,
    ...(target
      ? {
          trajectory: 'guided' as const,
          turnRateRadiansPerTick: 0.1,
          guidanceTarget: structuredClone(target),
        }
      : {}),
  });
  state.resources[ammoResource] = ammo - 1;
  if (config.playerMuzzles) {
    if (guided)
      state.nextMissileIndex = ((state.nextMissileIndex ?? 0) + 1) % config.playerMuzzles.missiles.length;
    else state.nextRocketIndex = ((state.nextRocketIndex ?? 0) + 1) % config.playerMuzzles.rockets.length;
  }
  state.rocketReadyAtTick = command.tick + config.rocket.cooldownTicks;
  emit(
    {
      type: 'weapon-fired',
      shooterId: state.flight.playerId,
      weapon: kind,
      origin,
      direction,
      projectileId: id,
    },
    kind === 'rocket' ? CONTRACT_FORMAT_VERSION : HOSTILE_COMBAT_FORMAT_VERSION,
  );
}

function advanceProjectiles(
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
  commitDestruction: CommitDestruction,
): void {
  const survivors: MutableProjectile[] = [];
  for (const projectile of [...state.projectiles].sort((a, b) => a.id.localeCompare(b.id))) {
    const { kind } = projectile;
    const typed = kind !== 'rocket' && kind !== 'enemy-round';
    const playerProjectile = projectile.ownerId === state.flight.playerId;
    const relayProjectile = !playerProjectile && projectile.guidanceTarget?.kind === 'relay';
    const diverted = state.countermeasures?.decoy?.divertedProjectileIds.includes(projectile.id) ?? false;
    const guidedTarget = diverted
      ? state.countermeasures!.decoy!.position
      : projectile.guidanceTarget
        ? resolveMissileTargetPosition(state, environment, projectile.guidanceTarget)
        : state.flight.position;
    const velocity =
      projectile.trajectory === 'guided' && guidedTarget
        ? guidedVelocity(
            projectile.velocity,
            projectile.position,
            guidedTarget,
            projectile.turnRateRadiansPerTick ?? 0,
          )
        : projectile.velocity;
    const end = addScaled(projectile.position, velocity, 1);
    let impact: ProjectileImpact | undefined =
      projectile.trajectory === 'ballistic'
        ? terrainImpact(environment, projectile.position, end)
        : !playerProjectile
          ? findPlayerOrTerrainImpact(
              environment,
              projectile.position,
              end,
              state.flight,
              config.threat,
              state.playerHitBoxes,
            )
          : findWeaponImpact(environment, projectile.position, end, state.threats);
    if (relayProjectile) {
      const relay = activeRelayTarget(state);
      const hit = relay && intersectSegmentSphere(projectile.position, end, relay.position, RELAY_HIT_RADIUS);
      if (relay && hit && (!impact || hit.distance < impact.distance - 1e-8)) {
        impact = { kind: 'relay', targetId: relay.id, ...hit };
      }
    }
    if (diverted) {
      const decoy = intersectSegmentSphere(
        projectile.position,
        end,
        state.countermeasures!.decoy!.position,
        COUNTERMEASURE_INTERCEPT_RADIUS,
      );
      if (decoy && (!impact || decoy.distance < impact.distance)) {
        impact = { kind: 'decoy' as const, ...decoy };
      }
    }
    if (impact) {
      const targetId =
        impact.kind === 'player'
          ? state.flight.playerId
          : impact.kind === 'threat'
            ? impact.threatId
            : impact.kind === 'relay'
              ? impact.targetId
              : null;
      if (typed) {
        emit(
          {
            type: 'impact',
            weapon: kind,
            position: impact.point,
            normal: impact.normal,
            targetId,
            shooterId: projectile.ownerId,
            projectileId: projectile.id,
          },
          HOSTILE_COMBAT_FORMAT_VERSION,
        );
      } else {
        emit({
          type: 'impact',
          weapon: kind,
          position: impact.point,
          normal: impact.normal,
          targetId,
        });
      }
      if (playerProjectile) {
        applyExplosion(
          state,
          environment,
          config,
          impact.point,
          impact.kind === 'threat' ? impact.threatId : undefined,
          emit,
          commitDestruction,
        );
      } else if (relayProjectile) {
        if (impact.kind === 'relay' && state.defense?.phase === 'active') {
          state.defense.targetHealth = Math.max(0, state.defense.targetHealth - (projectile.damage ?? 0));
        } else if (impact.kind === 'player') {
          damagePlayer(state, projectile.damage ?? 0, emit);
        }
        commitDestruction(environment.destroyTerrain({ center: impact.point, radius: 2.5, strength: 0.45 }));
      } else if (typed && projectile.trajectory === 'ballistic') {
        applyHostileBlast(
          state,
          environment,
          impact.point,
          projectile.damage ?? 0,
          projectile.blastRadius ?? 0,
          emit,
        );
      } else if (typed && impact.kind === 'player') {
        damagePlayer(state, projectile.damage ?? 0, emit);
      } else if (impact.kind === 'player') {
        const shooter = state.threats.find(({ id }) => id === projectile.ownerId);
        damagePlayer(state, shooter?.attackConfig?.projectileDamage ?? config.threat.projectileDamage, emit);
      }
      continue;
    }
    const ticksRemaining = projectile.ticksRemaining - 1;
    if (ticksRemaining > 0 && isInsideHorizontalBounds(end, environment)) {
      survivors.push({
        ...projectile,
        position: end,
        velocity:
          projectile.trajectory === 'ballistic'
            ? { ...velocity, y: velocity.y - (projectile.gravityPerTick ?? 0) }
            : velocity,
        ticksRemaining,
      });
    }
  }
  state.projectiles = survivors;
  pruneCountermeasureLocks(state);
}

type ProjectileImpact =
  | NonNullable<ReturnType<typeof findPlayerOrTerrainImpact>>
  | NonNullable<ReturnType<typeof findWeaponImpact>>
  | {
      readonly kind: 'relay';
      readonly targetId: string;
      readonly distance: number;
      readonly point: WorldVector3;
      readonly normal: WorldVector3;
    }
  | {
      readonly kind: 'decoy';
      readonly distance: number;
      readonly point: WorldVector3;
      readonly normal: WorldVector3;
    };

function terrainImpact(
  environment: CombatEnvironment,
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
): ReturnType<typeof findPlayerOrTerrainImpact> {
  const hit = environment.traceTerrain(start, end);
  return hit
    ? {
        kind: 'terrain',
        distance: hit.distance,
        point: { ...hit.point },
        normal: { ...hit.normal },
      }
    : undefined;
}

function guidedVelocity(
  current: Readonly<WorldVector3>,
  position: Readonly<WorldVector3>,
  target: Readonly<WorldVector3>,
  maxTurnRadians: number,
): WorldVector3 {
  const speed = Math.hypot(current.x, current.y, current.z);
  const desired = directionBetween(position, target);
  if (!desired || speed === 0 || maxTurnRadians <= 0) return { ...current };
  const currentDirection = { x: current.x / speed, y: current.y / speed, z: current.z / speed };
  const dot = Math.max(
    -1,
    Math.min(
      1,
      currentDirection.x * desired.x + currentDirection.y * desired.y + currentDirection.z * desired.z,
    ),
  );
  const angle = Math.acos(dot);
  if (angle <= maxTurnRadians) return addScaled({ x: 0, y: 0, z: 0 }, desired, speed);
  const blend = maxTurnRadians / angle;
  const mixed = {
    x: currentDirection.x * (1 - blend) + desired.x * blend,
    y: currentDirection.y * (1 - blend) + desired.y * blend,
    z: currentDirection.z * (1 - blend) + desired.z * blend,
  };
  const direction = directionBetween({ x: 0, y: 0, z: 0 }, mixed) ?? currentDirection;
  return addScaled({ x: 0, y: 0, z: 0 }, direction, speed);
}

function applyHostileBlast(
  state: CombatState,
  environment: CombatEnvironment,
  center: Readonly<WorldVector3>,
  maximumDamage: number,
  radius: number,
  emit: EventEmitter,
): void {
  if (radius <= 0 || maximumDamage <= 0) return;
  const distance = distanceBetween(center, state.flight.position);
  if (distance > radius || !hasExplosionLineOfSight(environment, center, state.flight.position)) return;
  damagePlayer(state, Math.max(0, Math.round(maximumDamage * (1 - distance / radius))), emit);
}

function applyExplosion(
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  center: Readonly<WorldVector3>,
  directThreatId: string | undefined,
  emit: EventEmitter,
  commitDestruction: CommitDestruction,
): void {
  const targets = [
    { id: state.flight.playerId, position: state.flight.position, protectionClass: undefined },
    ...state.threats.map(({ id, position, protectionClass }) => ({ id, position, protectionClass })),
  ].sort((a, b) => a.id.localeCompare(b.id));
  const pendingDamage = targets.flatMap((target) => {
    if (
      target.id === directThreatId &&
      target.protectionClass !== undefined &&
      config.playerDamageByProtection !== undefined
    ) {
      return [
        {
          id: target.id,
          damage: config.playerDamageByProtection[target.protectionClass].directRocket,
        },
      ];
    }
    const distance = distanceBetween(center, target.position);
    if (
      distance > config.rocket.blastRadius ||
      !hasExplosionLineOfSight(environment, center, target.position)
    )
      return [];
    const damage = Math.round(config.rocket.maximumDamage * (1 - distance / config.rocket.blastRadius));
    return damage > 0 ? [{ id: target.id, damage }] : [];
  });
  commitDestruction(
    environment.destroyTerrain({
      center,
      radius: config.rocket.blastRadius,
      strength: config.rocket.blastStrength,
    }),
  );
  for (const { id, damage } of pendingDamage) {
    if (id === state.flight.playerId) damagePlayer(state, damage, emit);
    else damageThreat(state, id, damage, emit);
  }
}

function observeExplosiveDamage(
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  tick: number,
  emit: EventEmitter,
): void {
  if (!config.explosives || !environment.structureVoxelCount) return;
  for (const explosive of state.explosives) {
    if (explosive.status === 'detonated') continue;
    const remaining = environment.structureVoxelCount(explosive.id);
    if (remaining === undefined) {
      throw new RangeError(`Explosive structure ${explosive.id} disappeared from the environment.`);
    }
    if (!Number.isSafeInteger(remaining) || remaining < 0 || remaining > explosive.initialVoxelCount) {
      throw new RangeError(`Explosive structure ${explosive.id} reported an invalid voxel count.`);
    }
    explosive.remainingVoxelCount = remaining;
    if (explosive.status !== 'intact') continue;
    const profile = config.explosives.profiles[explosive.kind];
    const loss = explosive.initialVoxelCount - remaining;
    if (loss * 100 < explosive.initialVoxelCount * profile.ignitionLossPercent) continue;
    explosive.status = 'burning';
    explosive.readyAtTick = tick + profile.ignitionDelayTicks;
    emit(
      {
        type: 'infrastructure-ignited',
        structureId: explosive.id,
        kind: explosive.kind,
        position: { ...explosive.position },
        readyAtTick: explosive.readyAtTick,
      },
      EXPLOSIVE_COMBAT_FORMAT_VERSION,
    );
  }
}

function processExplosiveDetonation(
  state: CombatState,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
  commitDestruction: CommitDestruction,
): void {
  if (!config.explosives || !environment.destroyStructure || tick < state.nextDetonationAtTick) {
    return;
  }
  const explosive = state.explosives
    .filter(
      (candidate) =>
        candidate.status === 'burning' && candidate.readyAtTick !== null && candidate.readyAtTick <= tick,
    )
    .sort((left, right) => left.readyAtTick! - right.readyAtTick! || left.id.localeCompare(right.id))[0];
  if (!explosive) return;

  const profile = config.explosives.profiles[explosive.kind];
  explosive.status = 'detonated';
  explosive.readyAtTick = null;
  explosive.remainingVoxelCount = 0;
  state.nextDetonationAtTick = tick + config.explosives.minimumDetonationIntervalTicks;
  emit(
    {
      type: 'infrastructure-detonated',
      structureId: explosive.id,
      kind: explosive.kind,
      position: { ...explosive.position },
      radius: profile.blastRadius,
    },
    EXPLOSIVE_COMBAT_FORMAT_VERSION,
  );

  // Remove the source before querying blast visibility so its own shell never shields targets.
  commitDestruction(environment.destroyStructure(explosive.id));
  const pendingDamage = explosiveDamage(
    state,
    environment,
    explosive.position,
    profile.blastRadius,
    profile.maximumDamage,
  );
  commitDestruction(
    environment.destroyTerrain({
      center: explosive.position,
      radius: profile.blastRadius,
      strength: profile.blastStrength,
    }),
  );
  for (const { id, damage } of pendingDamage) {
    if (id === state.flight.playerId) damagePlayer(state, damage, emit);
    else damageThreat(state, id, damage, emit);
  }
}

function explosiveDamage(
  state: CombatState,
  environment: CombatEnvironment,
  center: Readonly<WorldVector3>,
  radius: number,
  maximumDamage: number,
): readonly { id: string; damage: number }[] {
  return [
    { id: state.flight.playerId, position: state.flight.position },
    ...state.threats.map(({ id, position }) => ({ id, position })),
  ]
    .sort((left, right) => left.id.localeCompare(right.id))
    .flatMap((target) => {
      const distance = distanceBetween(center, target.position);
      if (distance > radius || !hasExplosionLineOfSight(environment, center, target.position)) return [];
      const damage = Math.round(maximumDamage * (1 - distance / radius));
      return damage > 0 ? [{ id: target.id, damage }] : [];
    });
}

function damagePlayer(state: CombatState, damage: number, emit: EventEmitter): void {
  const actual = Math.min(state.resources.armor, damage);
  if (actual <= 0) return;
  state.resources.armor -= actual;
  emit({
    type: 'damage-applied',
    targetId: state.flight.playerId,
    amount: actual,
    armorRemaining: state.resources.armor,
  });
}

function applyCollisionDamage(
  state: CombatState,
  impactSpeed: number,
  tick: number,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): void {
  const tuning = config.collisionDamage;
  if (!tuning || tick < state.collisionDamageReadyAtTick || impactSpeed <= tuning.minimumSpeed) return;
  const damage = Math.min(
    tuning.maxDamage,
    Math.round((impactSpeed - tuning.minimumSpeed) * tuning.damagePerSpeed),
  );
  if (damage <= 0 || state.resources.armor <= 0) return;
  damagePlayer(state, damage, emit);
  state.collisionDamageReadyAtTick = tick + tuning.graceTicks;
}

function damageThreat(state: CombatState, id: string, damage: number, emit: EventEmitter): void {
  const threat = state.threats.find((candidate) => candidate.id === id);
  if (!threat || threat.armor <= 0) return;
  const actual = Math.min(threat.armor, damage);
  threat.armor -= actual;
  emit({ type: 'damage-applied', targetId: id, amount: actual, armorRemaining: threat.armor });
  if (threat.armor === 0) {
    threat.aimingAt = null;
    threat.windupTicksRemaining = 0;
    emit({ type: 'actor-destroyed', targetId: id });
  }
}

function processSupplies(
  state: CombatState,
  command: SortieCommand,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  capacities: Readonly<PlayerResources>,
  emit: EventEmitter,
): void {
  const speed = Math.hypot(state.flight.velocity.x, state.flight.velocity.y, state.flight.velocity.z);
  const clearance = getFlightClearance(state.flight, environment, config.flight);
  const waterLevel = environment.waterLevel?.(state.flight.position.x, state.flight.position.z);
  const drySupport =
    waterLevel === undefined ||
    (environment.surfaceHeight(state.flight.position.x, state.flight.position.z) ?? -Infinity) >= waterLevel;
  for (const supply of state.supplies) {
    if (supply.collected) continue;
    if (supply.availableAfterTick !== undefined && command.tick <= supply.availableAfterTick) continue;
    if (state.ammoDrop?.definition.id === supply.id && !ammoDropHasCapacity(state, capacities)) {
      supply.interactionTicks = 0;
      continue;
    }
    const inRange = distanceBetween(state.flight.position, supply.position) <= supply.radius;
    const stable =
      command.input.flight.interact &&
      state.flight.hoverActive &&
      speed <= config.supplyMaximumSpeed &&
      clearance <= config.supplyMaximumClearance &&
      drySupport &&
      inRange;
    supply.interactionTicks = stable ? supply.interactionTicks + 1 : 0;
    if (supply.interactionTicks < supply.requiredInteractionTicks) continue;
    supply.collected = true;
    for (const key of RESUPPLY_RESOURCE_KEYS) {
      const current = state.resources[key];
      const capacity = capacities[key];
      if (current === undefined || capacity === undefined) continue;
      state.resources[key] = Math.min(capacity, current + (supply.resources[key] ?? 0));
    }
    replenishCountermeasures(state, supply.id, config);
    emit({ type: 'supply-collected', supplyId: supply.id });
  }
}

function applyFailure(state: CombatState, emit: EventEmitter): void {
  if (state.status === 'failed') return;
  const reason =
    state.resources.armor === 0
      ? 'armor-depleted'
      : state.resources.fuelTicks === 0
        ? 'fuel-exhausted'
        : null;
  if (!reason) return;
  state.status = 'failed';
  state.failureReason = reason;
  if (reason === 'armor-depleted') {
    emit({ type: 'actor-destroyed', targetId: state.flight.playerId });
  }
  emit({ type: 'sortie-failed', reason });
}

function snapshotOf(
  state: CombatState,
  formatVersion:
    | typeof CONTRACT_FORMAT_VERSION
    | typeof HOSTILE_COMBAT_FORMAT_VERSION
    | typeof EXPLOSIVE_COMBAT_FORMAT_VERSION,
  config: Readonly<CombatConfig>,
  environment: CombatEnvironment,
): CombatSnapshot {
  const targeting = state.missileTargeting;
  const targetPosition = targeting?.target
    ? resolveMissileTargetPosition(state, environment, targeting.target)
    : undefined;
  return structuredClone({
    formatVersion,
    tick: state.flight.tick,
    flight: state.flight,
    resources: state.resources,
    threats: state.threats
      .filter(({ defensePhase }) => defensePhase !== 'waiting')
      .map((threat) => ({
        id: threat.id,
        position: threat.position,
        radius: threat.weaponHitRadius ?? threat.radius,
        ...(threat.weaponHitBoxes ? { weaponHitBoxes: threat.weaponHitBoxes } : {}),
        ...(threat.nextMuzzleIndex === undefined ? {} : { nextMuzzleIndex: threat.nextMuzzleIndex }),
        armor: threat.armor,
        aimingAt: threat.aimingAt,
        windupTicksRemaining: threat.windupTicksRemaining,
      })),
    projectiles: state.projectiles.map(({ id, ownerId, kind, position, velocity, ticksRemaining }) => ({
      id,
      ownerId,
      kind,
      position,
      velocity,
      ticksRemaining,
    })),
    supplies: state.supplies.map((supply) => ({
      id: supply.id,
      position: supply.position,
      radius: supply.radius,
      collected: supply.collected,
      interactionTicks: supply.interactionTicks,
    })),
    ...(formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION && state.ammoDrop
      ? {
          ammoDrop: {
            id: state.ammoDrop.definition.id,
            position: state.ammoDrop.position,
            phase: state.ammoDrop.phase,
            deliveriesCollected: state.ammoDrop.deliveriesCollected,
            deliveriesTotal: state.ammoDrop.deliveriesTotal,
            phaseStartedAtTick: state.ammoDrop.phaseStartedAtTick,
            phaseEndsAtTick: state.ammoDrop.phaseEndsAtTick,
          },
        }
      : {}),
    ...(formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
      ? {
          explosives: state.explosives.map((explosive) => ({
            ...explosive,
            position: { ...explosive.position },
          })),
          ...(state.sceneryFires ? { sceneryFires: state.sceneryFires } : {}),
          ...(state.playerHitBoxes ? { playerHitBoxes: state.playerHitBoxes } : {}),
          ...(state.countermeasures && config.countermeasures
            ? {
                countermeasures: {
                  charges: state.countermeasures.charges,
                  maxCharges: state.countermeasures.maxCharges,
                  readyAtTick: state.countermeasures.readyAtTick,
                  incoming: countIncomingProjectiles(state, config.countermeasures.warningRadius),
                  decoy: state.countermeasures.decoy,
                },
              }
            : {}),
          ...(state.defense ? { defense: snapshotDefense(state.defense, state.flight.tick) } : {}),
          ...(targeting
            ? {
                missileTargeting: {
                  mode: targeting.mode,
                  targetId: targetPosition ? (targeting.target?.id ?? null) : null,
                  targetPosition: targetPosition ?? null,
                  acquiredTicks: targetPosition ? targeting.acquiredTicks : 0,
                  requiredTicks: MISSILE_LOCK_TICKS,
                  hostileLockCount: state.threats.filter(
                    (threat) =>
                      threat.armor > 0 &&
                      threat.windupTicksRemaining > 0 &&
                      threat.aerial?.missileTargetId === state.flight.playerId,
                  ).length,
                },
              }
            : {}),
        }
      : {}),
    status: state.status,
    failureReason: state.failureReason,
  } as CombatSnapshot);
}

function isInsideHorizontalBounds(position: Readonly<WorldVector3>, environment: CombatEnvironment): boolean {
  return (
    position.x >= environment.bounds.minX &&
    position.x < environment.bounds.maxX &&
    position.z >= environment.bounds.minZ &&
    position.z < environment.bounds.maxZ
  );
}

function validateCommand(command: SortieCommand, state: CombatState): void {
  assertContract('SortieCommand', command);
  if (state.status !== 'active') throw new RangeError('A terminal combat session cannot advance.');
  if (command.playerId !== state.flight.playerId)
    throw new RangeError('Sortie command player does not own this session.');
  if (command.tick !== state.flight.tick + 1)
    throw new RangeError('Sortie command tick must immediately follow the snapshot tick.');
}

function validateCountermeasureCommand(command: SortieCommand, config: Readonly<CombatConfig>): void {
  if (command.input.deployCountermeasure && !config.countermeasures) {
    throw new RangeError('Countermeasure deployment requires countermeasure combat tuning.');
  }
}

function validateDefinition(definition: CombatDefinition, config: Readonly<CombatConfig>): void {
  const hasGuidedAmmo = GUIDED_AMMO_KEYS.some(
    (key) => definition.resources[key] !== undefined || definition.resourceCapacities[key] !== undefined,
  );
  if (hasGuidedAmmo && !config.missileTargeting) {
    throw new RangeError('Separate missile stocks require missile targeting combat tuning.');
  }
  for (const key of hasGuidedAmmo ? RESUPPLY_RESOURCE_KEYS : RESOURCE_KEYS) {
    const value = definition.resources[key];
    const capacity = definition.resourceCapacities[key];
    if (
      value === undefined ||
      capacity === undefined ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > MAX_RESOURCE ||
      !Number.isSafeInteger(capacity) ||
      capacity < value ||
      capacity > MAX_RESOURCE
    ) {
      throw new RangeError(`Combat resource ${key} must be a nonnegative safe integer within capacity.`);
    }
  }
  if (!validateContract('StableId', definition.playerId)) {
    throw new RangeError('Combat player id must be a valid stable identity.');
  }
  const routeIds = new Set<string>();
  if ((definition.roadRoutes?.length ?? 0) > MAX_ROAD_ROUTES) {
    throw new RangeError(`Combat definitions support at most ${MAX_ROAD_ROUTES} road convoy routes.`);
  }
  for (const route of definition.roadRoutes ?? []) {
    if (routeIds.has(route.id)) throw new RangeError(`Duplicate road convoy route ${route.id}.`);
    routeIds.add(route.id);
  }
  if ((definition.cargoDrops?.length ?? 0) > 1) {
    throw new RangeError('Combat definitions support at most one cargo drop.');
  }
  const actorCount =
    (definition.threats?.length ?? 0) +
    (definition.supplies?.length ?? 0) +
    (definition.cargoDrops?.length ?? 0) +
    (definition.ammoDrop ? 1 : 0) +
    (definition.defense ? 1 : 0);
  if (actorCount > MAX_ACTORS)
    throw new RangeError(`Combat definitions support at most ${MAX_ACTORS} actors.`);
  const ids = new Set<string>([definition.playerId]);
  for (const actor of [...(definition.threats ?? []), ...(definition.supplies ?? [])]) {
    if (!validateContract('StableId', actor.id))
      throw new RangeError(`Combat actor id ${actor.id} is invalid.`);
    if (ids.has(actor.id)) throw new RangeError(`Duplicate combat identity ${actor.id}.`);
    ids.add(actor.id);
    if (
      ![actor.position.x, actor.position.y, actor.position.z, actor.radius].every(Number.isFinite) ||
      Math.abs(actor.position.y) > MAX_COMBAT_DISTANCE ||
      actor.radius <= 0 ||
      actor.radius > MAX_COMBAT_DISTANCE
    ) {
      throw new RangeError(`Combat actor ${actor.id} must have finite geometry.`);
    }
    if (
      'weaponHitRadius' in actor &&
      actor.weaponHitRadius !== undefined &&
      (!Number.isFinite(actor.weaponHitRadius) ||
        actor.weaponHitRadius <= 0 ||
        actor.weaponHitRadius > MAX_COMBAT_DISTANCE)
    ) {
      throw new RangeError(
        `Threat ${actor.id} must have a finite positive weapon hit radius within combat bounds.`,
      );
    }
    if ('weaponMuzzles' in actor && actor.weaponMuzzles !== undefined) {
      if (!actor.weaponHitBoxes) throw new RangeError('Threat muzzles require a model pose.');
      validateMuzzles(actor.weaponMuzzles.points);
      if (actor.weaponMuzzles.rockets) validateMuzzles(actor.weaponMuzzles.rockets);
    }
    if ('weaponHitBoxes' in actor && actor.weaponHitBoxes !== undefined) {
      const { id, position, radius, armor, weaponHitBoxes } = actor;
      if (
        !validateContract('ThreatSnapshot', {
          id,
          position,
          radius,
          armor,
          weaponHitBoxes,
          aimingAt: null,
          windupTicksRemaining: 0,
        }) ||
        weaponHitBoxes.height !== (actor.aerial ? 0 : radius) ||
        weaponHitBoxes.boxes[0].swivel
      ) {
        throw new RangeError(`Invalid ${actor.aerial ? 'aerial' : 'ground'} weapon hit boxes for ${id}.`);
      }
    }
  }
  if (definition.defense) {
    if (!validateContract('StableId', definition.defense.targetId)) {
      throw new RangeError('Defense target id is invalid.');
    }
    if (ids.has(definition.defense.targetId)) {
      throw new RangeError(`Duplicate combat identity ${definition.defense.targetId}.`);
    }
    ids.add(definition.defense.targetId);
  }
  if ((definition.explosives?.length ?? 0) > MAX_EXPLOSIVES) {
    throw new RangeError(`Combat definitions support at most ${MAX_EXPLOSIVES} explosive structures.`);
  }
  for (const explosive of definition.explosives ?? []) {
    if (!validateContract('StableId', explosive.id)) {
      throw new RangeError(`Explosive structure id ${explosive.id} is invalid.`);
    }
    if (ids.has(explosive.id)) throw new RangeError(`Duplicate combat identity ${explosive.id}.`);
    ids.add(explosive.id);
    if (!isExplosiveKind(explosive.kind)) {
      throw new RangeError(`Explosive structure ${explosive.id} kind is unsupported.`);
    }
    if (
      ![explosive.position.x, explosive.position.y, explosive.position.z].every(Number.isFinite) ||
      Math.abs(explosive.position.y) > MAX_COMBAT_DISTANCE
    ) {
      throw new RangeError(`Explosive structure ${explosive.id} must have a finite position.`);
    }
  }
  for (const threat of definition.threats ?? []) {
    if (!Number.isSafeInteger(threat.armor) || threat.armor <= 0 || threat.armor > MAX_RESOURCE)
      throw new RangeError(`Threat ${threat.id} armor must be positive and bounded.`);
    if (threat.protectionClass !== undefined && !isThreatProtectionClass(threat.protectionClass)) {
      throw new RangeError(`Threat ${threat.id} protection class is unsupported.`);
    }
    validateGroundPatrol(threat);
    validateAerialPatrol(threat);
    validateGroundThreatExtensions(threat);
  }
  for (const supply of definition.supplies ?? []) {
    if (
      !Number.isSafeInteger(supply.interactionTicks) ||
      supply.interactionTicks <= 0 ||
      supply.interactionTicks > MAX_COMBAT_TICKS
    )
      throw new RangeError(`Supply ${supply.id} interaction ticks must be positive and bounded.`);
    for (const value of Object.values(supply.resources))
      if (!Number.isSafeInteger(value) || value < 0 || value > MAX_RESOURCE)
        throw new RangeError(`Supply ${supply.id} resources must be nonnegative bounded safe integers.`);
    if (!hasGuidedAmmo && GUIDED_AMMO_KEYS.some((key) => supply.resources[key] !== undefined)) {
      throw new RangeError(`Supply ${supply.id} guided ammunition requires separate missile stocks.`);
    }
  }
  for (const cargo of definition.cargoDrops ?? []) {
    if (!validateContract('StableId', cargo.carrierId)) {
      throw new RangeError(`Cargo carrier id ${cargo.carrierId} is invalid.`);
    }
    if (!validateContract('StableId', cargo.supplyId)) {
      throw new RangeError(`Cargo supply id ${cargo.supplyId} is invalid.`);
    }
    if (ids.has(cargo.supplyId)) throw new RangeError(`Duplicate combat identity ${cargo.supplyId}.`);
    ids.add(cargo.supplyId);
    const carrier = definition.threats?.find(({ id }) => id === cargo.carrierId);
    if (!carrier?.roadTravel || carrier.aerial) {
      throw new RangeError(`Cargo carrier ${cargo.carrierId} must be an existing ground convoy actor.`);
    }
    if (!Number.isFinite(cargo.radius) || cargo.radius <= 0 || cargo.radius > MAX_COMBAT_DISTANCE) {
      throw new RangeError(`Cargo supply ${cargo.supplyId} must have a finite positive radius.`);
    }
    if (
      !Number.isSafeInteger(cargo.interactionTicks) ||
      cargo.interactionTicks <= 0 ||
      cargo.interactionTicks > MAX_COMBAT_TICKS
    ) {
      throw new RangeError(`Cargo supply ${cargo.supplyId} interaction ticks must be positive and bounded.`);
    }
    if (
      Object.keys(cargo.resources).some(
        (key) => !RESOURCE_KEYS.includes(key as (typeof RESOURCE_KEYS)[number]),
      )
    ) {
      throw new RangeError(`Cargo supply ${cargo.supplyId} resources contain an unsupported key.`);
    }
    for (const value of Object.values(cargo.resources)) {
      if (!Number.isSafeInteger(value) || value < 0 || value > MAX_RESOURCE) {
        throw new RangeError(
          `Cargo supply ${cargo.supplyId} resources must be nonnegative bounded safe integers.`,
        );
      }
    }
    if (cargo.excludedAreas.length > MAX_CARGO_EXCLUDED_AREAS) {
      throw new RangeError(
        `Cargo supply ${cargo.supplyId} supports at most ${MAX_CARGO_EXCLUDED_AREAS} excluded areas.`,
      );
    }
    for (const area of cargo.excludedAreas) {
      if (
        ![area.position.x, area.position.y, area.position.z, area.radius].every(Number.isFinite) ||
        Math.abs(area.position.x) > MAX_COMBAT_DISTANCE ||
        Math.abs(area.position.y) > MAX_COMBAT_DISTANCE ||
        Math.abs(area.position.z) > MAX_COMBAT_DISTANCE ||
        area.radius <= 0 ||
        area.radius > MAX_COMBAT_DISTANCE
      ) {
        throw new RangeError(`Cargo supply ${cargo.supplyId} excluded areas must have finite geometry.`);
      }
    }
  }
  const ammoDrop = definition.ammoDrop;
  if (ammoDrop) {
    if (!validateContract('StableId', ammoDrop.id)) {
      throw new RangeError(`Ammo drop id ${ammoDrop.id} is invalid.`);
    }
    if (ids.has(ammoDrop.id)) throw new RangeError(`Duplicate combat identity ${ammoDrop.id}.`);
    if (!Number.isFinite(ammoDrop.radius) || ammoDrop.radius <= 0 || ammoDrop.radius > MAX_COMBAT_DISTANCE) {
      throw new RangeError(`Ammo drop ${ammoDrop.id} must have a finite positive radius.`);
    }
    if (
      !Number.isSafeInteger(ammoDrop.interactionTicks) ||
      ammoDrop.interactionTicks <= 0 ||
      ammoDrop.interactionTicks > MAX_COMBAT_TICKS
    ) {
      throw new RangeError(`Ammo drop ${ammoDrop.id} interaction ticks must be positive and bounded.`);
    }
    if (
      ammoDrop.landingSites.length !== 2 ||
      ammoDrop.landingSites.some(
        ({ x, y, z }) =>
          ![x, y, z].every(Number.isFinite) ||
          Math.abs(x) > MAX_COMBAT_DISTANCE ||
          Math.abs(y) > MAX_COMBAT_DISTANCE ||
          Math.abs(z) > MAX_COMBAT_DISTANCE,
      ) ||
      (ammoDrop.landingSites[0].x === ammoDrop.landingSites[1].x &&
        ammoDrop.landingSites[0].z === ammoDrop.landingSites[1].z)
    ) {
      throw new RangeError(`Ammo drop ${ammoDrop.id} requires two distinct finite landing sites.`);
    }
    if (
      Object.keys(ammoDrop.resources).some((key) => key !== 'cannonAmmo' && key !== 'rockets') ||
      ![ammoDrop.resources.cannonAmmo, ammoDrop.resources.rockets].every(
        (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_RESOURCE,
      ) ||
      ammoDrop.resources.cannonAmmo + ammoDrop.resources.rockets === 0
    ) {
      throw new RangeError(`Ammo drop ${ammoDrop.id} resources must contain bounded ammunition.`);
    }
  }
}

function validateConfig(config: Readonly<CombatConfig>): void {
  const collisionDamage = config.collisionDamage;
  if (
    collisionDamage &&
    (!config.flight.collision ||
      !Number.isFinite(collisionDamage.minimumSpeed) ||
      collisionDamage.minimumSpeed < 0 ||
      !Number.isFinite(collisionDamage.damagePerSpeed) ||
      collisionDamage.damagePerSpeed <= 0 ||
      collisionDamage.damagePerSpeed > MAX_DAMAGE ||
      !Number.isSafeInteger(collisionDamage.maxDamage) ||
      collisionDamage.maxDamage <= 0 ||
      collisionDamage.maxDamage > MAX_DAMAGE ||
      !Number.isSafeInteger(collisionDamage.graceTicks) ||
      collisionDamage.graceTicks < 0 ||
      collisionDamage.graceTicks > MAX_COMBAT_TICKS)
  ) {
    throw new RangeError('Collision damage tuning is invalid or has no flight collision response.');
  }
  const tail = config.threat.playerTail;
  if (
    tail &&
    (![tail.radius, tail.behind, tail.height].every(
      (value) => Number.isFinite(value) && Math.abs(value) <= MAX_COMBAT_DISTANCE,
    ) ||
      tail.radius <= 0 ||
      tail.behind <= 0)
  ) {
    throw new RangeError('Invalid player tail sphere.');
  }
  const playerHitBoxes = config.threat.playerHitBoxes;
  if (config.playerMuzzles) {
    if (!playerHitBoxes) throw new RangeError('Player muzzles require a model pose.');
    validateMuzzles([config.playerMuzzles.cannon]);
    validateMuzzles(config.playerMuzzles.rockets);
    validateMuzzles(config.playerMuzzles.missiles);
  }
  if (
    playerHitBoxes !== undefined &&
    (!validateContract('VehicleHitBoxes', playerHitBoxes) ||
      playerHitBoxes.height !== 0 ||
      playerHitBoxes.boxes[0].swivel)
  ) {
    throw new RangeError('Invalid player weapon hit boxes.');
  }
  const positive = [
    config.cannon.range,
    config.cannon.damage,
    config.cannon.cooldownTicks,
    config.cannon.terrainBlastRadius,
    config.cannon.terrainBlastStrength,
    config.rocket.speedPerTick,
    config.rocket.lifetimeTicks,
    config.rocket.cooldownTicks,
    config.rocket.activeLimit,
    config.rocket.blastRadius,
    config.rocket.blastStrength,
    config.rocket.maximumDamage,
    config.threat.detectionRange,
    config.threat.windupTicks,
    config.threat.cooldownTicks,
    config.threat.projectileSpeedPerTick,
    config.threat.projectileLifetimeTicks,
    config.threat.projectileDamage,
    config.threat.playerCollisionRadius,
    config.threat.activeProjectileLimit,
    config.defaultAimDistance,
    config.supplyMaximumSpeed,
    config.supplyMaximumClearance,
  ];
  if (!positive.every((value) => Number.isFinite(value) && value > 0))
    throw new RangeError('Combat tuning values must be finite and positive.');
  const tickCounts = [
    config.cannon.cooldownTicks,
    config.rocket.lifetimeTicks,
    config.rocket.cooldownTicks,
    config.threat.windupTicks,
    config.threat.cooldownTicks,
    config.threat.projectileLifetimeTicks,
  ];
  if (!tickCounts.every((value) => Number.isSafeInteger(value) && value <= MAX_COMBAT_TICKS))
    throw new RangeError('Combat tick counts must be bounded safe integers.');
  if (
    ![config.rocket.activeLimit, config.threat.activeProjectileLimit].every(
      (value) => Number.isSafeInteger(value) && value <= MAX_PROJECTILES,
    )
  )
    throw new RangeError('Combat projectile capacities must be bounded safe integers.');
  if (
    ![config.cannon.damage, config.rocket.maximumDamage, config.threat.projectileDamage].every(
      (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_DAMAGE,
    )
  )
    throw new RangeError('Combat damage values must be positive bounded safe integers.');
  if (
    ![
      config.cannon.range,
      config.cannon.terrainBlastRadius,
      config.rocket.blastRadius,
      config.threat.detectionRange,
      config.threat.playerCollisionRadius,
      config.defaultAimDistance,
      config.supplyMaximumClearance,
    ].every((value) => value <= MAX_COMBAT_DISTANCE)
  ) {
    throw new RangeError('Combat ranges must stay within the practical world limit.');
  }
  if (
    ![config.rocket.speedPerTick, config.threat.projectileSpeedPerTick, config.supplyMaximumSpeed].every(
      (value) => value <= MAX_SPEED_PER_TICK,
    )
  ) {
    throw new RangeError('Combat speeds must stay within the per-tick simulation limit.');
  }
  if (!Number.isFinite(config.threat.supportTolerance) || config.threat.supportTolerance < 0)
    throw new RangeError('Threat support tolerance must be finite and nonnegative.');
  if (
    config.threat.supportTolerance > MAX_COMBAT_DISTANCE ||
    config.cannon.terrainBlastStrength > 1 ||
    config.rocket.blastStrength > 1 ||
    !Number.isFinite(config.muzzleOffsetY) ||
    Math.abs(config.muzzleOffsetY) > MAX_COMBAT_DISTANCE
  ) {
    throw new RangeError('Combat strength must be normalized and offsets practical.');
  }
  if (config.aerial) validateAerialConfig(config.aerial);
  validateThreatProfileConfig(config.threatProfiles);
  validateHostileWeaponConfig(config.hostileWeapons);
  validatePlayerDamageByProtection(config.playerDamageByProtection);
  validateExplosiveConfig(config.explosives);
  validateAmmoDropConfig(config.ammoDrop);
  validateSceneryFireConfig(config.sceneryFire);
  validateCountermeasureConfig(config.countermeasures);
}

function validateCountermeasureConfig(config: CombatConfig['countermeasures']): void {
  if (!config) return;
  if (
    !Number.isSafeInteger(config.initialCharges) ||
    config.initialCharges < 0 ||
    !Number.isSafeInteger(config.maxCharges) ||
    config.maxCharges < 1 ||
    config.maxCharges > MAX_COUNTERMEASURE_CHARGES ||
    config.initialCharges > config.maxCharges ||
    !Number.isSafeInteger(config.durationTicks) ||
    config.durationTicks < 1 ||
    config.durationTicks > MAX_COMBAT_TICKS ||
    !Number.isSafeInteger(config.cooldownTicks) ||
    config.cooldownTicks < config.durationTicks ||
    config.cooldownTicks > MAX_COMBAT_TICKS ||
    !Number.isFinite(config.attractionRadius) ||
    config.attractionRadius <= 0 ||
    config.attractionRadius > MAX_COMBAT_DISTANCE ||
    !Number.isFinite(config.warningRadius) ||
    config.warningRadius <= 0 ||
    config.warningRadius > MAX_COMBAT_DISTANCE
  ) {
    throw new RangeError('Countermeasure tuning must use bounded charges, ticks, and world ranges.');
  }
  for (const [supplyId, charges] of Object.entries(config.supplyCharges)) {
    if (
      !validateContract('StableId', supplyId) ||
      !Number.isSafeInteger(charges) ||
      charges < 1 ||
      charges > config.maxCharges
    ) {
      throw new RangeError(`Countermeasure supply ${supplyId} must grant bounded positive charges.`);
    }
  }
}

function validateSceneryFireConfig(config: CombatConfig['sceneryFire']): void {
  if (!config) return;
  if (
    !Number.isSafeInteger(config.durationTicks) ||
    config.durationTicks < 1 ||
    config.durationTicks > MAX_COMBAT_TICKS ||
    !Number.isSafeInteger(config.maximumActive) ||
    config.maximumActive < 1 ||
    config.maximumActive > 12
  ) {
    throw new RangeError('Scenery fire tuning requires a bounded duration and 1 to 12 active fires.');
  }
}

function validateAmmoDropConfig(config: CombatConfig['ammoDrop']): void {
  if (!config) return;
  const ticks = [config.initialDelayTicks, config.descentTicks, config.cooldownTicks, config.retryTicks];
  if (
    !ticks.every((value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_COMBAT_TICKS) ||
    !Number.isSafeInteger(config.deliveries) ||
    config.deliveries < 1 ||
    config.deliveries > 8
  ) {
    throw new RangeError('Ammo drop tuning must use positive bounded tick counts and 1 to 8 deliveries.');
  }
}

const EXPLOSIVE_KINDS: readonly ExplosiveKind[] = ['fuel-tank', 'ammunition-store'];

function isExplosiveKind(value: string): value is ExplosiveKind {
  return EXPLOSIVE_KINDS.includes(value as ExplosiveKind);
}

function validateExplosiveConfig(config: CombatConfig['explosives']): void {
  if (!config) return;
  if (
    !Number.isSafeInteger(config.minimumDetonationIntervalTicks) ||
    config.minimumDetonationIntervalTicks < 0 ||
    config.minimumDetonationIntervalTicks > MAX_COMBAT_TICKS ||
    Object.keys(config.profiles).length !== EXPLOSIVE_KINDS.length ||
    Object.keys(config.profiles).some((kind) => !isExplosiveKind(kind))
  ) {
    throw new RangeError('Explosive infrastructure tuning must be complete and bounded.');
  }
  for (const kind of EXPLOSIVE_KINDS) {
    const profile = config.profiles[kind];
    if (
      !Number.isSafeInteger(profile.ignitionLossPercent) ||
      profile.ignitionLossPercent < 1 ||
      profile.ignitionLossPercent > 100 ||
      !Number.isSafeInteger(profile.ignitionDelayTicks) ||
      profile.ignitionDelayTicks < 0 ||
      profile.ignitionDelayTicks > MAX_COMBAT_TICKS ||
      !Number.isFinite(profile.blastRadius) ||
      profile.blastRadius <= 0 ||
      profile.blastRadius > MAX_COMBAT_DISTANCE ||
      !Number.isFinite(profile.blastStrength) ||
      profile.blastStrength <= 0 ||
      profile.blastStrength > 1 ||
      !Number.isSafeInteger(profile.maximumDamage) ||
      profile.maximumDamage <= 0 ||
      profile.maximumDamage > MAX_DAMAGE
    ) {
      throw new RangeError(`Explosive infrastructure profile ${kind} is invalid.`);
    }
  }
}

const HOSTILE_WEAPON_KINDS: readonly HostileWeaponKind[] = [
  'machine-gun',
  'autocannon',
  'tank-shell',
  'manpad',
  'sam',
  'air-to-air-missile',
  'mortar',
];

function validateHostileWeaponConfig(config: CombatConfig['hostileWeapons']): void {
  if (!config) return;
  const keys = Object.keys(config);
  if (keys.length !== HOSTILE_WEAPON_KINDS.length || keys.some((key) => !isHostileWeaponKind(key))) {
    throw new RangeError('Hostile weapon tuning must be complete and supported.');
  }
  for (const kind of HOSTILE_WEAPON_KINDS) {
    const tuning = config[kind];
    const tickCounts = [
      tuning.windupTicks,
      tuning.cooldownTicks,
      tuning.projectileLifetimeTicks,
      tuning.burstIntervalTicks,
    ];
    if (
      !['straight', 'guided', 'ballistic'].includes(tuning.trajectory) ||
      !Number.isFinite(tuning.detectionRange) ||
      tuning.detectionRange <= 0 ||
      tuning.detectionRange > MAX_COMBAT_DISTANCE ||
      !tickCounts.every((value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_COMBAT_TICKS) ||
      tuning.windupTicks === 0 ||
      tuning.cooldownTicks === 0 ||
      tuning.projectileLifetimeTicks === 0 ||
      !Number.isSafeInteger(tuning.projectileDamage) ||
      tuning.projectileDamage <= 0 ||
      tuning.projectileDamage > MAX_DAMAGE ||
      !Number.isSafeInteger(tuning.burstCount) ||
      tuning.burstCount <= 0 ||
      tuning.burstCount > configMaxBurst(kind) ||
      !Number.isFinite(tuning.projectileSpeedPerTick) ||
      tuning.projectileSpeedPerTick <= 0 ||
      tuning.projectileSpeedPerTick > MAX_SPEED_PER_TICK ||
      !Number.isFinite(tuning.turnRateRadiansPerTick) ||
      tuning.turnRateRadiansPerTick < 0 ||
      tuning.turnRateRadiansPerTick > Math.PI ||
      !Number.isFinite(tuning.gravityPerTick) ||
      tuning.gravityPerTick < 0 ||
      tuning.gravityPerTick > MAX_SPEED_PER_TICK ||
      !Number.isFinite(tuning.blastRadius) ||
      tuning.blastRadius < 0 ||
      tuning.blastRadius > MAX_COMBAT_DISTANCE ||
      tuning.detectionRange > tuning.projectileSpeedPerTick * tuning.projectileLifetimeTicks ||
      tuning.gravityPerTick * tuning.projectileLifetimeTicks > MAX_SPEED_PER_TICK ||
      (tuning.burstCount > 1 && tuning.burstIntervalTicks === 0) ||
      (tuning.trajectory === 'guided' && tuning.turnRateRadiansPerTick === 0) ||
      (tuning.trajectory !== 'guided' && tuning.turnRateRadiansPerTick !== 0) ||
      (tuning.trajectory === 'ballistic' && (tuning.gravityPerTick === 0 || tuning.blastRadius === 0)) ||
      (tuning.trajectory !== 'ballistic' && (tuning.gravityPerTick !== 0 || tuning.blastRadius !== 0))
    ) {
      throw new RangeError(`Hostile weapon ${kind} tuning is invalid.`);
    }
  }
}

function configMaxBurst(kind: HostileWeaponKind): number {
  return kind === 'machine-gun' || kind === 'autocannon' ? 8 : 1;
}

function validatePlayerDamageByProtection(config: CombatConfig['playerDamageByProtection']): void {
  if (!config) return;
  const classes: readonly ThreatProtectionClass[] = ['unarmored', 'light', 'heavy', 'aircraft'];
  const keys = Object.keys(config);
  if (keys.length !== classes.length || keys.some((key) => !isThreatProtectionClass(key))) {
    throw new RangeError('Player damage protection classes must be complete and supported.');
  }
  for (const protectionClass of classes) {
    const tuning = config[protectionClass];
    if (
      !tuning ||
      ![tuning.cannon, tuning.directRocket].every(
        (value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_DAMAGE,
      )
    ) {
      throw new RangeError(`Player damage tuning for ${protectionClass} is invalid.`);
    }
  }
}

function validateActorBounds(
  definition: CombatDefinition,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  const { minX, maxX, minZ, maxZ } = environment.bounds;
  for (const explosive of definition.explosives ?? []) {
    if (
      explosive.position.x < minX ||
      explosive.position.x >= maxX ||
      explosive.position.z < minZ ||
      explosive.position.z >= maxZ
    ) {
      throw new RangeError(`Explosive structure ${explosive.id} lies outside the flight bounds.`);
    }
  }
  for (const actor of [...(definition.threats ?? []), ...(definition.supplies ?? [])]) {
    if (
      actor.position.x < minX ||
      actor.position.x >= maxX ||
      actor.position.z < minZ ||
      actor.position.z >= maxZ
    ) {
      throw new RangeError(`Combat actor ${actor.id} lies outside the flight bounds.`);
    }
    if ('groundFootprintRadius' in actor && actor.groundFootprintRadius !== undefined) {
      const extent = Math.max(actor.radius, actor.groundFootprintRadius);
      if (
        actor.position.x - extent < minX ||
        actor.position.x + extent > maxX ||
        actor.position.z - extent < minZ ||
        actor.position.z + extent > maxZ
      ) {
        throw new RangeError(`Threat ${actor.id} ground footprint lies outside the flight bounds.`);
      }
    }
  }
  for (const threat of definition.threats ?? []) {
    const route = threat.patrol?.waypoints ?? threat.aerial?.waypoints;
    if (!route) continue;
    const aerialFlight = config.aerial?.flight;
    const aerialExtent = aerialFlight
      ? Math.max(
          aerialFlight.boundaryMargin + aerialFlight.footprintRadius,
          aerialFlight.collision?.halfExtents.x ?? 0,
          aerialFlight.collision?.halfExtents.z ?? 0,
        )
      : 0;
    const footprint = threat.aerial
      ? Math.max(threat.radius, aerialExtent)
      : Math.max(threat.radius, threat.groundFootprintRadius ?? 0);
    for (const waypoint of route) {
      if (
        waypoint.x - footprint < minX ||
        waypoint.x + footprint > maxX ||
        waypoint.z - footprint < minZ ||
        waypoint.z + footprint > maxZ
      ) {
        throw new RangeError(`Threat ${threat.id} patrol footprint lies outside the flight bounds.`);
      }
    }
  }
}

function validateThreatProfileRequirements(
  definition: CombatDefinition,
  config: Readonly<CombatConfig>,
): void {
  for (const threat of definition.threats ?? []) {
    const profile = threat.attackProfile;
    if (profile === undefined || profile === 'passive') continue;
    if (!isThreatAttackProfileId(profile) || config.threatProfiles?.[profile] === undefined) {
      throw new RangeError(`Threat ${threat.id} attack profile is missing from combat tuning.`);
    }
  }
  for (const threat of definition.threats ?? []) {
    if (config.hostileWeapons) {
      if (threat.attackProfile === 'passive') {
        if (threat.hostileWeapon !== undefined)
          throw new RangeError(`Passive threat ${threat.id} cannot carry a hostile weapon.`);
      } else if (threat.hostileWeapon === undefined) {
        throw new RangeError(`Active threat ${threat.id} requires a typed hostile weapon.`);
      }
    } else if (threat.hostileWeapon !== undefined) {
      throw new RangeError(`Threat ${threat.id} hostile weapon is missing from combat tuning.`);
    }
    if (threat.hostileWeapon !== undefined && config.hostileWeapons?.[threat.hostileWeapon] === undefined) {
      throw new RangeError(`Threat ${threat.id} hostile weapon is unsupported.`);
    }
  }
}

function validateAerialRequirements(
  definition: CombatDefinition,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  if (!(definition.threats ?? []).some((threat) => threat.aerial)) return;
  if (!config.aerial) throw new RangeError('Aerial threat definitions require aerial combat tuning.');
  if (!environment.sweepTerrain) {
    throw new RangeError('Aerial threat definitions require authoritative terrain sweep queries.');
  }
}

function validateMissileGroundTargets(
  definition: CombatDefinition,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  const targets = definition.missileGroundTargets;
  if (!targets?.length) return;
  if (!config.missileTargeting || !environment.structureVoxelCount || !environment.structureContainsVoxel) {
    throw new RangeError(
      'Missile ground targets require targeting rules and authoritative structure geometry.',
    );
  }
  if (targets.length > MAX_ACTORS) throw new RangeError('Too many missile ground targets.');
  const ids = new Set([definition.playerId, ...(definition.threats ?? []).map(({ id }) => id)]);
  for (const { id, position } of targets) {
    if (
      !validateContract('StableId', id) ||
      ids.has(id) ||
      ![position.x, position.y, position.z].every(Number.isFinite) ||
      Math.abs(position.y) > MAX_COMBAT_DISTANCE ||
      !isInsideHorizontalBounds(position, environment) ||
      (environment.structureVoxelCount(id) ?? 0) <= 0
    ) {
      throw new RangeError(`Missile ground target ${id} must identify a distinct registered structure.`);
    }
    ids.add(id);
  }
}

function validateExplosiveRequirements(
  definition: CombatDefinition,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  if (definition.explosives === undefined) return;
  if (!config.explosives) {
    throw new RangeError('Explosive structure definitions require explosive combat tuning.');
  }
  if (!environment.structureVoxelCount || !environment.destroyStructure) {
    throw new RangeError(
      'Explosive structure definitions require authoritative structure count and removal operations.',
    );
  }
  for (const explosive of definition.explosives) {
    const count = environment.structureVoxelCount(explosive.id);
    if (count === undefined || !Number.isSafeInteger(count) || count <= 0 || count > MAX_EXPLOSIVE_VOXELS) {
      throw new RangeError(
        `Explosive structure ${explosive.id} must own 1 to ${MAX_EXPLOSIVE_VOXELS} voxels.`,
      );
    }
  }
}

function validateAmmoDropRequirements(
  definition: CombatDefinition,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  const drop = definition.ammoDrop;
  if (!drop) return;
  if (!config.ammoDrop) throw new RangeError('Ammo drop definitions require ammo drop tuning.');
  const footprint = config.flight.footprintRadius + 0.5;
  for (const site of drop.landingSites) {
    if (
      site.x - footprint < environment.bounds.minX ||
      site.x + footprint > environment.bounds.maxX ||
      site.z - footprint < environment.bounds.minZ ||
      site.z + footprint > environment.bounds.maxZ
    ) {
      throw new RangeError(`Ammo drop ${drop.id} landing footprint lies outside the flight bounds.`);
    }
  }
}

function validateCountermeasureRequirements(
  definition: CombatDefinition,
  config: Readonly<CombatConfig>,
): void {
  if (!config.countermeasures) return;
  const groundSupplyIds = new Set((definition.supplies ?? []).map(({ id }) => id));
  for (const supplyId of Object.keys(config.countermeasures.supplyCharges)) {
    if (!groundSupplyIds.has(supplyId)) {
      throw new RangeError(`Countermeasure supply ${supplyId} must identify an ordinary ground supply.`);
    }
  }
}

function validateGroundPatrol(threat: NonNullable<CombatDefinition['threats']>[number]): void {
  const patrol = threat.patrol;
  if (!patrol) return;
  if (threat.roadTravel) {
    throw new RangeError(`Threat ${threat.id} cannot combine road travel with a ground patrol.`);
  }
  if (patrol.kind !== 'scout-loop') {
    throw new RangeError(`Threat ${threat.id} patrol kind is unsupported.`);
  }
  if (threat.radius > 2) {
    throw new RangeError(`Threat ${threat.id} patrol radius must not exceed 2.`);
  }
  if (!Number.isFinite(patrol.speedPerTick) || patrol.speedPerTick <= 0 || patrol.speedPerTick > 0.25) {
    throw new RangeError(`Threat ${threat.id} patrol speed must be within (0, 0.25].`);
  }
  if (patrol.waypoints.length < 2 || patrol.waypoints.length > 16) {
    throw new RangeError(`Threat ${threat.id} patrol must contain 2 to 16 waypoints.`);
  }
  if (patrol.waypoints.some(({ x, z }) => !Number.isFinite(x) || !Number.isFinite(z))) {
    throw new RangeError(`Threat ${threat.id} patrol waypoints must be finite.`);
  }
  const first = patrol.waypoints[0]!;
  if (first.x !== threat.position.x || first.z !== threat.position.z) {
    throw new RangeError(`Threat ${threat.id} patrol must start at the actor position.`);
  }
  for (let index = 0; index < patrol.waypoints.length; index += 1) {
    const waypoint = patrol.waypoints[index]!;
    const next = patrol.waypoints[(index + 1) % patrol.waypoints.length]!;
    if (waypoint.x === next.x && waypoint.z === next.z) {
      throw new RangeError(`Threat ${threat.id} patrol must not repeat consecutive or closure waypoints.`);
    }
  }
}

function validateAerialPatrol(threat: NonNullable<CombatDefinition['threats']>[number]): void {
  const aerial = threat.aerial;
  if (!aerial) return;
  if (threat.patrol || threat.roadTravel) {
    throw new RangeError(`Threat ${threat.id} cannot combine aerial and ground movement.`);
  }
  if (aerial.kind !== 'helicopter-patrol') {
    throw new RangeError(`Threat ${threat.id} aerial patrol kind is unsupported.`);
  }
  if (aerial.waypoints.length < 2 || aerial.waypoints.length > 16) {
    throw new RangeError(`Threat ${threat.id} aerial patrol must contain 2 to 16 waypoints.`);
  }
  if (aerial.waypoints.some(({ x, z }) => !Number.isFinite(x) || !Number.isFinite(z))) {
    throw new RangeError(`Threat ${threat.id} aerial patrol waypoints must be finite.`);
  }
  const first = aerial.waypoints[0]!;
  if (first.x !== threat.position.x || first.z !== threat.position.z) {
    throw new RangeError(`Threat ${threat.id} aerial patrol must start at the actor position.`);
  }
  for (let index = 0; index < aerial.waypoints.length; index += 1) {
    const waypoint = aerial.waypoints[index]!;
    const next = aerial.waypoints[(index + 1) % aerial.waypoints.length]!;
    if (waypoint.x === next.x && waypoint.z === next.z) {
      throw new RangeError(
        `Threat ${threat.id} aerial patrol must not repeat consecutive or closure waypoints.`,
      );
    }
  }
}

function validateRoadTravelRequirements(
  definition: CombatDefinition,
  routes: readonly PreparedRoadConvoyRoute[],
  environment: CombatEnvironment,
): void {
  const byId = new Map(routes.map((route) => [route.id, route]));
  const actorsByRoute = new Map<string, Array<{ id: string; distance: number }>>();
  for (const threat of definition.threats ?? []) {
    const travel = threat.roadTravel;
    if (!travel) continue;
    if (threat.patrol || threat.aerial) {
      throw new RangeError(
        `Threat ${threat.id} cannot combine road travel with another movement definition.`,
      );
    }
    const route = byId.get(travel.routeId);
    if (!route) throw new RangeError(`Threat ${threat.id} references unknown road route ${travel.routeId}.`);
    if (
      !Number.isFinite(travel.initialDistance) ||
      travel.initialDistance < 0 ||
      travel.initialDistance > route.totalDistance
    ) {
      throw new RangeError(`Threat ${threat.id} initial road distance lies outside route ${route.id}.`);
    }
    if (Math.max(threat.radius, threat.groundFootprintRadius ?? 0) > route.footprintRadius) {
      throw new RangeError(`Threat ${threat.id} footprint exceeds road route ${route.id} clearance.`);
    }
    const support = evaluateRoadConvoySupport(route, travel.initialDistance, environment);
    if (
      Math.abs(threat.position.x - support.position.x) > 1e-6 ||
      Math.abs(threat.position.z - support.position.z) > 1e-6 ||
      Math.abs(threat.position.y - (support.position.y + threat.radius)) > 1e-6
    ) {
      throw new RangeError(`Threat ${threat.id} position must match its initial road route pose.`);
    }
    const actors = actorsByRoute.get(route.id) ?? [];
    actors.push({ id: threat.id, distance: travel.initialDistance });
    actorsByRoute.set(route.id, actors);
  }
  for (const [routeId, actors] of actorsByRoute) {
    const route = byId.get(routeId)!;
    actors.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    for (let index = 1; index < actors.length; index += 1) {
      if (actors[index]!.distance - actors[index - 1]!.distance < route.spacing - 1e-6) {
        throw new RangeError(`Road convoy actors on route ${routeId} must respect route spacing.`);
      }
    }
  }
}

function validateGroundThreatExtensions(threat: NonNullable<CombatDefinition['threats']>[number]): void {
  if (
    threat.groundFootprintRadius !== undefined &&
    (!Number.isFinite(threat.groundFootprintRadius) ||
      threat.groundFootprintRadius <= 0 ||
      threat.groundFootprintRadius > 2)
  ) {
    throw new RangeError(`Threat ${threat.id} ground footprint radius must be within (0, 2].`);
  }
  if (threat.aerial && (threat.attackProfile !== undefined || threat.groundFootprintRadius !== undefined)) {
    throw new RangeError(`Threat ${threat.id} cannot combine aerial movement with ground combat extensions.`);
  }
  if (
    threat.attackProfile !== undefined &&
    threat.attackProfile !== 'passive' &&
    !isThreatAttackProfileId(threat.attackProfile)
  ) {
    throw new RangeError(`Threat ${threat.id} attack profile is unsupported.`);
  }
}

function validateThreatProfileConfig(config: CombatConfig['threatProfiles']): void {
  if (!config) return;
  const known = new Set<ThreatAttackProfileId>(['infantry', 'armored', 'air-defense', 'strategic-defense']);
  for (const [id, profile] of Object.entries(config)) {
    if (!known.has(id as ThreatAttackProfileId) || !profile) {
      throw new RangeError(`Threat attack profile ${id} is unsupported or missing.`);
    }
    const tickCounts = [profile.windupTicks, profile.cooldownTicks, profile.projectileLifetimeTicks];
    if (
      !Number.isFinite(profile.detectionRange) ||
      profile.detectionRange <= 0 ||
      profile.detectionRange > MAX_COMBAT_DISTANCE ||
      !tickCounts.every((value) => Number.isSafeInteger(value) && value > 0 && value <= MAX_COMBAT_TICKS) ||
      !Number.isFinite(profile.projectileSpeedPerTick) ||
      profile.projectileSpeedPerTick <= 0 ||
      profile.projectileSpeedPerTick > MAX_SPEED_PER_TICK ||
      !Number.isSafeInteger(profile.projectileDamage) ||
      profile.projectileDamage <= 0 ||
      profile.projectileDamage > MAX_DAMAGE
    ) {
      throw new RangeError(`Threat attack profile ${id} tuning is invalid.`);
    }
  }
}

function isThreatAttackProfileId(value: string): value is ThreatAttackProfileId {
  return (
    value === 'infantry' || value === 'armored' || value === 'air-defense' || value === 'strategic-defense'
  );
}

function isThreatProtectionClass(value: string): value is ThreatProtectionClass {
  return value === 'unarmored' || value === 'light' || value === 'heavy' || value === 'aircraft';
}

function isHostileWeaponKind(value: string): value is HostileWeaponKind {
  return HOSTILE_WEAPON_KINDS.includes(value as HostileWeaponKind);
}

function resolveThreatAttackConfig(
  profile: ThreatDefinition['attackProfile'],
  hostileWeapon: ThreatDefinition['hostileWeapon'],
  config: Readonly<CombatConfig>,
): ThreatAttackConfig | null {
  if (profile === 'passive') return null;
  const tuning = hostileWeapon
    ? config.hostileWeapons?.[hostileWeapon]
    : profile === undefined
      ? config.threat
      : config.threatProfiles?.[profile];
  if (!tuning) throw new RangeError(`Threat attack profile ${profile} is unavailable.`);
  return {
    detectionRange: tuning.detectionRange,
    windupTicks: tuning.windupTicks,
    cooldownTicks: tuning.cooldownTicks,
    projectileSpeedPerTick: tuning.projectileSpeedPerTick,
    projectileLifetimeTicks: tuning.projectileLifetimeTicks,
    projectileDamage: tuning.projectileDamage,
  };
}

function resolveHostileWeaponConfig(
  hostileWeapon: ThreatDefinition['hostileWeapon'],
  config: Readonly<CombatConfig>,
) {
  if (!hostileWeapon) return null;
  const tuning = config.hostileWeapons?.[hostileWeapon];
  if (!tuning) throw new RangeError(`Hostile weapon ${hostileWeapon} is unavailable.`);
  return { ...tuning };
}

function validateAerialConfig(config: NonNullable<CombatConfig['aerial']>): void {
  const collision = config.flight.collision;
  const damage = config.collisionDamage;
  const positive = [
    config.standoffDistance,
    config.standoffTolerance,
    config.leashDistance,
    config.waypointArrivalDistance,
    config.returnArrivalDistance,
    damage.damagePerSpeed,
    damage.maxDamage,
  ];
  if (
    !collision ||
    !positive.every((value) => Number.isFinite(value) && value > 0) ||
    config.standoffTolerance >= config.standoffDistance ||
    config.leashDistance <= config.standoffDistance + config.standoffTolerance ||
    !Number.isFinite(damage.minimumSpeed) ||
    damage.minimumSpeed < 0 ||
    damage.damagePerSpeed > MAX_DAMAGE ||
    !Number.isSafeInteger(damage.maxDamage) ||
    damage.maxDamage > MAX_DAMAGE ||
    !Number.isSafeInteger(damage.graceTicks) ||
    damage.graceTicks < 0 ||
    damage.graceTicks > MAX_COMBAT_TICKS ||
    !Number.isSafeInteger(config.engagementTicks) ||
    config.engagementTicks <= 0 ||
    config.engagementTicks > MAX_COMBAT_TICKS ||
    !Number.isSafeInteger(config.lineOfSightLossTicks) ||
    config.lineOfSightLossTicks <= 0 ||
    config.lineOfSightLossTicks > config.engagementTicks ||
    ![
      config.standoffDistance,
      config.standoffTolerance,
      config.leashDistance,
      config.waypointArrivalDistance,
      config.returnArrivalDistance,
    ].every((value) => value <= MAX_COMBAT_DISTANCE)
  ) {
    throw new RangeError('Aerial threat tuning is invalid.');
  }
}

function cloneResources(resources: Readonly<PlayerResources>): PlayerResources {
  const clone: PlayerResources = {
    armor: resources.armor,
    fuelTicks: resources.fuelTicks,
    cannonAmmo: resources.cannonAmmo,
    rockets: resources.rockets,
  };
  for (const key of GUIDED_AMMO_KEYS) {
    const value = resources[key];
    if (value !== undefined) clone[key] = value;
  }
  return clone;
}

function cloneCombatConfig(config: Readonly<CombatConfig>): CombatConfig {
  return {
    flight: {
      ...config.flight,
      ...(config.flight.collision
        ? {
            collision: {
              ...config.flight.collision,
              halfExtents: { ...config.flight.collision.halfExtents },
            },
          }
        : {}),
    },
    cannon: { ...config.cannon },
    rocket: { ...config.rocket },
    threat: {
      ...config.threat,
      ...(config.threat.playerTail ? { playerTail: { ...config.threat.playerTail } } : {}),
      ...(config.threat.playerHitBoxes
        ? { playerHitBoxes: structuredClone(config.threat.playerHitBoxes) }
        : {}),
    },
    defaultAimDistance: config.defaultAimDistance,
    muzzleOffsetY: config.muzzleOffsetY,
    ...(config.playerMuzzles ? { playerMuzzles: structuredClone(config.playerMuzzles) } : {}),
    supplyMaximumSpeed: config.supplyMaximumSpeed,
    supplyMaximumClearance: config.supplyMaximumClearance,
    ...(config.missileTargeting ? { missileTargeting: true } : {}),
    ...(config.collisionDamage ? { collisionDamage: { ...config.collisionDamage } } : {}),
    ...(config.aerial
      ? {
          aerial: {
            ...config.aerial,
            collisionDamage: { ...config.aerial.collisionDamage },
            flight: {
              ...config.aerial.flight,
              ...(config.aerial.flight.collision
                ? {
                    collision: {
                      ...config.aerial.flight.collision,
                      halfExtents: { ...config.aerial.flight.collision.halfExtents },
                    },
                  }
                : {}),
            },
          },
        }
      : {}),
    ...(config.threatProfiles
      ? {
          threatProfiles: Object.fromEntries(
            Object.entries(config.threatProfiles).map(([id, profile]) => [
              id,
              profile ? { ...profile } : profile,
            ]),
          ),
        }
      : {}),
    ...(config.playerDamageByProtection
      ? {
          playerDamageByProtection: Object.fromEntries(
            Object.entries(config.playerDamageByProtection).map(([protectionClass, tuning]) => [
              protectionClass,
              { ...tuning },
            ]),
          ) as CombatConfig['playerDamageByProtection'],
        }
      : {}),
    ...(config.hostileWeapons
      ? {
          hostileWeapons: Object.fromEntries(
            Object.entries(config.hostileWeapons).map(([kind, tuning]) => [kind, { ...tuning }]),
          ) as CombatConfig['hostileWeapons'],
        }
      : {}),
    ...(config.explosives
      ? {
          explosives: {
            minimumDetonationIntervalTicks: config.explosives.minimumDetonationIntervalTicks,
            profiles: Object.fromEntries(
              Object.entries(config.explosives.profiles).map(([kind, profile]) => [kind, { ...profile }]),
            ) as NonNullable<CombatConfig['explosives']>['profiles'],
          },
        }
      : {}),
    ...(config.ammoDrop ? { ammoDrop: { ...config.ammoDrop } } : {}),
    ...(config.sceneryFire ? { sceneryFire: { ...config.sceneryFire } } : {}),
    ...(config.countermeasures
      ? {
          countermeasures: {
            ...config.countermeasures,
            supplyCharges: { ...config.countermeasures.supplyCharges },
          },
        }
      : {}),
  };
}

function cloneCommit(commit: DestructionCommit): DestructionCommit {
  return structuredClone(commit);
}

type WithoutEventEnvelope<Event> = Event extends CombatEvent
  ? Omit<Event, 'formatVersion' | 'tick' | 'sequence' | 'eventId'>
  : never;
type EventPayload = WithoutEventEnvelope<CombatEvent>;
type EventEmitter = (
  event: EventPayload,
  formatVersion?:
    | typeof CONTRACT_FORMAT_VERSION
    | typeof HOSTILE_COMBAT_FORMAT_VERSION
    | typeof EXPLOSIVE_COMBAT_FORMAT_VERSION,
) => void;
type CommitDestruction = (commit: DestructionCommit) => void;
