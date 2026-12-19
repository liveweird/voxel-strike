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
} from './types.js';

const DEFAULT_CHUNK_SIZE: ChunkSize = 16;
const MAXIMUM_DIMENSIONS = { x: 4096, y: 512, z: 4096 } as const;

interface VoxelChunk {
  readonly materials: Uint8Array;
  occupiedVoxels: number;
}

interface PendingEdit {
  readonly coordinate: Readonly<VoxelCoordinate>;
  readonly materialId: MaterialId;
}

const isPositiveSafeInteger = (value: number): boolean => Number.isSafeInteger(value) && value > 0;

const freezeMaterial = (material: MaterialDefinition): Readonly<MaterialDefinition> =>
  Object.freeze({ ...material, color: Object.freeze({ ...material.color }) });

export class VoxelWorld implements VoxelReadView {
  readonly dimensions: Readonly<VoxelCoordinate>;
  readonly chunkSize: ChunkSize;

  readonly #chunks = new Map<ChunkKey, VoxelChunk>();
  readonly #chunkRevisions = new Map<ChunkKey, number>();
  readonly #materialById = new Map<MaterialId, Readonly<MaterialDefinition>>();
  readonly #materials: readonly MaterialDefinition[];
  #occupiedVoxels = 0;
  #revision = 0;

  constructor(options: VoxelWorldOptions) {
    this.#validateDimensions(options.dimensions);
    this.dimensions = Object.freeze({ ...options.dimensions });

    this.chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
    if (this.chunkSize !== 16 && this.chunkSize !== 32) {
      throw new RangeError('Voxel chunk size must be 16 or 32.');
    }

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
      materialKeys.add(copy.key);
      return copy;
    });
    this.#materials = Object.freeze(materials);
  }

  getVoxel(x: number, y: number, z: number): MaterialId {
    if (!this.#isVoxelCoordinate({ x, y, z })) return 0;

    const coordinate = { x, y, z };
    const chunkCoordinate = this.#chunkCoordinate(coordinate);
    const chunk = this.#chunks.get(chunkKey(chunkCoordinate));
    if (chunk === undefined) return 0;

    return chunk.materials[this.#localIndex(coordinate)];
  }

  getMaterial(id: MaterialId): Readonly<MaterialDefinition> | undefined {
    return this.#materialById.get(id);
  }

  isSolidMaterial(id: MaterialId): boolean {
    return this.#materialById.get(id)?.solid ?? false;
  }

  applyEdits(edits: readonly VoxelEdit[]): VoxelEditResult {
    const pendingByVoxel = new Map<string, PendingEdit>();

    for (const edit of edits) {
      if (!this.#isVoxelCoordinate(edit.coordinate)) {
        throw new RangeError(
          `Voxel edit coordinate (${edit.coordinate.x},${edit.coordinate.y},${edit.coordinate.z}) is outside world bounds.`,
        );
      }
      if (edit.materialId !== 0 && !this.#materialById.has(edit.materialId)) {
        throw new RangeError(`Voxel edit uses unknown material id ${edit.materialId}.`);
      }
      pendingByVoxel.set(chunkKey(edit.coordinate), {
        coordinate: { ...edit.coordinate },
        materialId: edit.materialId,
      });
    }

    const changed = [...pendingByVoxel.values()].filter(
      (edit) => this.getVoxel(edit.coordinate.x, edit.coordinate.y, edit.coordinate.z) !== edit.materialId,
    );
    if (changed.length === 0) {
      return { revision: this.#revision, changedVoxelCount: 0, changedChunks: [], dirtyChunks: [] };
    }

    const changedChunkKeys = new Set<ChunkKey>();
    const dirtyChunkKeys = new Set<ChunkKey>();
    for (const edit of changed) {
      const chunkCoordinate = this.#chunkCoordinate(edit.coordinate);
      const key = chunkKey(chunkCoordinate);
      changedChunkKeys.add(key);
      dirtyChunkKeys.add(key);
      this.#addBoundaryNeighbors(edit.coordinate, chunkCoordinate, dirtyChunkKeys);
    }

    this.#revision += 1;
    for (const edit of changed) this.#writeVoxel(edit.coordinate, edit.materialId);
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
    const origin = {
      x: coordinate.x * size,
      y: coordinate.y * size,
      z: coordinate.z * size,
    };

    for (let z = 0; z < size; z += 1) {
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          paddedMaterials[this.#paddedIndex(x + 1, y + 1, z + 1)] = this.getVoxel(
            origin.x + x,
            origin.y + y,
            origin.z + z,
          );
        }
      }
    }

    for (let first = 0; first < size; first += 1) {
      for (let second = 0; second < size; second += 1) {
        paddedMaterials[this.#paddedIndex(0, first + 1, second + 1)] = this.getVoxel(
          origin.x - 1,
          origin.y + first,
          origin.z + second,
        );
        paddedMaterials[this.#paddedIndex(size + 1, first + 1, second + 1)] = this.getVoxel(
          origin.x + size,
          origin.y + first,
          origin.z + second,
        );

        paddedMaterials[this.#paddedIndex(first + 1, 0, second + 1)] = this.getVoxel(
          origin.x + first,
          origin.y - 1,
          origin.z + second,
        );
        paddedMaterials[this.#paddedIndex(first + 1, size + 1, second + 1)] = this.getVoxel(
          origin.x + first,
          origin.y + size,
          origin.z + second,
        );

        paddedMaterials[this.#paddedIndex(first + 1, second + 1, 0)] = this.getVoxel(
          origin.x + first,
          origin.y + second,
          origin.z - 1,
        );
        paddedMaterials[this.#paddedIndex(first + 1, second + 1, size + 1)] = this.getVoxel(
          origin.x + first,
          origin.y + second,
          origin.z + size,
        );
      }
    }

    return {
      key,
      coordinate: Object.freeze({ ...coordinate }),
      chunkSize: size,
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

  #paddedIndex(x: number, y: number, z: number): number {
    const paddedSize = this.chunkSize + 2;
    return x + paddedSize * (y + paddedSize * z);
  }

  #writeVoxel(coordinate: Readonly<VoxelCoordinate>, materialId: MaterialId): void {
    const key = chunkKey(this.#chunkCoordinate(coordinate));
    let chunk = this.#chunks.get(key);
    if (chunk === undefined) {
      chunk = { materials: new Uint8Array(this.chunkSize ** 3), occupiedVoxels: 0 };
      this.#chunks.set(key, chunk);
    }

    const index = this.#localIndex(coordinate);
    const previousMaterialId = chunk.materials[index];
    chunk.materials[index] = materialId;
    if (previousMaterialId === 0 && materialId !== 0) {
      chunk.occupiedVoxels += 1;
      this.#occupiedVoxels += 1;
    } else if (previousMaterialId !== 0 && materialId === 0) {
      chunk.occupiedVoxels -= 1;
      this.#occupiedVoxels -= 1;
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
