import type { ChunkMesh, ChunkMeshSnapshot } from './types.js';
import type { RgbaColor } from '@voxel-strike/contracts';

/** Geometry for the exposed union of occupied voxels, without presentation attributes. */
export interface MergedSurfaceMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

/** Paired presentation and collision geometry built from one immutable snapshot traversal. */
export interface GreedyChunkMeshPair {
  render: ChunkMesh;
  collision: MergedSurfaceMesh;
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
  const mesh = buildGreedySurface(snapshot, false);
  return {
    positions: new Float32Array(mesh.positions),
    indices: new Uint32Array(mesh.indices),
  };
}

/** Builds material-preserving greedy presentation geometry for dense voxel grids. */
export function meshGreedyChunk(snapshot: ChunkMeshSnapshot): ChunkMesh {
  const mesh = buildGreedySurface(snapshot, true);
  if (mesh.colors === undefined) throw new Error('Material-preserving mesh did not produce colors.');
  return {
    positions: new Float32Array(mesh.positions),
    indices: new Uint32Array(mesh.indices),
    colors: new Float32Array(mesh.colors),
  };
}

/**
 * Builds material-preserving presentation geometry and material-agnostic collision
 * geometry together, sharing the padded-material traversal for each face layer.
 */
export function meshGreedyChunkPair(snapshot: ChunkMeshSnapshot): GreedyChunkMeshPair {
  const renderPositions: number[] = [];
  const renderIndices: number[] = [];
  const renderColors: number[] = [];
  const collisionPositions: number[] = [];
  const collisionIndices: number[] = [];
  const size = snapshot.chunkSize;
  const paddedSize = size + 2;
  const origin: readonly [number, number, number] = [
    snapshot.coordinate.x * size,
    snapshot.coordinate.y * size,
    snapshot.coordinate.z * size,
  ];
  const renderMask = new Uint8Array(size * size);
  const collisionMask = new Uint8Array(size * size);
  const colorsByMaterial = new Map(snapshot.materials.map((material) => [material.id, material.color]));
  const fallbackColor: Readonly<RgbaColor> = snapshot.materials[0]?.color ?? {
    r: 1,
    g: 0,
    b: 1,
    a: 1,
  };
  const voxelSize = snapshot.voxelSize ?? 1;

  for (const face of FACE_DIRECTIONS) {
    for (let layer = 0; layer < size; layer += 1) {
      const hasExposedFace = fillPairedFaceMasks(
        renderMask,
        collisionMask,
        snapshot.paddedMaterials,
        paddedSize,
        size,
        face,
        layer,
      );
      if (!hasExposedFace) continue;
      emitGreedyRectangles(
        renderPositions,
        renderIndices,
        renderColors,
        renderMask,
        size,
        origin,
        face,
        layer,
        voxelSize,
        colorsByMaterial,
        fallbackColor,
      );
      emitGreedyRectangles(
        collisionPositions,
        collisionIndices,
        undefined,
        collisionMask,
        size,
        origin,
        face,
        layer,
        voxelSize,
        undefined,
        undefined,
      );
    }
  }

  return {
    render: {
      positions: new Float32Array(renderPositions),
      indices: new Uint32Array(renderIndices),
      colors: new Float32Array(renderColors),
    },
    collision: {
      positions: new Float32Array(collisionPositions),
      indices: new Uint32Array(collisionIndices),
    },
  };
}

function buildGreedySurface(
  snapshot: ChunkMeshSnapshot,
  preserveMaterials: boolean,
): { positions: number[]; indices: number[]; colors: number[] | undefined } {
  const positions: number[] = [];
  const indices: number[] = [];
  const colors: number[] | undefined = preserveMaterials ? [] : undefined;
  const size = snapshot.chunkSize;
  const paddedSize = size + 2;
  const origin: readonly [number, number, number] = [
    snapshot.coordinate.x * size,
    snapshot.coordinate.y * size,
    snapshot.coordinate.z * size,
  ];
  const mask = new Uint8Array(size * size);
  const colorsByMaterial = preserveMaterials
    ? new Map(snapshot.materials.map((material) => [material.id, material.color]))
    : undefined;
  const fallbackColor: Readonly<RgbaColor> | undefined = preserveMaterials
    ? (snapshot.materials[0]?.color ?? { r: 1, g: 0, b: 1, a: 1 })
    : undefined;

  for (const face of FACE_DIRECTIONS) {
    for (let layer = 0; layer < size; layer += 1) {
      fillFaceMask(mask, snapshot.paddedMaterials, paddedSize, size, face, layer, preserveMaterials);
      emitGreedyRectangles(
        positions,
        indices,
        colors,
        mask,
        size,
        origin,
        face,
        layer,
        snapshot.voxelSize ?? 1,
        colorsByMaterial,
        fallbackColor,
      );
    }
  }

  return { positions, indices, colors };
}

