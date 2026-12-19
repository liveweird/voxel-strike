import { describe, expect, it } from 'vitest';

import { meshChunk } from '../src/meshing.js';
import { VoxelWorld } from '../src/world.js';
import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import type { ChunkMeshSnapshot } from '../src/types.js';

const RED: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 1,
  key: 'red-stone',
  solid: true,
  blastResistance: 0.7,
  color: { r: 0.9, g: 0.1, b: 0.2, a: 1 },
};
const GLASS: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 2,
  key: 'blue-glass',
  solid: false,
  blastResistance: 0.2,
  color: { r: 0.1, g: 0.3, b: 0.8, a: 0.5 },
};

describe('meshChunk', () => {
  it('greedily merges same-material faces on dense physical grids', () => {
    const snapshot = { ...makeSnapshot(16, { x: 0, y: 0, z: 0 }), voxelSize: 0.25 as const };
    setPadded(snapshot, 0, 0, 0, RED.id);
    setPadded(snapshot, 1, 0, 0, RED.id);

    const mesh = meshChunk(snapshot);

    expect(mesh.indices).toHaveLength(6 * 6);
    expect(Math.max(...mesh.positions)).toBe(0.5);
    expect(mesh.colors).toHaveLength(6 * 4 * 4);
    expect(Array.from(mesh.colors.slice(0, 4))).toEqual([
      expect.closeTo(RED.color.r),
      expect.closeTo(RED.color.g),
      expect.closeTo(RED.color.b),
      expect.closeTo(RED.color.a),
    ]);
  });
  it.each([16, 32] as const)('meshes a single voxel for chunk size %i', (chunkSize) => {
    const snapshot = makeSnapshot(chunkSize, { x: 2, y: 1, z: 3 });
    setPadded(snapshot, 0, 0, 0, RED.id);

    const mesh = meshChunk(snapshot);

    expect(mesh.positions).toHaveLength(6 * 4 * 3);
    expect(mesh.indices).toHaveLength(6 * 6);
    expect(mesh.colors).toHaveLength(6 * 4 * 4);
    expect(Array.from(mesh.colors.slice(0, 4))).toEqual([
      expect.closeTo(RED.color.r),
      expect.closeTo(RED.color.g),
      expect.closeTo(RED.color.b),
      expect.closeTo(RED.color.a),
    ]);
    expect(Math.min(...mesh.positions)).toBe(chunkSize);
    expect(mesh.positions).toContain(2 * chunkSize);
    expect(mesh.positions).toContain(3 * chunkSize);
    expect(mesh.positions).toContain(3 * chunkSize + 1);
  });

  it('emits all six faces with outward right-handed winding and material RGBA', () => {
    const snapshot = makeSnapshot(16, { x: 0, y: 0, z: 0 });
    setPadded(snapshot, 2, 3, 4, GLASS.id);

    const mesh = meshChunk(snapshot);
    const normals = triangleNormals(mesh.positions, mesh.indices);

    expect(normals).toEqual([
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]);
    for (let offset = 0; offset < mesh.colors.length; offset += 4) {
      expect(Array.from(mesh.colors.slice(offset, offset + 4))).toEqual([
        expect.closeTo(GLASS.color.r),
        expect.closeTo(GLASS.color.g),
        expect.closeTo(GLASS.color.b),
        expect.closeTo(GLASS.color.a),
      ]);
    }
  });

  it('culls shared interior faces even when the neighboring material is non-solid', () => {
    const snapshot = makeSnapshot(16, { x: 0, y: 0, z: 0 });
    setPadded(snapshot, 0, 0, 0, RED.id);
    setPadded(snapshot, 1, 0, 0, GLASS.id);

    const mesh = meshChunk(snapshot);

    expect(mesh.positions).toHaveLength(10 * 4 * 3);
    expect(mesh.indices).toHaveLength(10 * 6);
  });

  it('uses the face halo to cull a boundary shared with another chunk', () => {
    const snapshot = makeSnapshot(16, { x: 1, y: 0, z: 0 });
    setPadded(snapshot, 0, 5, 7, RED.id);
    // Halo cell immediately outside local -X.
    setPaddedRaw(snapshot, 0, 6, 8, RED.id);

    const mesh = meshChunk(snapshot);

    expect(mesh.positions).toHaveLength(5 * 4 * 3);
    expect(mesh.indices).toHaveLength(5 * 6);
  });

  it('culls a cross-chunk shared face in authoritative world snapshots', () => {
    const world = new VoxelWorld({
      dimensions: { x: 32, y: 16, z: 16 },
      materials: [RED],
    });
    world.applyEdits([
      { coordinate: { x: 15, y: 2, z: 3 }, materialId: RED.id },
      { coordinate: { x: 16, y: 2, z: 3 }, materialId: RED.id },
    ]);

    const left = world.captureMeshSnapshot('0,0,0');
    const right = world.captureMeshSnapshot('1,0,0');

    expect(left).toBeDefined();
    expect(right).toBeDefined();
    expect(meshChunk(left!).positions).toHaveLength(5 * 4 * 3);
    expect(meshChunk(right!).positions).toHaveLength(5 * 4 * 3);
  });

  it('supports partial edge chunks represented by air in unused interior cells', () => {
    const snapshot = makeSnapshot(16, { x: 2, y: 0, z: 0 });
    setPadded(snapshot, 2, 1, 1, RED.id);
    setPadded(snapshot, 3, 1, 1, RED.id);

    const mesh = meshChunk(snapshot);

    expect(mesh.positions).toHaveLength(10 * 4 * 3);
    expect(Math.min(...mesh.positions)).toBe(1);
    expect(Math.max(...mesh.positions)).toBe(36);
  });

  it('returns typed empty buffers for an empty snapshot', () => {
    const mesh = meshChunk(makeSnapshot(16, { x: 0, y: 0, z: 0 }));

    expect(mesh.positions).toBeInstanceOf(Float32Array);
    expect(mesh.indices).toBeInstanceOf(Uint32Array);
    expect(mesh.colors).toBeInstanceOf(Float32Array);
    expect(mesh.positions).toHaveLength(0);
    expect(mesh.indices).toHaveLength(0);
    expect(mesh.colors).toHaveLength(0);
  });
});

