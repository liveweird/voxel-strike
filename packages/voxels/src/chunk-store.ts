import {
  materializeTerrainHeightfield,
  readHeightfieldVoxel,
  sampleHeightfieldSurface,
} from './heightfield.js';
import type { ChunkKey, ChunkPage, ChunkSize, MaterialId, VoxelStreamingStats } from './types.js';

type EncodedChunk = Pick<ChunkPage, 'encoding' | 'data'>;

interface VoxelChunk {
  materials?: Uint8Array;
  encoded?: EncodedChunk;
  occupiedVoxels: number;
}

/** Runs store a material byte followed by a little-endian 16-bit count. */
function encodeChunk(materials: Uint8Array): EncodedChunk {
  const runs = new Uint8Array(materials.length);
  let write = 0;
  let start = 0;
  while (start < materials.length) {
    const material = materials[start];
    let end = start + 1;
    while (end < materials.length && materials[end] === material) end += 1;
    if (write + 3 >= runs.length) return { encoding: 'raw', data: materials };
    const count = end - start;
    runs[write++] = material;
    runs[write++] = count & 0xff;
    runs[write++] = count >>> 8;
    start = end;
  }
  return { encoding: 'rle', data: runs.slice(0, write) };
}

function decodeChunk(page: EncodedChunk, size: ChunkSize): Uint8Array {
  if (page.encoding === 'heightfield') return materializeTerrainHeightfield(page.data, size);
  const length = size ** 3;
  if (page.encoding === 'raw') {
    if (page.data.length !== length) throw new RangeError('Invalid raw voxel chunk length.');
    return page.data.slice();
  }

  const materials = new Uint8Array(length);
  let offset = 0;
  for (let index = 0; index + 2 < page.data.length; index += 3) {
    const count = page.data[index + 1] + (page.data[index + 2] << 8);
    if (count === 0 || offset + count > length) throw new RangeError('Invalid voxel chunk run length.');
    materials.fill(page.data[index], offset, offset + count);
    offset += count;
  }
  if (offset !== length || page.data.length % 3 !== 0) throw new RangeError('Incomplete voxel chunk runs.');
  return materials;
}

export function decodeChunkPage(page: ChunkPage): Uint8Array {
  return decodeChunk(page, page.chunkSize);
}

export class VoxelChunkStore {
  readonly #chunks = new Map<ChunkKey, VoxelChunk>();
  readonly #resident = new Map<ChunkKey, VoxelChunk>();
  readonly #chunkVolume: number;
  #mostRecent: ChunkKey | undefined;
  #compressedBytes = 0;
  #evictions = 0;
  #prefetchHits = 0;

  constructor(
    readonly chunkSize: ChunkSize,
    readonly residentChunkLimit?: number,
  ) {
    this.#chunkVolume = chunkSize ** 3;
  }

  get size(): number {
    return this.#chunks.size;
  }

  get allocatedBytes(): number {
    const denseChunks = this.residentChunkLimit === undefined ? this.#chunks.size : this.#resident.size;
    return denseChunks * this.#chunkVolume + this.#compressedBytes;
  }

  keys(): IterableIterator<ChunkKey> {
    return this.#chunks.keys();
  }

  has(key: ChunkKey): boolean {
    return this.#chunks.has(key);
  }

