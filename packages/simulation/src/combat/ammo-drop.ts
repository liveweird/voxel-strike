import type { WorldVector3 } from '@voxel-strike/contracts';

import type {
  AmmoDropDefinition,
  CombatConfig,
  CombatEnvironment,
  CombatState,
  DestructionCommit,
  MutableAmmoDrop,
  MutableSupply,
} from './types.js';

interface SupportedLanding {
  readonly position: WorldVector3;
  readonly index: 0 | 1;
}

/** Creates the authoritative schedule without adding a collectible before touchdown. */
export function createAmmoDrop(
  definition: AmmoDropDefinition | undefined,
  config: CombatConfig['ammoDrop'],
  initialTick: number,
): MutableAmmoDrop | undefined {
  if (!definition) return undefined;
  if (!config) throw new RangeError('Ammo drop definitions require ammo drop tuning.');
  return {
    definition: {
      ...definition,
      landingSites: [{ ...definition.landingSites[0] }, { ...definition.landingSites[1] }],
      resources: { ...definition.resources },
    },
    phase: 'waiting',
    position: { ...definition.landingSites[0] },
    landingSiteIndex: 0,
    deliveriesCollected: 0,
    deliveriesTotal: config.deliveries,
    phaseStartedAtTick: initialTick,
    phaseEndsAtTick: initialTick + config.initialDelayTicks,
  };
}

/** Advances delivery scheduling and keeps exactly one ready collectible while support is safe. */
export function updateAmmoDrop(
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  tick: number,
  destructionCommits: readonly DestructionCommit[],
): void {
  const drop = state.ammoDrop;
  const tuning = config.ammoDrop;
  if (!drop || !tuning || drop.phase === 'exhausted') return;

  if (drop.phase === 'ready') {
    if (!editsIntersectFootprint(destructionCommits, drop.position, config, environment)) return;
    const supported = supportedLanding(drop.definition, drop.landingSiteIndex, environment, config);
    if (supported) {
      drop.position = supported.position;
      const supply = findSupply(state, drop);
      const y = supported.position.y + config.flight.hoverClearance;
      if (supply.position.y !== y) supply.interactionTicks = 0;
      supply.position = { ...supported.position, y };
      return;
    }
    removeSupply(state, drop.definition.id);
    beginDescentOrDelay(state, environment, config, tick, alternateIndex(drop.landingSiteIndex));
    return;
  }

  if (drop.phase === 'descending') {
    if (tick < drop.phaseEndsAtTick!) return;
    const supported = supportedLanding(drop.definition, drop.landingSiteIndex, environment, config);
    if (!supported) {
      beginDescentOrDelay(state, environment, config, tick, alternateIndex(drop.landingSiteIndex));
      return;
    }
    drop.position = supported.position;
    drop.phase = 'ready';
    drop.phaseStartedAtTick = tick;
    drop.phaseEndsAtTick = null;
    addSupply(state, drop, supported.position, config, tick);
    return;
  }

  if (tick < drop.phaseEndsAtTick!) return;
  beginDescentOrDelay(state, environment, config, tick, 0);
}

/** Consumes a collected synthetic cache and schedules the next delivery exactly once. */
export function finishAmmoDropCollection(
  state: CombatState,
  config: Readonly<CombatConfig>,
  tick: number,
): void {
  const drop = state.ammoDrop;
  const tuning = config.ammoDrop;
  if (!drop || !tuning || drop.phase !== 'ready') return;
  const supply = state.supplies.find(({ id }) => id === drop.definition.id);
  if (!supply?.collected) return;
  removeSupply(state, drop.definition.id);
  drop.deliveriesCollected += 1;
  drop.phaseStartedAtTick = tick;
  if (drop.deliveriesCollected >= drop.deliveriesTotal) {
    drop.phase = 'exhausted';
    drop.phaseEndsAtTick = null;
    return;
  }
  drop.phase = 'waiting';
  drop.phaseEndsAtTick = tick + tuning.cooldownTicks;
}

