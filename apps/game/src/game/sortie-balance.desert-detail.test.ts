import { validateContract } from '@voxel-strike/contracts';
import {
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime } from './sortie-replay.js';

describe('desert environmental detail reference-pilot balance', () => {
  it.each([
    [67, DESERT_DETAIL_FINE_GENERATOR_VERSION],
    [10, DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION],
  ] as const)(
    'completes seed %i using generator %s',
    (seed, generatorVersion) => {
      const created = createLatestSortieRuntime(seed, 'standard', generatorVersion);
      const { runtime, metrics } = flyReferenceSortie(created, { engageOptionalAircraft: true });

      expect(runtime.descriptor).toMatchObject({ generatorVersion, rulesVersion: '1.11.0' });
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    180_000,
  );
});