function fillFaceMask(
  mask: Uint8Array,
  materials: Uint8Array,
  paddedSize: number,
  size: number,
  face: FaceDirection,
  layer: number,
  preserveMaterials: boolean,
): void {
  mask.fill(0);
  const strides = [1, paddedSize, paddedSize * paddedSize] as const;
  const axisStride = strides[face.axis];
  const uStride = strides[face.uAxis];
  const vStride = strides[face.vAxis];
  const neighborOffset = face.positive ? axisStride : -axisStride;
  const layerStart = (layer + 1) * axisStride + uStride + vStride;

  for (let v = 0; v < size; v += 1) {
    let materialIndex = layerStart + v * vStride;
    const maskRow = v * size;
    for (let u = 0; u < size; u += 1) {
      const materialId = materials[materialIndex] ?? 0;
      if (materialId !== 0 && (materials[materialIndex + neighborOffset] ?? 0) === 0) {
        mask[maskRow + u] = preserveMaterials ? materialId : 1;
      }
      materialIndex += uStride;
    }
  }
}

function fillPairedFaceMasks(
  renderMask: Uint8Array,
  collisionMask: Uint8Array,
  materials: Uint8Array,
  paddedSize: number,
  size: number,
  face: FaceDirection,
  layer: number,
): boolean {
  renderMask.fill(0);
  collisionMask.fill(0);
  let hasExposedFace = false;
  const strides = [1, paddedSize, paddedSize * paddedSize] as const;
  const axisStride = strides[face.axis];
  const uStride = strides[face.uAxis];
  const vStride = strides[face.vAxis];
  const neighborOffset = face.positive ? axisStride : -axisStride;
  const layerStart = (layer + 1) * axisStride + uStride + vStride;

  for (let v = 0; v < size; v += 1) {
    let materialIndex = layerStart + v * vStride;
    const maskRow = v * size;
    for (let u = 0; u < size; u += 1) {
      const materialId = materials[materialIndex] ?? 0;
      if (materialId !== 0 && (materials[materialIndex + neighborOffset] ?? 0) === 0) {
        renderMask[maskRow + u] = materialId;
        collisionMask[maskRow + u] = 1;
        hasExposedFace = true;
      }
      materialIndex += uStride;
    }
  }
  return hasExposedFace;
}

function emitGreedyRectangles(
  positions: number[],
  indices: number[],
  colors: number[] | undefined,
  mask: Uint8Array,
  size: number,
  origin: readonly [number, number, number],
  face: FaceDirection,
  layer: number,
  voxelSize: number,
  colorsByMaterial: ReadonlyMap<number, Readonly<RgbaColor>> | undefined,
  fallbackColor: Readonly<RgbaColor> | undefined,
): void {
  for (let v = 0; v < size; v += 1) {
    for (let u = 0; u < size; u += 1) {
      const start = u + size * v;
      const materialId = mask[start]!;
      if (materialId === 0) continue;

      let extentU = 1;
      while (u + extentU < size && mask[start + extentU] === materialId) extentU += 1;

      let extentV = 1;
      scanRows: while (v + extentV < size) {
        const rowStart = start + size * extentV;
        for (let offsetU = 0; offsetU < extentU; offsetU += 1) {
          if (mask[rowStart + offsetU] !== materialId) break scanRows;
        }
        extentV += 1;
      }

      for (let offsetV = 0; offsetV < extentV; offsetV += 1) {
        mask.fill(0, start + size * offsetV, start + size * offsetV + extentU);
      }

      emitQuad(
        positions,
        indices,
        colors,
        origin,
        face,
        layer,
        u,
        v,
        extentU,
        extentV,
        voxelSize,
        colorsByMaterial?.get(materialId) ?? fallbackColor,
      );
    }
  }
}

function emitQuad(
  positions: number[],
  indices: number[],
  colors: number[] | undefined,
  origin: readonly [number, number, number],
  face: FaceDirection,
  layer: number,
  u: number,
  v: number,
  extentU: number,
  extentV: number,
  voxelSize: number,
  color: Readonly<RgbaColor> | undefined,
): void {
  const plane = origin[face.axis] + layer + (face.positive ? 1 : 0);
  const u0 = origin[face.uAxis] + u;
  const u1 = u0 + extentU;
  const v0 = origin[face.vAxis] + v;
  const v1 = v0 + extentV;
  const corners = faceCorners(face, plane, u0, u1, v0, v1);
  const firstVertex = positions.length / 3;

  for (const corner of corners) {
    positions.push(corner[0] * voxelSize, corner[1] * voxelSize, corner[2] * voxelSize);
    if (colors !== undefined && color !== undefined) colors.push(color.r, color.g, color.b, color.a);
  }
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
