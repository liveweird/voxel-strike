import { validateContract, type CombatEvent, type FlightInput } from '@voxel-strike/contracts';
import type { RemovedVoxel } from '@voxel-strike/voxels';

import { getFlightClearance, stepFlightWithImpact } from '../flight.js';
import type {
  AirfieldResponseDefinition,
  AirfieldResponseSnapshot,
  CombatConfig,
  CombatEnvironment,
  CombatState,
  MutableAirfieldResponse,
  MutableThreat,
  ThreatDefinition,
} from './types.js';

const PARKED_CENTER_OFFSET = 1.1;
const MAX_LAUNCH_PAD_RADIUS = 8;

type WithoutEventEnvelope<Event> = Event extends CombatEvent
  ? Omit<Event, 'formatVersion' | 'tick' | 'sequence' | 'eventId'>
  : never;
type EventEmitter = (event: WithoutEventEnvelope<CombatEvent>, formatVersion?: '1.0.0' | '2.0.0') => void;

const TAKEOFF_INPUT: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

export function validateAirfieldResponse(
  definition: Readonly<AirfieldResponseDefinition> | undefined,
  threats: readonly ThreatDefinition[],
  environment: CombatEnvironment,
  flight: Readonly<NonNullable<CombatConfig['aerial']>['flight']> | undefined,
  maximumDistance: number,
  maximumTicks: number,
): void {
  if (!definition) return;
  if (!flight) throw new RangeError('Airfield response requires aerial combat tuning.');
  if (!validateContract('StableId', definition.aircraftId)) {
    throw new RangeError('Airfield response aircraft id is invalid.');
  }
  if (!validateContract('StableId', definition.installationId)) {
    throw new RangeError('Airfield response installation id is invalid.');
  }
  if (definition.triggerTargetIds.length !== 3 || new Set(definition.triggerTargetIds).size !== 3) {
    throw new RangeError('Airfield response requires exactly three distinct trigger targets.');
  }
  if (definition.triggerTargetIds.some((id) => !validateContract('StableId', id))) {
    throw new RangeError('Airfield response trigger target id is invalid.');
  }
  if (definition.triggerTargetIds.includes(definition.aircraftId)) {
    throw new RangeError('Airfield response aircraft cannot also be a ground trigger target.');
  }
  if (
    definition.installationId === definition.aircraftId ||
    definition.triggerTargetIds.includes(definition.installationId)
  ) {
    throw new RangeError('Airfield response installation identity must be distinct from its actors.');
  }
  const aircraft = threats.find(({ id }) => id === definition.aircraftId);
  if (!aircraft?.aerial) {
    throw new RangeError('Airfield response aircraft must identify an existing aerial threat.');
  }
  for (const id of definition.triggerTargetIds) {
    const defender = threats.find((threat) => threat.id === id);
    if (!defender || defender.aerial) {
      throw new RangeError(`Airfield response trigger ${id} must identify an existing ground threat.`);
    }
  }
  const { position, radius } = definition.launchPad;
  if (
    ![position.x, position.y, position.z, radius].every(Number.isFinite) ||
    Math.abs(position.x) > maximumDistance ||
    Math.abs(position.y) > maximumDistance ||
    Math.abs(position.z) > maximumDistance ||
    radius <= 0 ||
    radius > MAX_LAUNCH_PAD_RADIUS
  ) {
    throw new RangeError('Airfield response launch pad must have finite bounded geometry.');
  }
  if (
    position.x - radius < environment.bounds.minX ||
    position.x + radius > environment.bounds.maxX ||
    position.z - radius < environment.bounds.minZ ||
    position.z + radius > environment.bounds.maxZ
  ) {
    throw new RangeError('Airfield response launch pad lies outside the flight bounds.');
  }
  if (
    aircraft.position.x !== position.x ||
    aircraft.position.y !== position.y + PARKED_CENTER_OFFSET ||
    aircraft.position.z !== position.z
  ) {
    throw new RangeError('Airfield response aircraft must be authored at the launch pad center.');
  }
  if (
    !Number.isSafeInteger(definition.launchDelayTicks) ||
    definition.launchDelayTicks <= 0 ||
    definition.launchDelayTicks > maximumTicks
  ) {
    throw new RangeError('Airfield response launch delay must be a positive bounded safe integer.');
  }
  if (!hasLaunchPadSupport(definition.launchPad, environment)) {
    throw new RangeError('Airfield response launch pad must have exact dry flat support.');
  }
  if (!hasClearLaunchCorridor(definition.launchPad, environment, flight)) {
    throw new RangeError('Airfield response parked hull and vertical launch corridor must be clear.');
  }
}

