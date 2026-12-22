import type { WorldVector3 } from '@voxel-strike/contracts';

import type {
  CargoDropDefinition,
  CombatConfig,
  CombatEnvironment,
  CombatState,
  DestructionCommit,
  MutableCargoDrop,
  MutableSupply,
} from './types.js';

const CANDIDATE_DISTANCES = [0, 6, 9, 12] as const;
const DIRECTIONS = [
  { x: -1, z: -1 },
  { x: -1, z: 0 },
  { x: -1, z: 1 },
  { x: 0, z: -1 },
  { x: 0, z: 1 },
  { x: 1, z: -1 },
  { x: 1, z: 0 },
  { x: 1, z: 1 },
] as const;

interface SupportedCenter {
  readonly x: number;
  readonly groundY: number;
  readonly z: number;
}

export function cloneCargoDrops(definitions: readonly CargoDropDefinition[]): MutableCargoDrop[] {
  return definitions.map((definition) => ({
    definition: {
      ...definition,
      resources: { ...definition.resources },
      excludedAreas: definition.excludedAreas.map(({ position, radius }) => ({
        position: { ...position },
        radius,
      })),
    },
    status: 'pending',
  }));
}

/** Resolves carrier loss once and rechecks an available cache only after nearby authoritative edits. */
export function updateCargoDrops(
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  tick: number,
  destructionCommits: readonly DestructionCommit[],
): void {
  for (const cargo of state.cargoDrops) {
    if (cargo.status === 'available') {
      const supply = state.supplies.find(({ id }) => id === cargo.definition.supplyId);
      if (!supply) throw new RangeError(`Available cargo ${cargo.definition.supplyId} disappeared.`);
      if (supply.collected) {
        cargo.status = 'collected';
        continue;
      }
      const footprintRadius = config.flight.footprintRadius + 0.5;
      if (!editsIntersectFootprint(destructionCommits, supply.position, footprintRadius, environment)) {
        continue;
      }
      const supported = supportedCenter(supply.position, footprintRadius, environment);
      if (!supported) {
        state.supplies = state.supplies.filter(({ id }) => id !== supply.id);
        cargo.status = 'lost';
        continue;
      }
      const nextY = supported.groundY + config.flight.hoverClearance;
      if (supply.position.y !== nextY) supply.interactionTicks = 0;
      supply.position.y = nextY;
      continue;
    }
    if (cargo.status !== 'pending') continue;
    const carrier = state.threats.find(({ id }) => id === cargo.definition.carrierId);
    if (!carrier) throw new RangeError(`Cargo carrier ${cargo.definition.carrierId} disappeared.`);
    if (carrier.armor > 0) continue;
    const supply = placeCargo(cargo.definition, carrier.position, state, environment, config, tick);
    if (!supply) {
      cargo.status = 'lost';
      continue;
    }
    state.supplies.push(supply);
    state.supplies.sort((left, right) => left.id.localeCompare(right.id));
    cargo.status = 'available';
  }
}

function placeCargo(
  definition: CargoDropDefinition,
  wreckPosition: Readonly<WorldVector3>,
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  tick: number,
): MutableSupply | undefined {
  const footprintRadius = config.flight.footprintRadius + 0.5;
  const wreckSurface = environment.surfaceHeight(wreckPosition.x, wreckPosition.z);
  const wreckWater = environment.waterLevel?.(wreckPosition.x, wreckPosition.z);
  if (wreckSurface === undefined || (wreckWater !== undefined && wreckSurface <= wreckWater)) {
    return undefined;
  }
  const candidates = candidateCenters(wreckPosition);
  for (const candidate of candidates) {
    const supported = supportedCenter(candidate, footprintRadius, environment);
    if (!supported || overlapsReservedActor(supported, footprintRadius, definition, state)) continue;
    return {
      id: definition.supplyId,
      position: {
        x: supported.x,
        y: supported.groundY + config.flight.hoverClearance,
        z: supported.z,
      },
      radius: definition.radius,
      requiredInteractionTicks: definition.interactionTicks,
      interactionTicks: 0,
      collected: false,
      resources: { ...definition.resources },
      availableAfterTick: tick,
    };
  }
  return undefined;
}

