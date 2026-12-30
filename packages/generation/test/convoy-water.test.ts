import { describe, expect, it } from 'vitest';

import { indexConvoyWater } from '../src/road-convoys.js';
import type { WaterBody } from '../src/types.js';

describe('convoy water lookup', () => {
  it('indexes sparse integer rows with half-open coverage and first-body precedence', () => {
    const river: WaterBody = {
      id: 'river',
      kind: 'river',
      level: 2.5,
      spans: [
        { z: 8, minX: 10, maxX: 12 },
        { z: 19, minX: 9, maxX: 11 },
        { z: 8, minX: 14, maxX: 16 },
      ],
    };
    const lake: WaterBody = {
      id: 'lake',
      kind: 'lake',
      level: 3,
      spans: [{ z: 8, minX: 11, maxX: 14 }],
    };
    const waterAt = indexConvoyWater([river, lake]);

    expect(waterAt(10, 8)).toBe(river);
    expect(waterAt(11, 8.9999)).toBe(river);
    expect(waterAt(12, 8)).toBe(lake);
    expect(waterAt(14, 8)).toBe(river);
    expect(waterAt(16, 8)).toBeUndefined();
    expect(waterAt(10, 9)).toBeUndefined();
    expect(waterAt(10, 7.9999)).toBeUndefined();
    expect(waterAt(10, 19.5)).toBe(river);
    expect(indexConvoyWater([lake, river])(11, 8)).toBe(lake);
    expect(indexConvoyWater([])(11, 8)).toBeUndefined();
  });
});
