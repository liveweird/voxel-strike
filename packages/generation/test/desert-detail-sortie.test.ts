import type { MissionDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import { applyBlast, StructureSupport } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  CAMP_EXTRA_FINE_GENERATOR_VERSION,
  CAMP_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

const DETAIL_PREFIX = 'desert-';
const LAYOUTS = [
  { seed: 8, layout: 'crosswind', counts: { shrub: 35, grass: 9, rock: 7 } },
  { seed: 10, layout: 'crescent', counts: { shrub: 29, grass: 10, rock: 7 } },
  { seed: 16, layout: 'diagonal', counts: { shrub: 40, grass: 9, rock: 5 } },
  { seed: 23, layout: 'ridge-outpost', counts: { shrub: 37, grass: 10, rock: 4 } },
] as const;

describe('versioned desert environmental detail', () => {
  it.each(LAYOUTS)(
    'adds deterministic owned detail to the $layout fine layout',
    ({ seed, counts }) => {
      const baseline = generateSortie(seed, CAMP_FINE_GENERATOR_VERSION);
      const first = generateSortie(seed, DESERT_DETAIL_FINE_GENERATOR_VERSION);
      const second = generateSortie(seed, DESERT_DETAIL_FINE_GENERATOR_VERSION);

      expectVersionedDecoration(first, baseline, counts);
      expect(detailStructures(first)).toEqual(detailStructures(second));
      expect(first.world.getStats()).toEqual(second.world.getStats());
    },
    120_000,
  );

  it.each(LAYOUTS)(
    'adds the same detail budget to the actual $layout extra-fine layout',
    ({ seed, counts }) => {
      const baseline = generateSortie(seed, CAMP_EXTRA_FINE_GENERATOR_VERSION);
      const sortie = generateSortie(seed, DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION);
      expectVersionedDecoration(sortie, baseline, counts);
    },
    120_000,
  );

  it('scales the same deterministic detail contract to an actual extra-fine strategic sortie', () => {
    const baseline = generateSortie(67, CAMP_EXTRA_FINE_GENERATOR_VERSION);
    const first = generateSortie(67, DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION);
    const second = generateSortie(67, DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION);

    expectVersionedDecoration(first, baseline, { shrub: 32, grass: 9, rock: 6 });
    expect(detailStructures(first)).toEqual(detailStructures(second));
    expect(first.world.getStats()).toEqual(second.world.getStats());
  }, 120_000);

  it('registers fragile vegetation for ordinary blast removal in the actual latest world', () => {
    const sortie = generateSortie(10, DESERT_DETAIL_FINE_GENERATOR_VERSION);
    const details = detailStructures(sortie);
    const shrub = details.find(({ id }) => id.startsWith('desert-shrub-'))!;
    const support = new StructureSupport(sortie.world, sortie.structures, {
      maxCellsPerStructure: 65_536,
    });
    const root = lowestCell(shrub.cells);
    const blast = applyBlast(sortie.world, {
      center: worldCenter(root, sortie.world.voxelSize),
      radius: 1.5,
      strength: 1,
    });
    support.collapseAffected(blast.removedVoxels);

    expect(sortie.world.getMaterial(5)?.key).toBe('arid-shrub-foliage');
    expect(blast.removedVoxels.some(({ materialId }) => materialId >= 5 && materialId <= 7)).toBe(true);
    expect(support.getRemainingVoxelCount(shrub.id)).toBeLessThan(shrub.cells.length);
  }, 60_000);
});

function expectVersionedDecoration(
  sortie: GeneratedSortie,
  baseline: GeneratedSortie,
  counts: Readonly<Record<'shrub' | 'grass' | 'rock', number>>,
): void {
  const details = detailStructures(sortie);
  expect(sortie.materials.slice(0, baseline.materials.length)).toEqual(baseline.materials);
  expect(sortie.materials.map(({ id }) => id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(missionWithoutIdentity(sortie.mission)).toEqual(missionWithoutIdentity(baseline.mission));
  expect(sortie.combat).toEqual(baseline.combat);
  expect(sortie.landmarks).toEqual(baseline.landmarks);
  expect(sortie.equipment).toEqual(baseline.equipment);
  expect(sortie.structures.slice(0, baseline.structures.length)).toEqual(baseline.structures);
  expect(countByKind(details)).toEqual(counts);
  expect(new Set(sortie.structures.flatMap(({ cells }) => cells.map(coordinateKey))).size).toBe(
    sortie.structures.reduce((total, { cells }) => total + cells.length, 0),
  );
  expect(
    () => new StructureSupport(sortie.world, sortie.structures, { maxCellsPerStructure: 65_536 }),
  ).not.toThrow();
  expectProtectedClearances(sortie, details);
  expectBaselineMaterialsPreserved(baseline, sortie, details);
}

function expectProtectedClearances(
  sortie: GeneratedSortie,
  details: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  for (const structure of details) {
    for (const coordinate of structure.cells) {
      const point = worldCenter(coordinate, sortie.world.voxelSize);
      for (const landmark of sortie.landmarks) {
        expect(
          Math.hypot(point.x - landmark.position.x, point.z - landmark.position.z),
          `${structure.id} intrudes into ${landmark.id}`,
        ).toBeGreaterThan(landmark.radius);
      }
    }
  }
  const patrol = sortie.combat.threats?.find(({ patrol: candidate }) => candidate)?.patrol;
  if (!patrol) throw new Error('Expected generated patrol.');
  for (const structure of details) {
    const center = physicalCenter(structure, sortie.world.voxelSize);
    for (let index = 0; index < patrol.waypoints.length; index += 1) {
      expect(
        distanceToSegment(
          center,
          patrol.waypoints[index]!,
          patrol.waypoints[(index + 1) % patrol.waypoints.length]!,
        ),
        `${structure.id} intrudes into patrol road`,
      ).toBeGreaterThan(3);
    }
  }
}

function expectBaselineMaterialsPreserved(
  baseline: GeneratedSortie,
  decorated: GeneratedSortie,
  details: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  const addedCellCount = details.reduce((total, { cells }) => total + cells.length, 0);
  expect(decorated.world.getStats().occupiedVoxels).toBe(
    baseline.world.getStats().occupiedVoxels + addedCellCount,
  );
  for (const structure of details) {
    for (const coordinate of structure.cells) {
      expect(
        baseline.world.getVoxel(coordinate.x, coordinate.y, coordinate.z),
        `${structure.id} overwrites ${coordinateKey(coordinate)}`,
      ).toBe(0);
      expect(
        decorated.world.isSolidMaterial(decorated.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)),
      ).toBe(true);
    }
  }
}

function detailStructures(sortie: GeneratedSortie) {
  return sortie.structures.filter(({ id }) => id.startsWith(DETAIL_PREFIX));
}

function countByKind(structures: readonly { readonly id: string }[]) {
  return Object.fromEntries(
    (['shrub', 'grass', 'rock'] as const).map((kind) => [
      kind,
      structures.filter(({ id }) => id.startsWith(`desert-${kind}-`)).length,
    ]),
  );
}

function missionWithoutIdentity(mission: MissionDefinition): unknown {
  const result: Partial<MissionDefinition> = { ...mission };
  delete result.id;
  delete result.source;
  return result;
}

function physicalCenter(structure: { readonly cells: readonly VoxelCoordinate[] }, voxelSize: number) {
  const x = structure.cells.map(({ x: coordinate }) => (coordinate + 0.5) * voxelSize);
  const z = structure.cells.map(({ z: coordinate }) => (coordinate + 0.5) * voxelSize);
  return { x: (Math.min(...x) + Math.max(...x)) / 2, z: (Math.min(...z) + Math.max(...z)) / 2 };
}

function distanceToSegment(
  point: Readonly<{ x: number; z: number }>,
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  const ratio =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio));
}

function lowestCell(cells: readonly VoxelCoordinate[]): VoxelCoordinate {
  return [...cells].sort((left, right) => left.y - right.y || left.z - right.z || left.x - right.x)[0]!;
}

function worldCenter(coordinate: Readonly<VoxelCoordinate>, voxelSize: number) {
  return {
    x: (coordinate.x + 0.5) * voxelSize,
    y: (coordinate.y + 0.5) * voxelSize,
    z: (coordinate.z + 0.5) * voxelSize,
  };
}

function coordinateKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}
