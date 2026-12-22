import type { FlightInput, SortieCommand, WorldVector3 } from '@voxel-strike/contracts';
import type { RemovedVoxel, VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CargoDropDefinition,
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
} from '../src/combat/types.js';

const CACHE_ID = 'supply-convoy-cargo';
const CARRIER_ID = 'road-convoy-leader';
const FLIGHT_POSITION = {
  x: 14,
  y: DEFAULT_COMBAT_CONFIG.flight.hoverClearance,
  z: 40,
};
const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: true,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

class CargoEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 80, minZ: 0, maxZ: 80 };
  readonly terrainCellSize = 1 as const;
  readonly removed = new Set<string>();
  readonly continuations: DestructionCommit[] = [];
  surfaceQueries = 0;
  exposedWater = false;
  wreckWaterOnly = false;
  steepTerrain = false;
  baseHeight = 0;
  explosiveVoxels = 1;

  surfaceHeight(x: number, z: number): number | undefined {
    this.surfaceQueries += 1;
    if (this.removed.has(`${Math.floor(x)},${Math.floor(z)}`)) return undefined;
    return this.steepTerrain && (Math.floor(x) + Math.floor(z)) % 2 === 0
      ? this.baseHeight + 2
      : this.baseHeight;
  }

  waterLevel(x: number, z: number): number | undefined {
    return this.exposedWater || (this.wreckWaterOnly && Math.floor(x) === 20 && Math.floor(z) === 40)
      ? 0
      : undefined;
  }

  traceTerrain(): Readonly<VoxelHit> | undefined {
    return undefined;
  }

  destroyTerrain({ center }: { center: Readonly<WorldVector3> }): DestructionCommit {
    return emptyCommit(center);
  }

  continueDestruction(): DestructionCommit | undefined {
    return this.continuations.shift();
  }

  removeAt(x: number, z: number): void {
    const coordinate = { x: Math.floor(x), y: 0, z: Math.floor(z) };
    this.removed.add(`${coordinate.x},${coordinate.z}`);
    this.continuations.push(commitWithRemoved(coordinate));
  }

  terrainChangedAt(x: number, z: number): void {
    this.continuations.push(commitWithRemoved({ x: Math.floor(x), y: 0, z: Math.floor(z) }));
  }

  structureVoxelCount(id: string): number | undefined {
    return id === 'cargo-trigger' ? this.explosiveVoxels : undefined;
  }

  destroyStructure(id: string): DestructionCommit {
    if (id !== 'cargo-trigger') throw new RangeError(`Unknown structure ${id}.`);
    this.explosiveVoxels = 0;
    return emptyCommit({ x: 20, y: 1, z: 35 });
  }

  damageExplosive(): void {
    this.explosiveVoxels = 0;
    this.continuations.push(commitWithRemoved({ x: 20, y: 1, z: 35 }));
  }
}

