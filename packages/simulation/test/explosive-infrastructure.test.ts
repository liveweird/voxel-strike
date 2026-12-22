import { describe, expect, it } from 'vitest';
import {
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  validateContract,
  type FlightInput,
  type CombatSnapshot,
  type CombatSnapshotV3,
  type SortieCommand,
  type StableId,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import { DEFAULT_FLIGHT_CONFIG } from '../src/config.js';
import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
  ExplosiveConfig,
} from '../src/combat/types.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

const BASE_DEFINITION: CombatDefinition = {
  playerId: 'player-one',
  flightSpawn: { playerId: 'player-one', position: { x: 15, y: 10, z: 10 } },
  resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 0, rockets: 0 },
  resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 0, rockets: 0 },
};

const PROFILE = {
  ignitionLossPercent: 30,
  ignitionDelayTicks: 2,
  blastRadius: 12,
  blastStrength: 1,
  maximumDamage: 60,
} as const;

function explosiveConfig(overrides: Partial<ExplosiveConfig> = {}): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: DEFAULT_FLIGHT_CONFIG,
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon },
    rocket: { ...DEFAULT_COMBAT_CONFIG.rocket },
    explosives: {
      minimumDetonationIntervalTicks: 2,
      profiles: {
        'fuel-tank': { ...PROFILE },
        'ammunition-store': { ...PROFILE },
      },
      ...overrides,
    },
  };
}

function command(tick: number): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: IDLE, aimPoint: null },
  };
}

function format3(snapshot: CombatSnapshot): CombatSnapshotV3 {
  if (snapshot.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION) {
    throw new TypeError('Expected an explosive combat snapshot.');
  }
  return snapshot;
}

class ExplosiveEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 96, minZ: 0, maxZ: 96 };
  readonly counts = new Map<StableId, number>();
  readonly continuations: Array<() => DestructionCommit> = [];
  readonly destroyedStructures: StableId[] = [];
  readonly blastCenters: WorldVector3[] = [];
  onBlast: (() => void) | undefined;
  sourceRemoved = false;
  blockLineOfSightUntilSourceRemoved = false;
  coveredTargetUntilBlast = false;
  surface = 0;
  revision = 0;

  surfaceHeight(): number {
    return this.surface;
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    const sourceBlocks = this.blockLineOfSightUntilSourceRemoved && !this.sourceRemoved;
    const coverBlocks = this.coveredTargetUntilBlast && end.x === 21.5;
    if (!sourceBlocks && !coverBlocks) return undefined;
    return {
      voxel: { x: 11, y: 9, z: 10 },
      materialId: 1,
      point: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2, z: (start.z + end.z) / 2 },
      normal: { x: 1, y: 0, z: 0 },
      fraction: 0.5,
      distance: 1,
      startsInside: false,
    };
  }

  structureVoxelCount(id: StableId): number | undefined {
    return this.counts.get(id);
  }

  destroyStructure(id: StableId): DestructionCommit {
    this.destroyedStructures.push(id);
    this.counts.set(id, 0);
    this.sourceRemoved = true;
    return this.commit({ x: 10, y: 1, z: 10 }, true);
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    this.blastCenters.push({ ...explosion.center });
    this.onBlast?.();
    return this.commit(explosion.center, true);
  }

  continueDestruction(): DestructionCommit | undefined {
    return this.continuations.shift()?.();
  }

  damage(id: StableId, remaining: number): void {
    this.continuations.push(() => {
      this.counts.set(id, remaining);
      return this.commit({ x: 10, y: 1, z: 10 }, true);
    });
  }

  private commit(center: Readonly<WorldVector3>, nonempty: boolean): DestructionCommit {
    return {
      center: { ...center },
      revision: ++this.revision,
      dirtyChunks: nonempty ? ['0,0,0'] : [],
      removedVoxels: nonempty ? [{ coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 }] : [],
      fragments: [],
      pendingStructureIds: [],
    };
  }
}

