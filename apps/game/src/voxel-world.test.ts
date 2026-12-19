import { describe, expect, it } from 'vitest';

import { BENCHMARK_SCENARIOS } from './benchmark';
import {
  BENCHMARK_CHUNK_SIZES,
  DEFAULT_BENCHMARK_CHUNK_SIZE,
  VoxelWorld,
  isBenchmarkChunkSize,
} from './voxel-world';

describe('VoxelWorld', () => {
  it('creates a deterministic bounded desert fixture', () => {
    const first = new VoxelWorld();
    const second = new VoxelWorld();

    expect(DEFAULT_BENCHMARK_CHUNK_SIZE).toBe(16);
    expect(BENCHMARK_CHUNK_SIZES).toEqual([16, 32]);
    expect(isBenchmarkChunkSize(16)).toBe(true);
    expect(isBenchmarkChunkSize(32)).toBe(true);
    expect(isBenchmarkChunkSize(24)).toBe(false);
    expect(first.chunkSize).toBe(DEFAULT_BENCHMARK_CHUNK_SIZE);
    expect(first.getChunks()).toEqual(second.getChunks());
    expect(first.getChunks()).toContain('3,0,3');
    expect(first.getVoxel(48, 8, 48)).toBeGreaterThan(0);
    expect(first.getVoxel(-1, 0, 0)).toBe(0);
    expect(first.getVoxel(96, 0, 0)).toBe(0);
    expect(first.getStats().allocatedVoxelBytes).toBe(first.getStats().chunkCount * first.chunkSize ** 3);
    expect(first.getStats().occupiedVoxels).toBeGreaterThan(0);
  });

  it.each(['prototype', 'representative'] as const)(
    'preserves %s occupancy and scripted blast results across 16 and 32 voxel chunks',
    (profile) => {
      const chunk16 = new VoxelWorld(profile, 16);
      const chunk32 = new VoxelWorld(profile, 32);

      expect(chunk16.getStats().occupiedVoxels).toBe(chunk32.getStats().occupiedVoxels);
      expect(chunk16.getVoxel(48, 8, 48)).toBe(chunk32.getVoxel(48, 8, 48));
      expect(chunk16.getStats().chunkCount).toBeGreaterThan(chunk32.getStats().chunkCount);

      const removedWith16 = BENCHMARK_SCENARIOS[profile].stages.flatMap((stage) =>
        stage.centers.map((center) => chunk16.blast(center, 4.25).removedCount),
      );
      const removedWith32 = BENCHMARK_SCENARIOS[profile].stages.flatMap((stage) =>
        stage.centers.map((center) => chunk32.blast(center, 4.25).removedCount),
      );

      expect(removedWith16).toEqual(removedWith32);
      expect(removedWith16.every((removed) => removed > 0)).toBe(true);
    },
  );

  it('creates a reproducible 192 square representative fixture with blastable compounds', () => {
    const first = new VoxelWorld('representative');
    const second = new VoxelWorld('representative');

    expect(first.size).toBe(192);
    expect(first.getChunks()).toEqual(second.getChunks());
    expect(first.getStats()).toEqual(second.getStats());
    expect(first.getVoxel(91, 12, 91)).toBeGreaterThan(0);
    expect(first.getVoxel(191, 0, 191)).toBeGreaterThan(0);
    expect(first.getVoxel(192, 0, 0)).toBe(0);
  });

  it('tracks authoritative occupancy through representative edits and repeated blasts', () => {
    const world = new VoxelWorld('representative');
    const occupiedBefore = world.getStats().occupiedVoxels;
    const first = world.blast({ x: 91, y: 12, z: 91 }, 4.25);

    expect(first.removedCount).toBeGreaterThan(0);
    expect(world.getStats().occupiedVoxels).toBe(occupiedBefore - first.removedCount);
    expect(world.blast({ x: 91, y: 12, z: 91 }, 4.25).removedCount).toBe(0);
  });

  it('removes real voxels at every representative scripted blast center in sequence', () => {
    const world = new VoxelWorld('representative');

    for (const stage of BENCHMARK_SCENARIOS.representative.stages) {
      for (const center of stage.centers) {
        expect(world.blast(center, 4.25).removedCount).toBeGreaterThan(0);
      }
    }
  });

  it('meshes exposed faces with valid vertex, color and index buffers', () => {
    const world = new VoxelWorld();
    const mesh = world.meshChunk('3,0,3');
    const vertexCount = mesh.positions.length / 3;

    expect(mesh.positions.length).toBeGreaterThan(0);
    expect(mesh.positions.length % 3).toBe(0);
    expect(mesh.colors.length).toBe(vertexCount * 4);
    expect(mesh.indices.length % 3).toBe(0);
    expect(Math.max(...mesh.indices)).toBeLessThan(vertexCount);
  });

  it('uses outward right-handed winding for a representative exposed top face', () => {
    const world = new VoxelWorld();
    const mesh = world.meshChunk('3,1,2');
    const triangle = findHorizontalTriangleAtHeight(mesh.positions, mesh.indices, 18);

    expect(triangle).toBeDefined();
    expect(crossProduct(triangle!)[1]).toBeGreaterThan(0);
  });

  it('returns an empty mesh for an unknown or malformed chunk', () => {
    const world = new VoxelWorld();

    expect(world.meshChunk('99,99,99').positions).toHaveLength(0);
    expect(world.meshChunk('invalid').indices).toHaveLength(0);
    expect(world.meshChunk('1.5,0,0').colors).toHaveLength(0);
  });

  it('removes voxels inside a blast and returns bounded debris samples', () => {
    const world = new VoxelWorld();
    const center = { x: 48, y: 8, z: 48 };
    const occupiedBefore = world.getVoxel(48, 8, 48);
    const result = world.blast(center, 5);

    expect(occupiedBefore).toBeGreaterThan(0);
    expect(result.removedCount).toBeGreaterThan(0);
    expect(result.debrisPositions.length).toBeLessThanOrEqual(256);
    expect(result.debrisPositions.length).toBeLessThanOrEqual(result.removedCount);
    expect(world.getVoxel(48, 8, 48)).toBe(0);
    expect(result.dirtyChunks).toEqual([...result.dirtyChunks].sort(chunkOrder));
  });

  it('invalidates both chunks when a blast edits their shared boundary', () => {
    const world = new VoxelWorld();
    const result = world.blast({ x: 16, y: 3, z: 24 }, 2.5);

    expect(result.removedCount).toBeGreaterThan(0);
    expect(result.dirtyChunks).toContain('0,0,1');
    expect(result.dirtyChunks).toContain('1,0,1');
  });

  it('returns no changes for invalid, empty, or repeated blasts', () => {
    const world = new VoxelWorld();

    expect(world.blast({ x: 0, y: 0, z: 0 }, 0)).toEqual({
      dirtyChunks: [],
      removedCount: 0,
      debrisPositions: [],
    });
    expect(world.blast({ x: Number.NaN, y: 0, z: 0 }, 5).removedCount).toBe(0);
    expect(world.blast({ x: 200, y: 200, z: 200 }, 5).removedCount).toBe(0);

    world.blast({ x: 50, y: 9, z: 44 }, 4);
    expect(world.blast({ x: 50, y: 9, z: 44 }, 4).removedCount).toBe(0);
  });

  it('bounds work for an extremely large finite blast', () => {
    const world = new VoxelWorld();
    const result = world.blast({ x: 48, y: 8, z: 48 }, Number.MAX_VALUE);

    expect(result.removedCount).toBeGreaterThan(0);
    expect(result.debrisPositions).toHaveLength(256);
    expect(world.getVoxel(0, 0, 0)).toBe(0);
    expect(world.getVoxel(95, 0, 95)).toBe(0);
  });
});

