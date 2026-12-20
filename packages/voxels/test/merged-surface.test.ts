import { describe, expect, it } from 'vitest';

import {
  meshGreedyChunk,
  meshGreedyChunkPair,
  meshMergedSurface,
  type MergedSurfaceMesh,
} from '../src/index.js';
import { meshChunk } from '../src/meshing.js';
import type { ChunkMesh, ChunkMeshSnapshot } from '../src/types.js';
import { VoxelWorld } from '../src/world.js';
import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';

const STONE: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 1,
  key: 'stone',
  solid: true,
  blastResistance: 0.8,
  color: { r: 0.6, g: 0.5, b: 0.4, a: 1 },
};
const FOLIAGE: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 2,
  key: 'foliage',
  solid: false,
  blastResistance: 0.1,
  color: { r: 0.2, g: 0.7, b: 0.2, a: 0.7 },
};

describe('meshMergedSurface', () => {
  it('preserves the exact stable face and winding order for a single voxel', () => {
    const snapshot = makeSnapshot(16, { x: 0, y: 0, z: 0 });
    setVoxel(snapshot, 2, 3, 4, STONE.id);

    expect(orientedUnitFaces(meshMergedSurface(snapshot))).toEqual([
      '0:1:3:3:4',
      '0:-1:2:3:4',
      '1:1:4:2:4',
      '1:-1:3:2:4',
      '2:1:5:2:3',
      '2:-1:4:2:3',
    ]);
  });

  it('preserves adjacent material boundaries while matching the detailed exposed surface', () => {
    const snapshot = makeSnapshot(16, { x: 0, y: 0, z: 0 });
    setVoxel(snapshot, 2, 3, 4, STONE.id);
    setVoxel(snapshot, 3, 3, 4, FOLIAGE.id);

    const detailed = meshChunk(snapshot);
    const greedy = meshGreedyChunk(snapshot);

    expect(frequency(orientedUnitFaces(greedy))).toEqual(frequency(orientedUnitFaces(detailed)));
    const vertexColors = Array.from({ length: greedy.colors.length / 4 }, (_, index) =>
      Array.from(greedy.colors.slice(index * 4, index * 4 + 4))
        .map((component) => component.toFixed(3))
        .join(','),
    );
    expect(new Set(vertexColors)).toEqual(
      new Set([
        Object.values(STONE.color)
          .map((component) => component.toFixed(3))
          .join(','),
        Object.values(FOLIAGE.color)
          .map((component) => component.toFixed(3))
          .join(','),
      ]),
    );
  });
  it('scales greedy collision geometry into physical world units', () => {
    const snapshot = { ...makeSnapshot(16, { x: 1, y: 0, z: 0 }), voxelSize: 0.25 as const };
    setVoxel(snapshot, 0, 0, 0, STONE.id);

    const mesh = meshMergedSurface(snapshot);

    expect(Math.min(...mesh.positions)).toBe(0);
    expect(Math.max(...mesh.positions)).toBe(4.25);
    expect(mesh.positions).toContain(4);
  });
  it.each([16, 32] as const)(
    'matches exact oriented coverage for canonical %i-cube fixtures',
    (chunkSize) => {
      const fixtures = [
        makeSnapshot(chunkSize, { x: 2, y: 1, z: 3 }),
        filledSnapshot(chunkSize),
        checkerboardSnapshot(chunkSize),
      ];

      for (const snapshot of fixtures) expectEquivalentSurface(snapshot);
    },
  );

  it.each([16, 32] as const)(
    'matches materials, partial occupancy, missing boundaries, holes and overhangs for size %i',
    (chunkSize) => {
      const snapshot = makeSnapshot(chunkSize, { x: 1, y: 2, z: 3 });

      // Mixed solid/non-solid materials must form one occupancy surface.
      for (let x = 1; x <= 6; x += 1) {
        for (let z = 2; z <= 5; z += 1) setVoxel(snapshot, x, 1, z, x % 2 === 0 ? FOLIAGE.id : STONE.id);
      }
      // A wall with a hole and a disconnected overhang exercises non-rectangular masks.
      for (let y = 2; y <= 7; y += 1) {
        for (let z = 1; z <= 7; z += 1) {
          if (y !== 4 || z !== 4) setVoxel(snapshot, 8, y, z, STONE.id);
        }
      }
      for (let x = 7; x <= 11; x += 1) {
        for (let z = 6; z <= 10; z += 1) setVoxel(snapshot, x, 8, z, FOLIAGE.id);
      }
      // Occupancy in the last local column represents a partial/missing-boundary edge.
      setVoxel(snapshot, chunkSize - 1, 0, 0, STONE.id);
      setVoxel(snapshot, chunkSize - 2, 0, 0, STONE.id);

      expectEquivalentSurface(snapshot);
      expectPairedMesh(snapshot);
    },
  );

  it.each([
    { axis: 'x', faceAxis: 0, neighbor: '1,0,0', inPlane: ['y', 'z'] },
    { axis: 'y', faceAxis: 1, neighbor: '0,1,0', inPlane: ['x', 'z'] },
    { axis: 'z', faceAxis: 2, neighbor: '0,0,1', inPlane: ['x', 'y'] },
  ] as const)('uses $axis halo occupancy across committed edits', ({ axis, faceAxis, neighbor, inPlane }) => {
    const world = new VoxelWorld({
      dimensions: { x: 16, y: 16, z: 16, [axis]: 32 },
      chunkSize: 16,
      materials: [STONE, FOLIAGE],
    });
    function coordinate(plane: number, a: number, b: number): VoxelCoordinate {
      return { x: 0, y: 0, z: 0, [axis]: plane, [inPlane[0]]: a, [inPlane[1]]: b };
    }
    const edits = [];
    for (let a = 3; a < 9; a += 1) {
      for (let b = 2; b < 10; b += 1) {
        edits.push({ coordinate: coordinate(15, a, b), materialId: STONE.id });
        edits.push({ coordinate: coordinate(16, a, b), materialId: FOLIAGE.id });
      }
    }
    world.applyEdits(edits);

    const beforeFirst = world.captureMeshSnapshot('0,0,0');
    const beforeNeighbor = world.captureMeshSnapshot(neighbor);
    expect(beforeFirst).toBeDefined();
    expect(beforeNeighbor).toBeDefined();
    expectEquivalentSurface(beforeFirst!);
    expectEquivalentSurface(beforeNeighbor!);
    expectPairedMesh(beforeFirst!);
    expectPairedMesh(beforeNeighbor!);
    const exposedFace = `${faceAxis}:1:16:4:5`;
    expect(orientedUnitFaces(meshMergedSurface(beforeFirst!))).not.toContain(exposedFace);

    const result = world.applyEdits([{ coordinate: coordinate(16, 4, 5), materialId: 0 }]);
    expect(result.dirtyChunks).toEqual(['0,0,0', neighbor]);
    const afterFirst = world.captureMeshSnapshot('0,0,0');
    const afterNeighbor = world.captureMeshSnapshot(neighbor);
    expectEquivalentSurface(afterFirst!);
    expectEquivalentSurface(afterNeighbor!);
    expectPairedMesh(afterFirst!);
    expectPairedMesh(afterNeighbor!);
    expect(orientedUnitFaces(meshMergedSurface(afterFirst!))).toContain(exposedFace);
  });

  it('returns valid deterministic owned buffers without mutating its read snapshot', () => {
    const snapshot = filledSnapshot(16);
    const paddedBefore = snapshot.paddedMaterials.slice();
    const first = meshMergedSurface(snapshot);
    const second = meshMergedSurface(snapshot);

    validateQuadMesh(first);
    expect(first.positions).toBeInstanceOf(Float32Array);
    expect(first.indices).toBeInstanceOf(Uint32Array);
    expect(first.positions).not.toBe(second.positions);
    expect(first.indices).not.toBe(second.indices);
    expect(first.positions).toEqual(second.positions);
    expect(first.indices).toEqual(second.indices);
    expect(snapshot.paddedMaterials).toEqual(paddedBefore);

    first.positions[0] = 1234;
    first.indices[0] = 99;
    expect(second.positions[0]).not.toBe(1234);
    expect(second.indices[0]).toBe(0);
    expect(snapshot.paddedMaterials).toEqual(paddedBefore);
  });

  it.each([filledSnapshot(32), checkerboardSnapshot(32)])(
    'pairs the exact published render and collision buffers without mutating the snapshot',
    (snapshot) => {
      const paddedBefore = snapshot.paddedMaterials.slice();
      const expectedRender = meshGreedyChunk(snapshot);
      const expectedCollision = meshMergedSurface(snapshot);

      const pair = meshGreedyChunkPair(snapshot);

      expect(pair.render.positions).toEqual(expectedRender.positions);
      expect(pair.render.indices).toEqual(expectedRender.indices);
      expect(pair.render.colors).toEqual(expectedRender.colors);
      expect(pair.collision.positions).toEqual(expectedCollision.positions);
      expect(pair.collision.indices).toEqual(expectedCollision.indices);
      expect(snapshot.paddedMaterials).toEqual(paddedBefore);
    },
  );

  it('reduces a full chunk and a one-voxel-thick platform to six quads', () => {
    const full = filledSnapshot(16);
    const fullDetailed = meshChunk(full);
    const fullMerged = meshMergedSurface(full);
    expect(fullDetailed.indices).toHaveLength(6 * 16 * 16 * 6);
    expect(fullMerged.indices).toHaveLength(6 * 6);

    const platform = makeSnapshot(32, { x: 0, y: 0, z: 0 });
    for (let z = 0; z < 32; z += 1) {
      for (let x = 0; x < 32; x += 1) setVoxel(platform, x, 5, z, STONE.id);
    }
    expect(meshChunk(platform).indices).toHaveLength((2 * 32 * 32 + 4 * 32) * 6);
    expect(meshMergedSurface(platform).indices).toHaveLength(6 * 6);
    expectEquivalentSurface(platform);
  });
});

