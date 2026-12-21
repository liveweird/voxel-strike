import type { FlightInput, SortieCommand, WorldVector3 } from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
  GroundPatrolDefinition,
  ThreatDefinition,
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
  flightSpawn: { playerId: 'player-one', position: { x: 10, y: 10, z: 10 } },
  resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
  resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
};

class PatrolEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 32, minZ: 0, maxZ: 32 };
  readonly surfaces = new Map<string, number | undefined>();

  constructor(readonly terrainCellSize: 1 | 0.5 | 0.25 = 1) {}

  surfaceHeight(x: number, z: number): number | undefined {
    return this.surfaces.has(cellKey(x / this.terrainCellSize, z / this.terrainCellSize))
      ? this.surfaces.get(cellKey(x / this.terrainCellSize, z / this.terrainCellSize))
      : 0;
  }

  traceTerrain(): Readonly<VoxelHit> | undefined {
    return undefined;
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    return emptyCommit(explosion.center);
  }

  continueDestruction(): DestructionCommit | undefined {
    return undefined;
  }

  setSurface(x: number, z: number, height: number | undefined): void {
    this.surfaces.set(cellKey(x / this.terrainCellSize, z / this.terrainCellSize), height);
  }
}

describe('ground scout patrols', () => {
  it('rejects submerged ground without rejecting a dry bridge above the same water domain', () => {
    class Crossing extends PatrolEnvironment {
      deck = false;
      waterLevel(x: number): number | undefined {
        return x >= 21 ? 0.125 : undefined;
      }
      override surfaceHeight(x: number, z: number): number | undefined {
        return this.deck && x >= 21 ? 0.25 : super.surfaceHeight(x, z);
      }
    }
    const environment = new Crossing();
    const session = createCombatSession(
      definitionWithPatrol([
        { x: 20.5, z: 20.5 },
        { x: 22.5, z: 20.5 },
      ]),
      environment,
      quietConfig(),
    );
    expect(step(session, 1).position.x).toBe(20.5);
    environment.deck = true;
    expect(step(session, 2).position.x).toBe(20.75);
  });
  it('loops deterministically, snaps exactly to waypoints and discards leftover movement', () => {
    const session = createCombatSession(
      definitionWithPatrol([
        { x: 20.5, z: 20.5 },
        { x: 20.8, z: 20.5 },
        { x: 20.8, z: 21 },
      ]),
      new PatrolEnvironment(),
      quietConfig(),
    );

    expect(step(session, 1).position).toEqual({ x: 20.75, y: 0.5, z: 20.5 });
    expect(step(session, 2).position).toEqual({ x: 20.8, y: 0.5, z: 20.5 });
    expect(step(session, 3).position).toEqual({ x: 20.8, y: 0.5, z: 20.75 });
    expect(step(session, 4).position).toEqual({ x: 20.8, y: 0.5, z: 21 });
    const returning = step(session, 5).position;
    expect(returning.x).toBeCloseTo(20.6714, 4);
    expect(returning.z).toBeCloseTo(20.7856, 4);
  });

  it('deep-clones authored routes and keeps its private waypoint cursor out of snapshots', () => {
    const waypoints = [
      { x: 20.5, z: 20.5 },
      { x: 22.5, z: 20.5 },
    ];
    const definition = definitionWithPatrol(waypoints);
    const session = createCombatSession(definition, new PatrolEnvironment(), quietConfig());
    waypoints[1]!.x = 10;

    const snapshot = session.step(command(1)).snapshot;
    expect(snapshot.threats[0]?.position.x).toBe(20.75);
    expect(snapshot.threats[0]).not.toHaveProperty('patrol');
    expect(snapshot.threats[0]).not.toHaveProperty('nextWaypointIndex');
  });

  it.each([
    ['one waypoint', [{ x: 20.5, z: 20.5 }], 0.25, 0.5],
    [
      'seventeen waypoints',
      Array.from({ length: 17 }, (_, index) => ({ x: 20.5 + index * 0.1, z: 20.5 })),
      0.25,
      0.5,
    ],
    [
      'non-finite waypoint',
      [
        { x: 20.5, z: 20.5 },
        { x: Number.NaN, z: 21 },
      ],
      0.25,
      0.5,
    ],
    [
      'consecutive duplicate',
      [
        { x: 20.5, z: 20.5 },
        { x: 20.5, z: 20.5 },
      ],
      0.25,
      0.5,
    ],
    [
      'closure duplicate',
      [
        { x: 20.5, z: 20.5 },
        { x: 21.5, z: 20.5 },
        { x: 20.5, z: 20.5 },
      ],
      0.25,
      0.5,
    ],
    [
      'zero speed',
      [
        { x: 20.5, z: 20.5 },
        { x: 21.5, z: 20.5 },
      ],
      0,
      0.5,
    ],
    [
      'excess speed',
      [
        { x: 20.5, z: 20.5 },
        { x: 21.5, z: 20.5 },
      ],
      0.251,
      0.5,
    ],
    [
      'excess radius',
      [
        { x: 20.5, z: 20.5 },
        { x: 21.5, z: 20.5 },
      ],
      0.25,
      2.01,
    ],
    [
      'mismatched start',
      [
        { x: 20.6, z: 20.5 },
        { x: 21.5, z: 20.5 },
      ],
      0.25,
      0.5,
    ],
  ] as const)('rejects %s', (_label, waypoints, speedPerTick, radius) => {
    expect(() =>
      createCombatSession(definitionWithPatrol(waypoints, { speedPerTick, radius }), new PatrolEnvironment()),
    ).toThrow(/patrol/);
  });

  it('rejects any authored waypoint whose complete footprint crosses the world bounds', () => {
    expect(() =>
      createCombatSession(
        definitionWithPatrol(
          [
            { x: 20.5, z: 20.5 },
            { x: 31.6, z: 20.5 },
          ],
          { radius: 0.5 },
        ),
        new PatrolEnvironment(),
      ),
    ).toThrow(/footprint.*bounds/);
  });

  it('stops before a crater without advancing its waypoint, then resumes when support returns', () => {
    const environment = new PatrolEnvironment();
    const session = createCombatSession(defaultPatrolDefinition(), environment, quietConfig());
    environment.setSurface(21, 20, undefined);

    expect(step(session, 1).position.x).toBe(20.5);
    environment.setSurface(21, 20, 0);
    expect(step(session, 2).position.x).toBe(20.75);
  });

  it('respects a quarter-cell crater in swept or current support', () => {
    const environment = new PatrolEnvironment(0.25);
    const session = createCombatSession(defaultPatrolDefinition(), environment, quietConfig());
    environment.setSurface(21.125, 20.125, undefined);
    expect(step(session, 1).position.x).toBe(20.5);
    environment.setSurface(21.125, 20.125, 0);
    expect(step(session, 2).position.x).toBe(20.75);
    environment.setSurface(21.125, 20.125, -0.5);
    expect(step(session, 3).armor).toBe(0);
  });

  it.each([
    ['missing', undefined],
    ['lowered beyond tolerance', -0.26],
  ] as const)('is destroyed once when current edge support is %s', (_label, surface) => {
    const environment = new PatrolEnvironment();
    const session = createCombatSession(defaultPatrolDefinition(), environment, quietConfig());
    environment.setSurface(20, 20, surface);

    const destroyed = session.step(command(1));
    expect(destroyed.snapshot.threats[0]?.armor).toBe(0);
    expect(destroyed.events.filter(({ type }) => type === 'actor-destroyed')).toHaveLength(1);
    const later = session.step(command(2));
    expect(later.events.filter(({ type }) => type === 'actor-destroyed')).toHaveLength(0);
  });

  it('stops before raised terrain and resumes without changing route state', () => {
    const environment = new PatrolEnvironment();
    const session = createCombatSession(defaultPatrolDefinition(), environment, quietConfig());
    environment.setSurface(21, 20, 1);

    expect(step(session, 1).position.x).toBe(20.5);
    environment.setSurface(21, 20, 0);
    expect(step(session, 2).position.x).toBe(20.75);
  });

  it('freezes during windup but moves during cooldown', () => {
    const session = createCombatSession(
      defaultPatrolDefinition(),
      new PatrolEnvironment(),
      tunedConfig({
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, windupTicks: 2, cooldownTicks: 5 },
      }),
    );

    const acquired = session.step(command(1)).snapshot.threats[0]!;
    expect(acquired.position.x).toBe(20.75);
    expect(acquired.windupTicksRemaining).toBe(2);
    expect(session.step(command(2)).snapshot.threats[0]?.position.x).toBe(20.75);
    const fired = session.step(command(3));
    expect(fired.snapshot.threats[0]?.position.x).toBe(20.75);
    expect(fired.events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'enemy-round' }),
    );
    expect(session.step(command(4)).snapshot.threats[0]?.position.x).toBe(21);
  });

  it('resolves a player cannon hit before patrol movement and targeting', () => {
    const session = createCombatSession(
      definitionWithPatrol(
        [
          { x: 20.5, z: 20.5 },
          { x: 22.5, z: 20.5 },
        ],
        { armor: 10 },
      ),
      new PatrolEnvironment(),
      tunedConfig({ cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 } }),
    );

    const frame = session.step(command(1, { firePrimary: true }, { x: 20.5, y: 0.5, z: 20.5 }));
    expect(frame.snapshot.threats[0]).toMatchObject({
      position: { x: 20.5, y: 0.5, z: 20.5 },
      armor: 0,
      aimingAt: null,
    });
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'scout-one' }),
    );
    expect(frame.events).not.toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'enemy-round' }),
    );
  });
});

