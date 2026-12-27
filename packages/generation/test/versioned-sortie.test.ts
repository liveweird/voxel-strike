import { validateContract, type VoxelCoordinate } from '@voxel-strike/contracts';
import { StructureSupport, surfaceHeight, type VoxelWorld } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  GENERATOR_ID,
  GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  SUPPORTED_GENERATOR_VERSIONS,
  VARIED_GENERATOR_VERSION,
  generateSortie,
  isSortieGeneratorVersion,
  type GeneratedSortie,
  type SortieGeneratorVersion,
} from '../src/index.js';

const BRANCH_SEEDS = [
  { seed: 8, layout: 'crosswind', targets: ['turret-north', 'turret-south'] },
  { seed: 0, layout: 'crosswind', targets: ['turret-north', 'turret-watch'] },
  { seed: 7, layout: 'crosswind', targets: ['turret-south', 'turret-watch'] },
  { seed: 12, layout: 'crescent', targets: ['turret-north', 'turret-south'] },
  { seed: 4, layout: 'crescent', targets: ['turret-north', 'turret-watch'] },
  { seed: 3, layout: 'crescent', targets: ['turret-south', 'turret-watch'] },
  { seed: 5, layout: 'diagonal', targets: ['turret-north', 'turret-south'] },
  { seed: 1, layout: 'diagonal', targets: ['turret-north', 'turret-watch'] },
  { seed: 2, layout: 'diagonal', targets: ['turret-south', 'turret-watch'] },
] as const;

describe('versioned desert sortie generation', () => {
  it('keeps the published 1.0.0 generator as the default and reconstructs its golden world', () => {
    expect(GENERATOR_VERSION).toBe('1.0.0');
    expect(VARIED_GENERATOR_VERSION).toBe('1.1.0');
    expect(PATROL_GENERATOR_VERSION).toBe('1.2.0');
    expect(LATEST_GENERATOR_VERSION).toBe(DESERT_DETAIL_FINE_GENERATOR_VERSION);
    expect(SUPPORTED_GENERATOR_VERSIONS).toEqual([
      '1.0.0',
      '1.1.0',
      '1.2.0',
      '1.3.0',
      '1.4.0',
      '1.5.0',
      '1.6.0',
      '1.7.0',
      '1.8.0',
      '1.9.0',
      '1.10.0',
      '1.11.0',
      '1.12.0',
      '1.13.0',
      '1.14.0',
      '1.15.0',
      '1.16.0',
      '1.17.0',
      '1.18.0',
      '1.19.0',
      '1.20.0',
      '1.21.0',
      '1.22.0',
      '1.23.0',
      '1.24.0',
      '1.25.0',
      '1.26.0',
      '1.27.0',
      '1.28.0',
      '1.29.0',
      '1.30.0',
      '1.31.0',
      '1.32.0',
      '1.33.0',
      '1.34.0',
      '1.35.0',
      '1.36.0',
      '1.37.0',
      '1.38.0',
      '1.39.0',
      '1.40.0',
      '1.41.0',
      '1.42.0',
      '1.43.0',
      '1.44.0',
      '1.45.0',
      '1.46.0',
      '1.47.0',
      '1.48.0',
      '1.49.0',
      '1.50.0',
      '1.51.0',
      '1.52.0',
      '1.53.0',
      '1.54.0',
      '1.55.0',
      '1.56.0',
      '1.57.0',
      '1.58.0',
      '1.59.0',
      '1.60.0',
      '1.61.0',
      '1.62.0',
      '1.63.0',
      '1.64.0',
      '1.65.0',
      '1.66.0',
      '1.67.0',
      '1.68.0',
      '1.69.0',
      '1.70.0',
    ]);
    const defaultSortie = generateSortie(91);
    const explicitLegacy = generateSortie(91, '1.0.0');

    expect(defaultSortie.mission).toEqual(explicitLegacy.mission);
    expect(defaultSortie.combat).toEqual(explicitLegacy.combat);
    expect(defaultSortie.structures).toEqual(explicitLegacy.structures);
    expect(defaultSortie.landmarks).toEqual(explicitLegacy.landmarks);
    expect(defaultSortie.world.getStats().occupiedVoxels).toBe(97_257);
    expect(worldHash(defaultSortie.world)).toBe(346_409_609);
    expect(defaultSortie.mission.source).toEqual({
      type: 'seeded',
      generatorId: GENERATOR_ID,
      generatorVersion: '1.0.0',
    });
  });

  it('rejects unsupported versions before validating the seed or constructing a world', () => {
    expect(isSortieGeneratorVersion('1.0.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.1.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.2.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.3.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.4.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.5.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.6.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.7.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.8.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.9.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.10.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.11.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.12.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.13.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.14.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.15.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.16.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.17.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.18.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.19.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.20.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.21.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.22.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.23.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.24.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.25.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.26.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.27.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.32.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.35.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.48.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.57.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.58.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.59.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.60.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.61.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.62.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.63.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.64.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.65.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.69.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.70.0')).toBe(true);
    expect(isSortieGeneratorVersion('latest')).toBe(false);
    expect(() => generateSortie(-1, '9.0.0' as SortieGeneratorVersion)).toThrow(
      'Unsupported desert sortie generator version 9.0.0.',
    );
  });

  it.each(BRANCH_SEEDS)(
    'generates $layout layout and $targets target pair for fixed seed $seed',
    ({ seed, layout, targets }) => {
      const first = generateSortie(seed, VARIED_GENERATOR_VERSION);
      const second = generateSortie(seed, VARIED_GENERATOR_VERSION);
      expect(layoutFromSpawn(first)).toBe(layout);
      expect(destroyTargets(first)).toEqual(targets);
      expect(first.mission).toEqual(second.mission);
      expect(first.combat).toEqual(second.combat);
      expect(first.structures).toEqual(second.structures);
      expect(first.landmarks).toEqual(second.landmarks);
      expect(worldHash(first.world)).toBe(worldHash(second.world));
      expect(first.mission.source).toEqual({
        type: 'seeded',
        generatorId: GENERATOR_ID,
        generatorVersion: VARIED_GENERATOR_VERSION,
      });
      expect(first.mission.id).toBe(`desert-sortie-v11-${seed.toString(16).padStart(8, '0')}`);
      assertPlayableLayout(first);
    },
  );
});

