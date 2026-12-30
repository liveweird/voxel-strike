import type { ChunkPage } from '@voxel-strike/voxels';

interface TerrainPrefetchSource {
  getChunkPage(key: string): ChunkPage | undefined;
  acceptChunkPage(key: string, revision: number, materials: Uint8Array): boolean;
}

export interface TerrainPrefetchRequest {
  readonly id: number;
  readonly page: ChunkPage;
}

export interface TerrainPrefetchResult {
  readonly id: number;
  readonly key: string;
  readonly revision: number;
  readonly materials: Uint8Array;
}

interface PendingPage {
  readonly id: number;
  readonly revision: number;
  wanted: boolean;
}

export const MAX_TERRAIN_PREFETCH_KEYS = 64;
const MAX_IN_FLIGHT = 4;

/** Warms cold chunk pages without making a frame wait for the worker. */
export class TerrainPrefetch {
  readonly #inFlight = new Map<string, PendingPage>();
  #queue: string[] = [];
  #nextId = 0;
  #worker: Worker | undefined;
  #disabled = false;

  constructor(private readonly source: TerrainPrefetchSource) {}

  prefetchChunks(keys: readonly string[]): void {
    if (this.#disabled) return;
    const wanted = new Set(keys.slice(0, MAX_TERRAIN_PREFETCH_KEYS));
    // Keep canceled requests in the worker limit until their responses arrive.
    for (const [key, pending] of this.#inFlight) {
      if (!wanted.has(key)) pending.wanted = false;
    }
    this.#queue = [...wanted].filter((key) => !this.#inFlight.get(key)?.wanted);
    if (this.#queue.length === 0) return;

    if (!this.#worker) {
      try {
        this.#worker = new Worker(new URL('./terrain-prefetch.worker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        this.dispose();
        return;
      }
      this.#worker.onmessage = (event: MessageEvent<TerrainPrefetchResult>) => this.#receive(event.data);
      this.#worker.onerror = (event) => {
        event.preventDefault();
        this.dispose();
      };
      this.#worker.onmessageerror = () => this.dispose();
    }
    this.#pump();
  }

  dispose(): void {
    this.#disabled = true;
    this.#worker?.terminate();
    this.#worker = undefined;
    this.#queue = [];
    this.#inFlight.clear();
  }

  #receive(result: TerrainPrefetchResult): void {
    const pending = this.#inFlight.get(result.key);
    if (!pending || pending.id !== result.id || pending.revision !== result.revision) return;
    this.#inFlight.delete(result.key);
    if (pending.wanted) {
      this.source.acceptChunkPage(result.key, result.revision, result.materials);
    }
    this.#pump();
  }

  #pump(): void {
    const worker = this.#worker;
    if (!worker) return;
    while (this.#inFlight.size < MAX_IN_FLIGHT) {
      const index = this.#queue.findIndex((key) => !this.#inFlight.has(key));
      if (index < 0) return;
      const [key] = this.#queue.splice(index, 1);
      const page = this.source.getChunkPage(key);
      if (!page) continue;
      const id = this.#nextId++;
      this.#inFlight.set(key, { id, revision: page.revision, wanted: true });
      const request: TerrainPrefetchRequest = { id, page };
      try {
        // The source gives the worker its own copy of the authoritative page.
        worker.postMessage(request, page.data.buffer instanceof ArrayBuffer ? [page.data.buffer] : []);
      } catch {
        this.dispose();
        return;
      }
    }
  }
}
