import type { MaterialDefinition } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { VoxelWorld } from '../src/world.js';

const stone: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 1,
  key: 'stone',
  solid: true,
  blastResistance: 0.8,
  color: { r: 0.4, g: 0.35, b: 0.3, a: 1 },
};

const smoke: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 2,
  key: 'smoke',
  solid: false,
  blastResistance: 0,
  color: { r: 0.3, g: 0.3, b: 0.3, a: 0.5 },
};

const createWorld = (dimensions = { x: 33, y: 17, z: 18 }, chunkSize: 16 | 32 = 16) =>
  new VoxelWorld({ dimensions, chunkSize, materials: [stone, smoke] });

describe('VoxelWorld construction', () => {
  it('validates finite mission-sized dimensions and supported chunk sizes', () => {
    expect(() => createWorld({ x: 0, y: 1, z: 1 })).toThrow(/dimensions\.x/);
    expect(() => createWorld({ x: 4097, y: 1, z: 1 })).toThrow(/dimensions\.x/);
    expect(() => createWorld({ x: 1, y: 513, z: 1 })).toThrow(/dimensions\.y/);
    expect(() => createWorld({ x: 1, y: 1, z: 4097 })).toThrow(/dimensions\.z/);
    expect(
      () => new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, chunkSize: 24 as 16, materials: [] }),
    ).toThrow(/chunk size/);
  });

  it('copies and deeply freezes a validated material registry', () => {
    const source = { ...stone, color: { ...stone.color } };
    const world = new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, materials: [source] });
    source.key = 'changed';
    source.color.r = 1;

    const material = world.getMaterial(1);
    expect(material).toMatchObject({ key: 'stone', color: { r: 0.4 } });
    expect(Object.isFrozen(material)).toBe(true);
    expect(Object.isFrozen(material?.color)).toBe(true);
    expect(world.getMaterial(0)).toBeUndefined();
    expect(world.isSolidMaterial(0)).toBe(false);
    expect(world.isSolidMaterial(1)).toBe(true);
    expect(world.isSolidMaterial(2)).toBe(false);
    expect(world.isSolidMaterial(255)).toBe(false);
  });

  it('rejects invalid, duplicate material identifiers and keys', () => {
    expect(
      () => new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, materials: [{ ...stone, id: 0 }] }),
    ).toThrow(/material id/);
    expect(
      () => new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, materials: [stone, { ...smoke, id: 1 }] }),
    ).toThrow(/duplicate material id/);
    expect(
      () =>
        new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, materials: [stone, { ...smoke, key: 'stone' }] }),
    ).toThrow(/duplicate material key/);
  });
});

describe('VoxelWorld edits', () => {
  it('applies an atomic batch with final-write-wins duplicate handling', () => {
    const world = createWorld();
    const result = world.applyEdits([
      { coordinate: { x: 1, y: 2, z: 3 }, materialId: 1 },
      { coordinate: { x: 1, y: 2, z: 3 }, materialId: 2 },
      { coordinate: { x: 31, y: 2, z: 3 }, materialId: 1 },
    ]);

    expect(result).toEqual({
      revision: 1,
      changedVoxelCount: 2,
      changedChunks: ['0,0,0', '1,0,0'],
      dirtyChunks: ['0,0,0', '1,0,0', '2,0,0'],
    });
    expect(world.getVoxel(1, 2, 3)).toBe(2);
    expect(world.getVoxel(31, 2, 3)).toBe(1);
    expect(world.getChunkRevision('0,0,0')).toBe(1);
    expect(world.getChunkRevision('1,0,0')).toBe(1);
    expect(world.getChunkRevision('2,0,0')).toBe(1);
  });

  it('validates the entire batch before mutation', () => {
    const world = createWorld();
    expect(() =>
      world.applyEdits([
        { coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 },
        { coordinate: { x: 33, y: 1, z: 1 }, materialId: 1 },
      ]),
    ).toThrow(/outside world bounds/);
    expect(() => world.applyEdits([{ coordinate: { x: 1, y: 1, z: 1 }, materialId: 99 }])).toThrow(
      /unknown material/,
    );
    expect(world.getVoxel(1, 1, 1)).toBe(0);
    expect(world.getStats().chunkCount).toBe(0);
    expect(world.getChunkRevision('0,0,0')).toBe(0);
  });

  it('does not increment revision or allocate chunks for a net no-op', () => {
    const world = createWorld();
    const first = world.applyEdits([{ coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 }]);
    const noOp = world.applyEdits([
      { coordinate: { x: 1, y: 1, z: 1 }, materialId: 2 },
      { coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 },
      { coordinate: { x: 2, y: 2, z: 2 }, materialId: 0 },
    ]);

    expect(first.revision).toBe(1);
    expect(noOp).toEqual({ revision: 1, changedVoxelCount: 0, changedChunks: [], dirtyChunks: [] });
    expect(world.getStats().chunkCount).toBe(1);
  });

  it('keeps cleared chunks allocated and reports accurate occupancy and memory', () => {
    const world = createWorld();
    world.applyEdits([
      { coordinate: { x: 0, y: 0, z: 0 }, materialId: 1 },
      { coordinate: { x: 17, y: 0, z: 0 }, materialId: 1 },
    ]);
    expect(world.getStats()).toMatchObject({
      chunkCount: 2,
      allocatedVoxelBytes: 2 * 16 ** 3,
      occupiedVoxels: 2,
    });

    world.applyEdits([
      { coordinate: { x: 0, y: 0, z: 0 }, materialId: 0 },
      { coordinate: { x: 17, y: 0, z: 0 }, materialId: 0 },
    ]);
    expect(world.getChunks()).toEqual(['0,0,0', '1,0,0']);
    expect(world.getStats()).toMatchObject({
      chunkCount: 2,
      allocatedVoxelBytes: 2 * 16 ** 3,
      occupiedVoxels: 0,
    });
  });

  it('handles partial boundary chunks and chunk size 32', () => {
    const world = createWorld({ x: 33, y: 2, z: 2 }, 32);
    const result = world.applyEdits([{ coordinate: { x: 32, y: 1, z: 1 }, materialId: 1 }]);
    expect(result.changedChunks).toEqual(['1,0,0']);
    expect(result.dirtyChunks).toEqual(['0,0,0', '1,0,0']);
    expect(world.getVoxel(32, 1, 1)).toBe(1);
    expect(world.getVoxel(33, 1, 1)).toBe(0);
    expect(world.getStats().allocatedVoxelBytes).toBe(32 ** 3);
  });

  it('returns undefined revisions for invalid keys and zero for valid untouched chunks', () => {
    const world = createWorld();
    expect(world.getChunkRevision('0,0,0')).toBe(0);
    expect(world.getChunkRevision('2,1,1')).toBe(0);
    expect(world.getChunkRevision('3,0,0')).toBeUndefined();
    expect(world.getChunkRevision('01,0,0')).toBeUndefined();
  });
});

