import { describe, expect, it } from 'vitest';

import { surfaceHeight, traceSegment } from '../src/queries.js';
import { VoxelWorld } from '../src/world.js';
import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import type { VoxelReadView } from '../src/types.js';

const MATERIALS: readonly MaterialDefinition[] = [
  {
    formatVersion: '1.0.0',
    id: 1,
    key: 'stone',
    solid: true,
    blastResistance: 0.8,
    color: { r: 0.4, g: 0.5, b: 0.6, a: 1 },
  },
  {
    formatVersion: '1.0.0',
    id: 2,
    key: 'foliage',
    solid: false,
    blastResistance: 0.1,
    color: { r: 0.2, g: 0.8, b: 0.3, a: 0.7 },
  },
];

describe('surfaceHeight', () => {
  it('returns the top face of the highest solid voxel and reflects edits', () => {
    const world = new FakeReadView({ x: 4, y: 6, z: 4 });
    world.setVoxel(1, 1, 2, 1);
    world.setVoxel(1, 4, 2, 1);
    world.setVoxel(1, 5, 2, 2);

    expect(surfaceHeight(world, 1.8, 2.2)).toBe(5);

    world.setVoxel(1, 4, 2, 0);
    expect(surfaceHeight(world, 1.8, 2.2)).toBe(2);
  });

  it('returns undefined for empty columns, outside coordinates, and non-finite inputs', () => {
    const world = new FakeReadView({ x: 4, y: 6, z: 4 });
    world.setVoxel(0, 0, 0, 1);

    expect(surfaceHeight(world, 2, 2)).toBeUndefined();
    expect(surfaceHeight(world, -0.01, 0)).toBeUndefined();
    expect(surfaceHeight(world, 4, 0)).toBeUndefined();
    expect(surfaceHeight(world, Number.NaN, 0)).toBeUndefined();
  });

  it('reads committed edits from the authoritative voxel world immediately', () => {
    const world = new VoxelWorld({ dimensions: { x: 8, y: 8, z: 8 }, materials: MATERIALS });
    world.applyEdits([
      { coordinate: { x: 3, y: 1, z: 4 }, materialId: 1 },
      { coordinate: { x: 3, y: 5, z: 4 }, materialId: 1 },
    ]);

    expect(surfaceHeight(world, 3.5, 4.5)).toBe(6);
    world.applyEdits([{ coordinate: { x: 3, y: 5, z: 4 }, materialId: 0 }]);
    expect(surfaceHeight(world, 3.5, 4.5)).toBe(2);
  });

  it('maps dense grid columns to physical world heights and bounds', () => {
    const world = new VoxelWorld({
      dimensions: { x: 8, y: 8, z: 8 },
      voxelSize: 0.25,
      materials: MATERIALS,
    });
    world.applyEdits([{ coordinate: { x: 3, y: 2, z: 1 }, materialId: 1 }]);

    expect(surfaceHeight(world, 0.9, 0.4)).toBe(0.75);
    expect(surfaceHeight(world, 2, 0.4)).toBeUndefined();
  });

  it.each([16, 32] as const)(
    'lazily caches solid-aware columns for chunk size %i without changing authoritative stats',
    (chunkSize) => {
      const world = new VoxelWorld({
        dimensions: { x: chunkSize + 2, y: chunkSize + 3, z: chunkSize + 2 },
        chunkSize,
        materials: MATERIALS,
      });
      world.applyEdits([
        { coordinate: { x: 1, y: 1, z: 2 }, materialId: 1 },
        { coordinate: { x: 1, y: chunkSize + 1, z: 2 }, materialId: 2 },
      ]);
      const stats = world.getStats();
      const revision = world.getChunkRevision('0,0,0');

      expect(world.getSurfaceCacheBytes()).toBe(0);
      expect(surfaceHeight(world, Number.NaN, 2)).toBeUndefined();
      expect(world.getColumnSurfaceHeight(1.5, 2)).toBeUndefined();
      expect(world.getSurfaceCacheBytes()).toBe(0);

      expect(surfaceHeight(world, 1.8, 2.2)).toBe(2);
      expect(world.getSurfaceCacheBytes()).toBe(chunkSize ** 2 * Uint16Array.BYTES_PER_ELEMENT);
      expect(surfaceHeight(world, 2.2, 2.2)).toBeUndefined();
      expect(world.getSurfaceCacheBytes()).toBe(chunkSize ** 2 * Uint16Array.BYTES_PER_ELEMENT);
      expect(surfaceHeight(world, chunkSize + 0.2, 2.2)).toBeUndefined();
      expect(world.getSurfaceCacheBytes()).toBe(2 * chunkSize ** 2 * Uint16Array.BYTES_PER_ELEMENT);
      expect(world.getStats()).toEqual(stats);
      expect(world.getChunkRevision('0,0,0')).toBe(revision);
    },
  );

  it('invalidates cached solid, empty, removal, and replacement results after committed edits', () => {
    const world = new VoxelWorld({ dimensions: { x: 8, y: 10, z: 8 }, materials: MATERIALS });
    world.applyEdits([
      { coordinate: { x: 3, y: 1, z: 4 }, materialId: 1 },
      { coordinate: { x: 3, y: 5, z: 4 }, materialId: 1 },
      { coordinate: { x: 3, y: 8, z: 4 }, materialId: 2 },
    ]);

    expect(surfaceHeight(world, 3, 4)).toBe(6);
    expect(surfaceHeight(world, 6, 6)).toBeUndefined();

    world.applyEdits([
      { coordinate: { x: 3, y: 5, z: 4 }, materialId: 0 },
      { coordinate: { x: 6, y: 7, z: 6 }, materialId: 1 },
    ]);
    expect(surfaceHeight(world, 3, 4)).toBe(2);
    expect(surfaceHeight(world, 6, 6)).toBe(8);

    world.applyEdits([{ coordinate: { x: 3, y: 7, z: 4 }, materialId: 1 }]);
    expect(surfaceHeight(world, 3, 4)).toBe(8);
    world.applyEdits([{ coordinate: { x: 3, y: 7, z: 4 }, materialId: 2 }]);
    expect(surfaceHeight(world, 3, 4)).toBe(2);
  });
});

