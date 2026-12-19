import type { SortieSnapshot } from '@voxel-strike/contracts';

import type { SortieRuntime } from './sortie-replay';

export interface RuntimeSignature {
  readonly snapshot: SortieSnapshot;
  readonly removedVoxels: number;
  readonly occupiedVoxels: number;
  readonly worldHash: number;
}

/** Fixed traversal and digest for all published replay compatibility fixtures. */
export function replaySignature(runtime: SortieRuntime): RuntimeSignature {
  const world = runtime.generated.world;
  let hash = 0x811c9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash = Math.imul(hash ^ world.getVoxel(x, y, z), 0x01000193);
      }
    }
  }
  return {
    snapshot: runtime.snapshot,
    removedVoxels: runtime.removedVoxels,
    occupiedVoxels: world.getStats().occupiedVoxels,
    worldHash: hash >>> 0,
  };
}

/** Tolerate sub-microvoxel platform rounding while retaining exact integer state. */
export function normalizedSignature(value: RuntimeSignature): unknown {
  return JSON.parse(
    JSON.stringify(value, (_key, item: unknown) =>
      typeof item === 'number' && !Number.isInteger(item) ? Number(item.toFixed(6)) : item,
    ),
  );
}
