import type { MaterialDefinition, VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';

export type ChunkSize = 16 | 32;
export type ChunkKey = string;
export type MaterialId = number;

export interface VoxelReadView {
  readonly dimensions: Readonly<VoxelCoordinate>;
  readonly chunkSize: ChunkSize;
  getVoxel(x: number, y: number, z: number): MaterialId;
  getMaterial(id: MaterialId): Readonly<MaterialDefinition> | undefined;
  isSolidMaterial(id: MaterialId): boolean;
  /** Optional integer-column fast path. Invalid or empty columns return undefined. */
  getColumnSurfaceHeight?(voxelX: number, voxelZ: number): number | undefined;
}

export interface VoxelWorldOptions {
  dimensions: Readonly<VoxelCoordinate>;
  chunkSize?: ChunkSize;
  materials: readonly MaterialDefinition[];
}

export interface VoxelEdit {
  coordinate: Readonly<VoxelCoordinate>;
  materialId: MaterialId;
}

export interface VoxelEditResult {
  revision: number;
  changedVoxelCount: number;
  changedChunks: readonly ChunkKey[];
  dirtyChunks: readonly ChunkKey[];
}

export interface VoxelWorldStats {
  dimensions: Readonly<VoxelCoordinate>;
  chunkCount: number;
  allocatedVoxelBytes: number;
  occupiedVoxels: number;
}

export interface ChunkMeshSnapshot {
  key: ChunkKey;
  coordinate: Readonly<VoxelCoordinate>;
  chunkSize: ChunkSize;
  revision: number;
  paddedMaterials: Uint8Array;
  materials: readonly MaterialDefinition[];
}

export interface ChunkMesh {
  positions: Float32Array;
  indices: Uint32Array;
  colors: Float32Array;
}

export interface VoxelHit {
  voxel: Readonly<VoxelCoordinate>;
  materialId: MaterialId;
  point: Readonly<WorldVector3>;
  normal: Readonly<WorldVector3>;
  fraction: number;
  distance: number;
  startsInside: boolean;
}
