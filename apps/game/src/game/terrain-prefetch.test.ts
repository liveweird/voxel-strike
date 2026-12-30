import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChunkPage } from '@voxel-strike/voxels';
import { TerrainPrefetch, type TerrainPrefetchRequest, type TerrainPrefetchResult } from './terrain-prefetch';

class FakeWorker {
  static readonly instances: FakeWorker[] = [];
  readonly posted: TerrainPrefetchRequest[] = [];
  onmessage: ((event: { data: TerrainPrefetchResult }) => void) | undefined;
  onerror: ((event: Event) => void) | undefined;
  terminate = vi.fn();

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(request: TerrainPrefetchRequest, transfer: Transferable[]): void {
    this.posted.push(structuredClone(request, { transfer }));
  }

  finish(index: number): void {
    const { id, page } = this.posted[index];
    this.onmessage?.({
      data: { id, key: page.key, revision: page.revision, materials: new Uint8Array([page.revision]) },
    });
  }
}

function fixture() {
  const revisions = new Map<string, number>();
  const accepted = new Map<string, number>();
  const getChunkPage = vi.fn((key: string): ChunkPage | undefined => {
    if (key === 'already-hot') return undefined;
    const revision = revisions.get(key) ?? 1;
    return { key, revision, chunkSize: 16, encoding: 'raw', data: new Uint8Array([revision]) };
  });
  const acceptChunkPage = vi.fn((key: string, revision: number, materials: Uint8Array) => {
    if (revision !== (revisions.get(key) ?? 1)) return false;
    accepted.set(key, materials[0]);
    return true;
  });
  return {
    prefetch: new TerrainPrefetch({ getChunkPage, acceptChunkPage }),
    revisions,
    accepted,
    getChunkPage,
    acceptChunkPage,
  };
}

afterEach(() => {
  FakeWorker.instances.length = 0;
  vi.unstubAllGlobals();
});

describe('TerrainPrefetch', () => {
  it('ships only cold pages and fills worker slots in priority order', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const f = fixture();
    f.prefetch.prefetchChunks(['already-hot', 'a', 'b', 'c', 'd', 'e', 'e', 'f']);
    const [worker] = FakeWorker.instances;
    const postedKeys = () => worker.posted.map(({ page }) => page.key);
    expect(postedKeys()).toEqual(['a', 'b', 'c', 'd']);
    expect(f.getChunkPage).toHaveBeenCalledTimes(5);
    expect(worker.posted[0].page.data).toEqual(new Uint8Array([1]));

    worker.finish(1);
    expect(postedKeys()).toEqual(['a', 'b', 'c', 'd', 'e']);
    worker.finish(0);
    expect(postedKeys()).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(f.accepted).toEqual(
      new Map([
        ['b', 1],
        ['a', 1],
      ]),
    );
  });

  it('replaces queued work at a camera turn and discards a request that leaves then reenters', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const f = fixture();
    f.prefetch.prefetchChunks(['a', 'b', 'c', 'd', 'discard-queued']);
    const [worker] = FakeWorker.instances;
    f.prefetch.prefetchChunks(['c', 'leading']);
    f.prefetch.prefetchChunks(['a', 'c', 'leading']);
    worker.finish(0);
    expect(worker.posted[4].page.key).toBe('a');
    expect(f.acceptChunkPage).not.toHaveBeenCalled();

    worker.finish(0);
    expect(f.acceptChunkPage).not.toHaveBeenCalled();
    worker.finish(4);
    expect(worker.posted[5].page.key).toBe('leading');
    worker.finish(2);
    expect(f.accepted).toEqual(
      new Map([
        ['a', 1],
        ['c', 1],
      ]),
    );
    expect(f.getChunkPage).not.toHaveBeenCalledWith('discard-queued');
  });

  it('passes the captured revision to the authoritative source when terrain is edited', () => {
    vi.stubGlobal('Worker', FakeWorker);
    const f = fixture();
    f.prefetch.prefetchChunks(['edited']);
    const [worker] = FakeWorker.instances;
    f.revisions.set('edited', 2);
    worker.finish(0);
    expect(f.acceptChunkPage).toHaveBeenCalledWith('edited', 1, new Uint8Array([1]));
    expect(f.accepted.size).toBe(0);
  });

  it.each(['dispose', 'worker error'])('ignores late results and queued work after %s', (shutdown) => {
    vi.stubGlobal('Worker', FakeWorker);
    const f = fixture();
    f.prefetch.prefetchChunks(['a', 'b', 'c', 'd', 'queued']);
    const [worker] = FakeWorker.instances;
    if (shutdown === 'dispose') f.prefetch.dispose();
    else worker.onerror?.(new Event('error'));
    worker.finish(0);
    f.prefetch.prefetchChunks(['after']);
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(f.acceptChunkPage).not.toHaveBeenCalled();
    expect(f.getChunkPage).toHaveBeenCalledTimes(4);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it('leaves synchronous terrain access available when workers cannot be created', () => {
    vi.stubGlobal('Worker', undefined);
    const f = fixture();
    expect(() => f.prefetch.prefetchChunks(['cold'])).not.toThrow();
    expect(f.getChunkPage).not.toHaveBeenCalled();
  });
});
