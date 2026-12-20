import {
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  generateSortie,
} from '@voxel-strike/generation';
import { meshChunk, meshMergedSurface } from '@voxel-strike/voxels';
import { expect, it } from 'vitest';

import { SortieTerrain } from './sortie-terrain';

const CASES = [
  {
    version: DESERT_DETAIL_FINE_GENERATOR_VERSION,
    removedVoxels: 744,
    keys: ['3,0,3', '3,0,4', '4,0,3', '4,0,4'],
    signature: {
      renderPositions: 'e2a4d145',
      renderIndices: 'a78f5df9',
      renderColors: '4c6ac655',
      collisionPositions: 'bafc1769',
      collisionIndices: '95770125',
    },
  },
  {
    version: DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
    removedVoxels: 5_928,
    keys: ['7,0,7', '7,0,8', '8,0,7', '8,0,8'],
    signature: {
      renderPositions: 'c47bfb5d',
      renderIndices: '77b67cb5',
      renderColors: 'ee4f6f15',
      collisionPositions: '70098839',
      collisionIndices: 'cbae79f9',
    },
  },
] as const;

it.each(CASES)(
  'keeps exact seed-42 dirty geometry for generator $version',
  ({ version, removedVoxels, keys, signature: expectedSignature }) => {
    const generated = generateSortie(42, version);
    const terrain = new SortieTerrain(generated.world, generated.structures);
    const y = terrain.surfaceHeight(64, 64);
    if (y === undefined) throw new Error('Regression impact point has no terrain.');
    const destruction = terrain.destroyTerrain({ center: { x: 64, y, z: 64 }, radius: 5, strength: 0.9 });
    expect(destruction.removedVoxels).toHaveLength(removedVoxels);
    expect(destruction.dirtyChunks).toEqual(keys);

    const render = destruction.dirtyChunks.map((key) => {
      const snapshot = generated.world.captureMeshSnapshot(key);
      if (!snapshot) throw new Error(`Destroyed regression chunk ${key} disappeared.`);
      return meshChunk(snapshot);
    });
    const collision = destruction.dirtyChunks.map((key) => {
      const snapshot = generated.world.captureMeshSnapshot(key);
      if (!snapshot) throw new Error(`Destroyed regression chunk ${key} disappeared.`);
      return meshMergedSurface(snapshot);
    });
    const signature = {
      renderPositions: hashArrays(render.map(({ positions }) => positions)),
      renderIndices: hashArrays(render.map(({ indices }) => indices)),
      renderColors: hashArrays(render.map(({ colors }) => colors)),
      collisionPositions: hashArrays(collision.map(({ positions }) => positions)),
      collisionIndices: hashArrays(collision.map(({ indices }) => indices)),
    };
    expect(signature).toEqual(expectedSignature);
  },
  30_000,
);

function hashArrays(arrays: readonly (Float32Array | Uint32Array)[]): string {
  let hash = 0x811c9dc5;
  for (const array of arrays) {
    hash ^= array.length;
    hash = Math.imul(hash, 0x01000193);
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    for (const byte of bytes) {
      hash ^= byte;
      hash = Math.imul(hash, 0x01000193);
    }
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