  read(key: ChunkKey): Uint8Array | undefined {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined) return undefined;
    return this.#readChunk(key, chunk);
  }

  readVoxel(key: ChunkKey, index: number): MaterialId {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined) return 0;
    if (chunk.materials === undefined && chunk.encoded?.encoding === 'heightfield') {
      return readHeightfieldVoxel(chunk.encoded.data, this.chunkSize, index);
    }
    return this.#readChunk(key, chunk)[index];
  }

  isColdHeightfield(key: ChunkKey): boolean {
    const chunk = this.#chunks.get(key);
    return chunk?.materials === undefined && chunk?.encoded?.encoding === 'heightfield';
  }

  readOccupied(key: ChunkKey): Uint8Array | undefined {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined || chunk.occupiedVoxels === 0) return undefined;
    return this.#readChunk(key, chunk);
  }

  sampleSurface(
    key: ChunkKey,
    localX: number,
    localZ: number,
    maximumLocalY: number,
    solidMaterials: Uint8Array,
  ): { height: number; materialId: MaterialId } | undefined {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined || chunk.occupiedVoxels === 0) return undefined;
    const size = this.chunkSize;
    const bottom = localX + size ** 2 * localZ;
    const top = bottom + maximumLocalY * size;
    const dense = chunk.materials ?? (chunk.encoded?.encoding === 'raw' ? chunk.encoded.data : undefined);
    if (dense !== undefined) {
      for (let cell = top; cell >= bottom; cell -= size) {
        const materialId = dense[cell];
        if (solidMaterials[materialId] === 1) return { height: (cell - bottom) / size + 1, materialId };
      }
      return undefined;
    }

    const encoded = chunk.encoded!;
    if (encoded.encoding === 'heightfield') {
      return sampleHeightfieldSurface(encoded.data, localX + size * localZ, maximumLocalY, solidMaterials);
    }
    const runs = encoded.data;
    let start = this.#chunkVolume;
    for (let run = runs.length - 3; run >= 0; run -= 3) {
      const end = start;
      start -= runs[run + 1] + (runs[run + 2] << 8);
      if (start > top) continue;
      if (end <= bottom) break;
      const materialId = runs[run];
      if (solidMaterials[materialId] !== 1) continue;
      const localY = Math.min(maximumLocalY, Math.floor((end - 1 - bottom) / size));
      if (bottom + localY * size >= start) return { height: localY + 1, materialId };
    }
    return undefined;
  }

  add(key: ChunkKey, materials: Uint8Array, occupiedVoxels: number): VoxelChunk {
    const chunk: VoxelChunk = { materials, occupiedVoxels };
    this.#chunks.set(key, chunk);
    this.#touch(key, chunk);
    return chunk;
  }

  addHeightfield(key: ChunkKey, data: Uint8Array, occupiedVoxels: number): void {
    this.#chunks.set(key, { encoded: { encoding: 'heightfield', data }, occupiedVoxels });
    this.#compressedBytes += data.byteLength;
  }

  write(key: ChunkKey, index: number, materialId: MaterialId): MaterialId {
    const chunk = this.#chunks.get(key) ?? this.add(key, new Uint8Array(this.#chunkVolume), 0);
    const materials = this.#readChunk(key, chunk);
    const previous = materials[index];
    materials[index] = materialId;
    this.#forgetEncoding(chunk);
    if (previous === 0 && materialId !== 0) chunk.occupiedVoxels += 1;
    if (previous !== 0 && materialId === 0) chunk.occupiedVoxels -= 1;
    return previous;
  }

  getColdPage(key: ChunkKey, revision: number): ChunkPage | undefined {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined || chunk.materials !== undefined) return undefined;
    const encoded = chunk.encoded!;
    return {
      key,
      revision,
      chunkSize: this.chunkSize,
      encoding: encoded.encoding,
      data: encoded.data.slice(),
    };
  }

  acceptColdPage(key: ChunkKey, materials: Uint8Array): boolean {
    const chunk = this.#chunks.get(key);
    if (chunk === undefined || chunk.materials !== undefined || materials.length !== this.#chunkVolume) {
      return false;
    }
    chunk.materials = materials.slice();
    if (chunk.encoded?.encoding === 'raw') this.#forgetEncoding(chunk);
    this.#touch(key, chunk);
    this.#prefetchHits += 1;
    return true;
  }

  exportPages(getRevision: (key: ChunkKey) => number): (ChunkPage & { occupiedVoxels: number })[] {
    return [...this.#chunks].map(([key, chunk]) => {
      const encoded = chunk.encoded ?? encodeChunk(chunk.materials!);
      return {
        key,
        revision: getRevision(key),
        chunkSize: this.chunkSize,
        encoding: encoded.encoding,
        data: encoded.data.slice(),
        occupiedVoxels: chunk.occupiedVoxels,
      };
    });
  }

  importPages(pages: readonly (ChunkPage & { readonly occupiedVoxels: number })[]): void {
    for (const { key, encoding, data, occupiedVoxels } of pages) {
      this.#chunks.set(key, { encoded: { encoding, data: data.slice() }, occupiedVoxels });
      this.#compressedBytes += data.byteLength;
    }
  }

  getStreamingStats(): VoxelStreamingStats | undefined {
    if (this.residentChunkLimit === undefined) return undefined;
    return {
      residentChunks: this.#resident.size,
      residentChunkLimit: this.residentChunkLimit,
      compressedBytes: this.#compressedBytes,
      evictions: this.#evictions,
      prefetchHits: this.#prefetchHits,
    };
  }

  restoreStreamingCounters(evictions: number, prefetchHits: number): void {
    this.#evictions = evictions;
    this.#prefetchHits = prefetchHits;
  }

  #readChunk(key: ChunkKey, chunk: VoxelChunk): Uint8Array {
    if (chunk.materials === undefined) {
      const encoded = chunk.encoded!;
      if (encoded.encoding === 'raw') {
        chunk.materials = encoded.data;
        this.#forgetEncoding(chunk);
      } else {
        chunk.materials = decodeChunk(encoded, this.chunkSize);
      }
    }
    this.#touch(key, chunk);
    return chunk.materials;
  }

  #touch(key: ChunkKey, chunk: VoxelChunk): void {
    if (this.residentChunkLimit === undefined || key === this.#mostRecent) return;
    this.#resident.delete(key);
    this.#resident.set(key, chunk);
    this.#mostRecent = key;
    if (this.#resident.size <= this.residentChunkLimit) return;

    const [evictedKey, evicted] = this.#resident.entries().next().value!;
    if (evicted.encoded === undefined) {
      evicted.encoded = encodeChunk(evicted.materials!);
      this.#compressedBytes += evicted.encoded.data.byteLength;
    }
    delete evicted.materials;
    this.#resident.delete(evictedKey);
    this.#evictions += 1;
  }

  #forgetEncoding(chunk: VoxelChunk): void {
    if (chunk.encoded === undefined) return;
    this.#compressedBytes -= chunk.encoded.data.byteLength;
    delete chunk.encoded;
  }
}
