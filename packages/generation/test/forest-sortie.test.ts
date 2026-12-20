import type { MissionDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import { applyBlast, StructureSupport } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  CAMP_EXTRA_FINE_GENERATOR_VERSION,
  CAMP_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  generateSortie,
  isForestGenerator,
  type GeneratedSortie,
} from '../src/index.js';

describe('versioned forest sorties', () => {
  it.each([
    { seed: 8, version: FOREST_FINE_GENERATOR_VERSION, base: CAMP_FINE_GENERATOR_VERSION, voxelSize: 0.5 },
    {
      seed: 42,
      version: FOREST_EXTRA_FINE_GENERATOR_VERSION,
      base: CAMP_EXTRA_FINE_GENERATOR_VERSION,
      voxelSize: 0.25,
    },
  ] as const)(
    'adds bounded deterministic woodland for $version seed $seed',
    ({ seed, version, base, voxelSize }) => {
      const baseline = generateSortie(seed, base);
      const first = generateSortie(seed, version);
      const second = generateSortie(seed, version);
      const forest = forestStructures(first);
      const trees = forest.filter(({ id }) => id.startsWith('forest-tree-'));
      const shrubs = forest.filter(({ id }) => id.startsWith('forest-shrub-'));

      expect(first.mission.biome).toBe('forest');
      expect(first.mission.id).toBe(
        `forest-sortie-${voxelSize === 0.5 ? 'v122' : 'v123'}-${seed.toString(16).padStart(8, '0')}`,
      );
      expect(first.world.voxelSize).toBe(voxelSize);
      expect(first.mission.worldSize).toEqual(baseline.mission.worldSize);
      expect(missionWithoutForestIdentity(first.mission)).toEqual(
        missionWithoutForestIdentity(baseline.mission),
      );
      expect(first.combat).toEqual(baseline.combat);
      expect(first.landmarks).toEqual(baseline.landmarks);
      expect(first.equipment).toEqual(baseline.equipment);
      expect(first.structures.slice(0, baseline.structures.length)).toEqual(baseline.structures);
      expect(trees.length).toBeGreaterThanOrEqual(76);
      expect(trees.length).toBeLessThanOrEqual(88);
      expect(shrubs.length).toBeGreaterThanOrEqual(28);
      expect(shrubs.length).toBeLessThanOrEqual(32);
      expect(forestStructures(second)).toEqual(forest);
      expect(second.world.getStats()).toEqual(first.world.getStats());
      expect(first.materials.map(({ key }) => key)).toEqual([
        'mossy-forest-floor',
        'woodland-road-stone',
        'weathered-concrete',
        'painted-metal',
        'conifer-foliage',
        'conifer-wood',
        'forest-understory',
      ]);
      expect(Math.max(...trees.map(({ cells }) => cells.length))).toBeLessThanOrEqual(
        voxelSize === 0.5 ? 512 : 4_096,
      );
      expect(Math.max(...shrubs.map(({ cells }) => cells.length))).toBeLessThanOrEqual(
        voxelSize === 0.5 ? 32 : 256,
      );
      expect(forest.reduce((total, { cells }) => total + cells.length, 0)).toBeLessThanOrEqual(
        voxelSize === 0.5 ? 50_000 : 400_000,
      );
      expect(first.world.getStats().occupiedVoxels).toBe(
        baseline.world.getStats().occupiedVoxels +
          forest.reduce((total, { cells }) => total + cells.length, 0),
      );
      expect(new Set(first.structures.flatMap(({ cells }) => cells.map(coordinateKey))).size).toBe(
        first.structures.reduce((total, { cells }) => total + cells.length, 0),
      );
      expect(
        () => new StructureSupport(first.world, first.structures, { maxCellsPerStructure: 65_536 }),
      ).not.toThrow();
      expectLandmarksClear(first, forest);
      expectMissionRoutesClear(first, forest);
      expectOriginalCellsWereAir(baseline, forest);
      expectTreeDimensions(first, trees);
      expectOnlyRootTerrainSupport(first, forest);
      expectCompleteRootSeverance(first, baseline, trees);
    },
    120_000,
  );

  it('exposes an opt-in forest family without changing desert aliases', () => {
    expect(isForestGenerator(FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(CAMP_FINE_GENERATOR_VERSION)).toBe(false);
  });

  it('makes individual conifers destructible and locally collapsible', () => {
    const sortie = generateSortie(8, FOREST_FINE_GENERATOR_VERSION);
    const tree = forestStructures(sortie).find(({ id }) => id.startsWith('forest-tree-'))!;
    const support = new StructureSupport(sortie.world, sortie.structures, { maxCellsPerStructure: 65_536 });
    const root = lowestCell(tree.cells);
    const blast = applyBlast(sortie.world, {
      center: worldCenter(root, sortie.world.voxelSize),
      radius: 1.5,
      strength: 1,
    });
    const collapsed = support.collapseAffected(blast.removedVoxels);

    expect(blast.removedVoxels.some(({ materialId }) => materialId === 5 || materialId === 6)).toBe(true);
    expect(collapsed.fragments.some(({ sourceStructureId }) => sourceStructureId === tree.id)).toBe(true);
    expect(support.getRemainingVoxelCount(tree.id)).toBeLessThan(tree.cells.length);
  }, 60_000);
});

function forestStructures(sortie: GeneratedSortie) {
  return sortie.structures.filter(({ id }) => id.startsWith('forest-'));
}

function missionWithoutForestIdentity(mission: MissionDefinition): unknown {
  const result: Partial<MissionDefinition> = { ...mission, biome: 'desert' };
  delete result.id;
  delete result.source;
  return result;
}

function expectOriginalCellsWereAir(
  baseline: GeneratedSortie,
  structures: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  for (const structure of structures) {
    for (const cell of structure.cells) {
      expect(
        baseline.world.getVoxel(cell.x, cell.y, cell.z),
        `${structure.id} overwrites ${coordinateKey(cell)}`,
      ).toBe(0);
    }
  }
}

function expectLandmarksClear(
  sortie: GeneratedSortie,
  structures: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  for (const structure of structures) {
    for (const cell of structure.cells) {
      const point = worldCenter(cell, sortie.world.voxelSize);
      for (const landmark of sortie.landmarks) {
        expect(
          Math.hypot(point.x - landmark.position.x, point.z - landmark.position.z),
          `${structure.id} intrudes into ${landmark.id}`,
        ).toBeGreaterThan(landmark.radius);
      }
    }
  }
}

function expectMissionRoutesClear(
  sortie: GeneratedSortie,
  structures: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  const find = (id: string) => sortie.landmarks.find(({ id: candidate }) => candidate === id)?.position;
  const spawn = find('pilot-spawn')!;
  const extraction = find('sortie-extraction')!;
  const service = find('service-shelter')!;
  const objective = sortie.landmarks.find(({ kind }) => kind === 'objective')!.position;
  const routes: {
    start: Readonly<{ x: number; z: number }>;
    end: Readonly<{ x: number; z: number }>;
    radius: number;
  }[] = [
    { start: spawn, end: extraction, radius: 4.5 },
    { start: spawn, end: service, radius: 4.5 },
    { start: objective, end: extraction, radius: 4.5 },
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'supply')
      .map(({ position }) => ({ start: service, end: position, radius: 4.5 })),
    ...(sortie.combat.threats ?? []).map(({ position }) => ({ start: spawn, end: position, radius: 3.5 })),
  ];
  const patrol = sortie.combat.threats?.find(
    ({ patrol: candidate }) => candidate?.kind === 'scout-loop',
  )?.patrol;
  if (patrol?.kind === 'scout-loop') {
    for (let index = 0; index < patrol.waypoints.length; index += 1) {
      routes.push({
        start: patrol.waypoints[index]!,
        end: patrol.waypoints[(index + 1) % patrol.waypoints.length]!,
        radius: 3,
      });
    }
  }
  for (const structure of structures) {
    for (const cell of structure.cells) {
      const point = worldCenter(cell, sortie.world.voxelSize);
      for (const route of routes) {
        expect(
          distanceToSegment(point, route.start, route.end),
          `${structure.id} intrudes into a mission route`,
        ).toBeGreaterThan(route.radius);
      }
    }
  }
}

