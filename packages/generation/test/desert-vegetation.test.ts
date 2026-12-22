import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import { applyBlast, StructureSupport, VoxelWorld } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { DESERT_DETAIL_MATERIALS, decorateDesert } from '../src/desert-vegetation.js';
import { generateSortie, type GeneratedSortie } from '../src/index.js';

const DETAIL_PREFIX = 'desert-';

describe('desert environmental detail', () => {
  it('defines an immutable, muted and destructible version-specific palette', () => {
    expect(DESERT_DETAIL_MATERIALS.map(({ id, key }) => ({ id, key }))).toEqual([
      { id: 5, key: 'arid-shrub-foliage' },
      { id: 6, key: 'desert-scrub-wood' },
      { id: 7, key: 'sun-dried-grass' },
    ]);
    expect(Object.isFrozen(DESERT_DETAIL_MATERIALS)).toBe(true);
    for (const material of DESERT_DETAIL_MATERIALS) {
      expect(Object.isFrozen(material)).toBe(true);
      expect(Object.isFrozen(material.color)).toBe(true);
      expect(material.solid).toBe(true);
      expect(material.blastResistance).toBeLessThanOrEqual(0.2);
    }
  });

  it('requires the versioned palette and leaves published generators unchanged', () => {
    const historical = generateSortie(67, '1.12.0');
    const structures = structuredClone(historical.structures);
    const stats = historical.world.getStats();
    expect(() => decorateDesert(historical)).toThrow(/arid-shrub-foliage/);
    expect(historical.materials).toHaveLength(4);
    expect(historical.world.getMaterial(5)).toBeUndefined();
    expect(historical.structures).toEqual(structures);
    expect(historical.world.getStats()).toEqual(stats);
  });

  it.each([
    ['1.12.0', 0.5],
    ['1.13.0', 0.25],
  ] as const)(
    'places deterministic, supported and bounded detail at %s',
    (version, voxelSize) => {
      const first = decorateDesert(createFlatPaletteSortie(67, version));
      const second = decorateDesert(createFlatPaletteSortie(67, version));
      const details = detailStructures(first);

      expect(details).toEqual(detailStructures(second));
      expect(details.length).toBeGreaterThanOrEqual(36);
      expect(details.length).toBeLessThanOrEqual(67);
      const shrubs = details.filter(({ id }) => id.startsWith('desert-shrub-'));
      expect(shrubs.length).toBeGreaterThanOrEqual(24);
      expect(shrubs.length).toBeLessThanOrEqual(48);
      expect(details.filter(({ id }) => id.startsWith('desert-grass-')).length).toBeGreaterThanOrEqual(8);
      expect(details.filter(({ id }) => id.startsWith('desert-rock-')).length).toBeGreaterThanOrEqual(4);
      expect(new Set(details.map(({ id }) => id)).size).toBe(details.length);
      expect(details.reduce((total, { cells }) => total + cells.length, 0)).toBeLessThan(
        voxelSize === 0.5 ? 2_500 : 15_000,
      );
      expect(
        Math.max(...details.flatMap(({ cells }) => cells.map(({ y }) => (y + 1) * voxelSize))),
      ).toBeLessThanOrEqual(2.5);
      expect(() => new StructureSupport(first.world, details, { maxCellsPerStructure: 4_096 })).not.toThrow();
      expect(details.every(({ cells }) => isFaceConnected(cells))).toBe(true);
      expectClearLandmarks(first, details);
      expectClearOperationalRoutes(first, details);
    },
    120_000,
  );

  it('uses the same physical placement intent at Fine and Extra fine density', () => {
    const fine = detailStructures(decorateDesert(createFlatPaletteSortie(23, '1.12.0')));
    const extra = detailStructures(decorateDesert(createFlatPaletteSortie(23, '1.13.0')));
    expect(extra.map(({ id }) => id)).toEqual(fine.map(({ id }) => id));
    for (let index = 0; index < fine.length; index += 1) {
      const fineCenter = physicalCenter(fine[index]!, 0.5);
      const extraCenter = physicalCenter(extra[index]!, 0.25);
      expect(Math.abs(fineCenter.x - extraCenter.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(fineCenter.z - extraCenter.z)).toBeLessThanOrEqual(0.5);
    }
  }, 30_000);

  it('removes fragile foliage through an ordinary blast and collapses unsupported remnants', () => {
    const sortie = decorateDesert(createFlatPaletteSortie(10, '1.12.0'));
    const details = detailStructures(sortie);
    const shrub = details.find(({ id }) => id.startsWith('desert-shrub-'))!;
    const support = new StructureSupport(sortie.world, details, { maxCellsPerStructure: 4_096 });
    const root = lowestCell(shrub.cells);
    const result = applyBlast(sortie.world, {
      center: worldCenter(root, sortie.world.voxelSize),
      radius: 1.5,
      strength: 1,
    });
    support.collapseAffected(result.removedVoxels);
    expect(result.removedVoxels.some(({ materialId }) => materialId >= 5 && materialId <= 7)).toBe(true);
    expect(support.getRemainingVoxelCount(shrub.id)).toBeLessThan(shrub.cells.length);
  });
});

function createFlatPaletteSortie(seed: number, version: '1.12.0' | '1.13.0'): GeneratedSortie {
  const generated = generateSortie(seed, version);
  const materials = [...generated.materials, ...DESERT_DETAIL_MATERIALS];
  const voxelSize = generated.world.voxelSize;
  const world = new VoxelWorld({
    dimensions: {
      x: 128 / voxelSize,
      y: 8 / voxelSize,
      z: 128 / voxelSize,
    },
    chunkSize: 32,
    voxelSize,
    materials,
  });
  const sand = materialId(materials, 'dune-sand');
  for (let z = 0; z < world.dimensions.z; z += 1) {
    world.applyEdits(
      Array.from({ length: world.dimensions.x }, (_, x) => ({
        coordinate: { x, y: 0, z },
        materialId: sand,
      })),
    );
  }
  return { ...generated, world, structures: [], materials };
}

function detailStructures(sortie: GeneratedSortie) {
  return sortie.structures.filter(({ id }) => id.startsWith(DETAIL_PREFIX));
}

function expectClearLandmarks(
  sortie: GeneratedSortie,
  details: readonly { cells: readonly VoxelCoordinate[] }[],
) {
  for (const structure of details) {
    for (const cell of structure.cells) {
      const point = worldCenter(cell, sortie.world.voxelSize);
      for (const landmark of sortie.landmarks) {
        expect(Math.hypot(point.x - landmark.position.x, point.z - landmark.position.z)).toBeGreaterThan(
          landmark.radius + 0.75,
        );
      }
    }
  }
}

function expectClearOperationalRoutes(
  sortie: GeneratedSortie,
  details: readonly { cells: readonly VoxelCoordinate[] }[],
) {
  const byId = (id: string) => sortie.landmarks.find((landmark) => landmark.id === id)!.position;
  const service = byId('service-shelter');
  const routes: Array<{
    start: Readonly<{ x: number; z: number }>;
    end: Readonly<{ x: number; z: number }>;
    radius: number;
  }> = [
    { start: byId('pilot-spawn'), end: byId('sortie-extraction'), radius: 3.5 },
    { start: byId('pilot-spawn'), end: service, radius: 3 },
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'supply')
      .map(({ position }) => ({ start: service, end: position, radius: 2.5 })),
  ];
  const patrol = sortie.combat.threats?.find(({ patrol }) => patrol)?.patrol;
  if (!patrol) throw new Error('Expected patrol fixture.');
  for (let index = 0; index < patrol.waypoints.length; index += 1) {
    routes.push({
      start: patrol.waypoints[index]!,
      end: patrol.waypoints[(index + 1) % patrol.waypoints.length]!,
      radius: 3,
    });
  }
  for (const structure of details) {
    const center = physicalCenter(structure, sortie.world.voxelSize);
    for (const route of routes) {
      expect(distanceToSegment(center, route.start, route.end)).toBeGreaterThan(route.radius + 0.5);
    }
  }
}