function expectPairedMesh(snapshot: ChunkMeshSnapshot): void {
  const pair = meshGreedyChunkPair(snapshot);
  expect(pair.render).toEqual(meshGreedyChunk(snapshot));
  expect(pair.collision).toEqual(meshMergedSurface(snapshot));
}

function expectEquivalentSurface(snapshot: ChunkMeshSnapshot): void {
  const paddedBefore = snapshot.paddedMaterials.slice();
  const detailed = meshChunk(snapshot);
  const merged = meshMergedSurface(snapshot);
  validateQuadMesh(merged);
  expect(frequency(orientedUnitFaces(merged))).toEqual(frequency(orientedUnitFaces(detailed)));
  expect(snapshot.paddedMaterials).toEqual(paddedBefore);
}

function validateQuadMesh(mesh: MergedSurfaceMesh): void {
  expect(mesh.positions.length % 12).toBe(0);
  expect(mesh.indices.length % 6).toBe(0);
  expect(mesh.positions.length / 12).toBe(mesh.indices.length / 6);
  const vertexCount = mesh.positions.length / 3;

  for (let offset = 0; offset < mesh.indices.length; offset += 6) {
    const firstVertex = (offset / 6) * 4;
    const expected = [
      firstVertex,
      firstVertex + 1,
      firstVertex + 2,
      firstVertex,
      firstVertex + 2,
      firstVertex + 3,
    ];
    for (let index = offset; index < offset + 6; index += 1) {
      if (mesh.indices[index] !== expected[index - offset] || mesh.indices[index]! >= vertexCount) {
        throw new Error(`Invalid merged quad indices at offset ${offset}.`);
      }
    }
  }

  if (!mesh.positions.every((value) => Number.isInteger(value))) {
    throw new Error('Merged surface positions must remain on the integer voxel grid.');
  }
  orientedUnitFaces(mesh);
}

