import { validateContract } from '@voxel-strike/contracts';
import { ARMOR_EXTRA_FINE_GENERATOR_VERSION, ARMOR_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie } from './sortie-replay.js';

const CASES = [
  [0, 'relaxed', ARMOR_FINE_GENERATOR_VERSION],
  [43, 'standard', ARMOR_FINE_GENERATOR_VERSION],
  [5, 'veteran', ARMOR_FINE_GENERATOR_VERSION],
  [2, 'veteran', ARMOR_FINE_GENERATOR_VERSION],
  [67, 'standard', ARMOR_FINE_GENERATOR_VERSION],
  [23, 'veteran', ARMOR_FINE_GENERATOR_VERSION],
  [43, 'standard', ARMOR_EXTRA_FINE_GENERATOR_VERSION],
  [10, 'relaxed', ARMOR_EXTRA_FINE_GENERATOR_VERSION],
  [16, 'veteran', ARMOR_EXTRA_FINE_GENERATOR_VERSION],
] as const;

describe('weapon effectiveness reference-pilot balance', () => {
  it.each(CASES)(
    'completes seed %i on %s using generator %s',
    (seed, difficulty, generator) => {
      const sortie = createLatestSortieRuntime(seed, difficulty, generator);
      const initialRockets = sortie.snapshot.combat.resources.rockets;
      const { runtime, metrics } = flyReferenceSortie(sortie);
      expect(runtime.descriptor.rulesVersion).toBe('1.8.0');
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(runtime.snapshot.combat.threats.every(({ armor }) => armor === 0)).toBe(true);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.cannonRemaining).toBeGreaterThan(0);
      expect(metrics.rocketsRemaining).toBeGreaterThanOrEqual(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
      if (runtime.generated.combat.threats?.some(({ protectionClass }) => protectionClass === 'heavy')) {
        expect(metrics.rocketsRemaining).toBeLessThan(initialRockets);
      }
      // A completed record reconstructs the new generator/rules identity and exact outcome.
      if (seed === 43 && generator === ARMOR_FINE_GENERATOR_VERSION) {
        const restored = restoreSortie(runtime.getSave('2026-12-20T12:00:00Z'));
        expect(restored.snapshot).toEqual(runtime.snapshot);
        expect(restored.removedVoxels).toBe(runtime.removedVoxels);
      }
    },
    180_000,
  );
});