function candidateCenters(origin: Readonly<WorldVector3>): readonly Readonly<WorldVector3>[] {
  const candidates: Array<{ position: WorldVector3; distance: number }> = [
    { position: { ...origin }, distance: 0 },
  ];
  for (const distance of CANDIDATE_DISTANCES.slice(1)) {
    for (const direction of DIRECTIONS) {
      const length = Math.hypot(direction.x, direction.z);
      candidates.push({
        distance,
        position: {
          x: origin.x + (direction.x / length) * distance,
          y: origin.y,
          z: origin.z + (direction.z / length) * distance,
        },
      });
    }
  }
  return candidates
    .sort(
      (left, right) =>
        left.distance - right.distance ||
        left.position.x - right.position.x ||
        left.position.z - right.position.z,
    )
    .map(({ position }) => position);
}

function supportedCenter(
  center: Readonly<WorldVector3>,
  radius: number,
  environment: CombatEnvironment,
): SupportedCenter | undefined {
  if (
    center.x - radius < environment.bounds.minX ||
    center.x + radius > environment.bounds.maxX ||
    center.z - radius < environment.bounds.minZ ||
    center.z + radius > environment.bounds.maxZ
  ) {
    return undefined;
  }
  const cellSize = environment.terrainCellSize ?? 1;
  let minimum = Number.POSITIVE_INFINITY;
  let maximum = Number.NEGATIVE_INFINITY;
  for (
    let z = Math.floor((center.z - radius) / cellSize);
    z < Math.ceil((center.z + radius) / cellSize);
    z += 1
  ) {
    for (
      let x = Math.floor((center.x - radius) / cellSize);
      x < Math.ceil((center.x + radius) / cellSize);
      x += 1
    ) {
      const sampleX = (x + 0.5) * cellSize;
      const sampleZ = (z + 0.5) * cellSize;
      const surface = environment.surfaceHeight(sampleX, sampleZ);
      const water = environment.waterLevel?.(sampleX, sampleZ);
      if (surface === undefined || (water !== undefined && surface <= water)) return undefined;
      minimum = Math.min(minimum, surface);
      maximum = Math.max(maximum, surface);
    }
  }
  if (!Number.isFinite(maximum) || maximum - minimum > 1) return undefined;
  return { x: center.x, groundY: maximum, z: center.z };
}

function overlapsReservedActor(
  center: Readonly<{ x: number; z: number }>,
  footprintRadius: number,
  definition: CargoDropDefinition,
  state: CombatState,
): boolean {
  const actors = [
    ...state.threats
      .filter(({ aerial }) => aerial === undefined)
      .map(({ position, groundFootprintRadius, radius }) => ({
        position,
        radius: groundFootprintRadius ?? radius,
      })),
    ...state.supplies.map(({ position, radius }) => ({ position, radius })),
    ...definition.excludedAreas,
  ];
  return actors.some(
    ({ position, radius }) =>
      Math.hypot(position.x - center.x, position.z - center.z) <= radius + footprintRadius,
  );
}

function editsIntersectFootprint(
  commits: readonly DestructionCommit[],
  center: Readonly<WorldVector3>,
  radius: number,
  environment: CombatEnvironment,
): boolean {
  const cellSize = environment.terrainCellSize ?? 1;
  return commits.some(({ removedVoxels }) =>
    removedVoxels.some(({ coordinate }) => {
      const minX = coordinate.x * cellSize;
      const minZ = coordinate.z * cellSize;
      return (
        minX < center.x + radius &&
        minX + cellSize > center.x - radius &&
        minZ < center.z + radius &&
        minZ + cellSize > center.z - radius
      );
    }),
  );
}
