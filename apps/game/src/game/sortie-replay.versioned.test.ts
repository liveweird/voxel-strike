import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type Difficulty,
  type SortieInput,
} from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  createLatestSortieRuntime,
  createSortieRuntime,
  createSortieRuntimeFromDescriptor,
  restoreSortie,
  sortieDescriptorFromSave,
  type SortieRuntime,
} from './sortie-replay.js';
import { latestSortieDescriptor, legacySortieDescriptor } from './sortie-rules.js';

const IDLE: SortieInput = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};

describe('versioned sortie runtime', () => {
  it('retains the legacy creation API and exact legacy save identity', () => {
    const runtime = createSortieRuntime(42);
    expect(runtime.descriptor).toEqual(legacySortieDescriptor(42));
    expect(runtime.generated.mission.source.type).toBe('seeded');
    if (runtime.generated.mission.source.type !== 'seeded') {
      throw new Error('Expected seeded legacy sortie mission.');
    }
    expect(runtime.generated.mission.source.generatorVersion).toBe('1.0.0');
    const save = runtime.getSave('2026-12-19T02:00:00Z');
    expect(save).toMatchObject({
      formatVersion: '1.0.0',
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.0.0',
      rulesVersion: '1.0.0',
      seed: 42,
    });
    expect('difficulty' in save).toBe(false);
  });

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'round-trips and resumes a modern %s sortie with its descriptor',
    (difficulty: Difficulty) => {
      const original = createLatestSortieRuntime(91, difficulty, '1.0.0');
      for (let tick = 0; tick < 130; tick += 1) step(original, IDLE);
      const save = original.getSave('2026-12-19T02:00:00Z');
      expect(validateContract('SortieSave', save)).toBe(true);
      expect(save).toMatchObject({
        formatVersion: '2.0.0',
        rulesVersion: '1.1.0',
        difficulty,
        lastTick: 130,
      });
      expect(save.generatorVersion).toBe('1.0.0');
      expect(sortieDescriptorFromSave(save)).toEqual(original.descriptor);
      const restored = restoreSortie(save);
      expect(restored.descriptor).toEqual(original.descriptor);
      expect(restored.snapshot).toEqual(original.snapshot);
      expect(restored.getSave(save.savedAt)).toEqual(save);
      step(original, IDLE);
      step(restored, IDLE);
      expect(restored.snapshot).toEqual(original.snapshot);
      expect(restored.getSave(save.savedAt)).toEqual(original.getSave(save.savedAt));
    },
  );

  it('creates, saves and deterministically continues the published aerial identity', () => {
    const runtime = createLatestSortieRuntime(8, 'standard', '1.8.0');
    expect(runtime.descriptor).toEqual(latestSortieDescriptor(8, 'standard', '1.8.0'));
    expect(runtime.generated.mission.source.type).toBe('seeded');
    if (runtime.generated.mission.source.type !== 'seeded') {
      throw new Error('Expected seeded modern sortie mission.');
    }
    expect(runtime.generated.mission.source.generatorVersion).toBe('1.8.0');
    expect(runtime.snapshot.combat.threats.find(({ id }) => id === 'helicopter-patrol')).toBeDefined();
    for (let tick = 0; tick < 130; tick += 1) step(runtime, IDLE);
    const save = runtime.getSave('2026-12-19T04:30:00Z');
    expect(save).toMatchObject({
      formatVersion: '2.0.0',
      generatorVersion: '1.8.0',
      rulesVersion: '1.5.0',
      difficulty: 'standard',
      lastTick: 130,
    });
    expect(sortieDescriptorFromSave(save)).toEqual(runtime.descriptor);
    const restarted = restoreSortie(save);
    expect(restarted.descriptor).toEqual(runtime.descriptor);
    expect(restarted.snapshot).toEqual(runtime.snapshot);
    expect(restarted.generated.mission).toEqual(runtime.generated.mission);
    step(runtime, IDLE);
    step(restarted, IDLE);
    expect(restarted.snapshot).toEqual(runtime.snapshot);
    expect(restarted.getSave(save.savedAt)).toEqual(runtime.getSave(save.savedAt));
    expect(() => {
      (runtime.descriptor as { difficulty: string }).difficulty = 'relaxed';
    }).toThrow();
  }, 30_000);

  it.each(['1.9.0', '1.10.0', '1.11.0'] as const)(
    'restores desert sorties under exact flight rules %s',
    (rulesVersion) => {
      const descriptor = { ...latestSortieDescriptor(43, 'relaxed'), rulesVersion };
      const original = createSortieRuntimeFromDescriptor(descriptor);
      const move = { ...IDLE, flight: { ...IDLE.flight, move: { x: 1, z: 1 } } };
      for (let tick = 0; tick < 160; tick += 1) step(original, move);
      const save = original.getSave('2026-12-20T14:00:00Z');
      expect(save.rulesVersion).toBe(rulesVersion);
      const restored = restoreSortie(save);
      expect(restored.descriptor).toEqual(descriptor);
      expect(restored.snapshot).toEqual(original.snapshot);
      step(original, IDLE);
      step(restored, IDLE);
      expect(restored.snapshot).toEqual(original.snapshot);
    },
    60_000,
  );

  it('applies the 1.11 budget to simulation and presentation across save, restore and restart', () => {
    const runtime = createLatestSortieRuntime(2, 'standard', '1.20.0');
    expect(runtime.descriptor.rulesVersion).toBe('1.11.0');
    expect(runtime.snapshot.combat.resources).toEqual({
      armor: 100,
      fuelTicks: 10_800,
      cannonAmmo: 120,
      rockets: 6,
    });
    expect(runtime.generated.combat.resources).toEqual(runtime.snapshot.combat.resources);
    expect(runtime.generated.combat.resourceCapacities).toEqual({
      armor: 100,
      fuelTicks: 14_400,
      cannonAmmo: 180,
      rockets: 10,
    });
    expect(runtime.generated.combat.supplies?.map(({ id, resources }) => ({ id, resources }))).toEqual([
      {
        id: 'supply-forward',
        resources: { armor: 20, fuelTicks: 1_800, cannonAmmo: 50, rockets: 2 },
      },
      {
        id: 'supply-deep',
        resources: { armor: 30, fuelTicks: 2_700, cannonAmmo: 70, rockets: 3 },
      },
    ]);

    step(runtime, IDLE);
    const save = runtime.getSave('2026-12-20T15:00:00Z');
    const restored = restoreSortie(save);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.generated.combat).toEqual(runtime.generated.combat);

    const restarted = createSortieRuntimeFromDescriptor(runtime.descriptor);
    expect(restarted.snapshot.combat.resources).toEqual(runtime.generated.combat.resources);
    expect(restarted.generated.combat).toEqual(runtime.generated.combat);

    const historical = createSortieRuntimeFromDescriptor({
      ...runtime.descriptor,
      rulesVersion: '1.10.0',
    });
    expect(historical.snapshot.combat.resources).toEqual({
      armor: 100,
      fuelTicks: 21_600,
      cannonAmmo: 500,
      rockets: 16,
    });
    expect(historical.generated.combat.supplies).not.toEqual(runtime.generated.combat.supplies);
  }, 60_000);

  it('rejects unsupported descriptors before generator work', () => {
    expect(() =>
      createSortieRuntimeFromDescriptor({
        ...latestSortieDescriptor(42),
        generatorVersion: '9.0.0' as '1.1.0',
      }),
    ).toThrow(/Unsupported generator version/);
    expect(() =>
      createSortieRuntimeFromDescriptor({
        ...latestSortieDescriptor(42),
        rulesVersion: '9.0.0' as '1.1.0',
      }),
    ).toThrow(/Incompatible modern sortie/);
  });
});

function step(runtime: SortieRuntime, input: SortieInput): void {
  runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}
