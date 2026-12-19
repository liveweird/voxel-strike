import type { ChunkMesh } from './voxel-world';

/** Counts the typed-array storage retained by one rendered chunk. */
export function geometryByteLength(
  mesh: ChunkMesh,
  normals: Float32Array,
  textureCoordinates?: Float32Array,
): number {
  return (
    mesh.positions.byteLength +
    mesh.indices.byteLength +
    mesh.colors.byteLength +
    normals.byteLength +
    (textureCoordinates?.byteLength ?? 0)
  );
}

/**
 * Projects voxel vertices into stable world-space texture coordinates.
 *
 * Upward faces use X/Z while vertical faces use the two axes that span their
 * plane. Because coordinates come from world positions rather than quad-local
 * bounds, greedy partitions, chunk seams, and voxel resolution changes cannot
 * restart the texture pattern.
 */
export function projectWorldSpaceTextureCoordinates(
  positions: Float32Array,
  normals: Float32Array,
  worldUnitsPerRepeat: number,
): Float32Array {
  if (positions.length !== normals.length || positions.length % 3 !== 0) {
    throw new Error('World-space texture projection requires one normal per vertex.');
  }
  if (!Number.isFinite(worldUnitsPerRepeat) || worldUnitsPerRepeat <= 0) {
    throw new Error('World-space texture scale must be a positive finite number.');
  }

  const textureCoordinates = new Float32Array((positions.length / 3) * 2);
  const inverseScale = 1 / worldUnitsPerRepeat;
  for (let vertex = 0; vertex < positions.length / 3; vertex += 1) {
    const position = vertex * 3;
    const textureCoordinate = vertex * 2;
    const x = positions[position]!;
    const y = positions[position + 1]!;
    const z = positions[position + 2]!;
    const absoluteX = Math.abs(normals[position]!);
    const absoluteY = Math.abs(normals[position + 1]!);
    const absoluteZ = Math.abs(normals[position + 2]!);

    if (absoluteY >= absoluteX && absoluteY >= absoluteZ) {
      textureCoordinates[textureCoordinate] = x * inverseScale;
      textureCoordinates[textureCoordinate + 1] = z * inverseScale;
    } else if (absoluteX >= absoluteZ) {
      textureCoordinates[textureCoordinate] = z * inverseScale;
      textureCoordinates[textureCoordinate + 1] = y * inverseScale;
    } else {
      textureCoordinates[textureCoordinate] = x * inverseScale;
      textureCoordinates[textureCoordinate + 1] = y * inverseScale;
    }
  }
  return textureCoordinates;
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
