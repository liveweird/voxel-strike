import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';

import { chunkKey, compareChunkKeys, parseChunkKey } from './coordinates.js';
import type {
  ChunkKey,
  ChunkMeshSnapshot,
  ChunkSize,
  MaterialId,
  VoxelEdit,
  VoxelEditResult,
  VoxelReadView,
  VoxelWorldOptions,
  VoxelWorldStats,
  VoxelSize,
} from './types.js';

const DEFAULT_CHUNK_SIZE: ChunkSize = 16;
const DEFAULT_VOXEL_SIZE: VoxelSize = 1;
const MAXIMUM_DIMENSIONS = { x: 4096, y: 512, z: 4096 } as const;
const SURFACE_EMPTY = 0;
const SURFACE_UNCOMPUTED = 0xffff;

interface VoxelChunk {
  readonly materials: Uint8Array;
  occupiedVoxels: number;
}

interface PendingEdit {
  readonly coordinate: Readonly<VoxelCoordinate>;
  readonly materialId: MaterialId;
}

interface PreparedEdit extends PendingEdit {
  readonly chunkCoordinate: Readonly<VoxelCoordinate>;
  readonly chunkKey: ChunkKey;
  readonly localIndex: number;
}

const isPositiveSafeInteger = (value: number): boolean => Number.isSafeInteger(value) && value > 0;

const freezeMaterial = (material: MaterialDefinition): Readonly<MaterialDefinition> =>
  Object.freeze({ ...material, color: Object.freeze({ ...material.color }) });

export class VoxelWorld implements VoxelReadView {
  readonly dimensions: Readonly<VoxelCoordinate>;
  readonly chunkSize: ChunkSize;
  readonly voxelSize: VoxelSize;

  readonly #chunks = new Map<ChunkKey, VoxelChunk>();
  readonly #chunkRevisions = new Map<ChunkKey, number>();
  readonly #materialById = new Map<MaterialId, Readonly<MaterialDefinition>>();
  readonly #solidMaterialById = new Uint8Array(256);
  readonly #materials: readonly MaterialDefinition[];
  readonly #surfaceByHorizontalChunk = new Map<number, Uint16Array>();
  readonly #horizontalChunkCount: number;
  #occupiedVoxels = 0;
  #occupiedHeightUpperBoundInVoxels = 0;
  #revision = 0;

  constructor(options: VoxelWorldOptions) {
    this.#validateDimensions(options.dimensions);
    this.dimensions = Object.freeze({ ...options.dimensions });

    this.chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
    if (this.chunkSize !== 16 && this.chunkSize !== 32) {
      throw new RangeError('Voxel chunk size must be 16 or 32.');
    }
    this.voxelSize = options.voxelSize ?? DEFAULT_VOXEL_SIZE;
    if (this.voxelSize !== 1 && this.voxelSize !== 0.5 && this.voxelSize !== 0.25) {
      throw new RangeError('Voxel size must be 1, 0.5 or 0.25 world units.');
    }
    this.#horizontalChunkCount = Math.ceil(this.dimensions.x / this.chunkSize);

    const materialKeys = new Set<string>();
    const materials = options.materials.map((material) => {
      if (!Number.isInteger(material.id) || material.id < 1 || material.id > 255) {
        throw new RangeError('Voxel material id must be an integer from 1 through 255.');
      }
      if (this.#materialById.has(material.id)) {
        throw new RangeError(`Voxel registry has duplicate material id ${material.id}.`);
      }
      if (materialKeys.has(material.key)) {
        throw new RangeError(`Voxel registry has duplicate material key ${material.key}.`);
      }

      const copy = freezeMaterial(material);
      this.#materialById.set(copy.id, copy);
      this.#solidMaterialById[copy.id] = copy.solid ? 1 : 0;
      materialKeys.add(copy.key);
      return copy;
    });
    this.#materials = Object.freeze(materials);
  }

  /**
   * Conservative, nondecreasing upper bound for occupied world height in physical world units.
   * Cleared voxels remain represented so callers can safely avoid full-world height scans.
   */
  get occupiedHeightUpperBound(): number {
    return this.#occupiedHeightUpperBoundInVoxels * this.voxelSize;
  }

