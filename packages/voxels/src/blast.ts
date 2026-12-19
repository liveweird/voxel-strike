import type { VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';

import { parseChunkKey } from './coordinates.js';
import type { VoxelEditResult } from './types.js';
import { VoxelWorld } from './world.js';

export interface BlastParameters {
  readonly center: Readonly<WorldVector3>;
  readonly radius: number;
  readonly strength: number;
}

export interface RemovedVoxel {
  readonly coordinate: Readonly<VoxelCoordinate>;
  readonly materialId: number;
}

export interface BlastResult extends VoxelEditResult {
  readonly removedCount: number;
  readonly removedVoxels: readonly RemovedVoxel[];
  readonly debrisPositions: readonly Readonly<WorldVector3>[];
}

const compareCoordinatesZyx = (left: Readonly<VoxelCoordinate>, right: Readonly<VoxelCoordinate>): number =>
  left.z - right.z || left.y - right.y || left.x - right.x;

const isValidBlast = ({ center, radius, strength }: BlastParameters): boolean =>
  Number.isFinite(center.x) &&
  Number.isFinite(center.y) &&
  Number.isFinite(center.z) &&
  Number.isFinite(radius) &&
  radius > 0 &&
  Number.isFinite(strength) &&
  strength > 0 &&
  strength <= 1;

const emptyResult = (editResult: VoxelEditResult): BlastResult => ({
  ...editResult,
  removedCount: 0,
  removedVoxels: [],
  debrisPositions: [],
});

const chunkIntersectsSphere = (
  world: VoxelWorld,
  chunk: Readonly<VoxelCoordinate>,
  blast: BlastParameters,
): boolean => {
  const voxelSize = world.voxelSize;
  const minimum = {
    x: (chunk.x * world.chunkSize + 0.5) * voxelSize,
    y: (chunk.y * world.chunkSize + 0.5) * voxelSize,
    z: (chunk.z * world.chunkSize + 0.5) * voxelSize,
  };
  const maximum = {
    x: (Math.min((chunk.x + 1) * world.chunkSize, world.dimensions.x) - 0.5) * voxelSize,
    y: (Math.min((chunk.y + 1) * world.chunkSize, world.dimensions.y) - 0.5) * voxelSize,
    z: (Math.min((chunk.z + 1) * world.chunkSize, world.dimensions.z) - 0.5) * voxelSize,
  };
  const distance = Math.hypot(
    Math.max(minimum.x - blast.center.x, 0, blast.center.x - maximum.x),
    Math.max(minimum.y - blast.center.y, 0, blast.center.y - maximum.y),
    Math.max(minimum.z - blast.center.z, 0, blast.center.z - maximum.z),
  );
  return distance <= blast.radius;
};

const sphereAxisRange = (
  center: number,
  radius: number,
  chunkStart: number,
  chunkEnd: number,
  voxelSize: number,
): readonly [start: number, end: number] => [
  Math.max(chunkStart, Math.ceil((center - radius) / voxelSize - 0.5)),
  Math.min(chunkEnd, Math.floor((center + radius) / voxelSize - 0.5) + 1),
];

/**
 * Applies one deterministic, material-aware blast as a single authoritative world edit.
 * Empty allocated chunks may be visited, but unallocated world space is never scanned.
 */
export const applyBlast = (
  world: VoxelWorld,
  blast: BlastParameters,
  maxDebrisPositions = 256,
): BlastResult => {
  if (!Number.isSafeInteger(maxDebrisPositions) || maxDebrisPositions < 0) {
    throw new RangeError('Maximum debris positions must be a nonnegative safe integer.');
  }
  if (!isValidBlast(blast)) return emptyResult(world.applyEdits([]));

  const removedVoxels: RemovedVoxel[] = [];
  for (const key of world.getChunks()) {
    const chunk = parseChunkKey(key);
    if (chunk === undefined || !chunkIntersectsSphere(world, chunk, blast)) continue;

    const chunkStartX = chunk.x * world.chunkSize;
    const chunkStartY = chunk.y * world.chunkSize;
    const chunkStartZ = chunk.z * world.chunkSize;
    const chunkEndX = Math.min(chunkStartX + world.chunkSize, world.dimensions.x);
    const chunkEndY = Math.min(chunkStartY + world.chunkSize, world.dimensions.y);
    const chunkEndZ = Math.min(chunkStartZ + world.chunkSize, world.dimensions.z);
    const [startX, endX] = sphereAxisRange(
      blast.center.x,
      blast.radius,
      chunkStartX,
      chunkEndX,
      world.voxelSize,
    );
    const [startY, endY] = sphereAxisRange(
      blast.center.y,
      blast.radius,
      chunkStartY,
      chunkEndY,
      world.voxelSize,
    );
    const [startZ, endZ] = sphereAxisRange(
      blast.center.z,
      blast.radius,
      chunkStartZ,
      chunkEndZ,
      world.voxelSize,
    );

    for (let z = startZ; z < endZ; z += 1) {
      for (let y = startY; y < endY; y += 1) {
        for (let x = startX; x < endX; x += 1) {
          const materialId = world.getVoxel(x, y, z);
          if (materialId === 0) continue;

          const distance = Math.hypot(
            (x + 0.5) * world.voxelSize - blast.center.x,
            (y + 0.5) * world.voxelSize - blast.center.y,
            (z + 0.5) * world.voxelSize - blast.center.z,
          );
          if (distance > blast.radius) continue;

          const resistance = world.getMaterial(materialId)?.blastResistance;
          if (resistance === undefined) continue;
          const availableDamage = blast.strength * Math.max(0, 1 - distance / blast.radius);
          if (resistance <= availableDamage) {
            removedVoxels.push({ coordinate: { x, y, z }, materialId });
          }
        }
      }
    }
  }

  removedVoxels.sort((left, right) => compareCoordinatesZyx(left.coordinate, right.coordinate));
  const editResult = world.applyEdits(removedVoxels.map(({ coordinate }) => ({ coordinate, materialId: 0 })));
  return {
    ...editResult,
    removedCount: removedVoxels.length,
    removedVoxels,
    debrisPositions: removedVoxels.slice(0, maxDebrisPositions).map(({ coordinate }) => ({
      x: (coordinate.x + 0.5) * world.voxelSize,
      y: (coordinate.y + 0.5) * world.voxelSize,
      z: (coordinate.z + 0.5) * world.voxelSize,
    })),
  };
};
