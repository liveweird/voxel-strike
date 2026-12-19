import type { ChunkMesh } from './voxel-world';

/** Counts the typed-array storage retained by one rendered chunk. */
export function geometryByteLength(mesh: ChunkMesh, normals: Float32Array): number {
  return mesh.positions.byteLength + mesh.indices.byteLength + mesh.colors.byteLength + normals.byteLength;
}
