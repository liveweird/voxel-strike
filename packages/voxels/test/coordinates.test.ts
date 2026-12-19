import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { chunkKey, compareChunkKeys, parseChunkKey } from '../src/coordinates.js';

describe('chunk coordinates', () => {
  it('round-trips canonical nonnegative safe integer coordinates', async () => {
    await fc.assert(
      fc.property(
        fc.record({
          x: fc.integer({ min: 0, max: 1_000_000 }),
          y: fc.integer({ min: 0, max: 1_000_000 }),
          z: fc.integer({ min: 0, max: 1_000_000 }),
        }),
        (coordinate) => {
          expect(parseChunkKey(chunkKey(coordinate))).toEqual(coordinate);
        },
      ),
    );
  });

  it.each(['', '1,2', '1,2,3,4', '01,2,3', '+1,2,3', '-0,2,3', '-1,2,3', '1.0,2,3', '1, 2,3'])(
    'rejects noncanonical key %j',
    (key) => {
      expect(parseChunkKey(key)).toBeUndefined();
    },
  );

  it('sorts keys by numeric x, then y, then z', () => {
    expect(['10,0,0', '2,1,0', '2,0,9', '2,0,3'].sort(compareChunkKeys)).toEqual([
      '2,0,3',
      '2,0,9',
      '2,1,0',
      '10,0,0',
    ]);
  });
});