  getVoxel(x: number, y: number, z: number): MaterialId {
    if (
      !Number.isSafeInteger(x) ||
      !Number.isSafeInteger(y) ||
      !Number.isSafeInteger(z) ||
      x < 0 ||
      y < 0 ||
      z < 0 ||
      x >= this.dimensions.x ||
      y >= this.dimensions.y ||
      z >= this.dimensions.z
    ) {
      return 0;
    }

    const size = this.chunkSize;
    const chunk = this.#chunkAt(Math.floor(x / size), Math.floor(y / size), Math.floor(z / size));
    if (chunk === undefined) return 0;
    return chunk.materials[(x % size) + size * ((y % size) + size * (z % size))];
  }

  getMaterial(id: MaterialId): Readonly<MaterialDefinition> | undefined {
    return this.#materialById.get(id);
  }

  isSolidMaterial(id: MaterialId): boolean {
    return Number.isInteger(id) && this.#solidMaterialById[id] === 1;
  }

  getColumnSurfaceHeight(voxelX: number, voxelZ: number): number | undefined {
    if (
      !Number.isSafeInteger(voxelX) ||
      !Number.isSafeInteger(voxelZ) ||
      voxelX < 0 ||
      voxelZ < 0 ||
      voxelX >= this.dimensions.x ||
      voxelZ >= this.dimensions.z
    ) {
      return undefined;
    }

    const size = this.chunkSize;
    const chunkX = Math.floor(voxelX / size);
    const chunkZ = Math.floor(voxelZ / size);
    const cacheKey = chunkX + this.#horizontalChunkCount * chunkZ;
    let columns = this.#surfaceByHorizontalChunk.get(cacheKey);
    if (columns === undefined) {
      columns = new Uint16Array(size ** 2);
      columns.fill(SURFACE_UNCOMPUTED);
      this.#surfaceByHorizontalChunk.set(cacheKey, columns);
    }

    const index = (voxelX % size) + size * (voxelZ % size);
    let height = columns[index];
    if (height === SURFACE_UNCOMPUTED) {
      height = this.#scanColumnSurfaceHeight(voxelX, voxelZ) ?? SURFACE_EMPTY;
      columns[index] = height;
    }
    return height === SURFACE_EMPTY ? undefined : height;
  }

  /** Lazy surface-cache allocation, kept separate from authoritative voxel memory statistics. */
  getSurfaceCacheBytes(): number {
    return this.#surfaceByHorizontalChunk.size * this.chunkSize ** 2 * Uint16Array.BYTES_PER_ELEMENT;
  }

  applyEdits(edits: readonly VoxelEdit[]): VoxelEditResult {
    const pendingByVoxel = new Map<number, PendingEdit>();

    for (const edit of edits) {
      if (!this.#isVoxelCoordinate(edit.coordinate)) {
        throw new RangeError(
          `Voxel edit coordinate (${edit.coordinate.x},${edit.coordinate.y},${edit.coordinate.z}) is outside world bounds.`,
        );
      }
      if (edit.materialId !== 0 && !this.#materialById.has(edit.materialId)) {
        throw new RangeError(`Voxel edit uses unknown material id ${edit.materialId}.`);
      }
      pendingByVoxel.set(this.#voxelIndex(edit.coordinate), {
        coordinate: { ...edit.coordinate },
        materialId: edit.materialId,
      });
    }

