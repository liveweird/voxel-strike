import type { ChunkMesh, ChunkMeshSnapshot } from './types.js';
import type { RgbaColor } from '@voxel-strike/contracts';
import { meshGreedyChunk } from './merged-surface.js';

type Face = {
  neighbor: readonly [number, number, number];
  vertices: readonly (readonly [number, number, number])[];
};

// Every face is counter-clockwise when viewed from outside in a right-handed,
// Y-up coordinate system. Keep this order stable for deterministic buffers.
const FACES: readonly Face[] = [
  {
    neighbor: [1, 0, 0],
    vertices: [
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
      [1, 0, 1],
    ],
  },
  {
    neighbor: [-1, 0, 0],
    vertices: [
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
      [0, 0, 0],
    ],
  },
  {
    neighbor: [0, 1, 0],
    vertices: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    neighbor: [0, -1, 0],
    vertices: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
  {
    neighbor: [0, 0, 1],
    vertices: [
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
      [0, 0, 1],
    ],
  },
  {
    neighbor: [0, 0, -1],
    vertices: [
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  },
];

/** Builds renderer-independent exposed-face geometry from an immutable padded chunk snapshot. */
export function meshChunk(snapshot: ChunkMeshSnapshot): ChunkMesh {
  if ((snapshot.voxelSize ?? 1) < 1) return meshGreedyChunk(snapshot);
  const positions: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const size = snapshot.chunkSize;
  const paddedSize = size + 2;
  const originX = snapshot.coordinate.x * size;
  const originY = snapshot.coordinate.y * size;
  const originZ = snapshot.coordinate.z * size;
  const voxelSize = snapshot.voxelSize ?? 1;
  const colorsByMaterial = new Map(snapshot.materials.map((material) => [material.id, material.color]));
  const fallbackColor: Readonly<RgbaColor> = snapshot.materials[0]?.color ?? { r: 1, g: 0, b: 1, a: 1 };

  for (let localZ = 0; localZ < size; localZ += 1) {
    for (let localY = 0; localY < size; localY += 1) {
      for (let localX = 0; localX < size; localX += 1) {
        const paddedX = localX + 1;
        const paddedY = localY + 1;
        const paddedZ = localZ + 1;
        const materialId = readPadded(snapshot.paddedMaterials, paddedSize, paddedX, paddedY, paddedZ);
        if (materialId === 0) continue;

        const x = originX + localX;
        const y = originY + localY;
        const z = originZ + localZ;
        const color = colorsByMaterial.get(materialId) ?? fallbackColor;

        for (const face of FACES) {
          const neighbor = readPadded(
            snapshot.paddedMaterials,
            paddedSize,
            paddedX + face.neighbor[0],
            paddedY + face.neighbor[1],
            paddedZ + face.neighbor[2],
          );
          // Occupancy, rather than collision solidity, controls blocky face culling.
          if (neighbor !== 0) continue;

          const firstVertex = positions.length / 3;
          for (const vertex of face.vertices) {
            positions.push(
              (x + vertex[0]) * voxelSize,
              (y + vertex[1]) * voxelSize,
              (z + vertex[2]) * voxelSize,
            );
            colors.push(color.r, color.g, color.b, color.a);
          }
          indices.push(
            firstVertex,
            firstVertex + 1,
            firstVertex + 2,
            firstVertex,
            firstVertex + 2,
            firstVertex + 3,
          );
        }
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    colors: new Float32Array(colors),
  };
}

function readPadded(materials: Uint8Array, paddedSize: number, x: number, y: number, z: number): number {
  return materials[x + paddedSize * (y + paddedSize * z)] ?? 0;
}
