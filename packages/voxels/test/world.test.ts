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
    expect(
      () => new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, voxelSize: 0.75 as 1, materials: [] }),
    ).toThrow(/Voxel size/);
    expect(createWorld().voxelSize).toBe(1);
    expect(
      new VoxelWorld({ dimensions: { x: 1, y: 1, z: 1 }, voxelSize: 0.25, materials: [] }).voxelSize,
    ).toBe(0.25);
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
  it.each([1, 0.5, 0.25] as const)(
    'tracks a monotonic occupied height upper bound for voxel size %s',
    (voxelSize) => {
      const world = new VoxelWorld({
        dimensions: { x: 4, y: 16, z: 4 },
        voxelSize,
        materials: [stone, smoke],
      });

      expect(world.occupiedHeightUpperBound).toBe(0);

      world.applyEdits([{ coordinate: { x: 1, y: 3, z: 1 }, materialId: smoke.id }]);
      expect(world.occupiedHeightUpperBound).toBe(4 * voxelSize);

      world.applyEdits([{ coordinate: { x: 1, y: 3, z: 1 }, materialId: 0 }]);
      world.applyEdits([{ coordinate: { x: 2, y: 1, z: 2 }, materialId: stone.id }]);
      expect(world.occupiedHeightUpperBound).toBe(4 * voxelSize);

      world.applyEdits([{ coordinate: { x: 2, y: 9, z: 2 }, materialId: stone.id }]);
      expect(world.occupiedHeightUpperBound).toBe(10 * voxelSize);
    },
  );

  it('does not change the occupied height upper bound for rejected atomic batches', () => {
    const world = createWorld();
    world.applyEdits([{ coordinate: { x: 1, y: 2, z: 1 }, materialId: stone.id }]);

    expect(() =>
      world.applyEdits([
        { coordinate: { x: 1, y: 12, z: 1 }, materialId: smoke.id },
        { coordinate: { x: 33, y: 1, z: 1 }, materialId: stone.id },
      ]),
    ).toThrow(/outside world bounds/);
    expect(world.occupiedHeightUpperBound).toBe(3);
  });

  it('derives the occupied height upper bound from committed final-write-wins edits only', () => {
    const world = createWorld();

    const overwrittenNoOp = world.applyEdits([
      { coordinate: { x: 1, y: 15, z: 1 }, materialId: smoke.id },
      { coordinate: { x: 1, y: 15, z: 1 }, materialId: 0 },
    ]);
    expect(overwrittenNoOp.changedVoxelCount).toBe(0);
    expect(world.occupiedHeightUpperBound).toBe(0);

    world.applyEdits([
      { coordinate: { x: 1, y: 8, z: 1 }, materialId: stone.id },
      { coordinate: { x: 1, y: 8, z: 1 }, materialId: smoke.id },
    ]);
    expect(world.occupiedHeightUpperBound).toBe(9);

    const existingNoOp = world.applyEdits([
      { coordinate: { x: 1, y: 8, z: 1 }, materialId: stone.id },
      { coordinate: { x: 1, y: 8, z: 1 }, materialId: smoke.id },
    ]);
    expect(existingNoOp.changedVoxelCount).toBe(0);
    expect(world.occupiedHeightUpperBound).toBe(9);
  });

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
    expect(world.hasAllocatedChunk('0,0,0')).toBe(true);
    expect(world.hasAllocatedChunk('1,0,0')).toBe(true);
    expect(world.hasAllocatedChunk('2,0,0')).toBe(false);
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

  it('keeps hot voxel reads safe for invalid numeric coordinates', () => {
    const world = createWorld({ x: 2, y: 2, z: 2 });
    world.applyEdits([{ coordinate: { x: 1, y: 1, z: 1 }, materialId: 1 }]);

    expect(world.getVoxel(1, 1, 1)).toBe(1);
    const invalidCoordinates: readonly (readonly [number, number, number])[] = [
      [1.5, 1, 1],
      [1, Number.NaN, 1],
      [1, 1, Number.POSITIVE_INFINITY],
      [-1, 1, 1],
      [2, 1, 1],
    ];
    for (const [x, y, z] of invalidCoordinates) {
      expect(world.getVoxel(x, y, z)).toBe(0);
    }
  });

  it('keeps distinct edit identities above the unsigned 32-bit range', () => {
    const world = createWorld({ x: 4096, y: 512, z: 4096 });
    const result = world.applyEdits([
      { coordinate: { x: 0, y: 0, z: 0 }, materialId: 2 },
      { coordinate: { x: 0, y: 0, z: 2_048 }, materialId: 1 },
      { coordinate: { x: 4_095, y: 511, z: 4_095 }, materialId: 2 },
    ]);

    expect(result.changedVoxelCount).toBe(3);
    expect(world.getVoxel(0, 0, 0)).toBe(2);
    expect(world.getVoxel(0, 0, 2_048)).toBe(1);
    expect(world.getVoxel(4_095, 511, 4_095)).toBe(2);
  });
});