describe('traceSegment', () => {
  it('reports dense-grid hits in physical world coordinates and distances', () => {
    const world = new VoxelWorld({
      dimensions: { x: 8, y: 8, z: 8 },
      voxelSize: 0.25,
      materials: MATERIALS,
    });
    world.applyEdits([{ coordinate: { x: 3, y: 2, z: 1 }, materialId: 1 }]);

    expect(traceSegment(world, { x: -0.5, y: 0.625, z: 0.375 }, { x: 2.5, y: 0.625, z: 0.375 })).toEqual({
      voxel: { x: 3, y: 2, z: 1 },
      materialId: 1,
      point: { x: 0.75, y: 0.625, z: 0.375 },
      normal: { x: -1, y: 0, z: 0 },
      fraction: 1.25 / 3,
      distance: 1.25,
      startsInside: false,
    });
  });
  it('hits a one-voxel wall from both directions with the entering face normal', () => {
    const world = new FakeReadView({ x: 8, y: 4, z: 4 });
    world.setVoxel(3, 1, 1, 1);

    expect(traceSegment(world, { x: 0.5, y: 1.5, z: 1.5 }, { x: 7.5, y: 1.5, z: 1.5 })).toEqual({
      voxel: { x: 3, y: 1, z: 1 },
      materialId: 1,
      point: { x: 3, y: 1.5, z: 1.5 },
      normal: { x: -1, y: 0, z: 0 },
      fraction: 2.5 / 7,
      distance: 2.5,
      startsInside: false,
    });

    const reverse = traceSegment(world, { x: 7.5, y: 1.5, z: 1.5 }, { x: 0.5, y: 1.5, z: 1.5 });
    expect(reverse?.voxel).toEqual({ x: 3, y: 1, z: 1 });
    expect(reverse?.point).toEqual({ x: 4, y: 1.5, z: 1.5 });
    expect(reverse?.normal).toEqual({ x: 1, y: 0, z: 0 });
    expect(reverse?.distance).toBeCloseTo(3.5);
  });

  it('clips an outside segment to the finite world and finds the first solid cell', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(0, 2, 2, 1);

    const hit = traceSegment(world, { x: -5, y: 2.5, z: 2.5 }, { x: 2, y: 2.5, z: 2.5 });

    expect(hit?.voxel).toEqual({ x: 0, y: 2, z: 2 });
    expect(hit?.point).toEqual({ x: 0, y: 2.5, z: 2.5 });
    expect(hit?.normal).toEqual({ x: -1, y: 0, z: 0 });
    expect(hit?.fraction).toBeCloseTo(5 / 7);
    expect(hit?.distance).toBeCloseTo(5);
  });

  it('reports start-inside and zero-length point hits with a zero normal', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(1, 1, 1, 1);

    for (const end of [
      { x: 3, y: 1.25, z: 1.25 },
      { x: 1.25, y: 1.25, z: 1.25 },
    ]) {
      const hit = traceSegment(world, { x: 1.25, y: 1.25, z: 1.25 }, end);
      expect(hit).toMatchObject({
        voxel: { x: 1, y: 1, z: 1 },
        materialId: 1,
        point: { x: 1.25, y: 1.25, z: 1.25 },
        normal: { x: 0, y: 0, z: 0 },
        fraction: 0,
        distance: 0,
        startsInside: true,
      });
    }
  });

  it('does not report a non-solid material as an obstruction', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(1, 1, 1, 2);

    expect(traceSegment(world, { x: 0.5, y: 1.5, z: 1.5 }, { x: 3.5, y: 1.5, z: 1.5 })).toBeUndefined();
  });

  it('advances all tied axes at an exact corner and ignores merely touched side cells', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(1, 0, 0, 1);
    world.setVoxel(0, 1, 0, 1);
    world.setVoxel(0, 0, 1, 1);
    world.setVoxel(1, 1, 1, 1);

    const hit = traceSegment(world, { x: 0.5, y: 0.5, z: 0.5 }, { x: 2.5, y: 2.5, z: 2.5 });

    expect(hit?.voxel).toEqual({ x: 1, y: 1, z: 1 });
    expect(hit?.point).toEqual({ x: 1, y: 1, z: 1 });
    // At tied crossings the reported entry normal uses deterministic X/Y/Z priority.
    expect(hit?.normal).toEqual({ x: -1, y: 0, z: 0 });
  });

  it('handles a diagonal negative-direction hit at an exact edge', () => {
    const world = new FakeReadView({ x: 5, y: 5, z: 3 });
    world.setVoxel(1, 1, 1, 1);

    const hit = traceSegment(world, { x: 4, y: 4, z: 1.5 }, { x: 0, y: 0, z: 1.5 });

    expect(hit?.voxel).toEqual({ x: 1, y: 1, z: 1 });
    expect(hit?.point).toEqual({ x: 2, y: 2, z: 1.5 });
    expect(hit?.normal).toEqual({ x: 1, y: 0, z: 0 });
  });

  it('returns undefined for misses, invalid points, and outside zero-length segments', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(1, 1, 1, 1);

    expect(traceSegment(world, { x: 0, y: 3, z: 0 }, { x: 3, y: 3, z: 3 })).toBeUndefined();
    expect(traceSegment(world, { x: -1, y: 1, z: 1 }, { x: -1, y: 1, z: 1 })).toBeUndefined();
    expect(traceSegment(world, { x: 4, y: 1, z: 1 }, { x: 4, y: 1, z: 1 })).toBeUndefined();
    expect(traceSegment(world, { x: Number.NaN, y: 0, z: 0 }, { x: 1, y: 1, z: 1 })).toBeUndefined();
  });

  it('treats the lower bound as inside and the upper bound as outside', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(0, 0, 0, 1);

    expect(traceSegment(world, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 })?.startsInside).toBe(true);
    expect(traceSegment(world, { x: 4, y: 0, z: 0 }, { x: 4, y: 0, z: 0 })).toBeUndefined();
  });

  it('rejects segments that only touch the excluded upper world face', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(3, 1, 1, 1);

    expect(traceSegment(world, { x: 5, y: 1.5, z: 1.5 }, { x: 4, y: 1.5, z: 1.5 })).toBeUndefined();
    expect(traceSegment(world, { x: 4, y: 1.5, z: 1.5 }, { x: 5, y: 1.5, z: 1.5 })).toBeUndefined();
  });

  it('accepts inward upper-face entry and point contact at the included lower face', () => {
    const world = new FakeReadView({ x: 4, y: 4, z: 4 });
    world.setVoxel(3, 1, 1, 1);
    world.setVoxel(0, 2, 2, 1);

    const inward = traceSegment(world, { x: 4, y: 1.5, z: 1.5 }, { x: 3, y: 1.5, z: 1.5 });
    expect(inward).toMatchObject({
      voxel: { x: 3, y: 1, z: 1 },
      point: { x: 4, y: 1.5, z: 1.5 },
      normal: { x: 1, y: 0, z: 0 },
      fraction: 0,
      startsInside: false,
    });

    const lowerContact = traceSegment(world, { x: -1, y: 2.5, z: 2.5 }, { x: 0, y: 2.5, z: 2.5 });
    expect(lowerContact).toMatchObject({
      voxel: { x: 0, y: 2, z: 2 },
      point: { x: 0, y: 2.5, z: 2.5 },
      normal: { x: -1, y: 0, z: 0 },
      fraction: 1,
      startsInside: false,
    });
  });

  it('uses the latest authoritative world edit for subsequent traces', () => {
    const world = new VoxelWorld({ dimensions: { x: 8, y: 8, z: 8 }, materials: MATERIALS });
    const start = { x: 0.5, y: 2.5, z: 2.5 };
    const end = { x: 7.5, y: 2.5, z: 2.5 };
    world.applyEdits([{ coordinate: { x: 4, y: 2, z: 2 }, materialId: 1 }]);

    expect(traceSegment(world, start, end)?.voxel).toEqual({ x: 4, y: 2, z: 2 });
    world.applyEdits([{ coordinate: { x: 4, y: 2, z: 2 }, materialId: 0 }]);
    expect(traceSegment(world, start, end)).toBeUndefined();
  });
});

class FakeReadView implements VoxelReadView {
  readonly chunkSize = 16;
  private readonly voxels = new Map<string, number>();

  constructor(readonly dimensions: Readonly<VoxelCoordinate>) {}

  getVoxel(x: number, y: number, z: number): number {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) return 0;
    return this.voxels.get(`${x},${y},${z}`) ?? 0;
  }

  getMaterial(id: number): Readonly<MaterialDefinition> | undefined {
    return MATERIALS.find((material) => material.id === id);
  }

  isSolidMaterial(id: number): boolean {
    return this.getMaterial(id)?.solid ?? false;
  }

  setVoxel(x: number, y: number, z: number, materialId: number): void {
    if (materialId === 0) this.voxels.delete(`${x},${y},${z}`);
    else this.voxels.set(`${x},${y},${z}`, materialId);
  }
}
