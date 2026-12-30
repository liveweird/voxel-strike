import type { GeneratedSortie, SortieGeneratorVersion } from '@voxel-strike/generation';
import { VoxelWorld, type VoxelWorldPages } from '@voxel-strike/voxels';

export type LargeTerrainRequest = { readonly seed: number } & (
  { readonly generatorVersion: SortieGeneratorVersion } | { readonly benchmarkWorldSize: 512 | 1024 }
);

export type LargeTerrainResult = Omit<GeneratedSortie, 'world'> & { readonly pages: VoxelWorldPages };

/**
 * One worker per deployment. Never send a save or a live world to a worker.
 * A missing worker or failed module load leaves synchronous generation available.
 */
export async function prepareLargeTerrain(
  request: LargeTerrainRequest,
  signal?: AbortSignal,
): Promise<GeneratedSortie | undefined> {
  signal?.throwIfAborted();
  if (typeof Worker === 'undefined') return undefined;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./large-terrain.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return undefined;
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    const result = await new Promise<LargeTerrainResult | undefined>((resolve, reject) => {
      cancel = () => reject(signal?.reason);
      signal?.addEventListener('abort', cancel, { once: true });
      timeout = setTimeout(() => resolve(undefined), 90_000);
      worker.onmessage = (event: MessageEvent<LargeTerrainResult>) => resolve(event.data);
      worker.onerror = (event) => {
        event.preventDefault();
        resolve(undefined);
      };
      worker.onmessageerror = () => resolve(undefined);
      const { seed } = request;
      worker.postMessage(
        'generatorVersion' in request
          ? { seed, generatorVersion: request.generatorVersion }
          : { seed, benchmarkWorldSize: request.benchmarkWorldSize },
      );
    });
    signal?.throwIfAborted();
    if (!result) return undefined;
    const { pages, ...sortie } = result;
    return { ...sortie, world: VoxelWorld.fromPages(pages) };
  } finally {
    clearTimeout(timeout);
    if (cancel) signal?.removeEventListener('abort', cancel);
    worker.terminate();
  }
}