describe('VoxelWorld occupied chunk visits', () => {
  it.each([16, 32] as const)(
    'matches clipped legacy reads in deterministic Z/Y/X order for partial %i chunks',
    (chunkSize) => {
      const world = createWorld({ x: chunkSize + 3, y: 5, z: chunkSize + 2 }, chunkSize);
      const edits = [];
      for (let z = 0; z < world.dimensions.z; z += 1) {
        for (let y = 0; y < world.dimensions.y; y += 1) {
          for (let x = 0; x < world.dimensions.x; x += 1) {
            if ((x * 3 + y * 5 + z * 7) % 11 === 0) {
              edits.push({ coordinate: { x, y, z }, materialId: (x + z) % 2 === 0 ? 1 : 2 });
            }
          }
        }
      }
      world.applyEdits(edits);

      const minimum = { x: chunkSize - 2, y: 1, z: 2 };
      const maximumExclusive = { x: chunkSize + 3, y: 5, z: chunkSize + 2 };
      for (const [key, chunkX, chunkZ] of [
        ['0,0,0', 0, 0],
        ['1,0,0', 1, 0],
        ['1,0,1', 1, 1],
      ] as const) {
        const actual: string[] = [];
        world.visitOccupiedVoxelsInChunk(key, minimum, maximumExclusive, (x, y, z, materialId) => {
          actual.push(`${x},${y},${z}:${materialId}`);
        });

        const expected: string[] = [];
        for (
          let z = Math.max(minimum.z, chunkZ * chunkSize);
          z < Math.min(maximumExclusive.z, (chunkZ + 1) * chunkSize);
          z += 1
        ) {
          for (let y = minimum.y; y < maximumExclusive.y; y += 1) {
            for (
              let x = Math.max(minimum.x, chunkX * chunkSize);
              x < Math.min(maximumExclusive.x, (chunkX + 1) * chunkSize);
              x += 1
            ) {
              const materialId = world.getVoxel(x, y, z);
              if (materialId !== 0) expected.push(`${x},${y},${z}:${materialId}`);
            }
          }
        }
        expect(actual).toEqual(expected);
      }

      const invalid: string[] = [];
      world.visitOccupiedVoxelsInChunk('invalid', minimum, maximumExclusive, (x, y, z) => {
        invalid.push(`${x},${y},${z}`);
      });
      expect(invalid).toEqual([]);
      expect(() =>
        world.visitOccupiedVoxelsInChunk('0,0,0', { ...minimum, x: 1.5 }, maximumExclusive, () => undefined),
      ).toThrow(/safe integer/);
      expect(() =>
        world.visitOccupiedVoxelsInChunk(
          '0,0,0',
          minimum,
          { ...maximumExclusive, z: Number.NaN },
          () => undefined,
        ),
      ).toThrow(/safe integer/);
    },
  );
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

  it.each([16, 32] as const)(
    'matches the legacy per-voxel snapshot exactly for full, empty, missing, and partial %i chunks',
    (chunkSize) => {
      const edge = chunkSize * 2 + 3;
      const world = createWorld({ x: edge, y: edge, z: edge }, chunkSize);
      const middle = chunkSize;
      const high = chunkSize * 2;
      world.applyEdits([
        { coordinate: { x: middle, y: middle, z: middle }, materialId: 1 },
        { coordinate: { x: middle + 5, y: middle + 7, z: middle + 9 }, materialId: 2 },
        { coordinate: { x: middle - 1, y: middle + 2, z: middle + 3 }, materialId: 1 },
        { coordinate: { x: high, y: middle + 2, z: middle + 3 }, materialId: 2 },
        { coordinate: { x: middle + 3, y: middle - 1, z: middle + 5 }, materialId: 1 },
        { coordinate: { x: middle + 3, y: high, z: middle + 5 }, materialId: 2 },
        { coordinate: { x: middle + 4, y: middle + 6, z: middle - 1 }, materialId: 1 },
        { coordinate: { x: middle + 4, y: middle + 6, z: high }, materialId: 2 },
        // A diagonal neighbor must not leak into a face-only halo.
        { coordinate: { x: middle - 1, y: middle - 1, z: middle + 2 }, materialId: 1 },
        // Allocate and clear an otherwise empty chunk.
        { coordinate: { x: 0, y: high, z: 0 }, materialId: 1 },
      ]);
      world.applyEdits([{ coordinate: { x: 0, y: high, z: 0 }, materialId: 0 }]);

      for (const coordinate of [
        { x: 1, y: 1, z: 1 },
        { x: 0, y: 2, z: 0 },
        { x: 2, y: 2, z: 2 },
      ]) {
        const key = `${coordinate.x},${coordinate.y},${coordinate.z}`;
        const snapshot = world.captureMeshSnapshot(key);
        expect(snapshot?.paddedMaterials).toEqual(legacyPaddedMaterials(world, coordinate));
      }
    },
  );

  it('returns defensively owned snapshot bytes across later world edits', () => {
    const world = createWorld({ x: 16, y: 16, z: 16 });
    world.applyEdits([{ coordinate: { x: 2, y: 3, z: 4 }, materialId: 1 }]);
    const first = world.captureMeshSnapshot('0,0,0');
    if (first === undefined) throw new Error('expected snapshot');
    const before = first.paddedMaterials.slice();

    world.applyEdits([{ coordinate: { x: 2, y: 3, z: 4 }, materialId: 2 }]);
    const second = world.captureMeshSnapshot('0,0,0');

    expect(first.paddedMaterials).toEqual(before);
    expect(second?.paddedMaterials).not.toEqual(before);
    second?.paddedMaterials.fill(0);
    expect(world.getVoxel(2, 3, 4)).toBe(2);
  });
});

