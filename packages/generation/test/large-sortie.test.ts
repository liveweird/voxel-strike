import { prepareRoadConvoyRoute, type FlightEnvironment } from '@voxel-strike/simulation';
import { StructureSupport, surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isLargeBattlefieldGenerator,
  isSortieGeneratorVersion,
  type GeneratedSortie,
} from '../src/index.js';

const LARGE_SEEDS = [0, 42, 0xffff_ffff] as const;

describe('experimental 512-unit desert battlefield', () => {
  it('registers a distinct expanded Fine identity', () => {
    expect(LARGE_DESERT_FINE_GENERATOR_VERSION).toBe('1.48.0');
    expect(isSortieGeneratorVersion(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isLargeBattlefieldGenerator(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each(LARGE_SEEDS)(
    'generates a real supported 512-unit operation for seed %i',
    (seed) => {
      const sortie = generateSortie(seed, LARGE_DESERT_FINE_GENERATOR_VERSION);
      assertLargeSortie(sortie);
    },
    180_000,
  );

  it('repeats the complete generated payload and sampled far terrain', () => {
    const first = generateSortie(0, LARGE_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(0, LARGE_DESERT_FINE_GENERATOR_VERSION);
    expect(second.mission).toEqual(first.mission);
    expect(second.combat).toEqual(first.combat);
    expect(second.structures).toEqual(first.structures);
    expect(second.installations).toEqual(first.installations);
    expect(second.waterBodies).toEqual(first.waterBodies);
    expect(second.world.getStats()).toEqual(first.world.getStats());
    for (const [x, z] of [
      [15, 15],
      [257, 257],
      [768, 768],
      [1000, 1000],
    ] as const) {
      expect(second.world.getColumnSurfaceHeight(x, z)).toBe(first.world.getColumnSurfaceHeight(x, z));
    }
  }, 240_000);
});

function assertLargeSortie(sortie: GeneratedSortie): void {
  expect(sortie.mission.source).toMatchObject({ generatorVersion: LARGE_DESERT_FINE_GENERATOR_VERSION });
  expect(sortie.mission.worldSize).toEqual({ x: 512, y: 32, z: 512 });
  expect(sortie.world.dimensions).toEqual({ x: 1_024, y: 64, z: 1_024 });
  expect(sortie.world.voxelSize).toBe(0.5);
  const streaming = sortie.world.getStreamingStats();
  expect(streaming?.residentChunkLimit).toBe(192);
  expect(streaming?.residentChunks).toBeLessThanOrEqual(192);
  expect(streaming?.evictions).toBeGreaterThan(0);
  expect(sortie.world.getStats().allocatedVoxelBytes).toBeLessThan(16 * 1024 ** 2);
  expect(sortie.waterBodies?.find(({ kind }) => kind === 'river')?.spans).toHaveLength(512);
  expect(sortie.installations).toHaveLength(2);
  const [first, second] = sortie.installations!;
  expect((first!.position.z - 256) * (second!.position.z - 256)).toBeLessThan(0);
  for (const installation of sortie.installations!) {
    expect(waterAt(sortie, installation.position.x, installation.position.z)).toBeUndefined();
  }
  expect(Math.max(...sortie.landmarks.map(({ position }) => position.x))).toBeGreaterThan(380);
  expect(Math.max(...sortie.landmarks.map(({ position }) => position.z))).toBeGreaterThan(380);
  expect(
    () => new StructureSupport(sortie.world, sortie.structures, { maxCellsPerStructure: 65_536 }),
  ).not.toThrow();

  const route = sortie.combat.roadRoutes?.find(({ id }) => id === 'road-convoy-route');
  expect(route).toBeDefined();
  expect(() => prepareRoadConvoyRoute(route!, environmentFor(sortie))).not.toThrow();
  expect(
    sortie.combat.threats?.filter(({ roadTravel }) => roadTravel !== undefined).length,
  ).toBeGreaterThanOrEqual(2);
}

function waterAt(sortie: GeneratedSortie, x: number, z: number): number | undefined {
  return sortie.waterBodies?.find(({ spans }) =>
    spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
  )?.level;
}

function environmentFor(sortie: GeneratedSortie): FlightEnvironment {
  return {
    bounds: { minX: 0, maxX: 512, minZ: 0, maxZ: 512 },
    terrainCellSize: 0.5,
    surfaceHeight: (x, z) => surfaceHeight(sortie.world, x, z),
    waterLevel: (x, z) => waterAt(sortie, x, z),
  };
}