function defaultPatrolDefinition(): CombatDefinition {
  return definitionWithPatrol([
    { x: 20.5, z: 20.5 },
    { x: 22.5, z: 20.5 },
  ]);
}

function definitionWithPatrol(
  waypoints: GroundPatrolDefinition['waypoints'],
  overrides: Partial<Pick<ThreatDefinition, 'armor' | 'radius'>> &
    Partial<Pick<GroundPatrolDefinition, 'speedPerTick'>> = {},
): CombatDefinition {
  return {
    ...BASE_DEFINITION,
    threats: [
      {
        id: 'scout-one',
        position: { x: 20.5, y: 0.5, z: 20.5 },
        radius: overrides.radius ?? 0.5,
        armor: overrides.armor ?? 20,
        patrol: {
          kind: 'scout-loop',
          waypoints,
          speedPerTick: overrides.speedPerTick ?? 0.25,
        },
      },
    ],
  };
}

function quietConfig(): CombatConfig {
  return tunedConfig({ threat: { ...DEFAULT_COMBAT_CONFIG.threat, detectionRange: 1 } });
}

function tunedConfig(overrides: Partial<CombatConfig>): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: { ...DEFAULT_COMBAT_CONFIG.flight },
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon },
    rocket: { ...DEFAULT_COMBAT_CONFIG.rocket },
    threat: { ...DEFAULT_COMBAT_CONFIG.threat },
    ...overrides,
  };
}

function step(session: ReturnType<typeof createCombatSession>, tick: number) {
  return session.step(command(tick)).snapshot.threats[0]!;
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

function cellKey(x: number, z: number): string {
  return `${Math.floor(x)},${Math.floor(z)}`;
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
