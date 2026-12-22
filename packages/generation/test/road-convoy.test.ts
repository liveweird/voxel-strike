import { prepareRoadConvoyRoute, type FlightEnvironment } from '@voxel-strike/simulation';
import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isForestGenerator,
  isSortieGeneratorVersion,
  type GeneratedSortie,
} from '../src/index.js';
import { addRoadConvoy } from '../src/road-convoys.js';

const VERSION_PAIRS = [
  [CONVOY_DESERT_FINE_GENERATOR_VERSION, OPERATIONS_DESERT_FINE_GENERATOR_VERSION],
  [CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION, OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION],
  [CONVOY_FOREST_FINE_GENERATOR_VERSION, OPERATIONS_FOREST_FINE_GENERATOR_VERSION],
  [CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION, OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION],
] as const;

describe('versioned road convoys', () => {
  it('prefers the intact published river crossing for Fine seed 0', () => {
    const sortie = generateSortie(0, CONVOY_DESERT_FINE_GENERATOR_VERSION);
    expect(sortie.combat.roadRoutes?.[0]?.waypoints).toEqual([
      { x: 109.47402736820818, z: 79.7027457303792 },
      { x: 128.71428571428572, z: 135.28571428571428 },
    ]);
    expect(
      sortie.combat.threats?.filter(({ roadTravel }) => roadTravel !== undefined).map(({ id }) => id),
    ).toEqual(['road-convoy-leader', 'road-convoy-2']);
  }, 120_000);

  it('registers the four biome and density identities', () => {
    expect(VERSION_PAIRS.map(([version]) => version)).toEqual(['1.44.0', '1.45.0', '1.46.0', '1.47.0']);
    for (const [version] of VERSION_PAIRS) {
      expect(isSortieGeneratorVersion(version)).toBe(true);
      expect(isExpandedGenerator(version)).toBe(true);
    }
    expect(isForestGenerator(CONVOY_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isForestGenerator(CONVOY_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each([
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 0],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 5],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 8],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 11],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 42],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 43],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 67],
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 0xffff_ffff],
    [CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION, 8],
    [CONVOY_FOREST_FINE_GENERATOR_VERSION, 42],
    [CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION, 8],
  ] as const)(
    'emits an intact bounded convoy route for %s seed %i',
    (version, seed) => {
      const sortie = generateSortie(seed, version);
      assertConvoy(sortie);
    },
    120_000,
  );

  it.each(VERSION_PAIRS)(
    'preserves the complete %s historical operation payload outside the additive convoy',
    (version, historicalVersion) => {
      const historical = generateSortie(42, historicalVersion);
      const convoy = generateSortie(42, version);
      const convoyIds = new Set(
        convoy.combat.threats?.filter(({ roadTravel }) => roadTravel !== undefined).map(({ id }) => id),
      );
      expect(convoy.mission.objectives).toEqual(historical.mission.objectives);
      expect(convoy.combat.supplies).toEqual(historical.combat.supplies);
      expect(convoy.combat.explosives).toEqual(historical.combat.explosives);
      expect(convoy.combat.threats?.filter(({ id }) => !convoyIds.has(id))).toEqual(
        historical.combat.threats,
      );
      expect(convoy.structures).toEqual(historical.structures);
      expect(convoy.waterBodies).toEqual(historical.waterBodies);
      expect(convoy.installations).toEqual(historical.installations);
      expect(convoy.world.getStats()).toEqual(historical.world.getStats());
    },
    120_000,
  );

  it('is deterministic at the uint32 boundary', () => {
    const first = generateSortie(0xffff_ffff, CONVOY_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(0xffff_ffff, CONVOY_DESERT_FINE_GENERATOR_VERSION);
    expect(first.combat.roadRoutes).toEqual(second.combat.roadRoutes);
    expect(first.combat.threats).toEqual(second.combat.threats);
    expect(first.equipment).toEqual(second.equipment);
  }, 120_000);

  it('keeps the operation playable when no safe road can host a convoy', () => {
    const finalized = generateSortie(42, OPERATIONS_DESERT_FINE_GENERATOR_VERSION);
    expect(
      addRoadConvoy(finalized, [
        [
          { x: -8, z: -8 },
          { x: -4, z: -4 },
        ],
      ]),
    ).toBe(finalized);
    expect(finalized.combat.roadRoutes).toBeUndefined();
  }, 120_000);
});

function assertConvoy(sortie: GeneratedSortie): void {
  const route = sortie.combat.roadRoutes?.find(({ id }) => id === 'road-convoy-route');
  expect(route).toBeDefined();
  if (!route) throw new Error('Expected generated road convoy route.');
  const length = route.waypoints.slice(1).reduce((total, point, index) => {
    const previous = route.waypoints[index]!;
    return total + Math.hypot(point.x - previous.x, point.z - previous.z);
  }, 0);
  expect(length).toBeGreaterThanOrEqual(48);
  expect(length).toBeLessThanOrEqual(160);
  expect(route.waypoints.length).toBeGreaterThanOrEqual(2);
  expect(route.waypoints.length).toBeLessThanOrEqual(16);

  const pads = sortie.landmarks.filter(
    ({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective',
  );
  for (const pad of pads) {
    for (let index = 1; index < route.waypoints.length; index += 1) {
      const start = route.waypoints[index - 1]!;
      const end = route.waypoints[index]!;
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const ratio = Math.max(
        0,
        Math.min(
          1,
          ((pad.position.x - start.x) * dx + (pad.position.z - start.z) * dz) / (dx * dx + dz * dz),
        ),
      );
      const clearance = Math.hypot(
        pad.position.x - start.x - ratio * dx,
        pad.position.z - start.z - ratio * dz,
      );
      expect(clearance, `${pad.id} clearance for seed ${sortie.mission.seed}`).toBeGreaterThan(
        pad.radius + route.footprintRadius + 1,
      );
    }
  }

  const environment = environmentFor(sortie);
  expect(() => prepareRoadConvoyRoute(route, environment)).not.toThrow();
  const convoy = sortie.combat.threats?.filter(({ roadTravel }) => roadTravel?.routeId === route.id) ?? [];
  expect(convoy.length).toBeGreaterThanOrEqual(2);
  expect(convoy.length).toBeLessThanOrEqual(3);
  expect(convoy[0]?.id).toBe('road-convoy-leader');
  expect(convoy.map(({ roadTravel }) => roadTravel!.initialDistance)).toEqual(
    [...convoy.map(({ roadTravel }) => roadTravel!.initialDistance)].sort((left, right) => right - left),
  );
  for (const threat of convoy) {
    expect(['uaz-469', 'btr-80', 'bmp-2']).toContain(sortie.equipment?.[threat.id]);
    expect(threat.protectionClass).toBeDefined();
    expect(threat.hostileWeapon).toBeDefined();
    expect(sortie.landmarks.some(({ id }) => id === threat.id)).toBe(true);
  }
  const targetIds = sortie.mission.objectives.flatMap((objective) =>
    objective.type === 'destroy' ? objective.targetIds : [],
  );
  expect(convoy.every(({ id }) => !targetIds.includes(id))).toBe(true);
}

function environmentFor(sortie: GeneratedSortie): FlightEnvironment {
  return {
    bounds: { minX: 0, maxX: sortie.mission.worldSize.x, minZ: 0, maxZ: sortie.mission.worldSize.z },
    terrainCellSize: sortie.world.voxelSize as 1 | 0.5 | 0.25,
    surfaceHeight: (x, z) => surfaceHeight(sortie.world, x, z),
    waterLevel: (x, z) =>
      sortie.waterBodies?.find((body) =>
        body.spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
      )?.level,
  };
}
