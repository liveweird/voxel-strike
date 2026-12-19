import { CONTRACT_FORMAT_VERSION, validateContract, type Difficulty } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor } from './sortie-replay.js';

const BALANCE_CASES = [
  {
    seed: 8,
    difficulty: 'relaxed',
    layout: 'crosswind',
    targets: ['turret-north', 'turret-south'],
    expected: { completionTick: 987, armor: 100, fuel: 20_613, cannon: 487, rockets: 13 },
  },
  {
    seed: 0,
    difficulty: 'standard',
    layout: 'crosswind',
    targets: ['turret-north', 'turret-watch'],
    expected: { completionTick: 911, armor: 100, fuel: 20_689, cannon: 487, rockets: 13 },
  },
  {
    seed: 7,
    difficulty: 'veteran',
    layout: 'crosswind',
    targets: ['turret-south', 'turret-watch'],
    expected: { completionTick: 959, armor: 100, fuel: 20_641, cannon: 487, rockets: 13 },
  },
  {
    seed: 12,
    difficulty: 'veteran',
    layout: 'crescent',
    targets: ['turret-north', 'turret-south'],
    expected: { completionTick: 1_022, armor: 100, fuel: 20_578, cannon: 480, rockets: 12 },
  },
  {
    seed: 4,
    difficulty: 'relaxed',
    layout: 'crescent',
    targets: ['turret-north', 'turret-watch'],
    expected: { completionTick: 1_180, armor: 100, fuel: 20_420, cannon: 480, rockets: 12 },
  },
  {
    seed: 3,
    difficulty: 'standard',
    layout: 'crescent',
    targets: ['turret-south', 'turret-watch'],
    expected: { completionTick: 1_047, armor: 100, fuel: 20_553, cannon: 487, rockets: 13 },
  },
  {
    seed: 5,
    difficulty: 'standard',
    layout: 'diagonal',
    targets: ['turret-north', 'turret-south'],
    expected: { completionTick: 1_080, armor: 100, fuel: 20_520, cannon: 487, rockets: 13 },
  },
  {
    seed: 1,
    difficulty: 'veteran',
    layout: 'diagonal',
    targets: ['turret-north', 'turret-watch'],
    expected: { completionTick: 826, armor: 100, fuel: 20_774, cannon: 487, rockets: 13 },
  },
  {
    seed: 2,
    difficulty: 'relaxed',
    layout: 'diagonal',
    targets: ['turret-south', 'turret-watch'],
    expected: { completionTick: 789, armor: 100, fuel: 20_811, cannon: 487, rockets: 13 },
  },
] as const satisfies readonly {
  seed: number;
  difficulty: Difficulty;
  layout: 'crosswind' | 'crescent' | 'diagonal';
  targets: readonly [string, string];
  expected: {
    completionTick: number;
    armor: number;
    fuel: number;
    cannon: number;
    rockets: number;
  };
}[];

describe('modern generated-sortie balance', () => {
  it.each(BALANCE_CASES)(
    'completes seed $seed ($layout, $difficulty, $targets)',
    ({ seed, difficulty, layout, targets, expected }) => {
      const { runtime, metrics } = flyReferenceSortie(version110Runtime(seed, difficulty));
      const snapshot = runtime.snapshot;
      const destroy = runtime.generated.mission.objectives.find(({ type }) => type === 'destroy');

      expect(runtime.descriptor).toMatchObject({
        generatorVersion: '1.1.0',
        rulesVersion: '1.1.0',
        difficulty,
      });
      expect(layoutFromSpawn(runtime.generated.mission.spawnPosition)).toBe(layout);
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).toEqual(targets);
      expect(snapshot.status, JSON.stringify({ metrics, snapshot })).toBe('succeeded');
      expect(snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(snapshot.combat.resources).toMatchObject({
        armor: expect.any(Number),
        fuelTicks: expect.any(Number),
        cannonAmmo: expect.any(Number),
        rockets: expect.any(Number),
      });
      expect(metrics.completionTick).toBeLessThan(9_000);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(metrics.cannonRemaining).toBeGreaterThan(0);
      expect(metrics.rocketsRemaining).toBeGreaterThanOrEqual(0);
      expect(metrics).toEqual({
        seed,
        difficulty,
        completionTick: expected.completionTick,
        armorRemaining: expected.armor,
        fuelRemaining: expected.fuel,
        cannonRemaining: expected.cannon,
        rocketsRemaining: expected.rockets,
        collectedSupplies: [],
      });
      expect(validateContract('SortieSnapshot', snapshot)).toBe(true);
    },
    30_000,
  );

  it.each([42, 0xffff_ffff])(
    'completes reference and boundary seed %i under standard rules',
    (seed) => {
      const { runtime, metrics } = flyReferenceSortie(version110Runtime(seed, 'standard'));
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    30_000,
  );

  it('increases hostile pressure when the pilot enters a defense perimeter without returning fire', () => {
    const failureTicks = (['relaxed', 'standard', 'veteran'] as const).map((difficulty) => {
      const runtime = version110Runtime(8, difficulty);
      const target = runtime.snapshot.combat.threats.find(({ id }) => id === 'turret-north')!.position;
      let snapshot = runtime.snapshot;
      while (snapshot.status === 'active' && snapshot.combat.tick < 3600) {
        const { position } = snapshot.combat.flight;
        const dx = target.x - position.x;
        const dz = target.z - position.z;
        const distance = Math.hypot(dx, dz);
        snapshot = runtime.step({
          formatVersion: CONTRACT_FORMAT_VERSION,
          type: 'sortie-input',
          tick: snapshot.combat.tick + 1,
          playerId: snapshot.combat.flight.playerId,
          input: {
            flight: {
              move: distance > 12 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 },
              aim: { x: 0, z: 0 },
              hover: false,
              firePrimary: false,
              fireSecondary: false,
              interact: false,
            },
            aimPoint: null,
          },
        }).snapshot;
      }
      expect(snapshot.status, `${difficulty}: ${JSON.stringify(snapshot.combat.resources)}`).toBe('failed');
      expect(snapshot.combat.failureReason).toBe('armor-depleted');
      return snapshot.combat.tick;
    });
    expect(failureTicks[0]!).toBeGreaterThan(failureTicks[1]!);
    expect(failureTicks[1]!).toBeGreaterThan(failureTicks[2]!);
  }, 30_000);
});

function version110Runtime(seed: number, difficulty: Difficulty) {
  return createSortieRuntimeFromDescriptor({
    saveFormatVersion: '2.0.0',
    seed,
    difficulty,
    generatorId: 'desert-sortie-generator',
    generatorVersion: '1.1.0',
    rulesVersion: '1.1.0',
  });
}

function layoutFromSpawn(
  position: Readonly<{ x: number; z: number }>,
): 'crosswind' | 'crescent' | 'diagonal' {
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
