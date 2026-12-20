import { describe, expect, it } from 'vitest';
import type { FlightInput, SortieCommand, WorldVector3 } from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import {
  createCombatSession,
  DEFAULT_COMBAT_CONFIG,
  type CombatConfig,
  type CombatDefinition,
  type CombatEnvironment,
  type DestructionCommit,
  type ThreatProtectionClass,
} from '../src/index.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

const PLAYER_DAMAGE_BY_PROTECTION = {
  unarmored: { cannon: 24, directRocket: 70 },
  light: { cannon: 12, directRocket: 70 },
  heavy: { cannon: 3, directRocket: 70 },
  aircraft: { cannon: 18, directRocket: 70 },
} as const;

const BASE_DEFINITION: CombatDefinition = {
  playerId: 'player-one',
  flightSpawn: { playerId: 'player-one', position: { x: 10, y: 10, z: 10 } },
  resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
  resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
};

class TestEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 96, minZ: 0, maxZ: 96 };
  surfaceAt: (x: number, z: number) => number | undefined = () => 0;
  terrainTrace: (start: Readonly<WorldVector3>, end: Readonly<WorldVector3>) => VoxelHit | undefined = () =>
    undefined;
  revision = 0;

  surfaceHeight(x: number, z: number): number | undefined {
    return this.surfaceAt(x, z);
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    return this.terrainTrace(start, end);
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    return {
      center: { ...explosion.center },
      revision: ++this.revision,
      dirtyChunks: ['0,0,0'],
      removedVoxels: [],
      fragments: [],
      pendingStructureIds: [],
    };
  }

  continueDestruction(): undefined {
    return undefined;
  }
}

function command(
  tick: number,
  flight: Partial<FlightInput> = {},
  aimPoint: WorldVector3 | null = null,
): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: { ...IDLE, ...flight }, aimPoint },
  };
}

function tunedConfig(overrides: Partial<CombatConfig> = {}): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, cooldownTicks: 1 },
    rocket: {
      ...DEFAULT_COMBAT_CONFIG.rocket,
      speedPerTick: 10,
      cooldownTicks: 1,
      blastRadius: 5,
      maximumDamage: 70,
    },
    playerDamageByProtection: PLAYER_DAMAGE_BY_PROTECTION,
    ...overrides,
  };
}

function terrainHit(point: WorldVector3, distance: number, fraction: number): VoxelHit {
  return {
    voxel: { x: Math.floor(point.x), y: Math.floor(point.y), z: Math.floor(point.z) },
    materialId: 1,
    point,
    normal: { x: -1, y: 0, z: 0 },
    fraction,
    distance,
    startsInside: false,
  };
}

