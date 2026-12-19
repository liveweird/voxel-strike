import type { ChunkMesh } from './voxel-world';

/** Counts the typed-array storage retained by one rendered chunk. */
export function geometryByteLength(mesh: ChunkMesh, normals: Float32Array): number {
  return mesh.positions.byteLength + mesh.indices.byteLength + mesh.colors.byteLength + normals.byteLength;
}

/** Subtle directional tint and stable grain give block surfaces readable depth. */
export function shadeVoxelColors(mesh: ChunkMesh, normals: Float32Array): Float32Array {
  const colors = new Float32Array(mesh.colors);
  for (let vertex = 0; vertex < mesh.positions.length / 3; vertex += 1) {
    const position = vertex * 3;
    const color = vertex * 4;
    const nx = normals[position]!;
    const ny = normals[position + 1]!;
    const nz = normals[position + 2]!;
    const faceTint = 0.76 + 0.22 * ny + 0.12 * nx - 0.08 * nz;
    const hash =
      Math.imul(mesh.positions[position]! | 0, 73856093) ^
      Math.imul(mesh.positions[position + 1]! | 0, 19349663) ^
      Math.imul(mesh.positions[position + 2]! | 0, 83492791);
    const tint = faceTint * (0.95 + ((hash >>> 0) % 101) / 1000);
    colors[color] = Math.min(1, colors[color]! * tint);
    colors[color + 1] = Math.min(1, colors[color + 1]! * tint);
    colors[color + 2] = Math.min(1, colors[color + 2]! * tint);
  }
  return colors;
}
