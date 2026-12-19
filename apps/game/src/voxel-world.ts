export type ChunkKey = string;

export type Vec3 = {
  x: number;
  y: number;
  z: number;
};

export type ChunkMesh = {
  positions: Float32Array;
  indices: Uint32Array;
  colors: Float32Array;
};

export type BlastResult = {
  dirtyChunks: string[];
  removedCount: number;
  debrisPositions: Vec3[];
};

type Face = {
  neighbor: readonly [number, number, number];
  vertices: readonly (readonly [number, number, number])[];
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
const AIR = 0;
const SAND = 1;
const STRUCTURE = 2;

const MATERIAL_COLORS: Readonly<Record<number, readonly [number, number, number, number]>> = {
  [SAND]: [0.72, 0.48, 0.24, 1],
  [STRUCTURE]: [0.46, 0.5, 0.47, 1],
};

// Every face is counter-clockwise when viewed from outside in a right-handed,
// Y-up coordinate system.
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

export class VoxelWorld {
  readonly chunkSize = 16;
  readonly size: number;
  readonly height = WORLD_HEIGHT;

  private readonly chunks = new Map<ChunkKey, Uint8Array>();
  private occupiedVoxels = 0;

  constructor(readonly profile: VoxelWorldProfile = 'prototype') {
    this.size = PROFILE_SIZE[profile];
    this.generateTerrain();
    this.generateStructures();
  }

  getChunks(): readonly string[] {
    return [...this.chunks.keys()].sort(compareChunkKeys);
  }

  getStats(): VoxelWorldStats {
    return {
      worldSize: this.size,
      worldHeight: this.height,
      chunkCount: this.chunks.size,
      allocatedVoxelBytes: this.chunks.size * this.chunkSize ** 3,
      occupiedVoxels: this.occupiedVoxels,
    };
  }

  getVoxel(x: number, y: number, z: number): number {
    if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z)) {
      return AIR;
    }

    const chunkX = Math.floor(x / this.chunkSize);
    const chunkY = Math.floor(y / this.chunkSize);
    const chunkZ = Math.floor(z / this.chunkSize);
    const chunk = this.chunks.get(toChunkKey(chunkX, chunkY, chunkZ));

    if (!chunk) {
      return AIR;
    }

    const localX = positiveModulo(x, this.chunkSize);
    const localY = positiveModulo(y, this.chunkSize);
    const localZ = positiveModulo(z, this.chunkSize);
    return chunk[this.toIndex(localX, localY, localZ)] ?? AIR;
  }

  meshChunk(key: string): ChunkMesh {
    const chunk = this.chunks.get(key);
    const chunkCoordinate = parseChunkKey(key);
    if (!chunk || !chunkCoordinate) {
      return emptyMesh();
    }

    const positions: number[] = [];
    const indices: number[] = [];
    const colors: number[] = [];
    const originX = chunkCoordinate.x * this.chunkSize;
    const originY = chunkCoordinate.y * this.chunkSize;
    const originZ = chunkCoordinate.z * this.chunkSize;

    for (let localZ = 0; localZ < this.chunkSize; localZ += 1) {
      for (let localY = 0; localY < this.chunkSize; localY += 1) {
        for (let localX = 0; localX < this.chunkSize; localX += 1) {
          const material = chunk[this.toIndex(localX, localY, localZ)] ?? AIR;
          if (material === AIR) {
            continue;
          }

          const x = originX + localX;
          const y = originY + localY;
          const z = originZ + localZ;

          for (const face of FACES) {
            if (this.getVoxel(x + face.neighbor[0], y + face.neighbor[1], z + face.neighbor[2]) !== AIR) {
              continue;
            }

            const firstVertex = positions.length / 3;
            const color = MATERIAL_COLORS[material] ?? MATERIAL_COLORS[SAND];
            for (const vertex of face.vertices) {
              positions.push(x + vertex[0], y + vertex[1], z + vertex[2]);
              colors.push(...color);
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

  blast(center: Vec3, radius: number): BlastResult {
    if (!isFiniteVec3(center) || !Number.isFinite(radius) || radius <= 0) {
      return { dirtyChunks: [], removedCount: 0, debrisPositions: [] };
    }

    const radiusSquared = radius * radius;
    const dirtyChunks = new Set<ChunkKey>();
    const debrisPositions: Vec3[] = [];
    let removedCount = 0;

    // Clamp to the finite fixture before iterating. Besides avoiding empty work,
    // this keeps very large but finite blast inputs from creating unbounded loops.
    const minX = Math.max(0, Math.floor(center.x - radius - 0.5));
    const maxX = Math.min(this.size - 1, Math.ceil(center.x + radius - 0.5));
    const minY = Math.max(0, Math.floor(center.y - radius - 0.5));
    const maxY = Math.min(this.height - 1, Math.ceil(center.y + radius - 0.5));
    const minZ = Math.max(0, Math.floor(center.z - radius - 0.5));
    const maxZ = Math.min(this.size - 1, Math.ceil(center.z + radius - 0.5));

    for (let z = minZ; z <= maxZ; z += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const dx = x + 0.5 - center.x;
          const dy = y + 0.5 - center.y;
          const dz = z + 0.5 - center.z;
          if (dx * dx + dy * dy + dz * dz > radiusSquared) {
            continue;
          }

          const material = this.getVoxel(x, y, z);
          if (material === AIR) {
            continue;
          }

          this.setVoxel(x, y, z, AIR);
          removedCount += 1;
          if (debrisPositions.length < MAX_DEBRIS_POSITIONS) {
            debrisPositions.push({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
          }
          this.markDirtyChunks(x, y, z, dirtyChunks);
        }
      }
    }

    return {
      dirtyChunks: [...dirtyChunks].sort(compareChunkKeys),
      removedCount,
      debrisPositions,
    };
  }

  private generateTerrain(): void {
    for (let z = 0; z < this.size; z += 1) {
      for (let x = 0; x < this.size; x += 1) {
        const height = terrainHeight(x, z);
        for (let y = 0; y < height; y += 1) {
          this.setVoxel(x, y, z, SAND);
        }
      }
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
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const baseY = terrainHeight(x, z);
        for (let y = baseY; y < topY; y += 1) {
          this.setVoxel(x, y, z, STRUCTURE);
        }
      }
    }
  }

  private setVoxel(x: number, y: number, z: number, material: number): void {
    const chunkX = Math.floor(x / this.chunkSize);
    const chunkY = Math.floor(y / this.chunkSize);
    const chunkZ = Math.floor(z / this.chunkSize);
    const key = toChunkKey(chunkX, chunkY, chunkZ);
    let chunk = this.chunks.get(key);

    if (!chunk) {
      if (material === AIR) {
        return;
      }
      chunk = new Uint8Array(this.chunkSize ** 3);
      this.chunks.set(key, chunk);
    }

    const localX = positiveModulo(x, this.chunkSize);
    const localY = positiveModulo(y, this.chunkSize);
    const localZ = positiveModulo(z, this.chunkSize);
    const index = this.toIndex(localX, localY, localZ);
    const previous = chunk[index] ?? AIR;
    if (previous === material) {
      return;
    }
    if (previous === AIR && material !== AIR) this.occupiedVoxels += 1;
    if (previous !== AIR && material === AIR) this.occupiedVoxels -= 1;
    chunk[index] = material;
  }

  private markDirtyChunks(x: number, y: number, z: number, dirty: Set<ChunkKey>): void {
    const chunkX = Math.floor(x / this.chunkSize);
    const chunkY = Math.floor(y / this.chunkSize);
    const chunkZ = Math.floor(z / this.chunkSize);
    const localX = positiveModulo(x, this.chunkSize);
    const localY = positiveModulo(y, this.chunkSize);
    const localZ = positiveModulo(z, this.chunkSize);

    dirty.add(toChunkKey(chunkX, chunkY, chunkZ));
    if (localX === 0) this.addExistingChunk(chunkX - 1, chunkY, chunkZ, dirty);
    if (localX === this.chunkSize - 1) this.addExistingChunk(chunkX + 1, chunkY, chunkZ, dirty);
    if (localY === 0) this.addExistingChunk(chunkX, chunkY - 1, chunkZ, dirty);
    if (localY === this.chunkSize - 1) this.addExistingChunk(chunkX, chunkY + 1, chunkZ, dirty);
    if (localZ === 0) this.addExistingChunk(chunkX, chunkY, chunkZ - 1, dirty);
    if (localZ === this.chunkSize - 1) this.addExistingChunk(chunkX, chunkY, chunkZ + 1, dirty);
  }

  private addExistingChunk(chunkX: number, chunkY: number, chunkZ: number, dirty: Set<ChunkKey>): void {
    const key = toChunkKey(chunkX, chunkY, chunkZ);
    if (this.chunks.has(key)) {
      dirty.add(key);
    }
  }

  private toIndex(localX: number, localY: number, localZ: number): number {
    return localX + this.chunkSize * (localY + this.chunkSize * localZ);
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

function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function toChunkKey(x: number, y: number, z: number): ChunkKey {
  return `${x},${y},${z}`;
}

function parseChunkKey(key: string): Vec3 | undefined {
  const parts = key.split(',');
  if (parts.length !== 3) {
    return undefined;
  }

  const values = parts.map(Number);
  if (!values.every(Number.isInteger)) {
    return undefined;
  }

  return { x: values[0]!, y: values[1]!, z: values[2]! };
}

function compareChunkKeys(a: ChunkKey, b: ChunkKey): number {
  const parsedA = parseChunkKey(a);
  const parsedB = parseChunkKey(b);
  if (!parsedA || !parsedB) return a.localeCompare(b);
  return parsedA.x - parsedB.x || parsedA.y - parsedB.y || parsedA.z - parsedB.z;
}

function emptyMesh(): ChunkMesh {
  return {
    positions: new Float32Array(),
    indices: new Uint32Array(),
    colors: new Float32Array(),
  };
}