export function createAirfieldResponse(
  definition: Readonly<AirfieldResponseDefinition> | undefined,
  threats: readonly MutableThreat[],
): MutableAirfieldResponse | undefined {
  if (!definition) return undefined;
  const actorIds = [definition.aircraftId, ...definition.triggerTargetIds];
  return {
    aircraftId: definition.aircraftId,
    installationId: definition.installationId,
    triggerTargetIds: [...definition.triggerTargetIds],
    launchPad: {
      position: { ...definition.launchPad.position },
      radius: definition.launchPad.radius,
    },
    launchDelayTicks: definition.launchDelayTicks,
    phase: 'ready',
    launchAtTick: null,
    initialArmor: Object.fromEntries(
      actorIds.map((id) => [id, threats.find((threat) => threat.id === id)!.armor]),
    ),
    supportCheckPending: false,
    lifted: false,
  };
}

export function snapshotAirfieldResponse(
  response: Readonly<MutableAirfieldResponse> | undefined,
  tick: number,
): AirfieldResponseSnapshot | undefined {
  if (!response) return undefined;
  return {
    formatVersion: '1.0.0',
    aircraftId: response.aircraftId,
    installationId: response.installationId,
    phase: response.phase,
    lifted: response.lifted,
    launchTicksRemaining:
      response.phase === 'warning' && response.launchAtTick !== null
        ? Math.max(0, response.launchAtTick - tick)
        : 0,
  };
}

/** Returns true while normal aerial movement and weapon processing must remain suppressed. */
export function updateAirfieldAircraft(
  state: CombatState,
  threat: MutableThreat,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): boolean {
  const response = state.airfieldResponse;
  if (!response || response.aircraftId !== threat.id || response.phase === 'active') return false;
  suppressAircraftCombat(threat);
  if (response.phase === 'destroyed' || threat.armor <= 0) return true;
  if (response.phase === 'ready') return true;
  if (response.phase === 'warning') return true;
  if (response.supportCheckPending && !response.lifted) {
    response.supportCheckPending = false;
    if (
      !hasLaunchPadSupport(response.launchPad, environment) ||
      !hasClearLaunchCorridor(response.launchPad, environment, config.aerial!.flight)
    ) {
      destroyResponseAircraft(response, threat, emit);
      return true;
    }
  }
  const aerial = threat.aerial;
  const tuning = config.aerial;
  if (!aerial || !tuning) return true;
  const previousY = aerial.flight.position.y;
  const result = stepFlightWithImpact(aerial.flight, TAKEOFF_INPUT, environment, tuning.flight);
  aerial.flight = result.snapshot;
  threat.position = { ...result.snapshot.position };
  if (threat.position.y > previousY) response.lifted = true;
  if (getFlightClearance(aerial.flight, environment, tuning.flight) >= tuning.flight.normalClearance) {
    response.phase = 'active';
  }
  return true;
}

/** Resolves death/support precedence before observing scramble triggers. */
export function resolveAirfieldResponse(
  state: CombatState,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: EventEmitter,
): void {
  const response = state.airfieldResponse;
  if (!response || response.phase === 'destroyed') return;
  const aircraft = state.threats.find(({ id }) => id === response.aircraftId)!;
  if (aircraft.armor <= 0) {
    response.phase = 'destroyed';
    response.launchAtTick = null;
    return;
  }
  if (response.phase === 'active') return;
  if (response.supportCheckPending && !response.lifted) {
    response.supportCheckPending = false;
    if (!hasLaunchPadSupport(response.launchPad, environment)) {
      destroyResponseAircraft(response, aircraft, emit);
      return;
    }
  }
  if (response.phase === 'warning') {
    if (response.launchAtTick === null || tick < response.launchAtTick) return;
    response.supportCheckPending = false;
    if (
      !hasLaunchPadSupport(response.launchPad, environment) ||
      !hasClearLaunchCorridor(response.launchPad, environment, config.aerial!.flight)
    ) {
      destroyResponseAircraft(response, aircraft, emit);
      return;
    }
    response.phase = 'takeoff';
    return;
  }
  if (response.phase !== 'ready') return;
  const damaged = [response.aircraftId, ...response.triggerTargetIds].some((id) => {
    const threat = state.threats.find((candidate) => candidate.id === id)!;
    return threat.armor < response.initialArmor[id]!;
  });
  if (damaged || (config.missileTargeting && state.defense?.phase === 'active')) {
    response.phase = 'warning';
    response.launchAtTick = tick + response.launchDelayTicks;
  }
}

