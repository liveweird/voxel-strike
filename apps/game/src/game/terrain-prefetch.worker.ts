/// <reference lib="WebWorker" />
import { decodeChunkPage } from '@voxel-strike/voxels';
import type { TerrainPrefetchRequest, TerrainPrefetchResult } from './terrain-prefetch';

const worker = self as unknown as DedicatedWorkerGlobalScope;

worker.onmessage = (event: MessageEvent<TerrainPrefetchRequest>) => {
  const { id, page } = event.data;
  const materials = decodeChunkPage(page);
  const result: TerrainPrefetchResult = { id, key: page.key, revision: page.revision, materials };
  worker.postMessage(result, materials.buffer instanceof ArrayBuffer ? [materials.buffer] : []);
};
