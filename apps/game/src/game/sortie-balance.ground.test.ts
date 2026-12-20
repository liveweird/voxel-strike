import { validateContract, type Difficulty } from '@voxel-strike/contracts';
import {
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  type GroundEquipmentId,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime } from './sortie-replay.js';

const GROUND_IDS = ['turret-north', 'turret-south', 'turret-watch', 'patrol-scout'] as const;
type GroundId = (typeof GROUND_IDS)[number];
type Layout = 'crosswind' | 'crescent' | 'diagonal' | 'ridge-outpost';
type MobileRole = 'armored' | 'air-defense' | 'recon';

interface CorpusEntry {
  readonly seed: number;
  readonly layout: Layout;
  readonly equipment: readonly [GroundEquipmentId, GroundEquipmentId, GroundEquipmentId, GroundEquipmentId];
  readonly mobileRole: MobileRole;
}

const CORPUS: readonly CorpusEntry[] = [
  {
    seed: 0,
    layout: 'crosswind',
    equipment: ['2k22-tunguska-m', 'igla', 'bmp-2', 'btr-80'],
    mobileRole: 'recon',
  },
  {
    seed: 1,
    layout: 'diagonal',
    equipment: ['zsu-23-4', 'strela', 't-80', 'btr-80'],
    mobileRole: 'recon',
  },
  {
    seed: 2,
    layout: 'ridge-outpost',
    equipment: ['btr-80', 'igla', '2k22-tunguska-m', 't-72'],
    mobileRole: 'armored',
  },
  {
    seed: 3,
    layout: 'crescent',
    equipment: ['igla', 'uaz-469', 't-72', '2k22-tunguska-m'],
    mobileRole: 'air-defense',
  },
  {
    seed: 43,
    layout: 'ridge-outpost',
    equipment: ['zsu-23-4', 'uaz-469', 'igla', 't-80'],
    mobileRole: 'armored',
  },
];
const DIFFICULTIES = ['relaxed', 'standard', 'veteran'] as const satisfies readonly Difficulty[];
const FINE_CASES = CORPUS.flatMap((entry) => DIFFICULTIES.map((difficulty) => ({ ...entry, difficulty })));
const EXTRA_FINE_CASES = CORPUS.map((entry, index) => ({
  ...entry,
  difficulty: DIFFICULTIES[index % DIFFICULTIES.length]!,
}));

describe('ground encounter reference-pilot balance', () => {
  it('pins a corpus spanning every layout, mobile role and equipment variant', () => {
    expect(new Set(CORPUS.map(({ layout }) => layout))).toEqual(
      new Set<Layout>(['crosswind', 'crescent', 'diagonal', 'ridge-outpost']),
    );
    expect(new Set(CORPUS.map(({ mobileRole }) => mobileRole))).toEqual(
      new Set<MobileRole>(['armored', 'air-defense', 'recon']),
    );
    expect(new Set(CORPUS.flatMap(({ equipment }) => equipment))).toEqual(
      new Set<GroundEquipmentId>([
        'igla',
        'strela',
        'bmp-2',
        'btr-80',
        't-72',
        't-80',
        'uaz-469',
        'zsu-23-4',
        '2k22-tunguska-m',
      ]),
    );
  });

  it.each(FINE_CASES)(
    'completes fine seed $seed ($layout, $difficulty, $mobileRole mobile)',
    (entry) => verifyReferenceSortie(entry, GROUND_FINE_GENERATOR_VERSION),
    90_000,
  );

  it.each(EXTRA_FINE_CASES)(
    'completes extra-fine seed $seed ($layout, $difficulty, $mobileRole mobile)',
    (entry) => verifyReferenceSortie(entry, GROUND_EXTRA_FINE_GENERATOR_VERSION),
    120_000,
  );

  it('can deliberately leave optional aircraft and the mobile patrol out of a mission run', () => {
    const runtime = createLatestSortieRuntime(2, 'relaxed', GROUND_FINE_GENERATOR_VERSION);
    const result = flyReferenceSortie(runtime, {
      engageOptionalAircraft: false,
      engageOptionalPatrol: false,
    });
    expect(result.runtime.snapshot.status).toBe('succeeded');
    expect(threatArmor(result.runtime, 'helicopter-patrol')).toBeGreaterThan(0);
    expect(threatArmor(result.runtime, 'patrol-scout')).toBeGreaterThan(0);
    const objectiveIds = destroyTargetIds(result.runtime);
    expect(objectiveIds.every((id) => threatArmor(result.runtime, id) === 0)).toBe(true);
  }, 90_000);
});