function expectTreeDimensions(
  sortie: GeneratedSortie,
  trees: readonly { readonly cells: readonly VoxelCoordinate[] }[],
): void {
  for (const tree of trees) {
    const heights = tree.cells.map(({ y }) => y * sortie.world.voxelSize);
    const width = Math.max(...tree.cells.map(({ x }) => x)) - Math.min(...tree.cells.map(({ x }) => x)) + 1;
    expect(Math.max(...heights) - Math.min(...heights) + sortie.world.voxelSize).toBeGreaterThanOrEqual(4.5);
    expect(width * sortie.world.voxelSize).toBeLessThanOrEqual(4.5);
  }
}

function expectCompleteRootSeverance(
  sortie: GeneratedSortie,
  baseline: GeneratedSortie,
  trees: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  const tree = trees.find((candidate) => {
    const terrainHeights = new Set(
      candidate.cells
        .map(({ x, z }) => baseline.world.getColumnSurfaceHeight(x, z))
        .filter((height) => height !== undefined),
    );
    return terrainHeights.size > 1;
  });
  expect(tree, 'expected a conifer spanning varying baseline terrain').toBeDefined();
  if (!tree) return;
  const lowestY = Math.min(...tree.cells.map(({ y }) => y));
  const roots = tree.cells.filter(({ y }) => y === lowestY);
  const removed = roots.map((coordinate) => ({
    coordinate,
    materialId: sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z),
  }));
  const support = new StructureSupport(sortie.world, sortie.structures, { maxCellsPerStructure: 65_536 });
  sortie.world.applyEdits(roots.map((coordinate) => ({ coordinate, materialId: 0 })));
  const collapse = support.collapseAffected(removed);

  expect(collapse.fragments.some(({ sourceStructureId }) => sourceStructureId === tree.id)).toBe(true);
  expect(support.getRemainingVoxelCount(tree.id)).toBe(0);
}

function expectOnlyRootTerrainSupport(
  sortie: GeneratedSortie,
  structures: readonly { readonly id: string; readonly cells: readonly VoxelCoordinate[] }[],
): void {
  for (const structure of structures) {
    const lowestY = Math.min(...structure.cells.map(({ y }) => y));
    const owned = new Set(structure.cells.map(coordinateKey));
    for (const cell of structure.cells) {
      if (cell.y === lowestY) continue;
      const below = { x: cell.x, y: cell.y - 1, z: cell.z };
      if (owned.has(coordinateKey(below))) continue;
      expect(
        sortie.world.getVoxel(below.x, below.y, below.z),
        `${structure.id} has unintended external support below ${coordinateKey(cell)}`,
      ).toBe(0);
    }
  }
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