    const changed: PreparedEdit[] = [];
    for (const edit of pendingByVoxel.values()) {
      const chunkCoordinate = this.#chunkCoordinate(edit.coordinate);
      const key = chunkKey(chunkCoordinate);
      const localIndex = this.#localIndex(edit.coordinate);
      if ((this.#chunks.get(key)?.materials[localIndex] ?? 0) === edit.materialId) continue;
      changed.push({ ...edit, chunkCoordinate, chunkKey: key, localIndex });
    }
    if (changed.length === 0) {
      return { revision: this.#revision, changedVoxelCount: 0, changedChunks: [], dirtyChunks: [] };
    }

    const changedChunkKeys = new Set<ChunkKey>();
    const dirtyChunkKeys = new Set<ChunkKey>();
    for (const edit of changed) {
      changedChunkKeys.add(edit.chunkKey);
      dirtyChunkKeys.add(edit.chunkKey);
      this.#addBoundaryNeighbors(edit.coordinate, edit.chunkCoordinate, dirtyChunkKeys);
    }

    this.#revision += 1;
    for (const edit of changed) this.#writePreparedVoxel(edit);
    for (const key of dirtyChunkKeys) this.#chunkRevisions.set(key, this.#revision);

    return {
      revision: this.#revision,
      changedVoxelCount: changed.length,
      changedChunks: [...changedChunkKeys].sort(compareChunkKeys),
      dirtyChunks: [...dirtyChunkKeys].sort(compareChunkKeys),
    };
  }

  getChunks(): readonly ChunkKey[] {
    return [...this.#chunks.keys()].sort(compareChunkKeys);
  }

  /** Reports allocated chunk storage without scanning or sorting all world keys. */
  hasAllocatedChunk(key: ChunkKey): boolean {
    return this.#chunks.has(key);
  }

  /**
   * Visits occupied cells in one allocated chunk without exposing mutable chunk storage.
   * Bounds are global voxel coordinates with an exclusive maximum.
   */
  visitOccupiedVoxelsInChunk(
    key: ChunkKey,
    minimum: Readonly<VoxelCoordinate>,
    maximumExclusive: Readonly<VoxelCoordinate>,
    visitor: (x: number, y: number, z: number, materialId: MaterialId) => void,
  ): void {
    for (const axis of ['x', 'y', 'z'] as const) {
      if (!Number.isSafeInteger(minimum[axis]) || !Number.isSafeInteger(maximumExclusive[axis])) {
        throw new RangeError('Occupied voxel visit bounds must use safe integer coordinates.');
      }
    }
    const chunkCoordinate = parseChunkKey(key);
    if (chunkCoordinate === undefined || !this.#isChunkCoordinate(chunkCoordinate)) return;
    const chunk = this.#chunks.get(key);
    if (chunk === undefined || chunk.occupiedVoxels === 0) return;

    const size = this.chunkSize;
    const originX = chunkCoordinate.x * size;
    const originY = chunkCoordinate.y * size;
    const originZ = chunkCoordinate.z * size;
    const startX = Math.max(originX, minimum.x);
    const startY = Math.max(originY, minimum.y);
    const startZ = Math.max(originZ, minimum.z);
    const endX = Math.min(originX + size, this.dimensions.x, maximumExclusive.x);
    const endY = Math.min(originY + size, this.dimensions.y, maximumExclusive.y);
    const endZ = Math.min(originZ + size, this.dimensions.z, maximumExclusive.z);
    if (startX >= endX || startY >= endY || startZ >= endZ) return;

    for (let z = startZ; z < endZ; z += 1) {
      const localZ = z - originZ;
      for (let y = startY; y < endY; y += 1) {
        const rowOffset = size * (y - originY + size * localZ);
        for (let x = startX; x < endX; x += 1) {
          const materialId = chunk.materials[x - originX + rowOffset];
          if (materialId !== 0) visitor(x, y, z, materialId);
        }
      }
    }
  }

  getStats(): VoxelWorldStats {
    return {
      dimensions: this.dimensions,
      chunkCount: this.#chunks.size,
      allocatedVoxelBytes: this.#chunks.size * this.chunkSize ** 3,
      occupiedVoxels: this.#occupiedVoxels,
    };
  }

  getChunkRevision(key: ChunkKey): number | undefined {
    const coordinate = parseChunkKey(key);
    if (coordinate === undefined || !this.#isChunkCoordinate(coordinate)) return undefined;
    return this.#chunkRevisions.get(key) ?? 0;
  }

  captureMeshSnapshot(key: ChunkKey): ChunkMeshSnapshot | undefined {
    const coordinate = parseChunkKey(key);
    if (coordinate === undefined || !this.#isChunkCoordinate(coordinate)) return undefined;

    const size = this.chunkSize;
    const paddedSize = size + 2;
    const paddedMaterials = new Uint8Array(paddedSize ** 3);
    const center = this.#chunkAt(coordinate.x, coordinate.y, coordinate.z);
    if (center !== undefined) this.#copyInterior(center, paddedMaterials);

    this.#copyXFace(
      this.#chunkAt(coordinate.x - 1, coordinate.y, coordinate.z),
      size - 1,
      0,
      paddedMaterials,
    );
    this.#copyXFace(
      this.#chunkAt(coordinate.x + 1, coordinate.y, coordinate.z),
      0,
      size + 1,
      paddedMaterials,
    );
    this.#copyYFace(
      this.#chunkAt(coordinate.x, coordinate.y - 1, coordinate.z),
      size - 1,
      0,
      paddedMaterials,
    );
    this.#copyYFace(
      this.#chunkAt(coordinate.x, coordinate.y + 1, coordinate.z),
      0,
      size + 1,
      paddedMaterials,
    );
    this.#copyZFace(
      this.#chunkAt(coordinate.x, coordinate.y, coordinate.z - 1),
      size - 1,
      0,
      paddedMaterials,
    );
    this.#copyZFace(
      this.#chunkAt(coordinate.x, coordinate.y, coordinate.z + 1),
      0,
      size + 1,
      paddedMaterials,
    );

    return {
      key,
      coordinate: Object.freeze({ ...coordinate }),
      chunkSize: size,
      voxelSize: this.voxelSize,
      revision: this.#chunkRevisions.get(key) ?? 0,
      paddedMaterials,
      materials: this.#materials,
    };
  }

