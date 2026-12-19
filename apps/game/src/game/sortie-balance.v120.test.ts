import { validateContract, type Difficulty } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie, type ReferenceSortieMetrics } from './sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor } from './sortie-replay.js';

const BALANCE_CASES = [
  branch(8, 'relaxed', 'crosswind', ['turret-north', 'turret-south'], 1001, 100, 20_599, 484, 13),
  branch(0, 'standard', 'crosswind', ['turret-north', 'turret-watch'], 988, 100, 20_612, 484, 13),
  branch(7, 'veteran', 'crosswind', ['turret-south', 'turret-watch'], 970, 100, 20_630, 484, 13),
  branch(12, 'veteran', 'crescent', ['turret-north', 'turret-south'], 1103, 100, 20_497, 484, 13),
  branch(4, 'relaxed', 'crescent', ['turret-north', 'turret-watch'], 1168, 100, 20_432, 484, 13),
  branch(3, 'standard', 'crescent', ['turret-south', 'turret-watch'], 1061, 100, 20_539, 484, 13),
  branch(5, 'standard', 'diagonal', ['turret-north', 'turret-south'], 1068, 100, 20_532, 484, 13),
  branch(1, 'veteran', 'diagonal', ['turret-north', 'turret-watch'], 921, 100, 20_679, 484, 13),
  branch(2, 'relaxed', 'diagonal', ['turret-south', 'turret-watch'], 773, 100, 20_827, 484, 13),
] as const;

const BOUNDARY_CASES = [
  {
    seed: 0,
    expected: metrics(0, 'standard', 988, 100, 20_612, 484, 13),
  },
  {
    seed: 0xffff_ffff,
    expected: metrics(0xffff_ffff, 'standard', 820, 100, 20_780, 484, 13),
  },
] as const;

describe('generator and rules 1.2 reference-pilot balance', () => {
  it.each(BALANCE_CASES)(
    'completes seed $seed ($layout, $difficulty, $targets) with the patrol scout active',
    ({ seed, difficulty, layout, targets, expected }) => {
      const created = version120Runtime(seed, difficulty);
      expect(created.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout')?.armor).toBe(45);
      const { runtime, metrics } = flyReferenceSortie(created);
      const snapshot = runtime.snapshot;
      const destroy = runtime.generated.mission.objectives.find(({ type }) => type === 'destroy');

      expect(runtime.descriptor).toMatchObject({
        generatorVersion: '1.2.0',
        rulesVersion: '1.2.0',
        difficulty,
      });
      expect(layoutFromSpawn(runtime.generated.mission.spawnPosition)).toBe(layout);
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).toEqual(targets);
      expect(snapshot.status, JSON.stringify({ metrics, snapshot })).toBe('succeeded');
      expect(snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(snapshot.combat.threats.find(({ id }) => id === 'patrol-scout')?.armor).toBeLessThanOrEqual(0);
      expect(metrics.completionTick).toBeLessThan(9_000);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics.cannonRemaining).toBeGreaterThan(0);
      expect(metrics.rocketsRemaining).toBeGreaterThanOrEqual(0);
      expect(metrics).toEqual(expected);
      expect(validateContract('SortieSnapshot', snapshot)).toBe(true);
    },
    30_000,
  );

  it.each(BOUNDARY_CASES)(
    'completes uint32 boundary seed $seed under standard rules',
    ({ seed, expected }) => {
      const { runtime, metrics } = flyReferenceSortie(version120Runtime(seed, 'standard'));
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(
        runtime.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout')?.armor,
      ).toBeLessThanOrEqual(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics).toEqual(expected);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    30_000,
  );
});

function branch(
  seed: number,
  difficulty: Difficulty,
  layout: 'crosswind' | 'crescent' | 'diagonal',
  targets: readonly [string, string],
  completionTick: number,
  armorRemaining: number,
  fuelRemaining: number,
  cannonRemaining: number,
  rocketsRemaining: number,
) {
  return {
    seed,
    difficulty,
    layout,
    targets,
    expected: metrics(
      seed,
      difficulty,
      completionTick,
      armorRemaining,
      fuelRemaining,
      cannonRemaining,
      rocketsRemaining,
    ),
  } as const;
}

function metrics(
  seed: number,
  difficulty: Difficulty,
  completionTick: number,
  armorRemaining: number,
  fuelRemaining: number,
  cannonRemaining: number,
  rocketsRemaining: number,
): ReferenceSortieMetrics {
  return {
    seed,
    difficulty,
    completionTick,
    armorRemaining,
    fuelRemaining,
    cannonRemaining,
    rocketsRemaining,
    collectedSupplies: [],
  };
}

function version120Runtime(seed: number, difficulty: Difficulty) {
  return createSortieRuntimeFromDescriptor({
    saveFormatVersion: '2.0.0',
    seed,
    difficulty,
    generatorId: 'desert-sortie-generator',
    generatorVersion: '1.2.0',
    rulesVersion: '1.2.0',
  });
}

function layoutFromSpawn(
  position: Readonly<{ x: number; z: number }>,
): 'crosswind' | 'crescent' | 'diagonal' {
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
