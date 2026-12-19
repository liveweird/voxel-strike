import { CONTRACT_FORMAT_VERSION, type MaterialDefinition, type WorldVector3 } from '@voxel-strike/contracts';
import {
  VoxelWorld as VoxelStore,
  meshChunk,
  surfaceHeight,
  traceSegment,
  type ChunkMesh,
  type VoxelEdit,
  type VoxelHit,
} from '@voxel-strike/voxels';

export type { ChunkKey, ChunkMesh } from '@voxel-strike/voxels';
export type Vec3 = WorldVector3;

export type BlastResult = {
  dirtyChunks: string[];
  removedCount: number;
  debrisPositions: Vec3[];
};

export type VoxelWorldProfile = 'prototype' | 'representative';

export type VoxelWorldStats = {
  worldSize: number;
  worldHeight: number;
  chunkCount: number;
  allocatedVoxelBytes: number;
  occupiedVoxels: number;
};

const PROFILE_SIZE: Readonly<Record<VoxelWorldProfile, number>> = {
  prototype: 96,
  representative: 192,
};
const WORLD_HEIGHT = 32;
const MAX_DEBRIS_POSITIONS = 256;
const SAND = 1;
const STRUCTURE = 2;

const FIXTURE_MATERIALS: readonly MaterialDefinition[] = [
  {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: SAND,
    key: 'sand',
    solid: true,
    blastResistance: 0,
    color: { r: 0.72, g: 0.48, b: 0.24, a: 1 },
  },
  {
    formatVersion: CONTRACT_FORMAT_VERSION,
    id: STRUCTURE,
    key: 'structure',
    solid: true,
    blastResistance: 0,
    color: { r: 0.46, g: 0.5, b: 0.47, a: 1 },
  },
];

/** Deterministic technical-range fixture over the shared authoritative voxel store. */
export class VoxelWorld {
  readonly size: number;
  readonly height = WORLD_HEIGHT;
  readonly store: VoxelStore;

  constructor(readonly profile: VoxelWorldProfile = 'prototype') {
    this.size = PROFILE_SIZE[profile];
    this.store = new VoxelStore({
      dimensions: { x: this.size, y: this.height, z: this.size },
      materials: FIXTURE_MATERIALS,
    });
    this.generateTerrain();
    this.generateStructures();
  }

  get chunkSize(): number {
    return this.store.chunkSize;
  }

  getChunks(): readonly string[] {
    return this.store.getChunks();
  }

  getStats(): VoxelWorldStats {
    const stats = this.store.getStats();
    return {
      worldSize: this.size,
      worldHeight: this.height,
      chunkCount: stats.chunkCount,
      allocatedVoxelBytes: stats.allocatedVoxelBytes,
      occupiedVoxels: stats.occupiedVoxels,
    };
  }

  getVoxel(x: number, y: number, z: number): number {
    return this.store.getVoxel(x, y, z);
  }

  surfaceHeight(x: number, z: number): number | undefined {
    return surfaceHeight(this.store, x, z);
  }

  traceSegment(start: Vec3, end: Vec3): VoxelHit | undefined {
    return traceSegment(this.store, start, end);
  }

  meshChunk(key: string): ChunkMesh {
    const snapshot = this.store.captureMeshSnapshot(key);
    if (snapshot) return meshChunk(snapshot);
    return { positions: new Float32Array(), indices: new Uint32Array(), colors: new Float32Array() };
  }

  // The benchmark's original zero-resistance spherical workload.
  blast(center: Vec3, radius: number): BlastResult {
    if (!isFiniteVec3(center) || !Number.isFinite(radius) || radius <= 0) {
      return { dirtyChunks: [], removedCount: 0, debrisPositions: [] };
    }
    const edits: VoxelEdit[] = [];
    const debrisPositions: Vec3[] = [];
    const minX = Math.max(0, Math.floor(center.x - radius - 0.5));
    const maxX = Math.min(this.size - 1, Math.ceil(center.x + radius - 0.5));
    const minY = Math.max(0, Math.floor(center.y - radius - 0.5));
    const maxY = Math.min(this.height - 1, Math.ceil(center.y + radius - 0.5));
    const minZ = Math.max(0, Math.floor(center.z - radius - 0.5));
    const maxZ = Math.min(this.size - 1, Math.ceil(center.z + radius - 0.5));
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y, z + 0.5 - center.z) > radius) continue;
          if (this.store.getVoxel(x, y, z) === 0) continue;
          edits.push({ coordinate: { x, y, z }, materialId: 0 });
          if (debrisPositions.length < MAX_DEBRIS_POSITIONS)
            debrisPositions.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
        }
      }
    }
    const result = this.store.applyEdits(edits);
    return { dirtyChunks: [...result.dirtyChunks], removedCount: result.changedVoxelCount, debrisPositions };
  }

  private generateTerrain(): void {
    // Commit one row at a time to bound generation's temporary edit allocations.
    for (let z = 0; z < this.size; z += 1) {
      const edits: VoxelEdit[] = [];
      for (let x = 0; x < this.size; x += 1) {
        const height = terrainHeight(x, z);
        for (let y = 0; y < height; y += 1) {
          edits.push({ coordinate: { x, y, z }, materialId: SAND });
        }
      }
      this.store.applyEdits(edits);
    }
  }

  private generateStructures(): void {
    this.fillStructure(40, 45, 40, 45, 14);
    this.fillStructure(46, 50, 46, 50, 14);
    this.fillStructure(49, 56, 42, 47, 18);
    this.fillStructure(43, 48, 51, 57, 16);
    this.fillStructure(56, 61, 52, 57, 13);
    if (this.profile === 'representative') {
      this.generateCompound(96, 96, 0);
      this.generateCompound(144, 48, 1);
      this.generateCompound(48, 144, 2);
      this.generateCompound(144, 144, 3);
    }
  }

  private generateCompound(centerX: number, centerZ: number, variant: number): void {
    const rise = variant % 3;
    this.fillStructure(centerX - 10, centerX - 3, centerZ - 8, centerZ - 2, 15 + rise);
    this.fillStructure(centerX + 1, centerX + 8, centerZ - 10, centerZ - 5, 18 - rise);
    this.fillStructure(centerX - 7, centerX - 1, centerZ + 2, centerZ + 9, 14 + rise);
    this.fillStructure(centerX + 3, centerX + 10, centerZ + 1, centerZ + 7, 16 + (variant % 2));
  }

  private fillStructure(minX: number, maxX: number, minZ: number, maxZ: number, topY: number): void {
    const edits: VoxelEdit[] = [];
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const baseY = terrainHeight(x, z);
        for (let y = baseY; y < topY; y += 1) {
          edits.push({ coordinate: { x, y, z }, materialId: STRUCTURE });
        }
      }
    }
    this.store.applyEdits(edits);
  }
}

function terrainHeight(x: number, z: number): number {
  const broadDune = Math.sin(x * 0.12) * 1.4 + Math.cos(z * 0.1) * 1.1;
  const crossDune = Math.sin((x + z) * 0.055) * 0.9;
  return Math.max(2, Math.round(5 + broadDune + crossDune));
}

function isFiniteVec3(value: Vec3): boolean {
  return Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z);
}
