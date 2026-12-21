import {
  CONTRACT_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  assertContract,
  type FlightInput,
  type FlightSnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { DEFAULT_FLIGHT_CONFIG } from './config.js';
import { clamp, moveAngleToward, moveToward, normalizeAngle } from './math.js';
import type {
  FlightConfig,
  FlightEnvironment,
  FlightImpact,
  FlightSpawn,
  FlightStepResult,
} from './types.js';

const TICK_SECONDS = 1 / SIMULATION_TICKS_PER_SECOND;
const OBSTACLE_SEARCH_STEPS = 16;
const MAX_FOOTPRINT_RADIUS = 16;
const MAX_HORIZONTAL_PROBE_DISTANCE = 256;
const MAX_TERRAIN_SEGMENTS = 1_024;
const MAX_TERRAIN_COLUMNS = 16_384;
const MAX_TUNING_VALUE = 1_000_000;
const MAX_VERTICAL_BRAKING_TICKS = 100_000;
const ALTITUDE_ARRIVAL_EPSILON = 1e-9;
const MAX_COLLISION_CONTACTS = 3;
const MAX_MOTION_ITERATIONS = 6;
const PLANE_TIE_EPSILON = 1e-12;

interface HorizontalLimits {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface HorizontalVelocity {
  readonly x: number;
  readonly z: number;
}

interface VirtualPlaneCrossing {
  readonly fraction: number;
  readonly stopNegativeX: boolean;
  readonly stopPositiveX: boolean;
  readonly stopFloor: boolean;
  readonly stopNegativeZ: boolean;
  readonly stopPositiveZ: boolean;
}

export function createFlightSnapshot(
  spawn: FlightSpawn,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig> = DEFAULT_FLIGHT_CONFIG,
): FlightSnapshot {
  assertValidConfig(config);
  assertFiniteVector(spawn.position, 'spawn position');
  if (
    (spawn.yawRadians !== undefined && !Number.isFinite(spawn.yawRadians)) ||
    (spawn.aimRadians !== undefined && !Number.isFinite(spawn.aimRadians))
  ) {
    throw new RangeError('spawn angles must be finite when provided');
  }
  if (!Number.isSafeInteger(spawn.tick ?? 0) || (spawn.tick ?? 0) < 0) {
    throw new RangeError('spawn tick must be a non-negative safe integer');
  }

  const limits = getHorizontalLimits(environment, config);
  const x = clamp(spawn.position.x, limits.minX, limits.maxX);
  const z = clamp(spawn.position.z, limits.minZ, limits.maxZ);
  const surface = highestSurfaceAlongPath(x, z, x, z, environment, config);
  const yawRadians = normalizeAngle(spawn.yawRadians ?? 0);

  const snapshot = {
    formatVersion: CONTRACT_FORMAT_VERSION,
    tick: spawn.tick ?? 0,
    playerId: spawn.playerId,
    position: {
      x: canonicalNumber(x),
      y: canonicalNumber(Math.max(spawn.position.y, surface + config.normalClearance)),
      z: canonicalNumber(z),
    },
    velocity: { x: 0, y: 0, z: 0 },
    yawRadians: canonicalNumber(yawRadians),
    aimRadians: canonicalNumber(normalizeAngle(spawn.aimRadians ?? yawRadians)),
    hoverActive: false,
  } satisfies FlightSnapshot;
  assertContract('FlightSnapshot', snapshot);
  return snapshot;
}

/** Clearance above the same conservative rotor footprint used by the flight controller. */
export function getFlightClearance(
  snapshot: FlightSnapshot,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig> = DEFAULT_FLIGHT_CONFIG,
): number {
  assertValidConfig(config);
  assertFiniteVector(snapshot.position, 'snapshot position');
  const { x, y, z } = snapshot.position;
  if (config.collision) {
    if (!environment.sweepTerrain) {
      throw new Error('FlightEnvironment.sweepTerrain is required for collision-enabled flight');
    }
    const physicalRadius = Math.max(config.collision.halfExtents.x, config.collision.halfExtents.z);
    const highestBroadphaseSurface = highestSurfaceInSweptFootprint(
      x,
      z,
      x,
      z,
      environment,
      physicalRadius,
      new Set<string>(),
    );
    const boxBottom = y - config.collision.halfExtents.y;
    if (highestBroadphaseSurface <= boxBottom) return Math.max(0, y - highestBroadphaseSurface);

    const floorCenterY = config.collision.halfExtents.y;
    // At low clearance the solid sweep refines the conservative column bound.
    // Water is not part of that sweep, so account for its level independently.
    const waterClearance = environment.waterLevel
      ? Math.max(
          0,
          y - highestSurfaceInSweptFootprint(x, z, x, z, environment, physicalRadius, new Set(), true),
        )
      : Number.POSITIVE_INFINITY;
    const hit = environment.sweepTerrain(
      snapshot.position,
      { x, y: floorCenterY, z },
      config.collision.halfExtents,
      config.collision.contactPolicy,
    );
    if (!hit) return Math.min(waterClearance, Math.max(0, y));
    assertValidSweepHit(hit);
    if (hit.startsInside) return 0;
    const hitCenterY = y + (floorCenterY - y) * hit.fraction;
    return Math.min(waterClearance, Math.max(0, y - hitCenterY + config.collision.halfExtents.y));
  }
  const surface = highestSurfaceAlongPath(x, z, x, z, environment, config);
  return Math.max(0, y - surface);
}

export function stepFlight(
  previous: FlightSnapshot,
  input: FlightInput,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig> = DEFAULT_FLIGHT_CONFIG,
): FlightSnapshot {
  return stepFlightWithImpact(previous, input, environment, config).snapshot;
}

/** Advances one deterministic tick and reports the strongest solid terrain contact. */
export function stepFlightWithImpact(
  previous: FlightSnapshot,
  input: FlightInput,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig> = DEFAULT_FLIGHT_CONFIG,
): FlightStepResult {
  if (!config.collision) return { snapshot: stepLegacyFlight(previous, input, environment, config) };
  return stepCollisionFlight(previous, input, environment, config);
}

function stepLegacyFlight(
  previous: FlightSnapshot,
  input: FlightInput,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig>,
): FlightSnapshot {
  assertValidConfig(config);
  if (
    !Number.isSafeInteger(previous.tick) ||
    previous.tick < 0 ||
    previous.tick === Number.MAX_SAFE_INTEGER
  ) {
    throw new RangeError('previous tick must be an incrementable non-negative safe integer');
  }

  const limits = getHorizontalLimits(environment, config);
  const movement = normalizedInput(input.move.x, input.move.z);
  const maximumSpeed = input.hover ? config.hoverMaxHorizontalSpeed : config.maxHorizontalSpeed;
  const targetVelocity = { x: movement.x * maximumSpeed, z: movement.z * maximumSpeed };
  const horizontalAcceleration = input.hover
    ? config.hoverHorizontalAcceleration
    : movement.magnitude === 0
      ? config.horizontalBraking
      : config.horizontalAcceleration;
  let horizontalVelocity = moveHorizontalVelocity(
    previous.velocity,
    targetVelocity,
    horizontalAcceleration * TICK_SECONDS,
  );

  let candidateX = previous.position.x + horizontalVelocity.x * TICK_SECONDS;
  let candidateZ = previous.position.z + horizontalVelocity.z * TICK_SECONDS;
  const boundedX = clamp(candidateX, limits.minX, limits.maxX);
  const boundedZ = clamp(candidateZ, limits.minZ, limits.maxZ);
  if (boundedX !== candidateX) horizontalVelocity = { ...horizontalVelocity, x: 0 };
  if (boundedZ !== candidateZ) horizontalVelocity = { ...horizontalVelocity, z: 0 };
  candidateX = boundedX;
  candidateZ = boundedZ;

  const clearance = input.hover ? config.hoverClearance : config.normalClearance;
  const lookaheadSeconds = Math.max(config.terrainLookaheadSeconds, TICK_SECONDS);
  const lookaheadX = clamp(
    previous.position.x + horizontalVelocity.x * lookaheadSeconds,
    limits.minX,
    limits.maxX,
  );
  const lookaheadZ = clamp(
    previous.position.z + horizontalVelocity.z * lookaheadSeconds,
    limits.minZ,
    limits.maxZ,
  );
  const anticipatedSurface = Math.max(
    highestSurfaceAlongPath(
      previous.position.x,
      previous.position.z,
      lookaheadX,
      lookaheadZ,
      environment,
      config,
    ),
    highestSurfaceAlongPath(
      previous.position.x,
      previous.position.z,
      candidateX,
      candidateZ,
      environment,
      config,
    ),
  );
  const targetAltitude = anticipatedSurface + clearance;
  const minimumAltitude =
    highestSurfaceAlongPath(
      previous.position.x,
      previous.position.z,
      previous.position.x,
      previous.position.z,
      environment,
      config,
    ) + config.hoverClearance;
  const vertical = advanceAltitude(
    previous.position.y,
    previous.velocity.y,
    targetAltitude,
    minimumAltitude,
    config,
  );

  const safeFraction = findSafeHorizontalFraction(
    previous.position.x,
    previous.position.z,
    candidateX,
    candidateZ,
    vertical.y,
    clearance,
    environment,
    config,
  );
  const x = previous.position.x + (candidateX - previous.position.x) * safeFraction;
  const z = previous.position.z + (candidateZ - previous.position.z) * safeFraction;
  if (safeFraction < 1) horizontalVelocity = { x: 0, z: 0 };

  const aimRadians =
    input.aim.x === 0 && input.aim.z === 0
      ? normalizeAngle(previous.aimRadians)
      : normalizeAngle(Math.atan2(input.aim.x, input.aim.z));
  const yawRadians = moveAngleToward(
    previous.yawRadians,
    aimRadians,
    config.yawRateRadiansPerSecond * TICK_SECONDS,
  );

  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    tick: previous.tick + 1,
    playerId: previous.playerId,
    position: {
      x: canonicalNumber(x),
      y: canonicalNumber(vertical.y),
      z: canonicalNumber(z),
    },
    velocity: {
      x: canonicalNumber(horizontalVelocity.x),
      y: canonicalNumber(vertical.velocity),
      z: canonicalNumber(horizontalVelocity.z),
    },
    yawRadians: canonicalNumber(yawRadians),
    aimRadians: canonicalNumber(aimRadians),
    hoverActive: input.hover,
  };
}

function stepCollisionFlight(
  previous: FlightSnapshot,
  input: FlightInput,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig>,
): FlightStepResult {
  assertValidConfig(config);
  const collision = config.collision;
  if (!collision) throw new Error('collision flight requires collision tuning');
  if (!environment.sweepTerrain) {
    throw new Error('FlightEnvironment.sweepTerrain is required for collision-enabled flight');
  }
  if (
    !Number.isSafeInteger(previous.tick) ||
    previous.tick < 0 ||
    previous.tick === Number.MAX_SAFE_INTEGER
  ) {
    throw new RangeError('previous tick must be an incrementable non-negative safe integer');
  }

  const limits = getHorizontalLimits(environment, config);
  const movement = normalizedInput(input.move.x, input.move.z);
  const maximumSpeed = input.hover ? config.hoverMaxHorizontalSpeed : config.maxHorizontalSpeed;
  const targetVelocity = { x: movement.x * maximumSpeed, z: movement.z * maximumSpeed };
  const horizontalAcceleration = input.hover
    ? config.hoverHorizontalAcceleration
    : movement.magnitude === 0
      ? config.horizontalBraking
      : config.horizontalAcceleration;
  const horizontalVelocity = moveHorizontalVelocity(
    previous.velocity,
    targetVelocity,
    horizontalAcceleration * TICK_SECONDS,
  );

  const candidateX = previous.position.x + horizontalVelocity.x * TICK_SECONDS;
  const candidateZ = previous.position.z + horizontalVelocity.z * TICK_SECONDS;
  const boundedX = clamp(candidateX, limits.minX, limits.maxX);
  const boundedZ = clamp(candidateZ, limits.minZ, limits.maxZ);

  const clearance = input.hover ? config.hoverClearance : config.normalClearance;
  const lookaheadSeconds = Math.max(config.terrainLookaheadSeconds, TICK_SECONDS);
  const lookaheadX = clamp(
    previous.position.x + horizontalVelocity.x * lookaheadSeconds,
    limits.minX,
    limits.maxX,
  );
  const lookaheadZ = clamp(
    previous.position.z + horizontalVelocity.z * lookaheadSeconds,
    limits.minZ,
    limits.maxZ,
  );
  const anticipatedSurface = Math.max(
    highestSurfaceAlongPath(
      previous.position.x,
      previous.position.z,
      lookaheadX,
      lookaheadZ,
      environment,
      config,
    ),
    highestSurfaceAlongPath(
      previous.position.x,
      previous.position.z,
      boundedX,
      boundedZ,
      environment,
      config,
    ),
  );
  const vertical = advanceAltitude(
    previous.position.y,
    previous.velocity.y,
    anticipatedSurface + clearance,
    Number.NEGATIVE_INFINITY,
    config,
  );

  const resolved = resolveTerrainContacts(
    previous.position,
    { x: candidateX, y: vertical.y, z: candidateZ },
    { x: horizontalVelocity.x, y: vertical.velocity, z: horizontalVelocity.z },
    environment,
    collision,
    limits,
  );
  const { position, velocity } = resolved;

  const aimRadians =
    input.aim.x === 0 && input.aim.z === 0
      ? normalizeAngle(previous.aimRadians)
      : normalizeAngle(Math.atan2(input.aim.x, input.aim.z));
  const yawRadians = moveAngleToward(
    previous.yawRadians,
    aimRadians,
    config.yawRateRadiansPerSecond * TICK_SECONDS,
  );
  const snapshot: FlightSnapshot = {
    formatVersion: CONTRACT_FORMAT_VERSION,
    tick: previous.tick + 1,
    playerId: previous.playerId,
    position: {
      x: canonicalNumber(position.x),
      y: canonicalNumber(position.y),
      z: canonicalNumber(position.z),
    },
    velocity: {
      x: canonicalNumber(velocity.x),
      y: canonicalNumber(velocity.y),
      z: canonicalNumber(velocity.z),
    },
    yawRadians: canonicalNumber(yawRadians),
    aimRadians: canonicalNumber(aimRadians),
    hoverActive: input.hover,
  };
  return resolved.impact ? { snapshot, impact: resolved.impact } : { snapshot };
}

function resolveTerrainContacts(
  start: Readonly<WorldVector3>,
  target: Readonly<WorldVector3>,
  initialVelocity: Readonly<WorldVector3>,
  environment: FlightEnvironment,
  collision: NonNullable<FlightConfig['collision']>,
  limits: HorizontalLimits,
): { position: WorldVector3; velocity: WorldVector3; impact?: FlightImpact } {
  if (!environment.sweepTerrain) {
    throw new Error('FlightEnvironment.sweepTerrain is required for collision-enabled flight');
  }

  let position = { ...start };
  let velocity = { ...initialVelocity };
  let remainingSeconds = TICK_SECONDS;
  let endpoint = { ...target };
  let impact: FlightImpact | undefined;
  let solidContacts = 0;

  for (let iteration = 0; iteration < MAX_MOTION_ITERATIONS; iteration += 1) {
    const plane = findVirtualPlaneCrossing(position, endpoint, limits, collision.halfExtents.y);
    const segmentEnd = interpolateVector(position, endpoint, plane?.fraction ?? 1);
    const segmentSeconds = remainingSeconds * (plane?.fraction ?? 1);
    const hit = environment.sweepTerrain(
      position,
      segmentEnd,
      collision.halfExtents,
      collision.contactPolicy,
    );
    if (!hit) {
      position = segmentEnd;
      remainingSeconds -= segmentSeconds;
      if (!plane || remainingSeconds <= 0) break;
      velocity = stopOutwardVelocity(velocity, plane);
      endpoint = addScaledVector(position, velocity, remainingSeconds);
      continue;
    }
    assertValidSweepHit(hit);
    if (hit.startsInside) {
      // Exceptional authored/restored overlap: never manufacture damage or teleport the aircraft.
      velocity = { x: 0, y: 0, z: 0 };
      break;
    }

    position = interpolateVector(position, segmentEnd, hit.fraction);
    remainingSeconds -= segmentSeconds * hit.fraction;
    const inwardSpeed = Math.max(0, -dot(velocity, hit.normal));
    if (inwardSpeed > 0) {
      if (!impact || inwardSpeed > impact.speed) {
        impact = { speed: inwardSpeed, normal: { ...hit.normal } };
      }
      const responseScale = inwardSpeed >= collision.minimumBounceSpeed ? 1 + collision.restitution : 1;
      velocity = addScaledVector(velocity, hit.normal, inwardSpeed * responseScale);
    }

    solidContacts += 1;
    if (remainingSeconds <= 0 || solidContacts >= MAX_COLLISION_CONTACTS) break;
    endpoint = addScaledVector(position, velocity, remainingSeconds);
  }

  return impact ? { position, velocity, impact } : { position, velocity };
}

function findVirtualPlaneCrossing(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  limits: HorizontalLimits,
  floorY: number,
): VirtualPlaneCrossing | undefined {
  const candidates: Array<{
    readonly fraction: number;
    readonly axis: 'negativeX' | 'positiveX' | 'floor' | 'negativeZ' | 'positiveZ';
  }> = [];
  const delta = { x: end.x - start.x, y: end.y - start.y, z: end.z - start.z };
  if (end.x < limits.minX && delta.x < 0) {
    candidates.push({ fraction: (limits.minX - start.x) / delta.x, axis: 'negativeX' });
  }
  if (end.x > limits.maxX && delta.x > 0) {
    candidates.push({ fraction: (limits.maxX - start.x) / delta.x, axis: 'positiveX' });
  }
  if (end.y < floorY && delta.y < 0) {
    candidates.push({ fraction: (floorY - start.y) / delta.y, axis: 'floor' });
  }
  if (end.z < limits.minZ && delta.z < 0) {
    candidates.push({ fraction: (limits.minZ - start.z) / delta.z, axis: 'negativeZ' });
  }
  if (end.z > limits.maxZ && delta.z > 0) {
    candidates.push({ fraction: (limits.maxZ - start.z) / delta.z, axis: 'positiveZ' });
  }
  if (candidates.length === 0) return undefined;

  const fraction = clamp(Math.min(...candidates.map((candidate) => candidate.fraction)), 0, 1);
  const tiedAxes = new Set(
    candidates
      .filter((candidate) => Math.abs(candidate.fraction - fraction) <= PLANE_TIE_EPSILON)
      .map((candidate) => candidate.axis),
  );
  return {
    fraction,
    stopNegativeX: tiedAxes.has('negativeX'),
    stopPositiveX: tiedAxes.has('positiveX'),
    stopFloor: tiedAxes.has('floor'),
    stopNegativeZ: tiedAxes.has('negativeZ'),
    stopPositiveZ: tiedAxes.has('positiveZ'),
  };
}

function stopOutwardVelocity(velocity: Readonly<WorldVector3>, plane: VirtualPlaneCrossing): WorldVector3 {
  return {
    x: (plane.stopNegativeX && velocity.x < 0) || (plane.stopPositiveX && velocity.x > 0) ? 0 : velocity.x,
    y: plane.stopFloor && velocity.y < 0 ? 0 : velocity.y,
    z: (plane.stopNegativeZ && velocity.z < 0) || (plane.stopPositiveZ && velocity.z > 0) ? 0 : velocity.z,
  };
}

function interpolateVector(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  fraction: number,
): WorldVector3 {
  return {
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
    z: start.z + (end.z - start.z) * fraction,
  };
}

function addScaledVector(
  vector: Readonly<WorldVector3>,
  direction: Readonly<WorldVector3>,
  scale: number,
): WorldVector3 {
  return {
    x: vector.x + direction.x * scale,
    y: vector.y + direction.y * scale,
    z: vector.z + direction.z * scale,
  };
}

function dot(left: Readonly<WorldVector3>, right: Readonly<WorldVector3>): number {
  return left.x * right.x + left.y * right.y + left.z * right.z;
}

function assertValidSweepHit(hit: {
  readonly fraction: number;
  readonly normal: Readonly<WorldVector3>;
  readonly startsInside: boolean;
}): void {
  const normalMagnitude = Math.abs(hit.normal.x) + Math.abs(hit.normal.y) + Math.abs(hit.normal.z);
  if (
    !Number.isFinite(hit.fraction) ||
    hit.fraction < 0 ||
    hit.fraction > 1 ||
    ![hit.normal.x, hit.normal.y, hit.normal.z].every(Number.isFinite) ||
    normalMagnitude !== 1 ||
    ![hit.normal.x, hit.normal.y, hit.normal.z].every((component) => [-1, 0, 1].includes(component)) ||
    typeof hit.startsInside !== 'boolean'
  ) {
    throw new RangeError('sweepTerrain returned an invalid voxel sweep hit');
  }
}

function normalizedInput(x: number, z: number): { x: number; z: number; magnitude: number } {
  const magnitude = Math.hypot(x, z);
  if (magnitude === 0) return { x: 0, z: 0, magnitude: 0 };
  const divisor = Math.max(1, magnitude);
  return { x: x / divisor, z: z / divisor, magnitude: Math.min(1, magnitude) };
}

function moveHorizontalVelocity(
  current: HorizontalVelocity,
  target: HorizontalVelocity,
  maximumDelta: number,
): HorizontalVelocity {
  const deltaX = target.x - current.x;
  const deltaZ = target.z - current.z;
  const distance = Math.hypot(deltaX, deltaZ);
  if (distance <= maximumDelta || distance === 0) return { x: target.x, z: target.z };
  const scale = maximumDelta / distance;
  return { x: current.x + deltaX * scale, z: current.z + deltaZ * scale };
}

function advanceAltitude(
  currentY: number,
  currentVelocity: number,
  targetY: number,
  minimumY: number,
  config: Readonly<FlightConfig>,
): { y: number; velocity: number } {
  const delta = targetY - currentY;
  const maximumSpeed = delta >= 0 ? config.maxClimbSpeed : config.maxDescentSpeed;
  const maximumVelocityDelta = config.verticalAcceleration * TICK_SECONDS;
  const stoppingSpeed = maximumStoppingSpeed(Math.abs(delta), maximumSpeed, maximumVelocityDelta);
  const targetVelocity = Math.sign(delta) * stoppingSpeed;
  let velocity = moveToward(currentVelocity, targetVelocity, maximumVelocityDelta);
  let y = currentY + velocity * TICK_SECONDS;

  const crossedTarget = delta !== 0 && Math.sign(targetY - y) !== Math.sign(delta);
  const reachedTarget = Math.abs(targetY - y) <= ALTITUDE_ARRIVAL_EPSILON;
  if ((crossedTarget || reachedTarget) && Math.abs(currentVelocity) <= maximumVelocityDelta) {
    y = targetY;
    velocity = 0;
  }

  if (y < minimumY) {
    const floorVelocity = (minimumY - currentY) / TICK_SECONDS;
    if (Math.abs(floorVelocity - currentVelocity) <= maximumVelocityDelta) {
      velocity = floorVelocity;
    } else {
      // Only an invalid input snapshot or a floor raised beneath the aircraft can reach this
      // collision response. Publishing a non-penetrating state takes precedence over inertia.
      velocity = 0;
    }
    y = minimumY;
  }
  return { y, velocity };
}

function maximumStoppingSpeed(distance: number, maximumSpeed: number, velocityDelta: number): number {
  let lower = 0;
  let upper = maximumSpeed;
  for (let iteration = 0; iteration < 32; iteration += 1) {
    const candidate = (lower + upper) / 2;
    if (stoppingDistance(candidate, velocityDelta) <= distance) lower = candidate;
    else upper = candidate;
  }
  return lower;
}

function stoppingDistance(speed: number, velocityDelta: number): number {
  const brakingTicks = Math.ceil(speed / velocityDelta);
  const velocitySum = brakingTicks * speed - (velocityDelta * brakingTicks * (brakingTicks - 1)) / 2;
  return velocitySum * TICK_SECONDS;
}

function findSafeHorizontalFraction(
  startX: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  altitude: number,
  clearance: number,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig>,
): number {
  const isSafe = (fraction: number): boolean => {
    const x = startX + (targetX - startX) * fraction;
    const z = startZ + (targetZ - startZ) * fraction;
    return highestSurfaceAlongPath(startX, startZ, x, z, environment, config) + clearance <= altitude;
  };

  if (isSafe(1)) return 1;
  if (!isSafe(0)) return 0;

  let safe = 0;
  let unsafe = 1;
  for (let iteration = 0; iteration < OBSTACLE_SEARCH_STEPS; iteration += 1) {
    const middle = (safe + unsafe) / 2;
    if (isSafe(middle)) safe = middle;
    else unsafe = middle;
  }
  return safe;
}

function highestSurfaceAlongPath(
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  environment: FlightEnvironment,
  config: Readonly<FlightConfig>,
): number {
  const distance = Math.hypot(endX - startX, endZ - startZ);
  if (!Number.isFinite(distance) || distance > MAX_HORIZONTAL_PROBE_DISTANCE) {
    throw new RangeError('flight terrain query exceeds the bounded probe distance');
  }
  const steps = Math.max(1, Math.ceil(distance / config.terrainProbeSpacing));
  if (!Number.isSafeInteger(steps) || steps > MAX_TERRAIN_SEGMENTS) {
    throw new RangeError('flight terrain query exceeds the bounded segment count');
  }
  let highest = Number.NEGATIVE_INFINITY;
  const queriedColumns = new Set<string>();
  for (let step = 0; step < steps; step += 1) {
    const startFraction = step / steps;
    const endFraction = (step + 1) / steps;
    highest = Math.max(
      highest,
      highestSurfaceInSweptFootprint(
        startX + (endX - startX) * startFraction,
        startZ + (endZ - startZ) * startFraction,
        startX + (endX - startX) * endFraction,
        startZ + (endZ - startZ) * endFraction,
        environment,
        config.footprintRadius,
        queriedColumns,
      ),
    );
  }
  return highest;
}

function highestSurfaceInSweptFootprint(
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  environment: FlightEnvironment,
  radius: number,
  queriedColumns: Set<string>,
  waterOnly = false,
): number {
  let highest = Number.NEGATIVE_INFINITY;
  const cellSize = environment.terrainCellSize ?? 1;
  const firstColumnX = Math.ceil((Math.min(startX, endX) - radius) / cellSize) - 1;
  const lastColumnX = Math.floor((Math.max(startX, endX) + radius) / cellSize);
  const firstColumnZ = Math.ceil((Math.min(startZ, endZ) - radius) / cellSize) - 1;
  const lastColumnZ = Math.floor((Math.max(startZ, endZ) + radius) / cellSize);
  if (![firstColumnX, lastColumnX, firstColumnZ, lastColumnZ].every(Number.isSafeInteger)) {
    throw new RangeError('flight terrain query requires safe voxel column coordinates');
  }

  for (let columnX = firstColumnX; columnX <= lastColumnX; columnX += 1) {
    const sampleX = columnInteriorSample(columnX, cellSize, environment.bounds.minX, environment.bounds.maxX);
    if (sampleX === undefined) continue;
    for (let columnZ = firstColumnZ; columnZ <= lastColumnZ; columnZ += 1) {
      const key = `${columnX}:${columnZ}`;
      if (queriedColumns.has(key)) continue;
      if (queriedColumns.size >= MAX_TERRAIN_COLUMNS) {
        throw new RangeError('flight terrain query exceeds the bounded column count');
      }
      const sampleZ = columnInteriorSample(
        columnZ,
        cellSize,
        environment.bounds.minZ,
        environment.bounds.maxZ,
      );
      if (sampleZ === undefined) continue;
      queriedColumns.add(key);
      const queriedHeight = waterOnly ? undefined : environment.surfaceHeight(sampleX, sampleZ);
      if (queriedHeight !== undefined && !Number.isFinite(queriedHeight)) {
        throw new RangeError('surfaceHeight must return a finite number or undefined');
      }
      const waterLevel = environment.waterLevel?.(sampleX, sampleZ);
      if (waterLevel !== undefined && !Number.isFinite(waterLevel)) {
        throw new RangeError('waterLevel must return a finite number or undefined');
      }
      highest = Math.max(highest, queriedHeight ?? 0, waterLevel ?? Number.NEGATIVE_INFINITY);
    }
  }
  return highest;
}

function columnInteriorSample(
  column: number,
  cellSize: number,
  minimum: number,
  maximum: number,
): number | undefined {
  const overlapMinimum = Math.max(column * cellSize, minimum);
  const overlapMaximum = Math.min((column + 1) * cellSize, maximum);
  if (overlapMinimum >= overlapMaximum) return undefined;
  return (overlapMinimum + overlapMaximum) / 2;
}

function getHorizontalLimits(
  environment: FlightEnvironment,
  config: Readonly<FlightConfig>,
): HorizontalLimits {
  const { minX, maxX, minZ, maxZ } = environment.bounds;
  if (![minX, maxX, minZ, maxZ].every(Number.isFinite) || minX >= maxX || minZ >= maxZ) {
    throw new RangeError('flight bounds must be finite and have positive width and depth');
  }

  const inset = config.boundaryMargin + config.footprintRadius;
  const limits = { minX: minX + inset, maxX: maxX - inset, minZ: minZ + inset, maxZ: maxZ - inset };
  if (limits.minX > limits.maxX || limits.minZ > limits.maxZ) {
    throw new RangeError('flight bounds are too small for the configured footprint and margin');
  }
  return limits;
}

function assertFiniteVector(vector: { x: number; y: number; z: number }, label: string): void {
  if (![vector.x, vector.y, vector.z].every(Number.isFinite)) {
    throw new RangeError(`${label} must contain finite coordinates`);
  }
}

function canonicalNumber(value: number): number {
  return value === 0 ? 0 : value;
}

function assertValidConfig(config: Readonly<FlightConfig>): void {
  const collision = config.collision;
  const positive = [
    config.maxHorizontalSpeed,
    config.horizontalAcceleration,
    config.horizontalBraking,
    config.hoverMaxHorizontalSpeed,
    config.hoverHorizontalAcceleration,
    config.yawRateRadiansPerSecond,
    config.footprintRadius,
    config.maxClimbSpeed,
    config.maxDescentSpeed,
    config.verticalAcceleration,
  ];
  const nonNegative = [
    config.normalClearance,
    config.hoverClearance,
    config.boundaryMargin,
    config.terrainLookaheadSeconds,
  ];
  if (
    !positive.every((value) => Number.isFinite(value) && value > 0 && value <= MAX_TUNING_VALUE) ||
    !nonNegative.every((value) => Number.isFinite(value) && value >= 0 && value <= MAX_TUNING_VALUE) ||
    !Number.isFinite(config.terrainProbeSpacing) ||
    config.terrainProbeSpacing < 0.25 ||
    config.terrainProbeSpacing > 1 ||
    config.footprintRadius > MAX_FOOTPRINT_RADIUS ||
    config.maxHorizontalSpeed * Math.max(config.terrainLookaheadSeconds, TICK_SECONDS) >
      MAX_HORIZONTAL_PROBE_DISTANCE ||
    Math.max(config.maxClimbSpeed, config.maxDescentSpeed) / (config.verticalAcceleration * TICK_SECONDS) >
      MAX_VERTICAL_BRAKING_TICKS ||
    config.hoverMaxHorizontalSpeed > config.maxHorizontalSpeed ||
    config.hoverClearance > config.normalClearance ||
    (collision !== undefined &&
      (![collision.halfExtents.x, collision.halfExtents.y, collision.halfExtents.z].every(
        (value) => Number.isFinite(value) && value > 0 && value <= MAX_FOOTPRINT_RADIUS,
      ) ||
        collision.halfExtents.x > config.footprintRadius ||
        collision.halfExtents.y > config.hoverClearance ||
        collision.halfExtents.z > config.footprintRadius ||
        !Number.isFinite(collision.restitution) ||
        collision.restitution < 0 ||
        collision.restitution > 1 ||
        !Number.isFinite(collision.minimumBounceSpeed) ||
        collision.minimumBounceSpeed < 0 ||
        collision.minimumBounceSpeed > MAX_TUNING_VALUE ||
        (collision.contactPolicy !== undefined &&
          collision.contactPolicy !== 'legacy' &&
          collision.contactPolicy !== 'stable')))
  ) {
    throw new RangeError('flight configuration contains invalid tuning values');
  }
}
