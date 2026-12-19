import type { ChunkMeshSnapshot } from './types.js';

/** Geometry for the exposed union of occupied voxels, without presentation attributes. */
export interface MergedSurfaceMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

type Axis = 0 | 1 | 2;

interface FaceDirection {
  readonly axis: Axis;
  readonly positive: boolean;
  readonly uAxis: Axis;
  readonly vAxis: Axis;
}

// Matches meshChunk's stable +X, -X, +Y, -Y, +Z, -Z traversal order.
const FACE_DIRECTIONS: readonly FaceDirection[] = [
  { axis: 0, positive: true, uAxis: 1, vAxis: 2 },
  { axis: 0, positive: false, uAxis: 1, vAxis: 2 },
  { axis: 1, positive: true, uAxis: 0, vAxis: 2 },
  { axis: 1, positive: false, uAxis: 0, vAxis: 2 },
  { axis: 2, positive: true, uAxis: 0, vAxis: 1 },
  { axis: 2, positive: false, uAxis: 0, vAxis: 1 },
];

/**
 * Builds a deterministic greedy-quad surface for collision generation.
 *
 * Occupancy follows meshChunk exactly: every non-zero material contributes to
 * the surface, including materials whose gameplay collision flag is false.
 */
export function meshMergedSurface(snapshot: ChunkMeshSnapshot): MergedSurfaceMesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const size = snapshot.chunkSize;
  const paddedSize = size + 2;
  const origin: readonly [number, number, number] = [
    snapshot.coordinate.x * size,
    snapshot.coordinate.y * size,
    snapshot.coordinate.z * size,
  ];
  const mask = new Uint8Array(size * size);

  for (const face of FACE_DIRECTIONS) {
    for (let layer = 0; layer < size; layer += 1) {
      fillFaceMask(mask, snapshot.paddedMaterials, paddedSize, size, face, layer);
      emitGreedyRectangles(positions, indices, mask, size, origin, face, layer);
    }
  }

  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
  };
}

function fillFaceMask(
  mask: Uint8Array,
  materials: Uint8Array,
  paddedSize: number,
  size: number,
  face: FaceDirection,
  layer: number,
): void {
  mask.fill(0);
  const current: [number, number, number] = [0, 0, 0];
  current[face.axis] = layer + 1;

  for (let v = 0; v < size; v += 1) {
    current[face.vAxis] = v + 1;
    for (let u = 0; u < size; u += 1) {
      current[face.uAxis] = u + 1;
      if (readPadded(materials, paddedSize, current[0], current[1], current[2]) === 0) continue;

      const neighborX = current[0] + (face.axis === 0 ? (face.positive ? 1 : -1) : 0);
      const neighborY = current[1] + (face.axis === 1 ? (face.positive ? 1 : -1) : 0);
      const neighborZ = current[2] + (face.axis === 2 ? (face.positive ? 1 : -1) : 0);
      if (readPadded(materials, paddedSize, neighborX, neighborY, neighborZ) === 0) {
        mask[u + size * v] = 1;
      }
    }
  }
}

function emitGreedyRectangles(
  positions: number[],
  indices: number[],
  mask: Uint8Array,
  size: number,
  origin: readonly [number, number, number],
  face: FaceDirection,
  layer: number,
): void {
  for (let v = 0; v < size; v += 1) {
    for (let u = 0; u < size; u += 1) {
      const start = u + size * v;
      if (mask[start] === 0) continue;

      let extentU = 1;
      while (u + extentU < size && mask[start + extentU] !== 0) extentU += 1;

      let extentV = 1;
      scanRows: while (v + extentV < size) {
        const rowStart = start + size * extentV;
        for (let offsetU = 0; offsetU < extentU; offsetU += 1) {
          if (mask[rowStart + offsetU] === 0) break scanRows;
        }
        extentV += 1;
      }

      for (let offsetV = 0; offsetV < extentV; offsetV += 1) {
        mask.fill(0, start + size * offsetV, start + size * offsetV + extentU);
      }

      emitQuad(positions, indices, origin, face, layer, u, v, extentU, extentV);
    }
  }
}

function emitQuad(
  positions: number[],
  indices: number[],
  origin: readonly [number, number, number],
  face: FaceDirection,
  layer: number,
  u: number,
  v: number,
  extentU: number,
  extentV: number,
): void {
  const plane = origin[face.axis] + layer + (face.positive ? 1 : 0);
  const u0 = origin[face.uAxis] + u;
  const u1 = u0 + extentU;
  const v0 = origin[face.vAxis] + v;
  const v1 = v0 + extentV;
  const corners = faceCorners(face, plane, u0, u1, v0, v1);
  const firstVertex = positions.length / 3;

  for (const corner of corners) positions.push(corner[0], corner[1], corner[2]);
  indices.push(firstVertex, firstVertex + 1, firstVertex + 2, firstVertex, firstVertex + 2, firstVertex + 3);
}

function faceCorners(
  face: FaceDirection,
  plane: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): readonly (readonly [number, number, number])[] {
  if (face.axis === 0) {
    return face.positive
      ? [
          [plane, u0, v0],
          [plane, u1, v0],
          [plane, u1, v1],
          [plane, u0, v1],
        ]
      : [
          [plane, u0, v1],
          [plane, u1, v1],
          [plane, u1, v0],
          [plane, u0, v0],
        ];
  }

  if (face.axis === 1) {
    return face.positive
      ? [
          [u0, plane, v1],
          [u1, plane, v1],
          [u1, plane, v0],
          [u0, plane, v0],
        ]
      : [
          [u0, plane, v0],
          [u1, plane, v0],
          [u1, plane, v1],
          [u0, plane, v1],
        ];
  }

  return face.positive
    ? [
        [u1, v0, plane],
        [u1, v1, plane],
        [u0, v1, plane],
        [u0, v0, plane],
      ]
    : [
        [u0, v0, plane],
        [u0, v1, plane],
        [u1, v1, plane],
        [u1, v0, plane],
      ];
}

function readPadded(materials: Uint8Array, paddedSize: number, x: number, y: number, z: number): number {
  return materials[x + paddedSize * (y + paddedSize * z)] ?? 0;
}