function isFaceConnected(cells: readonly VoxelCoordinate[]): boolean {
  const remaining = new Set(cells.map(coordinateKey));
  const first = cells[0];
  if (!first) return false;
  const queue = [first];
  remaining.delete(coordinateKey(first));
  for (let index = 0; index < queue.length; index += 1) {
    const cell = queue[index]!;
    for (const neighbor of [
      { x: cell.x - 1, y: cell.y, z: cell.z },
      { x: cell.x + 1, y: cell.y, z: cell.z },
      { x: cell.x, y: cell.y - 1, z: cell.z },
      { x: cell.x, y: cell.y + 1, z: cell.z },
      { x: cell.x, y: cell.y, z: cell.z - 1 },
      { x: cell.x, y: cell.y, z: cell.z + 1 },
    ]) {
      if (!remaining.delete(coordinateKey(neighbor))) continue;
      queue.push(neighbor);
    }
  }
  return remaining.size === 0;
}

function physicalCenter(structure: { readonly cells: readonly VoxelCoordinate[] }, voxelSize: number) {
  const x = structure.cells.map(({ x }) => (x + 0.5) * voxelSize);
  const z = structure.cells.map(({ z }) => (z + 0.5) * voxelSize);
  return { x: (Math.min(...x) + Math.max(...x)) / 2, z: (Math.min(...z) + Math.max(...z)) / 2 };
}

function distanceToSegment(
  point: { x: number; z: number },
  start: { x: number; z: number },
  end: { x: number; z: number },
) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared));
  return Math.hypot(point.x - (start.x + dx * t), point.z - (start.z + dz * t));
}

function lowestCell(cells: readonly VoxelCoordinate[]): VoxelCoordinate {
  return [...cells].sort((a, b) => a.y - b.y || a.z - b.z || a.x - b.x)[0]!;
}

function worldCenter(coordinate: VoxelCoordinate, voxelSize: number) {
  return {
    x: (coordinate.x + 0.5) * voxelSize,
    y: (coordinate.y + 0.5) * voxelSize,
    z: (coordinate.z + 0.5) * voxelSize,
  };
}

function coordinateKey({ x, y, z }: VoxelCoordinate): string {
  return `${x},${y},${z}`;
}

function materialId(materials: readonly MaterialDefinition[], key: string): number {
  const material = materials.find((candidate) => candidate.key === key);
  if (!material) throw new Error(`Missing test material ${key}.`);
  return material.id;
}