function chunkOrder(a: string, b: string): number {
  const [ax, ay, az] = a.split(',').map(Number);
  const [bx, by, bz] = b.split(',').map(Number);
  return ax! - bx! || ay! - by! || az! - bz!;
}

function findHorizontalTriangleAtHeight(
  positions: Float32Array,
  indices: Uint32Array,
  height: number,
): [number[], number[], number[]] | undefined {
  for (let offset = 0; offset < indices.length; offset += 3) {
    const triangle = [0, 1, 2].map((vertexOffset) => {
      const positionOffset = indices[offset + vertexOffset]! * 3;
      return [positions[positionOffset]!, positions[positionOffset + 1]!, positions[positionOffset + 2]!];
    }) as [number[], number[], number[]];

    if (triangle.every((vertex) => vertex[1] === height)) {
      return triangle;
    }
  }
  return undefined;
}

function crossProduct([first, second, third]: [number[], number[], number[]]): [number, number, number] {
  const firstEdge = [second[0]! - first[0]!, second[1]! - first[1]!, second[2]! - first[2]!];
  const secondEdge = [third[0]! - first[0]!, third[1]! - first[1]!, third[2]! - first[2]!];
  return [
    firstEdge[1]! * secondEdge[2]! - firstEdge[2]! * secondEdge[1]!,
    firstEdge[2]! * secondEdge[0]! - firstEdge[0]! * secondEdge[2]!,
    firstEdge[0]! * secondEdge[1]! - firstEdge[1]! * secondEdge[0]!,
  ];
}
