import { validateContract, type Difficulty } from '@voxel-strike/contracts';
import {
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor, restoreSortie } from './sortie-replay.js';
import { latestSortieDescriptor, OPERATIONS_SORTIE_RULES_VERSION } from './sortie-rules.js';

const CASES = [
  [OPERATIONS_DESERT_FINE_GENERATOR_VERSION, 8, 'relaxed'],
  [OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION, 42, 'standard'],
  [OPERATIONS_FOREST_FINE_GENERATOR_VERSION, 43, 'standard'],
  [OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION, 67, 'veteran'],
] as const satisfies readonly (readonly [SortieGeneratorVersion, number, Difficulty])[];

describe('installation operations reference pilot', () => {
  it.each(CASES)(
    'completes generator %s seed %i on %s through ordinary commands',
    (generatorVersion, seed, difficulty) => {
      const created = createSortieRuntimeFromDescriptor(
        latestSortieDescriptor(seed, difficulty, generatorVersion),
      );
      const requiredTargetIds = created.generated.mission.objectives.flatMap((objective) =>
        objective.type === 'destroy' ? objective.targetIds : [],
      );

      expect(created.descriptor.rulesVersion).toBe(OPERATIONS_SORTIE_RULES_VERSION);
      expect(created.generated.mission.objectives).toHaveLength(4);
      expect(requiredTargetIds).toHaveLength(6);

      const { runtime, metrics } = flyReferenceSortie(created);

      expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe(
        'succeeded',
      );
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(metrics.completionTick).toBeLessThan(12_000);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics.disabledTargets).toEqual(expect.arrayContaining(requiredTargetIds));
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    120_000,
  );

  it('restores a mid-operation save and produces the exact subsequent outcome', () => {
    const deployed = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(8, 'standard', OPERATIONS_DESERT_FINE_GENERATOR_VERSION),
    );
    const partial = flyReferenceSortie(deployed, { maximumTicks: 1_200 }).runtime;

    expect(partial.snapshot.status).toBe('active');
    expect(partial.snapshot.objectives.some(({ status }) => status === 'complete')).toBe(true);
    expect(partial.snapshot.objectives.some(({ status }) => status === 'pending')).toBe(true);

    const restored = restoreSortie(partial.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(partial.snapshot);
    expect(restored.removedVoxels).toBe(partial.removedVoxels);

    const expected = flyReferenceSortie(partial);
    const replayed = flyReferenceSortie(restored);
    expect(replayed.runtime.snapshot).toEqual(expected.runtime.snapshot);
    expect(replayed.runtime.removedVoxels).toBe(expected.runtime.removedVoxels);
    expect(replayed.metrics).toEqual(expected.metrics);
  }, 120_000);
});