describe('explosive infrastructure', () => {
  it('ignites at the exact integer loss threshold and detonates once after its delay', () => {
    const environment = new ExplosiveEnvironment();
    environment.counts.set('fuel-one', 10);
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        explosives: [{ id: 'fuel-one', kind: 'fuel-tank', position: { x: 10, y: 1, z: 10 } }],
      },
      environment,
      explosiveConfig(),
    );

    environment.damage('fuel-one', 8);
    expect(session.step(command(1)).events).not.toContainEqual(
      expect.objectContaining({ type: 'infrastructure-ignited' }),
    );
    environment.damage('fuel-one', 7);
    const ignited = session.step(command(2));
    expect(ignited.events).toContainEqual(
      expect.objectContaining({
        type: 'infrastructure-ignited',
        structureId: 'fuel-one',
        readyAtTick: 4,
      }),
    );
    expect(ignited.snapshot).toMatchObject({
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      explosives: [{ remainingVoxelCount: 7, status: 'burning', readyAtTick: 4 }],
    });
    expect(session.step(command(3)).events).not.toContainEqual(
      expect.objectContaining({ type: 'infrastructure-detonated' }),
    );
    const detonated = session.step(command(4));
    expect(detonated.events.filter(({ type }) => type === 'infrastructure-detonated')).toHaveLength(1);
    expect(format3(detonated.snapshot).explosives[0]).toMatchObject({
      status: 'detonated',
      remainingVoxelCount: 0,
      readyAtTick: null,
    });
    expect(environment.destroyedStructures).toEqual(['fuel-one']);
    expect(session.step(command(5)).events).not.toContainEqual(
      expect.objectContaining({ type: 'infrastructure-detonated' }),
    );
    expect(validateContract('CombatSnapshot', detonated.snapshot)).toBe(true);
    expect(detonated.events.every((event) => validateContract('CombatEvent', event))).toBe(true);
  });

  it('orders simultaneous fuses by stable id and enforces global detonation spacing', () => {
    const environment = new ExplosiveEnvironment();
    environment.counts.set('fuel-b', 10);
    environment.counts.set('fuel-a', 10);
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        explosives: [
          { id: 'fuel-b', kind: 'fuel-tank', position: { x: 20, y: 1, z: 10 } },
          { id: 'fuel-a', kind: 'fuel-tank', position: { x: 10, y: 1, z: 10 } },
        ],
      },
      environment,
      explosiveConfig({
        minimumDetonationIntervalTicks: 2,
        profiles: {
          'fuel-tank': { ...PROFILE, ignitionDelayTicks: 0 },
          'ammunition-store': { ...PROFILE, ignitionDelayTicks: 0 },
        },
      }),
    );
    environment.continuations.push(() => {
      environment.counts.set('fuel-a', 7);
      environment.counts.set('fuel-b', 7);
      return {
        center: { x: 10, y: 1, z: 10 },
        revision: ++environment.revision,
        dirtyChunks: ['0,0,0'],
        removedVoxels: [{ coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 }],
        fragments: [],
        pendingStructureIds: [],
      };
    });

    expect(
      session
        .step(command(1))
        .events.filter(({ type }) => type === 'infrastructure-detonated')
        .map((event) => ('structureId' in event ? event.structureId : '')),
    ).toEqual(['fuel-a']);
    expect(session.step(command(2)).events.some(({ type }) => type === 'infrastructure-detonated')).toBe(
      false,
    );
    expect(
      session
        .step(command(3))
        .events.filter(({ type }) => type === 'infrastructure-detonated')
        .map((event) => ('structureId' in event ? event.structureId : '')),
    ).toEqual(['fuel-b']);
  });

  it('removes the source before LOS, damages actors with falloff, and chains from the area commit', () => {
    const environment = new ExplosiveEnvironment();
    environment.blockLineOfSightUntilSourceRemoved = true;
    environment.surface = 9;
    environment.counts.set('ammo-one', 10);
    environment.counts.set('fuel-two', 10);
    environment.coveredTargetUntilBlast = true;
    environment.onBlast = () => {
      environment.counts.set('fuel-two', 7);
      environment.coveredTargetUntilBlast = false;
    };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          { id: 'target-one', position: { x: 20, y: 10, z: 10 }, radius: 1, armor: 100 },
          { id: 'covered-one', position: { x: 21.5, y: 10, z: 10 }, radius: 1, armor: 100 },
        ],
        explosives: [
          { id: 'ammo-one', kind: 'ammunition-store', position: { x: 10, y: 10, z: 10 } },
          { id: 'fuel-two', kind: 'fuel-tank', position: { x: 22, y: 1, z: 10 } },
        ],
      },
      environment,
      explosiveConfig({
        profiles: {
          'fuel-tank': { ...PROFILE, ignitionDelayTicks: 1 },
          'ammunition-store': { ...PROFILE, ignitionDelayTicks: 0 },
        },
      }),
    );
    environment.damage('ammo-one', 7);

    const frame = session.step(command(1));

    expect(environment.destroyedStructures).toEqual(['ammo-one']);
    expect(frame.destructionCommits).toHaveLength(3);
    expect(frame.events.map(({ type }) => type)).toEqual([
      'infrastructure-ignited',
      'infrastructure-detonated',
      'infrastructure-ignited',
      'damage-applied',
      'damage-applied',
    ]);
    expect(frame.snapshot.resources.armor).toBe(83);
    expect(frame.snapshot.threats.find(({ id }) => id === 'target-one')?.armor).toBe(90);
    expect(frame.snapshot.threats.find(({ id }) => id === 'covered-one')?.armor).toBe(100);
    expect(format3(frame.snapshot).explosives).toContainEqual(
      expect.objectContaining({ id: 'fuel-two', status: 'burning', readyAtTick: 2 }),
    );
  });

  it('rejects invalid hazard definitions and unbounded tuning before starting a session', () => {
    const environment = new ExplosiveEnvironment();
    const prop = { id: 'fuel-one', kind: 'fuel-tank' as const, position: { x: 10, y: 1, z: 10 } };
    const definition = { ...BASE_DEFINITION, explosives: [prop] };
    expect(() => createCombatSession(definition, environment, explosiveConfig())).toThrow(/voxels/);
    environment.counts.set(prop.id, 4097);
    expect(() => createCombatSession(definition, environment, explosiveConfig())).toThrow(/voxels/);
    environment.counts.set(prop.id, 10);
    expect(() =>
      createCombatSession({ ...definition, explosives: [prop, prop] }, environment, explosiveConfig()),
    ).toThrow();
    expect(() => createCombatSession(definition, environment, DEFAULT_COMBAT_CONFIG)).toThrow(/tuning/);
    expect(() =>
      createCombatSession(definition, environment, explosiveConfig({ minimumDetonationIntervalTicks: -1 })),
    ).toThrow(/bounded/);
    expect(() =>
      createCombatSession(
        definition,
        environment,
        explosiveConfig({
          profiles: { 'fuel-tank': { ...PROFILE, ignitionLossPercent: 0 }, 'ammunition-store': PROFILE },
        }),
      ),
    ).toThrow(/invalid/);
  });

  it('keeps legacy combat snapshots byte-compatible when explosive definitions are absent', () => {
    const environment = new ExplosiveEnvironment();
    const snapshot = createCombatSession(BASE_DEFINITION, environment).getSnapshot();
    expect(snapshot.formatVersion).toBe('1.0.0');
    expect('explosives' in snapshot).toBe(false);
  });
});
