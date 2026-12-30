/// <reference lib="WebWorker" />
import { generateSortie } from '@voxel-strike/generation';
import type { LargeTerrainRequest, LargeTerrainResult } from './large-terrain';

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.onmessage = ({ data }: MessageEvent<LargeTerrainRequest>) => {
  const { world, ...sortie } = generateSortie(data.seed, data.generatorVersion);
  const result: LargeTerrainResult = { ...sortie, pages: world.exportPages() };
  // The export owns the encoded pages. Transfer them without copying their
  // buffers again, leaving the planner's authoritative chunks untouched.
  const buffers = result.pages.chunks
    .map(({ data }) => data.buffer)
    .filter((buffer) => buffer instanceof ArrayBuffer);
  worker.postMessage(result, buffers);
};
