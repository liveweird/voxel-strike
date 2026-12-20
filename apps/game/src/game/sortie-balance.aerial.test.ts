import { validateContract, type Difficulty } from '@voxel-strike/contracts';
import {
  AERIAL_EXTRA_FINE_GENERATOR_VERSION,
  AERIAL_FINE_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor } from './sortie-replay.js';
import { latestSortieDescriptor } from './sortie-rules.js';

type Layout = 'crosswind' | 'crescent' | 'diagonal' | 'ridge-outpost';

const AERIAL_CASES = [
  branch(8, 'relaxed', 'crosswind', AERIAL_FINE_GENERATOR_VERSION),
  branch(11, 'veteran', 'crescent', AERIAL_FINE_GENERATOR_VERSION),
  branch(5, 'standard', 'diagonal', AERIAL_EXTRA_FINE_GENERATOR_VERSION),
  branch(43, 'standard', 'ridge-outpost', AERIAL_FINE_GENERATOR_VERSION),
] as const;

describe('aerial generator and rules 1.5 reference-pilot balance', () => {
  it.each(AERIAL_CASES)(
    'completes generator $generatorVersion seed $seed ($layout, $difficulty) with the optional aircraft active',
    ({ seed, difficulty, layout, generatorVersion }) => {
      const created = aerialRuntime(seed, difficulty, generatorVersion);
      const aircraft = created.snapshot.combat.threats.find(({ id }) => id === 'helicopter-patrol');
      const destroy = created.generated.mission.objectives.find(({ type }) => type === 'destroy');
      expect(aircraft?.armor).toBe(90);
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).not.toContain('helicopter-patrol');
      expect(layoutFromSpawn(created.generated.mission.spawnPosition)).toBe(layout);

      const { runtime, metrics } = flyReferenceSortie(created);
      expect(runtime.descriptor).toMatchObject({
        generatorVersion,
        rulesVersion: '1.5.0',
        difficulty,
      });
      expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe(
        'succeeded',
      );
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(runtime.snapshot.combat.threats).toHaveLength(5);
      expect(runtime.snapshot.combat.threats.every(({ armor }) => armor === 0)).toBe(true);
      expect(metrics.completionTick).toBeLessThan(9_000);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics.cannonRemaining).toBeGreaterThan(0);
      expect(metrics.rocketsRemaining).toBeGreaterThanOrEqual(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    90_000,
  );

  it('records additional completion pressure from the optional aircraft on the unchanged Fine world', () => {
    const historical = flyReferenceSortie(
      createSortieRuntimeFromDescriptor({
        ...latestSortieDescriptor(8, 'relaxed', DETAIL_HALF_GENERATOR_VERSION),
        rulesVersion: '1.4.0',
      }),
    );
    const aerial = flyReferenceSortie(aerialRuntime(8, 'relaxed', AERIAL_FINE_GENERATOR_VERSION));

    expect(historical.runtime.snapshot.status).toBe('succeeded');
    expect(aerial.runtime.snapshot.status).toBe('succeeded');
    expect(aerial.metrics.completionTick).toBeGreaterThan(historical.metrics.completionTick);
    expect(aerial.metrics.cannonRemaining).toBeLessThan(historical.metrics.cannonRemaining);
    expect(aerial.runtime.snapshot.combat.threats.find(({ id }) => id === 'helicopter-patrol')?.armor).toBe(
      0,
    );
  }, 90_000);

  it('can complete and extract under ordinary rules while the optional aircraft remains active', () => {
    const { runtime, metrics } = flyReferenceSortie(
      aerialRuntime(8, 'relaxed', AERIAL_FINE_GENERATOR_VERSION),
      { engageOptionalAircraft: false },
    );

    expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe(
      'succeeded',
    );
    expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
    expect(
      runtime.snapshot.combat.threats.find(({ id }) => id === 'helicopter-patrol')?.armor,
    ).toBeGreaterThan(0);
    expect(
      runtime.snapshot.combat.threats
        .filter(({ id }) => id !== 'helicopter-patrol')
        .every(({ armor }) => armor === 0),
    ).toBe(true);
    expect(metrics.armorRemaining).toBeGreaterThan(0);
    expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
  }, 90_000);
});

function branch(
  seed: number,
  difficulty: Difficulty,
  layout: Layout,
  generatorVersion: typeof AERIAL_FINE_GENERATOR_VERSION | typeof AERIAL_EXTRA_FINE_GENERATOR_VERSION,
) {
  return { seed, difficulty, layout, generatorVersion } as const;
}

function aerialRuntime(seed: number, difficulty: Difficulty, generatorVersion: SortieGeneratorVersion) {
  return createSortieRuntimeFromDescriptor(latestSortieDescriptor(seed, difficulty, generatorVersion));
}

function layoutFromSpawn(position: Readonly<{ x: number; z: number }>): Layout {
  if (position.x > 90 && position.z > 80) return 'ridge-outpost';
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