function orientedUnitFaces(mesh: Pick<ChunkMesh, 'positions' | 'indices'>): string[] {
  const faces: string[] = [];
  for (let indexOffset = 0; indexOffset < mesh.indices.length; indexOffset += 6) {
    const vertices = [0, 1, 2, 5].map((offset) =>
      readPosition(mesh.positions, mesh.indices[indexOffset + offset]!),
    );
    const ab = subtract(vertices[1]!, vertices[0]!);
    const ac = subtract(vertices[2]!, vertices[0]!);
    const normal = cross(ab, ac);
    const nonzeroAxes = ([0, 1, 2] as const).filter((axis) => normal[axis] !== 0);
    if (nonzeroAxes.length !== 1) throw new Error(`Quad ${indexOffset / 6} is not axis aligned.`);
    const axis = nonzeroAxes[0]!;
    const sign = Math.sign(normal[axis]);
    const plane = vertices[0]![axis];
    if (!vertices.every((vertex) => vertex[axis] === plane)) {
      throw new Error(`Quad ${indexOffset / 6} is not coplanar.`);
    }

    const inPlaneAxes = ([0, 1, 2] as const).filter((candidate) => candidate !== axis);
    const aValues = vertices.map((vertex) => vertex[inPlaneAxes[0]!]!);
    const bValues = vertices.map((vertex) => vertex[inPlaneAxes[1]!]!);
    const minA = Math.min(...aValues);
    const maxA = Math.max(...aValues);
    const minB = Math.min(...bValues);
    const maxB = Math.max(...bValues);
    if (maxA <= minA || maxB <= minB) throw new Error(`Quad ${indexOffset / 6} is degenerate.`);

    for (let a = minA; a < maxA; a += 1) {
      for (let b = minB; b < maxB; b += 1) faces.push(`${axis}:${sign}:${plane}:${a}:${b}`);
    }
  }
  return faces;
}

