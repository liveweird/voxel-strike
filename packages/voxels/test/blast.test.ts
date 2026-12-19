import type { MaterialDefinition } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { applyBlast } from '../src/blast.js';
import { surfaceHeight } from '../src/queries.js';
import { VoxelWorld } from '../src/world.js';

const materials: readonly MaterialDefinition[] = [
  {
    formatVersion: '1.0.0',
    id: 1,
    key: 'sand',
    solid: true,
    blastResistance: 0,
    color: { r: 0.8, g: 0.7, b: 0.4, a: 1 },
  },
  {
    formatVersion: '1.0.0',
    id: 2,
    key: 'stone',
    solid: true,
    blastResistance: 0.5,
    color: { r: 0.4, g: 0.4, b: 0.4, a: 1 },
  },
  {
    formatVersion: '1.0.0',
    id: 3,
    key: 'armor',
    solid: true,
    blastResistance: 1,
    color: { r: 0.2, g: 0.2, b: 0.2, a: 1 },
  },
];

const createWorld = (dimensions = { x: 32, y: 16, z: 16 }) =>
  new VoxelWorld({ dimensions, chunkSize: 16, materials });

describe('applyBlast', () => {
  it('uses physical radii and debris positions for dense voxel grids', () => {
    const world = new VoxelWorld({
      dimensions: { x: 8, y: 2, z: 2 },
      chunkSize: 16,
      voxelSize: 0.5,
      materials,
    });
    world.applyEdits(Array.from({ length: 5 }, (_, x) => ({ coordinate: { x, y: 0, z: 0 }, materialId: 1 })));

    const result = applyBlast(world, { center: { x: 0.25, y: 0.25, z: 0.25 }, radius: 1, strength: 1 }, 3);

    expect(result.removedVoxels.map(({ coordinate }) => coordinate)).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
    ]);
    expect(result.debrisPositions).toEqual([
      { x: 0.25, y: 0.25, z: 0.25 },
      { x: 0.75, y: 0.25, z: 0.25 },
      { x: 1.25, y: 0.25, z: 0.25 },
    ]);
  });
  it('uses voxel centers, inclusive radius, linear falloff and material thresholds', () => {
    const world = createWorld({ x: 6, y: 2, z: 2 });
    world.applyEdits([
      { coordinate: { x: 0, y: 0, z: 0 }, materialId: 3 },
      { coordinate: { x: 1, y: 0, z: 0 }, materialId: 2 },
      { coordinate: { x: 2, y: 0, z: 0 }, materialId: 2 },
      { coordinate: { x: 3, y: 0, z: 0 }, materialId: 1 },
      { coordinate: { x: 4, y: 0, z: 0 }, materialId: 1 },
    ]);

    const result = applyBlast(world, {
      center: { x: 0.5, y: 0.5, z: 0.5 },
      radius: 3,
      strength: 1,
    });

    expect(result.removedVoxels).toEqual([
      { coordinate: { x: 0, y: 0, z: 0 }, materialId: 3 },
      { coordinate: { x: 1, y: 0, z: 0 }, materialId: 2 },
      { coordinate: { x: 3, y: 0, z: 0 }, materialId: 1 },
    ]);
    expect(result.removedCount).toBe(3);
    expect(result.changedVoxelCount).toBe(3);
    expect(world.getVoxel(2, 0, 0)).toBe(2);
    expect(world.getVoxel(4, 0, 0)).toBe(1);
  });

  it('removes zero-resistance material exactly on the sphere boundary', () => {
    const world = createWorld({ x: 3, y: 1, z: 1 });
    world.applyEdits([
      { coordinate: { x: 0, y: 0, z: 0 }, materialId: 1 },
      { coordinate: { x: 1, y: 0, z: 0 }, materialId: 1 },
      { coordinate: { x: 2, y: 0, z: 0 }, materialId: 1 },
    ]);

    const result = applyBlast(world, {
      center: { x: 1.5, y: 0.5, z: 0.5 },
      radius: 1,
      strength: 0.01,
    });

    expect(result.removedVoxels.map(({ coordinate }) => coordinate)).toEqual([
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
    ]);
  });

  it('returns a revision-preserving no-op for invalid blasts and repeated edits', () => {
    const world = createWorld();
    world.applyEdits([{ coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 }]);

    for (const blast of [
      { center: { x: Number.NaN, y: 1, z: 1 }, radius: 2, strength: 1 },
      { center: { x: 1, y: 1, z: 1 }, radius: 0, strength: 1 },
      { center: { x: 1, y: 1, z: 1 }, radius: 2, strength: 0 },
      { center: { x: 1, y: 1, z: 1 }, radius: 2, strength: 1.01 },
    ]) {
      expect(applyBlast(world, blast)).toMatchObject({
        revision: 1,
        changedVoxelCount: 0,
        removedCount: 0,
        removedVoxels: [],
      });
    }

    const first = applyBlast(world, {
      center: { x: 1.5, y: 1.5, z: 1.5 },
      radius: 1,
      strength: 1,
    });
    const repeated = applyBlast(world, {
      center: { x: 1.5, y: 1.5, z: 1.5 },
      radius: 1,
      strength: 1,
    });
    expect(first.removedCount).toBe(1);
    expect(repeated).toMatchObject({ revision: 2, changedVoxelCount: 0, removedCount: 0 });
  });

  it('scans only allocated chunks for a huge finite radius and dirties chunk neighbors', () => {
    const world = createWorld({ x: 4096, y: 512, z: 4096 });
    world.applyEdits([
      { coordinate: { x: 15, y: 1, z: 1 }, materialId: 1 },
      { coordinate: { x: 4095, y: 511, z: 4095 }, materialId: 1 },
    ]);

    const result = applyBlast(world, {
      center: { x: 0, y: 0, z: 0 },
      radius: Number.MAX_VALUE,
      strength: 1,
    });

    expect(result.removedCount).toBe(2);
    expect(result.dirtyChunks).toContain('1,0,0');
    expect(world.getStats().occupiedVoxels).toBe(0);
  });

  it('orders removals by Z/Y/X and bounds deterministic debris samples', () => {
    const world = createWorld();
    world.applyEdits([
      { coordinate: { x: 2, y: 0, z: 0 }, materialId: 1 },
      { coordinate: { x: 0, y: 1, z: 0 }, materialId: 1 },
      { coordinate: { x: 1, y: 0, z: 1 }, materialId: 1 },
    ]);

    const result = applyBlast(world, { center: { x: 1.5, y: 1, z: 1 }, radius: 10, strength: 1 }, 2);

    expect(result.removedVoxels.map(({ coordinate }) => coordinate)).toEqual([
      { x: 2, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 1, y: 0, z: 1 },
    ]);
    expect(result.debrisPositions).toEqual([
      { x: 2.5, y: 0.5, z: 0.5 },
      { x: 0.5, y: 1.5, z: 0.5 },
    ]);
    expect(() => applyBlast(world, { center: { x: 0, y: 0, z: 0 }, radius: 1, strength: 1 }, -1)).toThrow(
      /debris/,
    );
  });

  it('invalidates a cached surface when a blast commits removals', () => {
    const world = createWorld({ x: 8, y: 8, z: 8 });
    world.applyEdits([{ coordinate: { x: 3, y: 4, z: 3 }, materialId: 1 }]);
    expect(surfaceHeight(world, 3.5, 3.5)).toBe(5);

    applyBlast(world, { center: { x: 3.5, y: 4.5, z: 3.5 }, radius: 1, strength: 1 });

    expect(surfaceHeight(world, 3.5, 3.5)).toBeUndefined();
  });
});
