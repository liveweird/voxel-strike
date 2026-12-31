import type { FlightInput, SortieCommand, WorldVector3 } from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import {
  evaluateRoadConvoySupport,
  prepareRoadConvoyRoute,
  roadConvoyDirectionAtDistance,
  roadConvoySweepIsSupported,
} from '../src/combat/road-convoy.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
  RoadConvoyRouteDefinition,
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

class RoadEnvironment implements CombatEnvironment {
  readonly bounds: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  readonly removed = new Set<string>();

  constructor(
    readonly terrainCellSize: 1 | 0.5 | 0.25 = 1,
    readonly heightAt: (x: number, z: number) => number = () => 0,
    readonly waterAt?: (x: number, z: number) => number | undefined,
    bounds: Readonly<{ minX: number; maxX: number; minZ: number; maxZ: number }> = {
      minX: 0,
      maxX: 40,
      minZ: 0,
      maxZ: 40,
    },
  ) {
    this.bounds = bounds;
  }

  surfaceHeight(x: number, z: number): number | undefined {
    return this.removed.has(cellKey(x, z, this.terrainCellSize)) ? undefined : this.heightAt(x, z);
  }

  waterLevel(x: number, z: number): number | undefined {
    return this.waterAt?.(x, z);
  }

  remove(x: number, z: number): void {
    this.removed.add(cellKey(x, z, this.terrainCellSize));
  }

