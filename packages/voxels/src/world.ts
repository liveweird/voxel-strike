import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';

import { VoxelChunkStore } from './chunk-store.js';
import { chunkKey, compareChunkKeys, parseChunkKey } from './coordinates.js';
import { encodeTerrainHeightfield } from './heightfield.js';
import type {
  ChunkKey,
  ChunkMeshSnapshot,
  ChunkPage,
  ChunkSize,
  MaterialId,
  TerrainHeightfield,
  VoxelEdit,
  VoxelEditResult,
  VoxelReadView,
  VoxelWorldOptions,
  VoxelWorldPages,
  VoxelWorldStats,
  VoxelSize,
  VoxelStreamingStats,
} from './types.js';

const DEFAULT_CHUNK_SIZE: ChunkSize = 16;
const DEFAULT_VOXEL_SIZE: VoxelSize = 1;
const MAXIMUM_DIMENSIONS = { x: 4096, y: 512, z: 4096 } as const;
const SURFACE_EMPTY = 0;
const SURFACE_UNCOMPUTED = 0xffff;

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

  #chunks: VoxelChunkStore;
  #chunkRevisions = new Map<ChunkKey, number>();
  readonly #materialById = new Map<MaterialId, Readonly<MaterialDefinition>>();
  readonly #solidMaterialById = new Uint8Array(256);
  readonly #materials: readonly MaterialDefinition[];
  readonly #surfaceByHorizontalChunk = new Map<number, Uint16Array>();
  readonly #horizontalChunkCount: number;
  #initializingTerrain = false;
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
    if (options.residentChunkLimit !== undefined && !isPositiveSafeInteger(options.residentChunkLimit)) {
      throw new RangeError('Voxel resident chunk limit must be a positive safe integer.');
    }
    this.#chunks = new VoxelChunkStore(this.chunkSize, options.residentChunkLimit);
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
    return this.#chunks.readVoxel(
      `${Math.floor(x / size)},${Math.floor(y / size)},${Math.floor(z / size)}`,
      (x % size) + size * ((y % size) + size * (z % size)),
    );
  }

  getMaterial(id: MaterialId): Readonly<MaterialDefinition> | undefined {
    return this.#materialById.get(id);
  }

  isSolidMaterial(id: MaterialId): boolean {
    return Number.isInteger(id) && this.#solidMaterialById[id] === 1;
  }

  getColumnSurfaceHeight(voxelX: number, voxelZ: number): number | undefined {
    if (!this.#isHorizontalVoxelCoordinate(voxelX, voxelZ)) return undefined;

    const size = this.chunkSize;
    const chunkX = Math.floor(voxelX / size);
    const chunkZ = Math.floor(voxelZ / size);
    const cacheKey = chunkX + this.#horizontalChunkCount * chunkZ;
    let columns = this.#surfaceByHorizontalChunk.get(cacheKey);
    if (columns === undefined) {
      columns = new Uint16Array(size ** 2);
      columns.fill(SURFACE_UNCOMPUTED);
      this.#surfaceByHorizontalChunk.set(cacheKey, columns);
      const surfaceLimit = this.#chunks.residentChunkLimit;
      if (surfaceLimit !== undefined && this.#surfaceByHorizontalChunk.size > surfaceLimit) {
        this.#surfaceByHorizontalChunk.delete(this.#surfaceByHorizontalChunk.keys().next().value!);
      }
    } else if (this.#chunks.residentChunkLimit !== undefined) {
      this.#surfaceByHorizontalChunk.delete(cacheKey);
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

  /** Samples the highest solid cell without changing chunk residency or the surface cache. */
  sampleSurface(voxelX: number, voxelZ: number): { height: number; materialId: MaterialId } | undefined {
    if (!this.#isHorizontalVoxelCoordinate(voxelX, voxelZ)) return undefined;
    const size = this.chunkSize;
    const chunkX = Math.floor(voxelX / size);
    const chunkZ = Math.floor(voxelZ / size);
    const localX = voxelX % size;
    const localZ = voxelZ % size;
    for (
      let chunkY = Math.floor((this.#occupiedHeightUpperBoundInVoxels - 1) / size);
      chunkY >= 0;
      chunkY -= 1
    ) {
      const originY = chunkY * size;
      const surface = this.#chunks.sampleSurface(
        `${chunkX},${chunkY},${chunkZ}`,
        localX,
        localZ,
        Math.min(size, this.dimensions.y - originY) - 1,
        this.#solidMaterialById,
      );
      if (surface !== undefined) return { height: originY + surface.height, materialId: surface.materialId };
    }
    return undefined;
  }

  /** Lazy surface-cache allocation, kept separate from authoritative voxel memory statistics. */
  getSurfaceCacheBytes(): number {
    return this.#surfaceByHorizontalChunk.size * this.chunkSize ** 2 * Uint16Array.BYTES_PER_ELEMENT;
  }

  /**
   * Builds terrain in horizontal chunk tiles. Each column starts as air and is reused
   * after the callback returns. The new terrain becomes visible on successful completion.
   * In a streaming world the optional heightfield callback can replace the column
   * callback for a complete horizontal tile. Heights are measured from world y=0.
   */
  initializeTerrain(
    fill: (x: number, z: number, column: Uint8Array) => void,
    heightfield?: (originX: number, originZ: number) => TerrainHeightfield | undefined,
  ): void {
    if (this.#chunks.size !== 0 || this.#initializingTerrain) {
      throw new Error('Voxel terrain initialization requires an empty world.');
    }
    if (heightfield !== undefined && this.#chunks.residentChunkLimit === undefined) {
      throw new Error('Voxel heightfield initialization requires a streaming world.');
    }

    const chunks = new VoxelChunkStore(this.chunkSize, this.#chunks.residentChunkLimit);
    const revisions = new Map<ChunkKey, number>();
    const revision = this.#revision + 1;
    const validMaterials = new Uint8Array(256);
    for (const id of this.#materialById.keys()) validMaterials[id] = 1;
    const column = new Uint8Array(this.dimensions.y);
    const size = this.chunkSize;
    let occupiedVoxels = 0;
    let occupiedHeight = 0;

    this.#initializingTerrain = true;
    try {
      for (let originZ = 0; originZ < this.dimensions.z; originZ += size) {
        for (let originX = 0; originX < this.dimensions.x; originX += size) {
          const endX = Math.min(originX + size, this.dimensions.x);
          const endZ = Math.min(originZ + size, this.dimensions.z);
          const tile =
            endX - originX === size && endZ - originZ === size ? heightfield?.(originX, originZ) : undefined;
          if (tile !== undefined) {
            const page = encodeTerrainHeightfield(tile, size, this.dimensions.y, validMaterials);
            const coordinate = { x: originX / size, y: 0, z: originZ / size };
            const key = chunkKey(coordinate);
            chunks.addHeightfield(key, page.data, page.occupiedVoxels);
            occupiedVoxels += page.occupiedVoxels;
            occupiedHeight = Math.max(occupiedHeight, page.maximumHeight);
            revisions.set(key, revision);
            this.#markHeightfieldNeighbors(coordinate, revisions, revision);
            continue;
          }
          const layers: ({ materials: Uint8Array; occupiedVoxels: number } | undefined)[] = [];
          for (let z = originZ; z < endZ; z += 1) {
            for (let x = originX; x < endX; x += 1) {
              column.fill(0);
              fill(x, z, column);
              const offset = x - originX + size ** 2 * (z - originZ);
              for (let y = 0; y < column.length; y += 1) {
                const material = column[y];
                if (material === 0) continue;
                if (validMaterials[material] !== 1) {
                  throw new RangeError(`Voxel terrain uses unknown material id ${material}.`);
                }
                const chunkY = Math.floor(y / size);
                const layer = (layers[chunkY] ??= {
                  materials: new Uint8Array(size ** 3),
                  occupiedVoxels: 0,
                });
                layer.materials[offset + size * (y % size)] = material;
                layer.occupiedVoxels += 1;
                occupiedHeight = Math.max(occupiedHeight, y + 1);
              }
            }
          }
          for (const [chunkY, layer] of layers.entries()) {
            if (layer === undefined) continue;
            const coordinate = { x: originX / size, y: chunkY, z: originZ / size };
            const key = chunkKey(coordinate);
            chunks.add(key, layer.materials, layer.occupiedVoxels);
            occupiedVoxels += layer.occupiedVoxels;
            revisions.set(key, revision);
            this.#markTerrainNeighbors(coordinate, layer.materials, revisions, revision);
          }
        }
      }
    } finally {
      this.#initializingTerrain = false;
    }

    if (occupiedVoxels === 0) return;
    this.#chunks = chunks;
    this.#chunkRevisions = revisions;
    this.#revision = revision;
    this.#occupiedVoxels = occupiedVoxels;
    this.#occupiedHeightUpperBoundInVoxels = occupiedHeight;
    this.#surfaceByHorizontalChunk.clear();
  }

  applyEdits(edits: readonly VoxelEdit[]): VoxelEditResult {
    if (this.#initializingTerrain)
      throw new Error('Voxel edits are unavailable during terrain initialization.');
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

    const pendingByChunk =
      this.#chunks.residentChunkLimit === undefined ? undefined : new Map<ChunkKey, PreparedEdit[]>();
    const changed: PreparedEdit[] = [];
    for (const edit of pendingByVoxel.values()) {
      const chunkCoordinate = this.#chunkCoordinate(edit.coordinate);
      const key = chunkKey(chunkCoordinate);
      const localIndex = this.#localIndex(edit.coordinate);
      if (pendingByChunk === undefined) {
        if ((this.#chunks.read(key)?.[localIndex] ?? 0) !== edit.materialId) {
          changed.push({ ...edit, chunkCoordinate, chunkKey: key, localIndex });
        }
        continue;
      }
      const prepared = { ...edit, chunkCoordinate, chunkKey: key, localIndex };
      const chunkEdits = pendingByChunk.get(key);
      if (chunkEdits === undefined) pendingByChunk.set(key, [prepared]);
      else chunkEdits.push(prepared);
    }

    if (pendingByChunk !== undefined) {
      for (const [key, chunkEdits] of pendingByChunk) {
        if (this.#chunks.isColdHeightfield(key)) {
          for (const edit of chunkEdits) {
            if (this.#chunks.readVoxel(key, edit.localIndex) !== edit.materialId) changed.push(edit);
          }
        } else {
          const materials = this.#chunks.read(key);
          for (const edit of chunkEdits) {
            if ((materials?.[edit.localIndex] ?? 0) !== edit.materialId) changed.push(edit);
          }
        }
      }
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

    const chunk = this.#chunks.readOccupied(key);
    if (chunk === undefined) return;
    for (let z = startZ; z < endZ; z += 1) {
      const localZ = z - originZ;
      for (let y = startY; y < endY; y += 1) {
        const rowOffset = size * (y - originY + size * localZ);
        for (let x = startX; x < endX; x += 1) {
          const materialId = chunk[x - originX + rowOffset];
          if (materialId !== 0) visitor(x, y, z, materialId);
        }
      }
    }
  }

  getStats(): VoxelWorldStats {
    return {
      dimensions: this.dimensions,
      chunkCount: this.#chunks.size,
      allocatedVoxelBytes: this.#chunks.allocatedBytes,
      occupiedVoxels: this.#occupiedVoxels,
    };
  }

  getStreamingStats(): VoxelStreamingStats | undefined {
    return this.#chunks.getStreamingStats();
  }

  /** Copies an encoded cold page so the caller can transfer it independently. */
  getChunkPage(key: ChunkKey): ChunkPage | undefined {
    return this.#chunks.getColdPage(key, this.#chunkRevisions.get(key) ?? 0);
  }

  /** Reserves residency for the trusted decoder's result if the page is still current and cold. */
  acceptChunkPage(key: ChunkKey, revision: number, materials: Uint8Array): boolean {
    if (revision !== (this.#chunkRevisions.get(key) ?? 0)) return false;
    return this.#chunks.acceptColdPage(key, materials);
  }

  /** Copies authoritative voxel state for a trusted off-thread handoff. */
  exportPages(): VoxelWorldPages {
    const stats = this.#chunks.getStreamingStats();
    if (stats === undefined) throw new Error('Voxel page export requires a streaming world.');
    return {
      options: {
        dimensions: { ...this.dimensions },
        chunkSize: this.chunkSize,
        voxelSize: this.voxelSize,
        residentChunkLimit: stats.residentChunkLimit,
        materials: this.#materials.map((material) => ({ ...material, color: { ...material.color } })),
      },
      chunks: this.#chunks.exportPages((key) => this.#chunkRevisions.get(key) ?? 0),
      chunkRevisions: [...this.#chunkRevisions],
      revision: this.#revision,
      occupiedHeightUpperBoundInVoxels: this.#occupiedHeightUpperBoundInVoxels,
      evictions: stats.evictions,
      prefetchHits: stats.prefetchHits,
    };
  }

  /** Restores a trusted snapshot with all pages cold and their authoritative revisions intact. */
  static fromPages(snapshot: VoxelWorldPages): VoxelWorld {
    const world = new VoxelWorld(snapshot.options);
    world.#chunks.importPages(snapshot.chunks);
    world.#chunks.restoreStreamingCounters(snapshot.evictions, snapshot.prefetchHits);
    world.#chunkRevisions = new Map(snapshot.chunkRevisions);
    world.#revision = snapshot.revision;
    world.#occupiedHeightUpperBoundInVoxels = snapshot.occupiedHeightUpperBoundInVoxels;
    world.#occupiedVoxels = snapshot.chunks.reduce((count, chunk) => count + chunk.occupiedVoxels, 0);
    return world;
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

  #isHorizontalVoxelCoordinate(x: number, z: number): boolean {
    return (
      Number.isSafeInteger(x) &&
      Number.isSafeInteger(z) &&
      x >= 0 &&
      z >= 0 &&
      x < this.dimensions.x &&
      z < this.dimensions.z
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
    const previousMaterialId = this.#chunks.write(edit.chunkKey, edit.localIndex, edit.materialId);
    if (previousMaterialId === 0 && edit.materialId !== 0) {
      this.#occupiedVoxels += 1;
      this.#occupiedHeightUpperBoundInVoxels = Math.max(
        this.#occupiedHeightUpperBoundInVoxels,
        edit.coordinate.y + 1,
      );
    } else if (previousMaterialId !== 0 && edit.materialId === 0) {
      this.#occupiedVoxels -= 1;
    }
    this.#invalidateSurfaceColumn(edit.coordinate.x, edit.coordinate.z);
  }

  #chunkAt(x: number, y: number, z: number): Uint8Array | undefined {
    return this.#chunks.readOccupied(`${x},${y},${z}`);
  }

  #scanColumnSurfaceHeight(voxelX: number, voxelZ: number): number | undefined {
    const size = this.chunkSize;
    const chunkX = Math.floor(voxelX / size);
    const chunkZ = Math.floor(voxelZ / size);
    const localX = voxelX % size;
    const localZ = voxelZ % size;
    const maximumChunkY = Math.floor((this.dimensions.y - 1) / size);
    const streaming = this.#chunks.residentChunkLimit !== undefined;

    for (let chunkY = maximumChunkY; chunkY >= 0; chunkY -= 1) {
      const key = `${chunkX},${chunkY},${chunkZ}`;
      const maximumLocalY = Math.min(size - 1, this.dimensions.y - chunkY * size - 1);
      if (streaming && this.#chunks.isColdHeightfield(key)) {
        const surface = this.#chunks.sampleSurface(
          key,
          localX,
          localZ,
          maximumLocalY,
          this.#solidMaterialById,
        );
        if (surface !== undefined) return chunkY * size + surface.height;
        continue;
      }
      const chunk = this.#chunks.readOccupied(key);
      if (chunk === undefined) continue;
      for (let localY = maximumLocalY; localY >= 0; localY -= 1) {
        const materialId = chunk[localX + size * (localY + size * localZ)];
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

  #copyInterior(chunk: Uint8Array, target: Uint8Array): void {
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let z = 0; z < size; z += 1) {
      for (let y = 0; y < size; y += 1) {
        const sourceOffset = size * (y + size * z);
        const targetOffset = 1 + paddedSize * (y + 1 + paddedSize * (z + 1));
        target.set(chunk.subarray(sourceOffset, sourceOffset + size), targetOffset);
      }
    }
  }

  #copyXFace(chunk: Uint8Array | undefined, sourceX: number, targetX: number, target: Uint8Array): void {
    if (chunk === undefined) return;
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let z = 0; z < size; z += 1) {
      for (let y = 0; y < size; y += 1) {
        target[targetX + paddedSize * (y + 1 + paddedSize * (z + 1))] =
          chunk[sourceX + size * (y + size * z)];
      }
    }
  }

  #copyYFace(chunk: Uint8Array | undefined, sourceY: number, targetY: number, target: Uint8Array): void {
    if (chunk === undefined) return;
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let z = 0; z < size; z += 1) {
      const sourceOffset = size * (sourceY + size * z);
      const targetOffset = 1 + paddedSize * (targetY + paddedSize * (z + 1));
      target.set(chunk.subarray(sourceOffset, sourceOffset + size), targetOffset);
    }
  }

  #copyZFace(chunk: Uint8Array | undefined, sourceZ: number, targetZ: number, target: Uint8Array): void {
    if (chunk === undefined) return;
    const size = this.chunkSize;
    const paddedSize = size + 2;
    for (let y = 0; y < size; y += 1) {
      const sourceOffset = size * (y + size * sourceZ);
      const targetOffset = 1 + paddedSize * (y + 1 + paddedSize * targetZ);
      target.set(chunk.subarray(sourceOffset, sourceOffset + size), targetOffset);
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

  #markTerrainNeighbors(
    coordinate: Readonly<VoxelCoordinate>,
    materials: Uint8Array,
    revisions: Map<ChunkKey, number>,
    revision: number,
  ): void {
    const size = this.chunkSize;
    for (const [axis, stride, innerStride, outerStride] of [
      ['x', 1, size, size ** 2],
      ['y', size, 1, size ** 2],
      ['z', size ** 2, 1, size],
    ] as const) {
      for (const sign of [-1, 1]) {
        const index = coordinate[axis] + sign;
        if (index < 0 || index * size >= this.dimensions[axis]) continue;
        const offset = sign < 0 ? 0 : (size - 1) * stride;
        if (this.#isOccupiedFace(materials, offset, innerStride, outerStride)) {
          revisions.set(chunkKey({ ...coordinate, [axis]: index }), revision);
        }
      }
    }
  }

  #markHeightfieldNeighbors(
    coordinate: Readonly<VoxelCoordinate>,
    revisions: Map<ChunkKey, number>,
    revision: number,
  ): void {
    // Every horizontal edge has occupied columns. The tile is below the upper face and rests on y=0.
    for (const axis of ['x', 'z'] as const) {
      for (const sign of [-1, 1]) {
        const index = coordinate[axis] + sign;
        if (index >= 0 && index * this.chunkSize < this.dimensions[axis]) {
          revisions.set(chunkKey({ ...coordinate, [axis]: index }), revision);
        }
      }
    }
  }

  #isOccupiedFace(materials: Uint8Array, offset: number, innerStride: number, outerStride: number): boolean {
    for (let outer = 0; outer < this.chunkSize; outer += 1) {
      const row = offset + outer * outerStride;
      for (let inner = 0; inner < this.chunkSize; inner += 1) {
        if (materials[row + inner * innerStride] !== 0) return true;
      }
    }
    return false;
  }
}
