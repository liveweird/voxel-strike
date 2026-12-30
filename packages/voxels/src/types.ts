import type { MaterialDefinition, VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';

export type ChunkSize = 16 | 32;
export type VoxelSize = 1 | 0.5 | 0.25;
export type ChunkKey = string;
export type MaterialId = number;

export interface VoxelReadView {
  readonly dimensions: Readonly<VoxelCoordinate>;
  readonly chunkSize: ChunkSize;
  /** Physical edge length of one stored grid cell. Historical views default to one. */
  readonly voxelSize?: VoxelSize;
  getVoxel(x: number, y: number, z: number): MaterialId;
  getMaterial(id: MaterialId): Readonly<MaterialDefinition> | undefined;
  isSolidMaterial(id: MaterialId): boolean;
  /** Optional integer-column fast path. Invalid or empty columns return undefined. */
  getColumnSurfaceHeight?(voxelX: number, voxelZ: number): number | undefined;
}

export interface VoxelWorldOptions {
  dimensions: Readonly<VoxelCoordinate>;
  chunkSize?: ChunkSize;
  voxelSize?: VoxelSize;
  /** Maximum retained dense chunks and horizontal surface-cache tiles. */
  residentChunkLimit?: number;
  materials: readonly MaterialDefinition[];
}

/** Fully occupied-from-ground columns in the lowest layer of a streamed chunk tile. */
export interface TerrainHeightfield {
  readonly baseMaterialId: MaterialId;
  readonly capMaterialId: MaterialId;
  readonly capDepth: number;
  /**
   * One byte per column in local x + chunkSize * z order. Heights are in [1, chunkSize).
   * Set TERRAIN_HEIGHTFIELD_NO_CAP to use the base material through the top of a column.
   */
  readonly columns: Uint8Array;
}

export interface ChunkPage {
  readonly key: ChunkKey;
  readonly revision: number;
  readonly chunkSize: ChunkSize;
  readonly encoding: 'rle' | 'raw' | 'heightfield';
  readonly data: Uint8Array;
}

export interface VoxelWorldPages {
  readonly options: VoxelWorldOptions & { readonly residentChunkLimit: number };
  readonly chunks: readonly (ChunkPage & { readonly occupiedVoxels: number })[];
  readonly chunkRevisions: readonly (readonly [ChunkKey, number])[];
  readonly revision: number;
  readonly occupiedHeightUpperBoundInVoxels: number;
  readonly evictions: number;
  readonly prefetchHits: number;
}

export interface VoxelStreamingStats {
  residentChunks: number;
  residentChunkLimit: number;
  compressedBytes: number;
  evictions: number;
  prefetchHits: number;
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
  /** Physical edge length of one stored grid cell. Historical snapshots default to one. */
  voxelSize?: VoxelSize;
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

/** A solid voxel hit by the swept center of an axis-aligned box. */
export interface VoxelSweepHit {
  voxel: Readonly<VoxelCoordinate>;
  materialId: MaterialId;
  /** Center travel fraction in the inclusive range 0..1. */
  fraction: number;
  /** Outward normal of the expanded voxel face, with X/Y/Z tie priority. */
  normal: Readonly<WorldVector3>;
  /** True when the box overlaps the voxel with positive volume at the start. */
  startsInside: boolean;
}

/** Versioned numerical contact behavior for a swept box query. */
export type VoxelSweepContactPolicy = 'legacy' | 'stable';