function verifyReferenceSortie(
  expected: CorpusEntry & { readonly difficulty: Difficulty },
  generatorVersion: typeof GROUND_FINE_GENERATOR_VERSION | typeof GROUND_EXTRA_FINE_GENERATOR_VERSION,
): void {
  const created = createLatestSortieRuntime(expected.seed, expected.difficulty, generatorVersion);
  expect(layoutFromSpawn(created.generated.mission.spawnPosition)).toBe(expected.layout);
  expect(GROUND_IDS.map((id) => created.generated.equipment?.[id])).toEqual(expected.equipment);
  expect(roleFor(created.generated.equipment?.['patrol-scout'])).toBe(expected.mobileRole);
  expectGroundDefinitions(created, expected.equipment);

  const { runtime, metrics } = flyReferenceSortie(created, {
    engageOptionalAircraft: true,
    engageOptionalPatrol: true,
  });
  expect(runtime.descriptor).toMatchObject({
    generatorVersion,
    rulesVersion: '1.6.0',
    difficulty: expected.difficulty,
  });
  expect(runtime.snapshot.status, JSON.stringify({ metrics, snapshot: runtime.snapshot })).toBe('succeeded');
  expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
  expect(runtime.snapshot.combat.threats.every(({ armor }) => armor === 0)).toBe(true);
  expect(metrics.completionTick).toBeLessThan(9_000);
  expect(metrics.armorRemaining).toBeGreaterThan(0);
  expect(metrics.fuelRemaining).toBeGreaterThan(0);
  expect(metrics.cannonRemaining).toBeGreaterThanOrEqual(0);
  expect(metrics.rocketsRemaining).toBeGreaterThanOrEqual(0);
  const capacities = runtime.generated.combat.resourceCapacities;
  expect(metrics.armorRemaining).toBeLessThanOrEqual(capacities.armor);
  expect(metrics.fuelRemaining).toBeLessThanOrEqual(capacities.fuelTicks);
  expect(metrics.cannonRemaining).toBeLessThanOrEqual(capacities.cannonAmmo);
  expect(metrics.rocketsRemaining).toBeLessThanOrEqual(capacities.rockets);
  expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
}

function expectGroundDefinitions(
  runtime: ReturnType<typeof createLatestSortieRuntime>,
  equipment: CorpusEntry['equipment'],
): void {
  for (const [index, id] of GROUND_IDS.entries()) {
    const definition = runtime.generated.combat.threats?.find((threat) => threat.id === id);
    if (!definition) throw new Error(`Missing generated ground threat ${id}.`);
    const role = roleFor(equipment[index]);
    expect(definition.groundFootprintRadius).toBeGreaterThan(0);
    expect(definition.attackProfile).toBe(role === 'recon' ? undefined : role);
    if (id === 'patrol-scout') {
      expect(definition.patrol?.kind).toBe('scout-loop');
      expect(role).toBe(roleFor(runtime.generated.equipment?.[id]));
    } else {
      expect(definition.patrol).toBeUndefined();
    }
  }
}

function threatArmor(runtime: ReturnType<typeof createLatestSortieRuntime>, id: string): number {
  const threat = runtime.snapshot.combat.threats.find((candidate) => candidate.id === id);
  if (!threat) throw new Error(`Missing threat ${id}.`);
  return threat.armor;
}

function destroyTargetIds(runtime: ReturnType<typeof createLatestSortieRuntime>): readonly string[] {
  const objective = runtime.generated.mission.objectives.find(({ type }) => type === 'destroy');
  return objective?.type === 'destroy' ? objective.targetIds : [];
}

function roleFor(equipment: GroundEquipmentId | undefined): 'infantry' | MobileRole | undefined {
  if (equipment === 'igla' || equipment === 'strela') return 'infantry';
  if (equipment === 'bmp-2' || equipment === 't-72' || equipment === 't-80') return 'armored';
  if (equipment === 'zsu-23-4' || equipment === '2k22-tunguska-m') return 'air-defense';
  if (equipment === 'uaz-469' || equipment === 'btr-80') return 'recon';
  return undefined;
}

function layoutFromSpawn(position: Readonly<{ x: number; z: number }>): Layout {
  if (position.x > 90 && position.z > 80) return 'ridge-outpost';
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
