import type { ChunkMesh } from './voxel-world';

/** Counts the typed-array storage retained by one rendered chunk. */
export function geometryByteLength(mesh: ChunkMesh, normals: Float32Array): number {
  return mesh.positions.byteLength + mesh.indices.byteLength + mesh.colors.byteLength + normals.byteLength;
}

/**
 * Applies one stable tint per face direction.
 *
 * Dense worlds merge large coplanar areas into a single quad. Vertex-local grain
 * would interpolate across those faces as diagonal bands, while quad-local grain
 * would expose the mesher's partitions as strips. Coplanar faces therefore share
 * the same tint regardless of their size or position.
 */
export function shadeVoxelColors(mesh: ChunkMesh, normals: Float32Array): Float32Array {
  const colors = new Float32Array(mesh.colors);
  for (let vertex = 0; vertex < mesh.positions.length / 3; vertex += 1) {
    const position = vertex * 3;
    const color = vertex * 4;
    const nx = normals[position]!;
    const ny = normals[position + 1]!;
    const nz = normals[position + 2]!;
    const tint = 0.76 + 0.22 * ny + 0.12 * nx - 0.08 * nz;
    colors[color] = Math.min(1, colors[color]! * tint);
    colors[color + 1] = Math.min(1, colors[color + 1]! * tint);
    colors[color + 2] = Math.min(1, colors[color + 2]! * tint);
  }
  return colors;
}