describe('convoy cargo recovery', () => {
  it('creates one deterministic cache after cannon destruction and permits collection only next tick', () => {
    const environment = new CargoEnvironment();
    const session = createCombatSession(definition(), environment, cargoConfig());

    const destroyed = session.step(command(1, { ...IDLE, firePrimary: true, interact: true }));
    expect(destroyed.snapshot.threats.find(({ id }) => id === CARRIER_ID)?.armor).toBe(0);
    expect(destroyed.snapshot.supplies).toEqual([
      expect.objectContaining({
        id: CACHE_ID,
        collected: false,
        interactionTicks: 0,
        position: { ...FLIGHT_POSITION },
      }),
    ]);
    expect(destroyed.events.some(({ type }) => type === 'supply-collected')).toBe(false);

    const collected = session.step(command(2, { ...IDLE, interact: true }));
    expect(collected.snapshot.supplies).toEqual([
      expect.objectContaining({ id: CACHE_ID, collected: true, interactionTicks: 1 }),
    ]);
    expect(collected.snapshot.resources).toMatchObject({ fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 });
    expect(collected.events.filter(({ type }) => type === 'supply-collected')).toHaveLength(1);
    expect(session.step(command(3)).events.filter(({ type }) => type === 'supply-collected')).toHaveLength(0);
  });

  it('loses cargo once when water is exposed at every bounded candidate', () => {
    const environment = new CargoEnvironment();
    const session = createCombatSession(definition(), environment, cargoConfig());
    environment.exposedWater = true;

    const destroyed = session.step(command(1, { ...IDLE, firePrimary: true }));
    expect(destroyed.snapshot.threats.find(({ id }) => id === CARRIER_ID)?.armor).toBe(0);
    expect(destroyed.snapshot.supplies).toEqual([]);
    environment.exposedWater = false;
    expect(session.step(command(2)).snapshot.supplies).toEqual([]);
  });

  it('loses cargo when only the wreck center exposes water', () => {
    const environment = new CargoEnvironment();
    const session = createCombatSession(definition(), environment, cargoConfig());
    environment.wreckWaterOnly = true;
    expect(session.step(command(1, { ...IDLE, firePrimary: true })).snapshot.supplies).toEqual([]);
  });

  it('rejects protected and steep candidate footprints', () => {
    const protectedEnvironment = new CargoEnvironment();
    const protectedDefinition = definition();
    const protectedSession = createCombatSession(
      {
        ...protectedDefinition,
        cargoDrops: [
          {
            ...cargoDefinition(),
            excludedAreas: [{ position: { x: 20, y: 0, z: 40 }, radius: 20 }],
          },
        ],
      },
      protectedEnvironment,
      cargoConfig(),
    );
    expect(protectedSession.step(command(1, { ...IDLE, firePrimary: true })).snapshot.supplies).toEqual([]);

    const steepEnvironment = new CargoEnvironment();
    const steepSession = createCombatSession(definition(), steepEnvironment, cargoConfig());
    steepEnvironment.steepTerrain = true;
    expect(steepSession.step(command(1)).snapshot.supplies).toEqual([]);
  });

  it('resolves deterministic cargo outcomes after rocket and support-loss destruction', () => {
    const rocketEnvironment = new CargoEnvironment();
    const rocketSession = createCombatSession(definition(), rocketEnvironment, cargoConfig());
    let rocketFrame = rocketSession.step(command(1, { ...IDLE, fireSecondary: true }));
    for (let tick = 2; tick <= 12 && rocketFrame.snapshot.supplies.length === 0; tick += 1) {
      rocketFrame = rocketSession.step(command(tick));
    }
    expect(rocketFrame.snapshot.threats.find(({ id }) => id === CARRIER_ID)?.armor).toBe(0);
    expect(rocketFrame.snapshot.supplies).toEqual([
      expect.objectContaining({ id: CACHE_ID, collected: false }),
    ]);

    const supportEnvironment = new CargoEnvironment();
    const supportSession = createCombatSession(definition(), supportEnvironment, cargoConfig());
    supportEnvironment.removeAt(20, 40);
    const supportFrame = supportSession.step(command(1));
    expect(supportFrame.snapshot.threats.find(({ id }) => id === CARRIER_ID)?.armor).toBe(0);
    expect(supportFrame.snapshot.supplies).toEqual([]);
    expect(supportFrame.events.filter(({ type }) => type === 'actor-destroyed')).toHaveLength(1);
  });

  it('creates cargo after an infrastructure chain destroys the carrier', () => {
    const environment = new CargoEnvironment();
    const base = definition();
    const session = createCombatSession(
      {
        ...base,
        explosives: [{ id: 'cargo-trigger', kind: 'fuel-tank', position: { x: 20, y: 1, z: 35 } }],
      },
      environment,
      explosiveCargoConfig(),
    );
    environment.damageExplosive();
    expect(session.step(command(1)).events).toContainEqual(
      expect.objectContaining({ type: 'infrastructure-ignited', structureId: 'cargo-trigger' }),
    );
    const detonated = session.step(command(2));
    expect(detonated.events).toContainEqual(
      expect.objectContaining({ type: 'infrastructure-detonated', structureId: 'cargo-trigger' }),
    );
    expect(detonated.snapshot.threats.find(({ id }) => id === CARRIER_ID)?.armor).toBe(0);
    expect(detonated.snapshot.supplies).toEqual([
      expect.objectContaining({ id: CACHE_ID, collected: false }),
    ]);
  });

  it('ignores idle and distant edits, then removes available cargo after nearby support loss', () => {
    const environment = new CargoEnvironment();
    const session = createCombatSession(definition(), environment, cargoConfig());
    const created = session.step(command(1, { ...IDLE, firePrimary: true }));
    const position = created.snapshot.supplies[0]!.position;

    const beforeIdle = environment.surfaceQueries;
    session.step(command(2));
    const idleQueries = environment.surfaceQueries - beforeIdle;
    environment.removeAt(1, 1);
    const beforeDistant = environment.surfaceQueries;
    expect(session.step(command(3)).snapshot.supplies).toHaveLength(1);
    expect(environment.surfaceQueries - beforeDistant).toBe(idleQueries);

    environment.removeAt(position.x, position.z);
    expect(session.step(command(4)).snapshot.supplies).toEqual([]);
    expect(session.step(command(5)).snapshot.supplies).toEqual([]);
  });

  it('updates cargo elevation after a nearby supported terrain change', () => {
    const environment = new CargoEnvironment();
    const session = createCombatSession(definition(), environment, cargoConfig());
    const created = session.step(command(1, { ...IDLE, firePrimary: true }));
    const position = created.snapshot.supplies[0]!.position;
    environment.baseHeight = -1;
    environment.terrainChangedAt(position.x, position.z);
    expect(session.step(command(2)).snapshot.supplies[0]).toMatchObject({
      position: { x: position.x, y: cargoConfig().flight.hoverClearance - 1, z: position.z },
      interactionTicks: 0,
    });
  });

  it('rejects invalid carriers, duplicate identities, actor overflow and malformed geometry', () => {
    const environment = new CargoEnvironment();
    const invalid = (cargo: CargoDropDefinition, override: Partial<CombatDefinition> = {}) =>
      createCombatSession({ ...definition(), cargoDrops: [cargo], ...override }, environment, cargoConfig());
    const base = cargoDefinition();
    expect(() => invalid({ ...base, carrierId: 'missing' })).toThrow(/existing ground convoy actor/);
    expect(() => invalid({ ...base, supplyId: CARRIER_ID })).toThrow(/Duplicate combat identity/);
    expect(() => invalid({ ...base, interactionTicks: 0 })).toThrow(/interaction ticks/);
    expect(() => invalid({ ...base, radius: Number.NaN })).toThrow(/finite positive radius/);
    expect(() => invalid({ ...base, resources: { rockets: -1 } })).toThrow(/resources/);
    expect(() => invalid({ ...base, resources: { unsupported: 1 } as never })).toThrow(/unsupported key/);
    expect(() =>
      invalid({ ...base, excludedAreas: [{ position: { x: 1, y: 0, z: 1 }, radius: 0 }] }),
    ).toThrow(/excluded areas/);
    expect(() =>
      createCombatSession(
        { ...definition(), cargoDrops: [base, { ...base, supplyId: 'another-cargo' }] },
        environment,
        cargoConfig(),
      ),
    ).toThrow(/at most one cargo drop/);
    expect(() =>
      invalid({
        ...base,
        excludedAreas: Array.from({ length: 65 }, () => ({
          position: { x: 1, y: 0, z: 1 },
          radius: 1,
        })),
      }),
    ).toThrow(/at most 64 excluded areas/);
    expect(() =>
      invalid(base, {
        supplies: Array.from({ length: 1_023 }, (_, index) => ({
          id: `overflow-supply-${index}`,
          position: { x: 1, y: 1, z: 1 },
          radius: 1,
          interactionTicks: 1,
          resources: {},
        })),
      }),
    ).toThrow(/at most 1024 actors/);
  });
});