function legacyPaddedMaterials(
  world: VoxelWorld,
  coordinate: Readonly<{ x: number; y: number; z: number }>,
): Uint8Array {
  const size = world.chunkSize;
  const paddedSize = size + 2;
  const result = new Uint8Array(paddedSize ** 3);
  const index = (x: number, y: number, z: number) => x + paddedSize * (y + paddedSize * z);
  const origin = {
    x: coordinate.x * size,
    y: coordinate.y * size,
    z: coordinate.z * size,
  };

  for (let z = 0; z < size; z += 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        result[index(x + 1, y + 1, z + 1)] = world.getVoxel(origin.x + x, origin.y + y, origin.z + z);
      }
    }
  }
  for (let first = 0; first < size; first += 1) {
    for (let second = 0; second < size; second += 1) {
      result[index(0, first + 1, second + 1)] = world.getVoxel(
        origin.x - 1,
        origin.y + first,
        origin.z + second,
      );
      result[index(size + 1, first + 1, second + 1)] = world.getVoxel(
        origin.x + size,
        origin.y + first,
        origin.z + second,
      );
      result[index(first + 1, 0, second + 1)] = world.getVoxel(
        origin.x + first,
        origin.y - 1,
        origin.z + second,
      );
      result[index(first + 1, size + 1, second + 1)] = world.getVoxel(
        origin.x + first,
        origin.y + size,
        origin.z + second,
      );
      result[index(first + 1, second + 1, 0)] = world.getVoxel(
        origin.x + first,
        origin.y + second,
        origin.z - 1,
      );
      result[index(first + 1, second + 1, size + 1)] = world.getVoxel(
        origin.x + first,
        origin.y + second,
        origin.z + size,
      );
    }
  }
  return result;
}