function frequency(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

function filledSnapshot(chunkSize: 16 | 32): ChunkMeshSnapshot {
  const snapshot = makeSnapshot(chunkSize, { x: 0, y: 0, z: 0 });
  for (let z = 0; z < chunkSize; z += 1) {
    for (let y = 0; y < chunkSize; y += 1) {
      for (let x = 0; x < chunkSize; x += 1) setVoxel(snapshot, x, y, z, STONE.id);
    }
  }
  return snapshot;
}

function checkerboardSnapshot(chunkSize: 16 | 32): ChunkMeshSnapshot {
  const snapshot = makeSnapshot(chunkSize, { x: 0, y: 0, z: 0 });
  for (let z = 0; z < chunkSize; z += 1) {
    for (let y = 0; y < chunkSize; y += 1) {
      for (let x = 0; x < chunkSize; x += 1) {
        if ((x + y + z) % 2 === 0) setVoxel(snapshot, x, y, z, (x + z) % 3 === 0 ? FOLIAGE.id : STONE.id);
      }
    }
  }
  return snapshot;
}

function makeSnapshot(chunkSize: 16 | 32, coordinate: VoxelCoordinate): ChunkMeshSnapshot {
  return {
    key: `${coordinate.x},${coordinate.y},${coordinate.z}`,
    coordinate,
    chunkSize,
    revision: 7,
    paddedMaterials: new Uint8Array((chunkSize + 2) ** 3),
    materials: [STONE, FOLIAGE],
  };
}

function setVoxel(
  snapshot: ChunkMeshSnapshot,
  localX: number,
  localY: number,
  localZ: number,
  materialId: number,
): void {
  const width = snapshot.chunkSize + 2;
  const x = localX + 1;
  const y = localY + 1;
  const z = localZ + 1;
  snapshot.paddedMaterials[x + width * (y + width * z)] = materialId;
}

function readPosition(positions: Float32Array, index: number): readonly [number, number, number] {
  return [positions[index * 3]!, positions[index * 3 + 1]!, positions[index * 3 + 2]!];
}

function subtract(
  left: readonly [number, number, number],
  right: readonly [number, number, number],
): readonly [number, number, number] {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]];
}

function cross(
  left: readonly [number, number, number],
  right: readonly [number, number, number],
): readonly [number, number, number] {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0],
  ];
}