  #validateDimensions(dimensions: Readonly<VoxelCoordinate>): void {
    for (const axis of ['x', 'y', 'z'] as const) {
      if (!isPositiveSafeInteger(dimensions[axis]) || dimensions[axis] > MAXIMUM_DIMENSIONS[axis]) {
        throw new RangeError(
          `Voxel world dimensions.${axis} must be a positive safe integer no greater than ${MAXIMUM_DIMENSIONS[axis]}.`,
        );
      }
    }
  }

  #isVoxelCoordinate(coordinate: Readonly<VoxelCoordinate>): boolean {
    return (
      Number.isSafeInteger(coordinate.x) &&
      Number.isSafeInteger(coordinate.y) &&
      Number.isSafeInteger(coordinate.z) &&
      coordinate.x >= 0 &&
      coordinate.y >= 0 &&
      coordinate.z >= 0 &&
      coordinate.x < this.dimensions.x &&
      coordinate.y < this.dimensions.y &&
      coordinate.z < this.dimensions.z
    );
  }

  #isChunkCoordinate(coordinate: Readonly<VoxelCoordinate>): boolean {
    return (
      coordinate.x < Math.ceil(this.dimensions.x / this.chunkSize) &&
      coordinate.y < Math.ceil(this.dimensions.y / this.chunkSize) &&
      coordinate.z < Math.ceil(this.dimensions.z / this.chunkSize)
    );
  }

  #chunkCoordinate(coordinate: Readonly<VoxelCoordinate>): Readonly<VoxelCoordinate> {
    return {
      x: Math.floor(coordinate.x / this.chunkSize),
      y: Math.floor(coordinate.y / this.chunkSize),
      z: Math.floor(coordinate.z / this.chunkSize),
    };
  }

  #localIndex(coordinate: Readonly<VoxelCoordinate>): number {
    const x = coordinate.x % this.chunkSize;
    const y = coordinate.y % this.chunkSize;
    const z = coordinate.z % this.chunkSize;
    return x + this.chunkSize * (y + this.chunkSize * z);
  }

  #voxelIndex(coordinate: Readonly<VoxelCoordinate>): number {
    return coordinate.x + this.dimensions.x * (coordinate.y + this.dimensions.y * coordinate.z);
  }

  #writePreparedVoxel(edit: PreparedEdit): void {
    let chunk = this.#chunks.get(edit.chunkKey);
    if (chunk === undefined) {
      chunk = { materials: new Uint8Array(this.chunkSize ** 3), occupiedVoxels: 0 };
      this.#chunks.set(edit.chunkKey, chunk);
    }

    const previousMaterialId = chunk.materials[edit.localIndex];
    chunk.materials[edit.localIndex] = edit.materialId;
    if (previousMaterialId === 0 && edit.materialId !== 0) {
      chunk.occupiedVoxels += 1;
      this.#occupiedVoxels += 1;
      this.#occupiedHeightUpperBoundInVoxels = Math.max(
        this.#occupiedHeightUpperBoundInVoxels,
        edit.coordinate.y + 1,
      );
    } else if (previousMaterialId !== 0 && edit.materialId === 0) {
      chunk.occupiedVoxels -= 1;
      this.#occupiedVoxels -= 1;
    }
    this.#invalidateSurfaceColumn(edit.coordinate.x, edit.coordinate.z);
  }

  #chunkAt(x: number, y: number, z: number): VoxelChunk | undefined {
    return this.#chunks.get(`${x},${y},${z}`);
  }

  #scanColumnSurfaceHeight(voxelX: number, voxelZ: number): number | undefined {
    const size = this.chunkSize;
    const chunkX = Math.floor(voxelX / size);
    const chunkZ = Math.floor(voxelZ / size);
    const localX = voxelX % size;
    const localZ = voxelZ % size;
    const maximumChunkY = Math.floor((this.dimensions.y - 1) / size);

    for (let chunkY = maximumChunkY; chunkY >= 0; chunkY -= 1) {
      const chunk = this.#chunkAt(chunkX, chunkY, chunkZ);
      if (chunk === undefined || chunk.occupiedVoxels === 0) continue;
      const maximumLocalY = Math.min(size - 1, this.dimensions.y - chunkY * size - 1);
      for (let localY = maximumLocalY; localY >= 0; localY -= 1) {
        const materialId = chunk.materials[localX + size * (localY + size * localZ)];
        if (this.#solidMaterialById[materialId] === 1) return chunkY * size + localY + 1;
      }
    }
    return undefined;
  }

  #invalidateSurfaceColumn(voxelX: number, voxelZ: number): void {
    const size = this.chunkSize;
    const chunkX = Math.floor(voxelX / size);
    const chunkZ = Math.floor(voxelZ / size);
    const columns = this.#surfaceByHorizontalChunk.get(chunkX + this.#horizontalChunkCount * chunkZ);
    if (columns !== undefined) columns[(voxelX % size) + size * (voxelZ % size)] = SURFACE_UNCOMPUTED;
  }

  #copyInterior(chunk: VoxelChunk, target: Uint8Array): void {
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let z = 0; z < size; z += 1) {
      for (let y = 0; y < size; y += 1) {
        const sourceOffset = size * (y + size * z);
        const targetOffset = 1 + paddedSize * (y + 1 + paddedSize * (z + 1));
        target.set(chunk.materials.subarray(sourceOffset, sourceOffset + size), targetOffset);
      }
    }
  }

  #copyXFace(chunk: VoxelChunk | undefined, sourceX: number, targetX: number, target: Uint8Array): void {
    if (chunk === undefined) return;
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let z = 0; z < size; z += 1) {
      for (let y = 0; y < size; y += 1) {
        target[targetX + paddedSize * (y + 1 + paddedSize * (z + 1))] =
          chunk.materials[sourceX + size * (y + size * z)];
      }
    }
  }

  #copyYFace(chunk: VoxelChunk | undefined, sourceY: number, targetY: number, target: Uint8Array): void {
    if (chunk === undefined) return;
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let z = 0; z < size; z += 1) {
      const sourceOffset = size * (sourceY + size * z);
      const targetOffset = 1 + paddedSize * (targetY + paddedSize * (z + 1));
      target.set(chunk.materials.subarray(sourceOffset, sourceOffset + size), targetOffset);
    }
  }

  #copyZFace(chunk: VoxelChunk | undefined, sourceZ: number, targetZ: number, target: Uint8Array): void {
    if (chunk === undefined) return;
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let y = 0; y < size; y += 1) {
      const sourceOffset = size * (y + size * sourceZ);
      const targetOffset = 1 + paddedSize * (y + 1 + paddedSize * targetZ);
      target.set(chunk.materials.subarray(sourceOffset, sourceOffset + size), targetOffset);
    }
  }

  #addBoundaryNeighbors(
    coordinate: Readonly<VoxelCoordinate>,
    chunkCoordinate: Readonly<VoxelCoordinate>,
    dirty: Set<ChunkKey>,
  ): void {
    for (const axis of ['x', 'y', 'z'] as const) {
      const local = coordinate[axis] % this.chunkSize;
      if (local === 0 && coordinate[axis] > 0) {
        dirty.add(chunkKey({ ...chunkCoordinate, [axis]: chunkCoordinate[axis] - 1 }));
      }
      if (local === this.chunkSize - 1 && coordinate[axis] + 1 < this.dimensions[axis]) {
        dirty.add(chunkKey({ ...chunkCoordinate, [axis]: chunkCoordinate[axis] + 1 }));
      }
    }
  }
}