function makeSnapshot(chunkSize: 16 | 32, coordinate: VoxelCoordinate): ChunkMeshSnapshot {
  return {
    key: `${coordinate.x},${coordinate.y},${coordinate.z}`,
    coordinate,
    chunkSize,
    revision: 3,
    paddedMaterials: new Uint8Array((chunkSize + 2) ** 3),
    materials: [RED, GLASS],
  };
}

function setPadded(
  snapshot: ChunkMeshSnapshot,
  localX: number,
  localY: number,
  localZ: number,
  materialId: number,
): void {
  setPaddedRaw(snapshot, localX + 1, localY + 1, localZ + 1, materialId);
}

function setPaddedRaw(
  snapshot: ChunkMeshSnapshot,
  paddedX: number,
  paddedY: number,
  paddedZ: number,
  materialId: number,
): void {
  const width = snapshot.chunkSize + 2;
  snapshot.paddedMaterials[paddedX + width * (paddedY + width * paddedZ)] = materialId;
}

function triangleNormals(positions: Float32Array, indices: Uint32Array): number[][] {
  const normals: number[][] = [];
  for (let index = 0; index < indices.length; index += 6) {
    const a = readPosition(positions, indices[index]!);
    const b = readPosition(positions, indices[index + 1]!);
    const c = readPosition(positions, indices[index + 2]!);
    const ab = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
    const ac = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
    normals.push(
      [
        ab[1]! * ac[2]! - ab[2]! * ac[1]!,
        ab[2]! * ac[0]! - ab[0]! * ac[2]!,
        ab[0]! * ac[1]! - ab[1]! * ac[0]!,
      ].map((value) => (value === 0 ? 0 : value)),
    );
  }
  return normals;
}

function readPosition(positions: Float32Array, index: number): number[] {
  return [positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!];
}
