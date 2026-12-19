import { validateContract, type Difficulty } from '@voxel-strike/contracts';
import { RIDGE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/v130-reference-pilot-goldens.json';
import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor } from './sortie-replay.js';

type Layout = 'crosswind' | 'crescent' | 'diagonal' | 'ridge-outpost';

const BRANCHES = [
  branch(8, 'relaxed', 'crosswind', ['turret-north', 'turret-south']),
  branch(0, 'standard', 'crosswind', ['turret-north', 'turret-watch']),
  branch(14, 'veteran', 'crosswind', ['turret-south', 'turret-watch']),
  branch(11, 'veteran', 'crescent', ['turret-north', 'turret-south']),
  branch(4, 'relaxed', 'crescent', ['turret-north', 'turret-watch']),
  branch(3, 'standard', 'crescent', ['turret-south', 'turret-watch']),
  branch(5, 'standard', 'diagonal', ['turret-north', 'turret-south']),
  branch(1, 'veteran', 'diagonal', ['turret-north', 'turret-watch']),
  branch(13, 'relaxed', 'diagonal', ['turret-south', 'turret-watch']),
  branch(43, 'relaxed', 'ridge-outpost', ['turret-north', 'turret-south']),
  branch(20, 'standard', 'ridge-outpost', ['turret-north', 'turret-watch']),
  branch(2, 'veteran', 'ridge-outpost', ['turret-south', 'turret-watch']),
] as const;

describe('generator 1.3 and rules 1.2 reference-pilot balance', () => {
  it('pins reference-pilot metrics to the integrated 1.3 core', () => {
    expect(golden.provenance).toEqual({
      sourceCommit: 'fd876a078a7d4eed815026a8ed5e130652ac5beb',
      generatorVersion: RIDGE_GENERATOR_VERSION,
      rulesVersion: '1.2.0',
    });
    expect(golden.metrics).toHaveLength(BRANCHES.length);
  });

  it.each(BRANCHES)(
    'completes seed $seed ($layout, $difficulty, $targets)',
    ({ seed, difficulty, layout, targets }) => {
      const created = version130Runtime(seed, difficulty);
      const destroy = created.generated.mission.objectives.find(({ type }) => type === 'destroy');
      expect(layoutFromSpawn(created.generated.mission.spawnPosition)).toBe(layout);
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).toEqual(targets);
      const { runtime, metrics } = flyReferenceSortie(created);
      const expected = golden.metrics.find(
        (record) => record.seed === seed && record.difficulty === difficulty,
      );
      if (expected === undefined) throw new Error(`Missing reference-pilot golden for seed ${seed}.`);

      expect(runtime.descriptor).toMatchObject({
        generatorVersion: RIDGE_GENERATOR_VERSION,
        rulesVersion: '1.2.0',
        difficulty,
      });
      expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe(
        'succeeded',
      );
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(
        runtime.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout')?.armor,
      ).toBeLessThanOrEqual(0);
      expect(metrics.completionTick).toBeLessThan(9_000);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics.cannonRemaining).toBeGreaterThan(0);
      expect(metrics.rocketsRemaining).toBeGreaterThanOrEqual(0);
      expect(metrics).toEqual(expected);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    30_000,
  );
});

function branch(seed: number, difficulty: Difficulty, layout: Layout, targets: readonly [string, string]) {
  return { seed, difficulty, layout, targets } as const;
}

function version130Runtime(seed: number, difficulty: Difficulty) {
  return createSortieRuntimeFromDescriptor({
    saveFormatVersion: '2.0.0',
    seed,
    difficulty,
    generatorId: 'desert-sortie-generator',
    generatorVersion: RIDGE_GENERATOR_VERSION,
    rulesVersion: '1.2.0',
  });
}

function layoutFromSpawn(position: Readonly<{ x: number; z: number }>): Layout {
  if (position.x > 90 && position.z > 80) return 'ridge-outpost';
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