export function ammoDropHasCapacity(
  state: CombatState,
  capacities: Readonly<CombatState['resources']>,
): boolean {
  const grant = state.ammoDrop?.definition.resources;
  return (
    (grant?.cannonAmmo !== undefined &&
      grant.cannonAmmo > 0 &&
      state.resources.cannonAmmo < capacities.cannonAmmo) ||
    (grant?.rockets !== undefined && grant.rockets > 0 && state.resources.rockets < capacities.rockets)
  );
}

function beginDescentOrDelay(
  state: CombatState,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  tick: number,
  preferred: 0 | 1,
): void {
  const drop = state.ammoDrop!;
  const tuning = config.ammoDrop!;
  const supported =
    supportedLanding(drop.definition, preferred, environment, config) ??
    supportedLanding(drop.definition, alternateIndex(preferred), environment, config);
  drop.phaseStartedAtTick = tick;
  if (!supported) {
    drop.phase = 'delayed';
    drop.phaseEndsAtTick = tick + tuning.retryTicks;
    return;
  }
  drop.phase = 'descending';
  drop.position = supported.position;
  drop.landingSiteIndex = supported.index;
  drop.phaseEndsAtTick = tick + tuning.descentTicks;
}

function supportedLanding(
  definition: AmmoDropDefinition,
  index: 0 | 1,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): SupportedLanding | undefined {
  const site = definition.landingSites[index];
  const radius = config.flight.footprintRadius + 0.5;
  if (
    site.x - radius < environment.bounds.minX ||
    site.x + radius > environment.bounds.maxX ||
    site.z - radius < environment.bounds.minZ ||
    site.z + radius > environment.bounds.maxZ
  ) {
    return undefined;
  }
  const cellSize = environment.terrainCellSize ?? 1;
  let minimum = Number.POSITIVE_INFINITY;
  let maximum = Number.NEGATIVE_INFINITY;
  for (
    let z = Math.floor((site.z - radius) / cellSize);
    z < Math.ceil((site.z + radius) / cellSize);
    z += 1
  ) {
    for (
      let x = Math.floor((site.x - radius) / cellSize);
      x < Math.ceil((site.x + radius) / cellSize);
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
  // A bounded, nearly level footprint also rules out newly raised obstacles in the descent corridor.
  if (!Number.isFinite(maximum) || maximum - minimum > 1 || Math.abs(maximum - site.y) > 1) {
    return undefined;
  }
  return { index, position: { x: site.x, y: maximum, z: site.z } };
}

function addSupply(
  state: CombatState,
  drop: MutableAmmoDrop,
  ground: Readonly<WorldVector3>,
  config: Readonly<CombatConfig>,
  tick: number,
): void {
  removeSupply(state, drop.definition.id);
  const supply: MutableSupply = {
    id: drop.definition.id,
    position: { ...ground, y: ground.y + config.flight.hoverClearance },
    radius: drop.definition.radius,
    requiredInteractionTicks: drop.definition.interactionTicks,
    interactionTicks: 0,
    collected: false,
    resources: { ...drop.definition.resources },
    availableAfterTick: tick,
  };
  state.supplies.push(supply);
  state.supplies.sort((left, right) => left.id.localeCompare(right.id));
}

function findSupply(state: CombatState, drop: MutableAmmoDrop): MutableSupply {
  const supply = state.supplies.find(({ id }) => id === drop.definition.id);
  if (!supply) throw new RangeError(`Ready ammo drop ${drop.definition.id} disappeared.`);
  return supply;
}

function removeSupply(state: CombatState, id: string): void {
  state.supplies = state.supplies.filter((supply) => supply.id !== id);
}

function alternateIndex(index: 0 | 1): 0 | 1 {
  return index === 0 ? 1 : 0;
}

function editsIntersectFootprint(
  commits: readonly DestructionCommit[],
  center: Readonly<WorldVector3>,
  config: Readonly<CombatConfig>,
  environment: CombatEnvironment,
): boolean {
  const radius = config.flight.footprintRadius + 0.5;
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
