import type { RgbaColor } from '@voxel-strike/contracts';
import type { RemovedVoxel } from '@voxel-strike/voxels';

import type { DebrisFragment } from '../debris-effects';

/** Selects an even, bounded presentation sample while retaining each voxel's authored material color. */
export function selectDebrisFragments(
  removedVoxels: readonly RemovedVoxel[],
  limit: number,
  materialColor: (materialId: number) => Readonly<RgbaColor>,
  voxelSize = 1,
): DebrisFragment[] {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('limit must be a nonnegative integer.');
  const count = Math.min(limit, removedVoxels.length);
  return Array.from({ length: count }, (_, index) => {
    const removed = removedVoxels[Math.floor((index * removedVoxels.length) / count)]!;
    return {
      x: (removed.coordinate.x + 0.5) * voxelSize,
      y: (removed.coordinate.y + 0.5) * voxelSize,
      z: (removed.coordinate.z + 0.5) * voxelSize,
      color: { ...materialColor(removed.materialId) },
    };
  });
}