export function observeAirfieldTerrainRemoval(
  response: MutableAirfieldResponse | undefined,
  removedVoxels: readonly RemovedVoxel[],
  terrainCellSize: number,
): void {
  if (!response || response.phase === 'destroyed' || response.phase === 'active' || response.lifted) return;
  const { x, z } = response.launchPad.position;
  const radius = response.launchPad.radius;
  if (
    removedVoxels.some(({ coordinate }) => {
      const minX = coordinate.x * terrainCellSize;
      const minZ = coordinate.z * terrainCellSize;
      const dx = x < minX ? minX - x : x > minX + terrainCellSize ? x - minX - terrainCellSize : 0;
      const dz = z < minZ ? minZ - z : z > minZ + terrainCellSize ? z - minZ - terrainCellSize : 0;
      return dx * dx + dz * dz <= radius * radius;
    })
  ) {
    response.supportCheckPending = true;
  }
}

export function parkAirfieldAircraft(threat: MutableThreat, definition: AirfieldResponseDefinition): void {
  if (threat.id !== definition.aircraftId || !threat.aerial) return;
  const position = {
    x: definition.launchPad.position.x,
    y: definition.launchPad.position.y + PARKED_CENTER_OFFSET,
    z: definition.launchPad.position.z,
  };
  threat.aerial.flight = {
    ...threat.aerial.flight,
    position,
    velocity: { x: 0, y: 0, z: 0 },
    hoverActive: false,
  };
  threat.position = { ...position };
}

function suppressAircraftCombat(threat: MutableThreat): void {
  threat.aimingAt = null;
  threat.windupTicksRemaining = 0;
  threat.burstShotsRemaining = 0;
}

function destroyResponseAircraft(
  response: MutableAirfieldResponse,
  aircraft: MutableThreat,
  emit: EventEmitter,
): void {
  response.phase = 'destroyed';
  response.launchAtTick = null;
  aircraft.armor = 0;
  suppressAircraftCombat(aircraft);
  emit({ type: 'actor-destroyed', targetId: aircraft.id });
}

function hasLaunchPadSupport(
  launchPad: Readonly<{ position: Readonly<{ x: number; y: number; z: number }>; radius: number }>,
  environment: CombatEnvironment,
): boolean {
  const cellSize = environment.terrainCellSize ?? 1;
  const { x: centerX, y: groundY, z: centerZ } = launchPad.position;
  const minCellX = Math.floor((centerX - launchPad.radius) / cellSize);
  const maxCellX = Math.ceil((centerX + launchPad.radius) / cellSize);
  const minCellZ = Math.floor((centerZ - launchPad.radius) / cellSize);
  const maxCellZ = Math.ceil((centerZ + launchPad.radius) / cellSize);
  let sampled = false;
  for (let z = minCellZ; z < maxCellZ; z += 1) {
    for (let x = minCellX; x < maxCellX; x += 1) {
      const sampleX = (x + 0.5) * cellSize;
      const sampleZ = (z + 0.5) * cellSize;
      const dx = sampleX - centerX;
      const dz = sampleZ - centerZ;
      if (dx * dx + dz * dz > launchPad.radius * launchPad.radius) continue;
      sampled = true;
      const surface = environment.surfaceHeight(sampleX, sampleZ);
      const water = environment.waterLevel?.(sampleX, sampleZ);
      if (surface !== groundY || (water !== undefined && surface < water)) return false;
    }
  }
  return sampled;
}

function hasClearLaunchCorridor(
  launchPad: Readonly<{ position: Readonly<{ x: number; y: number; z: number }> }>,
  environment: CombatEnvironment,
  flight: Readonly<NonNullable<CombatConfig['aerial']>['flight']>,
): boolean {
  const collision = flight.collision;
  if (!collision || !environment.sweepTerrain) return false;
  const start = {
    x: launchPad.position.x,
    y: launchPad.position.y + PARKED_CENTER_OFFSET,
    z: launchPad.position.z,
  };
  const end = { ...start, y: launchPad.position.y + flight.normalClearance };
  return environment.sweepTerrain(start, end, collision.halfExtents, collision.contactPolicy) === undefined;
}