describe('VoxelWorld mesh snapshots', () => {
  const paddedIndex = (edge: number, x: number, y: number, z: number) => x + edge * (y + edge * z);

  it('captures independent interiors and actual face-neighbor slabs in X-major order', () => {
    const world = createWorld({ x: 32, y: 16, z: 16 });
    world.applyEdits([
      { coordinate: { x: 15, y: 2, z: 3 }, materialId: 1 },
      { coordinate: { x: 16, y: 2, z: 3 }, materialId: 2 },
    ]);
    const snapshot = world.captureMeshSnapshot('0,0,0');
    expect(snapshot).toBeDefined();
    const edge = 18;
    expect(snapshot?.paddedMaterials[paddedIndex(edge, 16, 3, 4)]).toBe(1);
    expect(snapshot?.paddedMaterials[paddedIndex(edge, 17, 3, 4)]).toBe(2);
    expect(snapshot?.paddedMaterials[paddedIndex(edge, 0, 3, 4)]).toBe(0);

    if (snapshot === undefined) throw new Error('expected snapshot');
    snapshot.paddedMaterials[paddedIndex(edge, 16, 3, 4)] = 0;
    expect(world.getVoxel(15, 2, 3)).toBe(1);
  });

  it('keeps unused partial-chunk cells and halo edges and corners empty', () => {
    const world = createWorld({ x: 17, y: 1, z: 1 });
    world.applyEdits([{ coordinate: { x: 16, y: 0, z: 0 }, materialId: 1 }]);
    const snapshot = world.captureMeshSnapshot('1,0,0');
    if (snapshot === undefined) throw new Error('expected snapshot');
    const edge = 18;
    expect(snapshot.paddedMaterials[paddedIndex(edge, 1, 1, 1)]).toBe(1);
    expect(snapshot.paddedMaterials[paddedIndex(edge, 2, 1, 1)]).toBe(0);
    expect(snapshot.paddedMaterials[paddedIndex(edge, 0, 1, 1)]).toBe(0);
    expect(snapshot.paddedMaterials[paddedIndex(edge, 0, 0, 1)]).toBe(0);
    expect(snapshot.paddedMaterials[paddedIndex(edge, 17, 17, 17)]).toBe(0);
  });

  it('uses the dirty revision for an empty neighbor and rejects invalid snapshot keys', () => {
    const world = createWorld({ x: 32, y: 16, z: 16 });
    world.applyEdits([{ coordinate: { x: 15, y: 1, z: 1 }, materialId: 1 }]);
    expect(world.captureMeshSnapshot('1,0,0')?.revision).toBe(1);
    expect(world.captureMeshSnapshot('2,0,0')).toBeUndefined();
    expect(world.captureMeshSnapshot('01,0,0')).toBeUndefined();
  });
});