describe('player weapon effectiveness by protection class', () => {
  it.each([
    ['unarmored', 24],
    ['light', 12],
    ['heavy', 3],
    ['aircraft', 18],
  ] as const)('applies %s cannon damage to an intact supported threat', (protectionClass, damage) => {
    const environment = new TestEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'target-one',
            position: { x: 20, y: 1, z: 10 },
            radius: 1,
            armor: 100,
            protectionClass,
          },
        ],
      },
      environment,
      tunedConfig(),
    );

    const frame = session.step(command(1, { firePrimary: true }, { x: 20, y: 1, z: 10 }));

    expect(frame.snapshot.threats[0]?.armor).toBe(100 - damage);
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', targetId: 'target-one', amount: damage }),
    );
  });

  it('applies direct rocket damage once while retaining uncovered splash and cover', () => {
    const environment = new TestEnvironment();
    environment.surfaceAt = (x) => (x >= 18 ? 8 : 0);
    environment.terrainTrace = (start, end) => {
      if (start.x >= 18 && end.z > 12) return terrainHit({ x: 19.5, y: 9, z: 11.5 }, 1, 0.5);
      return undefined;
    };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'direct-heavy',
            position: { x: 20, y: 9, z: 10 },
            radius: 1,
            armor: 100,
            protectionClass: 'heavy',
          },
          {
            id: 'splash-clear',
            position: { x: 20, y: 9, z: 7 },
            radius: 1,
            armor: 100,
            protectionClass: 'unarmored',
          },
          {
            id: 'splash-covered',
            position: { x: 20, y: 9, z: 13 },
            radius: 1,
            armor: 100,
            protectionClass: 'unarmored',
          },
        ],
      },
      environment,
      tunedConfig(),
    );

    session.step(command(1, { fireSecondary: true }, { x: 20, y: 9, z: 10 }));
    const impact = session.step(command(2));

    expect(impact.snapshot.threats).toEqual([
      expect.objectContaining({ id: 'direct-heavy', armor: 30 }),
      expect.objectContaining({ id: 'splash-clear', armor: 74 }),
      expect.objectContaining({ id: 'splash-covered', armor: 100 }),
    ]);
    expect(
      impact.events.filter((event) => event.type === 'damage-applied' && event.targetId === 'direct-heavy'),
    ).toEqual([expect.objectContaining({ amount: 70 })]);
  });

  it('retains radial player self-damage for a protected terrain impact', () => {
    const environment = new TestEnvironment();
    environment.terrainTrace = (start, end) => {
      if (start.x < 14 && end.x >= 14) {
        const distance = 14 - start.x;
        return terrainHit({ x: 14, y: start.y, z: start.z }, distance, distance / (end.x - start.x));
      }
      return undefined;
    };
    const session = createCombatSession(BASE_DEFINITION, environment, tunedConfig());

    session.step(command(1, { fireSecondary: true }, { x: 30, y: 9, z: 10 }));
    const impact = session.step(command(2));

    expect(impact.snapshot.resources.armor).toBe(88);
    expect(impact.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', targetId: 'player-one', amount: 12 }),
    );
  });

  it('preserves legacy radial damage for a direct rocket when protection tuning is absent', () => {
    const environment = new TestEnvironment();
    environment.surfaceAt = (x) => (x >= 18 ? 8 : 0);
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'legacy-target',
            position: { x: 20, y: 9, z: 10 },
            radius: 1,
            armor: 100,
            protectionClass: 'heavy',
          },
        ],
      },
      environment,
      tunedConfig({ playerDamageByProtection: undefined }),
    );

    session.step(command(1, { fireSecondary: true }, { x: 20, y: 9, z: 10 }));
    const impact = session.step(command(2));

    expect(impact.snapshot.threats[0]?.armor).toBe(44);
    expect(impact.events).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', targetId: 'legacy-target', amount: 56 }),
    );
  });

  it('clones and validates protection tuning without exposing it through snapshots', () => {
    const environment = new TestEnvironment();
    const mutableDamage = structuredClone(PLAYER_DAMAGE_BY_PROTECTION) as {
      [Protection in ThreatProtectionClass]: { cannon: number; directRocket: number };
    };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'target-one',
            position: { x: 20, y: 1, z: 10 },
            radius: 1,
            armor: 100,
            protectionClass: 'heavy',
          },
        ],
      },
      environment,
      tunedConfig({ playerDamageByProtection: mutableDamage }),
    );
    mutableDamage.heavy.cannon = 99;

    const frame = session.step(command(1, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(frame.snapshot.threats[0]).toEqual(expect.objectContaining({ id: 'target-one', armor: 97 }));
    expect(frame.snapshot.threats[0]).not.toHaveProperty('protectionClass');

    const invalidClass = {
      ...BASE_DEFINITION,
      threats: [
        {
          id: 'bad-class',
          position: { x: 20, y: 1, z: 10 },
          radius: 1,
          armor: 100,
          protectionClass: 'medium',
        },
      ],
    } as unknown as CombatDefinition;
    expect(() => createCombatSession(invalidClass, new TestEnvironment(), tunedConfig())).toThrow(
      /protection class/,
    );
    expect(() =>
      createCombatSession(
        BASE_DEFINITION,
        new TestEnvironment(),
        tunedConfig({
          playerDamageByProtection: {
            ...PLAYER_DAMAGE_BY_PROTECTION,
            heavy: { cannon: 0, directRocket: 70 },
          },
        }),
      ),
    ).toThrow(/heavy/);
  });
});