function definition(): CombatDefinition {
  return {
    playerId: 'pilot-one',
    flightSpawn: { playerId: 'pilot-one', position: { ...FLIGHT_POSITION } },
    resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
    resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
    roadRoutes: [
      {
        id: 'cargo-road',
        waypoints: [
          { x: 20, z: 40 },
          { x: 70, z: 40 },
        ],
        speedPerTick: 0.05,
        footprintRadius: 1.6,
        spacing: 7,
      },
    ],
    threats: [
      {
        id: CARRIER_ID,
        position: { x: 20, y: 1, z: 40 },
        radius: 1,
        armor: 45,
        protectionClass: 'unarmored',
        attackProfile: 'passive',
        groundFootprintRadius: 1.25,
        roadTravel: { routeId: 'cargo-road', initialDistance: 0 },
      },
    ],
    cargoDrops: [cargoDefinition()],
  };
}

function cargoDefinition(): CargoDropDefinition {
  return {
    carrierId: CARRIER_ID,
    supplyId: CACHE_ID,
    radius: 5,
    interactionTicks: 1,
    resources: { fuelTicks: 30, cannonAmmo: 30, rockets: 1 },
    excludedAreas: [],
  };
}

function cargoConfig(): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: {
      ...DEFAULT_COMBAT_CONFIG.flight,
      normalClearance: DEFAULT_COMBAT_CONFIG.flight.hoverClearance,
    },
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 100, cooldownTicks: 1 },
    threat: { ...DEFAULT_COMBAT_CONFIG.threat, detectionRange: 1 },
    supplyMaximumSpeed: 100,
    supplyMaximumClearance: 20,
  };
}

function explosiveCargoConfig(): CombatConfig {
  return {
    ...cargoConfig(),
    explosives: {
      minimumDetonationIntervalTicks: 1,
      profiles: {
        'fuel-tank': {
          ignitionLossPercent: 1,
          ignitionDelayTicks: 1,
          blastRadius: 10,
          blastStrength: 1,
          maximumDamage: 100,
        },
        'ammunition-store': {
          ignitionLossPercent: 1,
          ignitionDelayTicks: 1,
          blastRadius: 10,
          blastStrength: 1,
          maximumDamage: 100,
        },
      },
    },
  };
}

function command(tick: number, flight: FlightInput = IDLE): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'pilot-one',
    input: { flight, aimPoint: { x: 20, y: 1, z: 40 } },
  };
}

function emptyCommit(center: Readonly<WorldVector3>): DestructionCommit {
  return {
    center: { ...center },
    revision: 1,
    dirtyChunks: [],
    removedVoxels: [],
    fragments: [],
    pendingStructureIds: [],
  };
}

function commitWithRemoved(coordinate: RemovedVoxel['coordinate']): DestructionCommit {
  return {
    ...emptyCommit({ x: coordinate.x + 0.5, y: coordinate.y + 0.5, z: coordinate.z + 0.5 }),
    removedVoxels: [{ coordinate, materialId: 1 }],
  };
}
