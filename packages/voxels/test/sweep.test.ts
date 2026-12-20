import { describe, expect, it } from 'vitest';

import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';

import { sweepVoxelBox, VoxelWorld } from '../src/index.js';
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
];

describe('sweepVoxelBox', () => {
  it.each([1, 0.5, 0.25] as const)(
    'finds the earliest occupied cell in physical coordinates at voxel size %s',
    (voxelSize) => {
      const world = makeWorld(voxelSize);
      world.applyEdits([
        { coordinate: { x: 12, y: 4, z: 4 }, materialId: 1 },
        { coordinate: { x: 8, y: 4, z: 4 }, materialId: 1 },
      ]);
      const y = 4.5 * voxelSize;
      const z = 4.5 * voxelSize;

      const hit = sweepVoxelBox(
        world,
        { x: 2 * voxelSize, y, z },
        { x: 14 * voxelSize, y, z },
        { x: voxelSize, y: voxelSize * 0.4, z: voxelSize * 0.4 },
      );

      expect(hit).toEqual({
        voxel: { x: 8, y: 4, z: 4 },
        materialId: 1,
        fraction: 5 / 12,
        normal: { x: -1, y: 0, z: 0 },
        startsInside: false,
      });
    },
  );

  it('uses actual 3D occupancy so a box passes through a removed opening below an overhang', () => {
    const world = makeWorld(0.25);
    world.applyEdits([
      { coordinate: { x: 8, y: 4, z: 4 }, materialId: 1 },
      { coordinate: { x: 8, y: 8, z: 4 }, materialId: 1 },
    ]);
    world.applyEdits([{ coordinate: { x: 8, y: 4, z: 4 }, materialId: 0 }]);

    expect(
      sweepVoxelBox(
        world,
        { x: 1, y: 1.125, z: 1.125 },
        { x: 3, y: 1.125, z: 1.125 },
        { x: 0.1, y: 0.1, z: 0.1 },
      ),
    ).toBeUndefined();
  });

  it('does not stick when starting against a face and moving away or tangent to it', () => {
    const world = makeWorld(1);
    world.applyEdits([{ coordinate: { x: 4, y: 4, z: 4 }, materialId: 1 }]);
    const start = { x: 3.5, y: 4.5, z: 4.5 };
    const halfExtents = { x: 0.5, y: 0.4, z: 0.4 };

    expect(sweepVoxelBox(world, start, { x: 2.5, y: 4.5, z: 4.5 }, halfExtents)).toBeUndefined();
    expect(sweepVoxelBox(world, start, { x: 3.5, y: 6.5, z: 4.5 }, halfExtents)).toBeUndefined();
  });

  it('reports fraction zero when starting against a face and moving into it', () => {
    const world = makeWorld(1);
    world.applyEdits([{ coordinate: { x: 4, y: 4, z: 4 }, materialId: 1 }]);

    expect(
      sweepVoxelBox(
        world,
        { x: 3.5, y: 4.5, z: 4.5 },
        { x: 4.5, y: 4.5, z: 4.5 },
        { x: 0.5, y: 0.4, z: 0.4 },
      ),
    ).toEqual({
      voxel: { x: 4, y: 4, z: 4 },
      materialId: 1,
      fraction: 0,
      normal: { x: -1, y: 0, z: 0 },
      startsInside: false,
    });
  });

  it('can absorb sub-nanometer contact residue without masking genuine overlap', () => {
    const world = makeWorld(0.5);
    world.applyEdits([{ coordinate: { x: 16, y: 8, z: 8 }, materialId: 1 }]);
    const halfExtents = { x: 2.6, y: 0.4, z: 0.4 };
    const residue = { x: 5.400000000000001, y: 4.25, z: 4.25 };
    const inward = { x: 5.5, y: 4.25, z: 4.25 };

    expect(sweepVoxelBox(world, residue, inward, halfExtents)).toBeUndefined();
    expect(sweepVoxelBox(world, residue, inward, halfExtents, 'stable')).toMatchObject({
      fraction: 0,
      normal: { x: -1, y: 0, z: 0 },
      startsInside: false,
    });
    const expandedMaximum = 8.5 + halfExtents.x;
    const faceBandEdge = 5.4 + Math.max(1, expandedMaximum) * Number.EPSILON * 32;
    expect(
      sweepVoxelBox(world, { ...residue, x: faceBandEdge }, inward, halfExtents, 'stable'),
    ).toMatchObject({ fraction: 0, startsInside: false });
    expect(
      sweepVoxelBox(world, residue, { x: 5.3, y: 4.25, z: 4.25 }, halfExtents, 'stable'),
    ).toBeUndefined();
    expect(
      sweepVoxelBox(
        world,
        { x: 5.400000000000001, y: 4.25, z: 3 },
        { x: 5.400000000000001, y: 4.25, z: 5 },
        halfExtents,
        'stable',
      ),
    ).toBeUndefined();
    expect(sweepVoxelBox(world, { x: 5.401, y: 4.25, z: 4.25 }, inward, halfExtents, 'stable')).toMatchObject(
      { fraction: 0, startsInside: true },
    );
  });

  it('ignores a voxel touched only at a diagonal corner', () => {
    const world = makeWorld(1);
    world.applyEdits([{ coordinate: { x: 4, y: 4, z: 4 }, materialId: 1 }]);

    expect(
      sweepVoxelBox(
        world,
        { x: 2.5, y: 2.5, z: 4.5 },
        { x: 3.5, y: 3.5, z: 4.5 },
        { x: 0.5, y: 0.5, z: 0.4 },
      ),
    ).toBeUndefined();
    expect(
      sweepVoxelBox(
        world,
        { x: 2.5, y: 2.5, z: 4.5 },
        { x: 3.500000000000001, y: 3.5, z: 4.5 },
        { x: 0.5, y: 0.5, z: 0.4 },
        'stable',
      ),
    ).toBeUndefined();
    expect(
      sweepVoxelBox(
        world,
        { x: 2.5, y: 4.5, z: 4.5 },
        { x: 4.5, y: 2.5, z: 4.5 },
        { x: 0.5, y: 0.5, z: 0.4 },
      ),
    ).toBeUndefined();
  });

  it('uses X-axis normal priority when entering two faces at the same instant', () => {
    const world = makeWorld(1);
    world.applyEdits([{ coordinate: { x: 4, y: 4, z: 4 }, materialId: 1 }]);

    const hit = sweepVoxelBox(
      world,
      { x: 2.5, y: 2.5, z: 4.5 },
      { x: 5, y: 5, z: 4.5 },
      { x: 0.5, y: 0.5, z: 0.4 },
    );

    expect(hit?.fraction).toBeCloseTo(0.4);
    expect(hit?.normal).toEqual({ x: -1, y: 0, z: 0 });
  });

  it('uses X/Y/Z voxel order for simultaneous contacts', () => {
    const world = makeWorld(1);
    world.applyEdits([
      { coordinate: { x: 4, y: 4, z: 4 }, materialId: 1 },
      { coordinate: { x: 4, y: 3, z: 4 }, materialId: 1 },
    ]);

    const hit = sweepVoxelBox(
      world,
      { x: 2, y: 4, z: 4.5 },
      { x: 6, y: 4, z: 4.5 },
      { x: 0.5, y: 0.6, z: 0.4 },
    );

    expect(hit?.voxel).toEqual({ x: 4, y: 3, z: 4 });
  });

  it('reports deterministic start overlap information', () => {
    const world = makeWorld(1);
    world.applyEdits([{ coordinate: { x: 4, y: 4, z: 4 }, materialId: 1 }]);

    expect(
      sweepVoxelBox(world, { x: 3.75, y: 4.5, z: 4.5 }, { x: 3, y: 4.5, z: 4.5 }, { x: 0.5, y: 0.4, z: 0.4 }),
    ).toEqual({
      voxel: { x: 4, y: 4, z: 4 },
      materialId: 1,
      fraction: 0,
      normal: { x: -1, y: 0, z: 0 },
      startsInside: true,
    });
  });

  it('reflects authoritative removal immediately', () => {
    const world = makeWorld(0.5);
    const edit = { coordinate: { x: 8, y: 4, z: 4 }, materialId: 1 } as const;
    world.applyEdits([edit]);
    const sweep = () =>
      sweepVoxelBox(
        world,
        { x: 2, y: 2.25, z: 2.25 },
        { x: 6, y: 2.25, z: 2.25 },
        { x: 0.25, y: 0.2, z: 0.2 },
      );

    expect(sweep()?.voxel).toEqual(edit.coordinate);
    world.applyEdits([{ coordinate: edit.coordinate, materialId: 0 }]);
    expect(sweep()).toBeUndefined();
  });

  it('rejects invalid and unbounded scans before reading occupancy', () => {
    const world = makeWorld(0.25);

    expect(() =>
      sweepVoxelBox(world, { x: Number.NaN, y: 1, z: 1 }, { x: 2, y: 1, z: 1 }, { x: 0.5, y: 0.5, z: 0.5 }),
    ).toThrow(RangeError);
    expect(() =>
      sweepVoxelBox(world, { x: 1, y: 1, z: 1 }, { x: 2, y: 1, z: 1 }, { x: -0.5, y: 0.5, z: 0.5 }),
    ).toThrow(RangeError);
    expect(() =>
      sweepVoxelBox(
        world,
        { x: 1, y: 1, z: 1 },
        { x: 2, y: 1, z: 1 },
        { x: 0.5, y: 0.5, z: 0.5 },
        'unsupported' as never,
      ),
    ).toThrow(RangeError);
    const broadWorld = new CountingReadView({ x: 1_024, y: 512, z: 1_024 });
    expect(() =>
      sweepVoxelBox(
        broadWorld,
        { x: 0, y: 0, z: 0 },
        { x: 1_024, y: 512, z: 1_024 },
        { x: 100, y: 100, z: 100 },
      ),
    ).toThrow(RangeError);
    expect(broadWorld.voxelReads).toBe(0);
  });

  it.each([Number.NaN, 0, -1, 1.5, 17])('rejects an invalid cached column height of %s', (height) => {
    const world: VoxelReadView = {
      dimensions: { x: 16, y: 16, z: 16 },
      chunkSize: 16,
      getVoxel: () => 1,
      getMaterial: () => MATERIALS[0],
      isSolidMaterial: () => true,
      getColumnSurfaceHeight: () => height,
    };
    expect(() =>
      sweepVoxelBox(world, { x: 3, y: 4, z: 4 }, { x: 5, y: 4, z: 4 }, { x: 0.1, y: 0.1, z: 0.1 }),
    ).toThrow(RangeError);
  });
});

function makeWorld(voxelSize: 1 | 0.5 | 0.25): VoxelWorld {
  return new VoxelWorld({
    dimensions: { x: 32, y: 16, z: 16 },
    voxelSize,
    materials: MATERIALS,
  });
}

class CountingReadView implements VoxelReadView {
  readonly chunkSize = 16;
  voxelReads = 0;

  constructor(readonly dimensions: Readonly<VoxelCoordinate>) {}

  getVoxel(): number {
    this.voxelReads += 1;
    return 0;
  }

  getMaterial(): undefined {
    return undefined;
  }

  isSolidMaterial(): boolean {
    return false;
  }
}