  restore(x: number, z: number): void {
    this.removed.delete(cellKey(x, z, this.terrainCellSize));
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
}

describe('road convoy preparation', () => {
  it('covers every intermediate diagonal footprint column in the intact baseline', () => {
    const environment = new RoadEnvironment(0.5, () => 0, undefined, {
      minX: 0,
      maxX: 200,
      minZ: 0,
      maxZ: 200,
    });
    const authored: RoadConvoyRouteDefinition = {
      id: 'diagonal-seed-zero',
      waypoints: [
        { x: 109.47402736820818, z: 79.7027457303792 },
        { x: 128.71428571428572, z: 135.28571428571428 },
      ],
      speedPerTick: 0.05,
      footprintRadius: 1.6,
      spacing: 7,
    };
    const prepared = prepareRoadConvoyRoute(authored, environment);

    expect(prepared.baselineByColumn.get('230:178')).toBe(0);
    expect(evaluateRoadConvoySupport(prepared, 12.05, environment).supported).toBe(true);
    expect(evaluateRoadConvoySupport(prepared, prepared.totalDistance, environment).supported).toBe(true);
    environment.remove(115.25, 89.25);
    expect(evaluateRoadConvoySupport(prepared, 12.05, environment).supported).toBe(false);
  });

  it('checks subcell diagonal corner support across the entire movement sweep', () => {
    const environment = new RoadEnvironment(0.5);
    const prepared = prepareRoadConvoyRoute(
      {
        ...route([
          { x: 5.25, z: 5.25 },
          { x: 8.75, z: 8.75 },
        ]),
        footprintRadius: 0.01,
      },
      environment,
    );
    const from = 0.3;
    const to = 0.41;
    const transient = prepared.baselineColumns.find((column) => {
      environment.remove(column.x, column.z);
      const endpointsRemainSupported =
        evaluateRoadConvoySupport(prepared, from, environment).supported &&
        evaluateRoadConvoySupport(prepared, to, environment).supported;
      const sweepDetectsHole = !roadConvoySweepIsSupported(prepared, from, to, environment);
      environment.restore(column.x, column.z);
      return endpointsRemainSupported && sweepDetectsHole;
    });

    expect(transient).toBeDefined();
    environment.remove(transient!.x, transient!.z);
    expect(evaluateRoadConvoySupport(prepared, from, environment).supported).toBe(true);
    expect(evaluateRoadConvoySupport(prepared, to, environment).supported).toBe(true);
    expect(roadConvoySweepIsSupported(prepared, from, to, environment)).toBe(false);
  });

  it('provides continuous ascending and descending poses across one-unit road stairs', () => {
    const environment = new RoadEnvironment(1, (x) => (x < 8 ? 0 : x < 11 ? 1 : 0));
    const authored = route([
      { x: 5.5, z: 10.5 },
      { x: 14.5, z: 10.5 },
    ]);
    const prepared = prepareRoadConvoyRoute(authored, environment);
    const heights = Array.from(
      { length: 33 },
      (_, index) => evaluateRoadConvoySupport(prepared, index * 0.25, environment).position.y,
    );

    expect(heights.some((height) => height > 0 && height < 1)).toBe(true);
    expect(
      Math.max(...heights.slice(1).map((height, index) => Math.abs(height - heights[index]!))),
    ).toBeLessThanOrEqual(0.5);
    expect(heights.at(-1)).toBe(0);
    expect(roadConvoyDirectionAtDistance(prepared, prepared.totalDistance)).toEqual({ x: 1, z: 0 });

    const session = createCombatSession(
      convoyDefinition(environment, [1.5], authored),
      environment,
      quietConfig(),
    );
    const runtimeHeights = Array.from(
      { length: 30 },
      (_, index) => session.step(command(index + 1)).snapshot.threats[0]!.position.y,
    );
    expect(runtimeHeights.some((height) => height > 0.5 && height < 1.5)).toBe(true);
    expect(Math.max(...runtimeHeights)).toBe(1.5);
    expect(runtimeHeights.at(-1)).toBe(0.5);
  });

  it.each([
    ['too many points', { waypoints: Array.from({ length: 17 }, (_, index) => ({ x: 2 + index, z: 4 })) }],
    ['excess speed', { speedPerTick: 0.251 }],
    ['zero spacing', { spacing: 0 }],
    [
      'excess length',
      {
        waypoints: [
          { x: 2, z: 4 },
          { x: 5_000, z: 4 },
        ],
      },
    ],
  ] as const)('rejects bounded route input: %s', (_label, override) => {
    const environment = new RoadEnvironment();
    const authored = {
      ...route([
        { x: 5.5, z: 10.5 },
        { x: 12.5, z: 10.5 },
      ]),
      ...override,
    };
    expect(() => prepareRoadConvoyRoute(authored, environment)).toThrow(/road convoy route/i);
  });

  it('rejects a two-unit cliff even when footprint averaging creates one-unit pose increments', () => {
    const environment = new RoadEnvironment(1, (x) => (x < 8 ? 0 : 2));
    expect(() =>
      prepareRoadConvoyRoute(
        route([
          { x: 5.5, z: 10.5 },
          { x: 14.5, z: 10.5 },
        ]),
        environment,
      ),
    ).toThrow(/adjacent-column climb/);
  });

  it.each([1, 0.25] as const)('detects swept corner and footprint holes on a %s-unit grid', (cellSize) => {
    const environment = new RoadEnvironment(cellSize);
    const prepared = prepareRoadConvoyRoute(
      route([
        { x: 10.5, z: 10.5 },
        { x: 12.5, z: 10.5 },
        { x: 12.5, z: 12.5 },
      ]),
      environment,
    );
    environment.remove(12.5, 10.5);

    expect(roadConvoySweepIsSupported(prepared, 1.5, 2.5, environment)).toBe(false);
  });

  it('accepts a dry bridge above water and distinguishes loss ahead from loss under an actor', () => {
    const environment = new RoadEnvironment(
      1,
      (x) => (x >= 8 && x < 13 ? 1 : 0),
      (x) => (x >= 8 && x < 13 ? 0.5 : undefined),
    );
    const definition = convoyDefinition(
      environment,
      [3],
      route([
        { x: 5.5, z: 10.5 },
        { x: 15.5, z: 10.5 },
      ]),
    );
    const session = createCombatSession(definition, environment, quietConfig());
    environment.remove(9.5, 10.5);

    const stopped = session.step(command(1));
    expect(stopped.snapshot.threats[0]?.position.x).toBe(8.5);
    expect(stopped.snapshot.threats[0]?.armor).toBe(20);
    environment.remove(8.5, 10.5);
    const destroyed = session.step(command(2));
    expect(destroyed.snapshot.threats[0]?.armor).toBe(0);
    expect(destroyed.events.filter(({ type }) => type === 'actor-destroyed')).toHaveLength(1);
    expect(session.step(command(3)).events.filter(({ type }) => type === 'actor-destroyed')).toHaveLength(0);
  });
});

describe('road convoy runtime', () => {
  it('turns the compound hull on grades and retains the swivel pose after firing', () => {
    const environment = new RoadEnvironment(1, (x) => (x < 8 ? 0 : 1));
    const definition = convoyDefinition(
      environment,
      [1.5],
      route([
        { x: 5.5, z: 10.5 },
        { x: 13.5, z: 10.5 },
        { x: 13.5, z: 15.5 },
      ]),
      [
        {
          weaponHitBoxes: {
            height: 0.5,
            pitch: 0,
            yaw: 0,
            swivelYaw: 0,
            pivot: { x: 0, y: 0.5, z: 0 },
            boxes: [{ center: { x: 0, y: 0.25, z: 0 }, halfExtents: { x: 0.4, y: 0.25, z: 0.5 } }],
          },
        },
      ],
    );
    const session = createCombatSession(definition, environment, quietConfig());
    const start = session.getSnapshot().threats[0]!.weaponHitBoxes!;
    expect(start.yaw).toBeCloseTo(Math.PI / 2);
    const poses = Array.from(
      { length: 28 },
      (_, i) => session.step(command(i + 1)).snapshot.threats[0]!.weaponHitBoxes!,
    );
    expect(poses.some(({ pitch }) => pitch === -0.35)).toBe(true);
    expect(poses.at(-1)).toMatchObject({ yaw: 0, pitch: 0 });
    expect(definition.threats[0]!.weaponHitBoxes!.yaw).toBe(0);
    const active = createCombatSession(definition, environment, {
      ...quietConfig(),
      threat: { ...DEFAULT_COMBAT_CONFIG.threat, detectionRange: 100, windupTicks: 1 },
    });
    const aimed = active.step(command(1)).snapshot.threats[0]!;
    const fired = active.step(command(2)).snapshot.threats[0]!;
    expect(aimed.weaponHitBoxes!.swivelYaw).toBeCloseTo(
      Math.atan2(10 - aimed.position.x, 10 - aimed.position.z) - Math.PI / 2,
    );
    expect(fired.aimingAt).toBeNull();
    expect(fired.weaponHitBoxes).toEqual(aimed.weaponHitBoxes);
    definition.threats[0]!.weaponHitBoxes!.boxes[0].halfExtents.x = 0;
    expect(() => createCombatSession(definition, environment, quietConfig())).toThrow(/hit boxes/);
  });

  it('queues during leader windup and treats a destroyed leader as a permanent blocker', () => {
    const environment = new RoadEnvironment();
    const definition = convoyDefinition(
      environment,
      [4, 2],
      route([
        { x: 5.5, z: 10.5 },
        { x: 20.5, z: 10.5 },
      ]),
      [{}, { attackProfile: 'passive' }],
    );
    const session = createCombatSession(definition, environment, {
      ...quietConfig(),
      threat: { ...DEFAULT_COMBAT_CONFIG.threat, detectionRange: 100, windupTicks: 3 },
    });

    const first = session.step(command(1)).snapshot.threats;
    expect(first.map(({ position }) => position.x)).toEqual([9.75, 7.75]);
    environment.remove(9.5, 10.5);
    const second = session.step(command(2));
    expect(second.snapshot.threats.map(({ position }) => position.x)).toEqual([9.75, 7.75]);
    expect(second.snapshot.threats[0]?.armor).toBe(0);
    expect(session.step(command(3)).snapshot.threats[1]?.position.x).toBe(7.75);
  });

  it('parks exactly at the open endpoint without overshoot or wrap', () => {
    const environment = new RoadEnvironment();
    const definition = convoyDefinition(
      environment,
      [3.9],
      route([
        { x: 5.5, z: 10.5 },
        { x: 9.5, z: 10.5 },
      ]),
    );
    const session = createCombatSession(definition, environment, quietConfig());

    expect(session.step(command(1)).snapshot.threats[0]?.position.x).toBe(9.5);
    expect(session.step(command(2)).snapshot.threats[0]?.position.x).toBe(9.5);
  });

  it('keeps convoy height and route clearance independent of its weapon sphere', () => {
    const environment = new RoadEnvironment(1, (x) => (x < 8 ? 0 : 1));
    const authored = route([
      { x: 5.5, z: 10.5 },
      { x: 12.5, z: 10.5 },
    ]);
    const definition = convoyDefinition(environment, [1.5], authored);
    const reference = createCombatSession(definition, environment, quietConfig());
    const enlarged = createCombatSession(
      convoyDefinition(environment, [1.5], authored, [{ weaponHitRadius: 1.75 }]),
      environment,
      quietConfig(),
    );
    for (let tick = 1; tick <= 16; tick++) {
      const original = reference.step(command(tick)).snapshot.threats[0]!;
      expect(enlarged.step(command(tick)).snapshot.threats[0]).toEqual({ ...original, radius: 1.75 });
    }
  });

  it('deep-clones routes and restarts deterministically', () => {
    const environment = new RoadEnvironment();
    const authored = route([
      { x: 5.5, z: 10.5 },
      { x: 12.5, z: 10.5 },
    ]);
    const definition = convoyDefinition(environment, [2], authored);
    const first = createCombatSession(definition, environment, quietConfig());
    const second = createCombatSession(definition, environment, quietConfig());
    authored.waypoints[1]!.x = 30;

    for (let tick = 1; tick <= 8; tick += 1) {
      expect(first.step(command(tick))).toEqual(second.step(command(tick)));
    }
  });

  it('rejects incompatible travel definitions, overlap, and unbounded travel input', () => {
    const environment = new RoadEnvironment();
    const authored = route([
      { x: 5.5, z: 10.5 },
      { x: 12.5, z: 10.5 },
    ]);
    const incompatible = convoyDefinition(environment, [2], authored);
    incompatible.threats![0] = {
      ...incompatible.threats![0]!,
      patrol: { kind: 'scout-loop', waypoints: authored.waypoints, speedPerTick: 0.25 },
    };
    expect(() => createCombatSession(incompatible, environment)).toThrow(/combine road travel/);
    expect(() => convoyDefinition(environment, [2, 1], authored)).toThrow(/spacing/);
    expect(() =>
      createCombatSession(
        {
          ...convoyDefinition(environment, [2], authored),
          threats: [
            {
              ...convoyDefinition(environment, [2], authored).threats![0]!,
              roadTravel: { routeId: authored.id, initialDistance: Number.POSITIVE_INFINITY },
            },
          ],
        },
        environment,
      ),
    ).toThrow(/distance/);
  });
});

function route(
  waypoints: Array<{ x: number; z: number }>,
): RoadConvoyRouteDefinition & { waypoints: Array<{ x: number; z: number }> } {
  return { id: 'road-one', waypoints, speedPerTick: 0.25, footprintRadius: 0.5, spacing: 2 };
}

function convoyDefinition(
  environment: RoadEnvironment,
  distances: number[],
  authored: RoadConvoyRouteDefinition,
  overrides: Array<Partial<ThreatDefinition>> = [],
): CombatDefinition & { threats: ThreatDefinition[] } {
  const prepared = prepareRoadConvoyRoute(authored, environment);
  const threats = distances.map((distance, index): ThreatDefinition => {
    const support = evaluateRoadConvoySupport(prepared, distance, environment).position;
    const radius = 0.5;
    return {
      id: `convoy-${index}`,
      position: { x: support.x, y: support.y + radius, z: support.z },
      radius,
      armor: 20,
      roadTravel: { routeId: authored.id, initialDistance: distance },
      ...overrides[index],
    };
  });
  const definition: CombatDefinition & { threats: ThreatDefinition[] } = {
    playerId: 'player-one',
    flightSpawn: { playerId: 'player-one', position: { x: 10, y: 10, z: 10 } },
    resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
    resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
    roadRoutes: [authored],
    threats,
  };
  // Exercise session validation now so fixture mistakes fail at their source.
  createCombatSession(definition, environment, quietConfig());
  return definition;
}

function quietConfig(): CombatConfig {
  return { ...DEFAULT_COMBAT_CONFIG, threat: { ...DEFAULT_COMBAT_CONFIG.threat, detectionRange: 1 } };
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

function cellKey(x: number, z: number, size: number): string {
  return `${Math.floor(x / size)},${Math.floor(z / size)}`;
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