function layoutFromSpawn(sortie: GeneratedSortie): 'crosswind' | 'crescent' | 'diagonal' {
  const { x, z } = sortie.mission.spawnPosition;
  if (x > 90) return 'diagonal';
  return z > 80 ? 'crescent' : 'crosswind';
}

function destroyTargets(sortie: GeneratedSortie): readonly string[] {
  const objective = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (!objective || objective.type !== 'destroy')
    throw new Error('Generated sortie lacks a destroy objective.');
  return objective.targetIds;
}

function assertPlayableLayout(sortie: GeneratedSortie): void {
  expect(validateContract('MissionDefinition', sortie.mission)).toBe(true);
  expect(() => new StructureSupport(sortie.world, sortie.structures)).not.toThrow();
  const owned = new Set<string>();
  for (const structure of sortie.structures) {
    expect(structure.cells.length).toBeGreaterThan(0);
    for (const coordinate of structure.cells) {
      expect(inBounds(coordinate, sortie.world.dimensions)).toBe(true);
      const key = `${coordinate.x},${coordinate.y},${coordinate.z}`;
      expect(owned.has(key), `overlapping structure cell ${key}`).toBe(false);
      owned.add(key);
    }
  }

  const operational = sortie.landmarks.filter(
    ({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective',
  );
  for (const landmark of operational) expectFlatOpenPad(sortie.world, landmark.position, 4);
  for (let first = 0; first < operational.length; first += 1) {
    for (let second = first + 1; second < operational.length; second += 1) {
      expect(horizontalDistance(operational[first]!.position, operational[second]!.position)).toBeGreaterThan(
        12,
      );
    }
  }

  const threatIds = new Set(sortie.combat.threats?.map(({ id }) => id));
  expect(destroyTargets(sortie).every((id) => threatIds.has(id))).toBe(true);
  for (const threat of sortie.combat.threats ?? []) {
    expect(surfaceHeight(sortie.world, threat.position.x, threat.position.z)).toBe(
      threat.position.y - threat.radius,
    );
  }

  const secondary = sortie.mission.objectives.find(
    (objective) => objective.type === 'rescue' || objective.type === 'retrieve',
  );
  expect(secondary).toBeDefined();
  const pickup = secondary?.pickupPosition;
  expect(pickup).toBeDefined();
  const threatById = new Map((sortie.combat.threats ?? []).map((threat) => [threat.id, threat]));
  const route = [
    sortie.mission.spawnPosition,
    ...destroyTargets(sortie).map((id) => threatById.get(id)!.position),
    pickup!,
    sortie.mission.extractionPosition,
  ];
  const routeLength = route
    .slice(1)
    .reduce((total, point, index) => total + horizontalDistance(route[index]!, point), 0);
  expect(routeLength).toBeLessThan(360);
  expect(sortie.combat.resources.fuelTicks).toBe(21_600);
  expect(sortie.combat.resources.rockets).toBeGreaterThanOrEqual(destroyTargets(sortie).length * 2);
  expect(sortie.combat.supplies).toHaveLength(2);
}

function expectFlatOpenPad(
  world: VoxelWorld,
  position: Readonly<{ x: number; y: number; z: number }>,
  radius: number,
): void {
  for (let z = Math.floor(position.z) - radius; z <= Math.floor(position.z) + radius; z += 1) {
    for (let x = Math.floor(position.x) - radius; x <= Math.floor(position.x) + radius; x += 1) {
      expect(surfaceHeight(world, x + 0.5, z + 0.5)).toBe(position.y);
      for (let y = Math.ceil(position.y); y < world.dimensions.y; y += 1) {
        expect(world.getVoxel(x, y, z)).toBe(0);
      }
    }
  }
}

function worldHash(world: VoxelWorld): number {
  let hash = 0x811c_9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash ^= world.getVoxel(x, y, z);
        hash = Math.imul(hash, 0x0100_0193);
      }
    }
  }
  return hash >>> 0;
}

function inBounds(coordinate: Readonly<VoxelCoordinate>, dimensions: Readonly<VoxelCoordinate>): boolean {
  return (
    coordinate.x >= 0 &&
    coordinate.x < dimensions.x &&
    coordinate.y >= 0 &&
    coordinate.y < dimensions.y &&
    coordinate.z >= 0 &&
    coordinate.z < dimensions.z
  );
}

function horizontalDistance(
  first: Readonly<{ x: number; z: number }>,
  second: Readonly<{ x: number; z: number }>,
): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}
