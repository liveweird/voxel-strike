import type { VoxelCoordinate } from '@voxel-strike/contracts';

import type { ChunkKey } from './types.js';

const CANONICAL_CHUNK_KEY = /^(0|[1-9]\d*),(0|[1-9]\d*),(0|[1-9]\d*)$/;

const isNonnegativeSafeInteger = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

export const chunkKey = (coordinate: Readonly<VoxelCoordinate>): ChunkKey => {
  if (
    !isNonnegativeSafeInteger(coordinate.x) ||
    !isNonnegativeSafeInteger(coordinate.y) ||
    !isNonnegativeSafeInteger(coordinate.z)
  ) {
    throw new RangeError('Chunk coordinates must be nonnegative safe integers.');
  }

  return `${coordinate.x},${coordinate.y},${coordinate.z}`;
};

export const parseChunkKey = (key: ChunkKey): Readonly<VoxelCoordinate> | undefined => {
  if (!CANONICAL_CHUNK_KEY.test(key)) return undefined;

  const [xText, yText, zText] = key.split(',');
  const coordinate = { x: Number(xText), y: Number(yText), z: Number(zText) };
  return isNonnegativeSafeInteger(coordinate.x) &&
    isNonnegativeSafeInteger(coordinate.y) &&
    isNonnegativeSafeInteger(coordinate.z)
    ? coordinate
    : undefined;
};

export const compareChunkKeys = (left: ChunkKey, right: ChunkKey): number => {
  const leftCoordinate = parseChunkKey(left);
  const rightCoordinate = parseChunkKey(right);
  if (leftCoordinate === undefined || rightCoordinate === undefined) {
    throw new TypeError('Only canonical chunk keys can be compared.');
  }

  return (
    leftCoordinate.x - rightCoordinate.x ||
    leftCoordinate.y - rightCoordinate.y ||
    leftCoordinate.z - rightCoordinate.z
  );
};
