import { validateContract } from '@voxel-strike/contracts';
import { CAMP_EXTRA_FINE_GENERATOR_VERSION, CAMP_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime } from './sortie-replay.js';

describe('military camp reference-pilot balance', () => {
  it.each([
    [67, 'standard', CAMP_FINE_GENERATOR_VERSION],
    [10, 'relaxed', CAMP_EXTRA_FINE_GENERATOR_VERSION],
  ] as const)(
    'completes seed %i on %s using generator %s',
    (seed, difficulty, generator) => {
      const created = createLatestSortieRuntime(seed, difficulty, generator);
      const { runtime, metrics } = flyReferenceSortie(created, { engageOptionalAircraft: true });
      expect(runtime.descriptor).toMatchObject({ generatorVersion: generator, rulesVersion: '1.9.0' });
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    180_000,
  );
});
