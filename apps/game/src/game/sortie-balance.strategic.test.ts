import { validateContract, type Difficulty } from '@voxel-strike/contracts';
import {
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  type GroundEquipmentId,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, type SortieRuntime } from './sortie-replay.js';

const GROUND_IDS = ['turret-north', 'turret-south', 'turret-watch', 'patrol-scout'] as const;
type Layout = 'crosswind' | 'crescent' | 'diagonal' | 'ridge-outpost';
type EncounterFamily = 'ground' | 'strategic';

interface CorpusEntry {
  readonly seed: number;
  readonly layout: Layout;
  readonly family: EncounterFamily;
  readonly equipment?: Readonly<Partial<Record<(typeof GROUND_IDS)[number], GroundEquipmentId>>>;
}

const CORPUS: readonly CorpusEntry[] = [
  { seed: 8, layout: 'crosswind', family: 'ground' },
  { seed: 4, layout: 'crescent', family: 'ground' },
  { seed: 5, layout: 'diagonal', family: 'ground' },
  { seed: 2, layout: 'ridge-outpost', family: 'ground' },
  {
    seed: 67,
    layout: 'crosswind',
    family: 'strategic',
    equipment: { 'turret-north': '9k33-osa', 'turret-watch': 'scud-b' },
  },
  {
    seed: 10,
    layout: 'crescent',
    family: 'strategic',
    equipment: { 'turret-south': 'bm-21-grad', 'turret-watch': 's-300ps' },
  },
  {
    seed: 16,
    layout: 'diagonal',
    family: 'strategic',
    equipment: { 'turret-south': '9k37-buk', 'turret-watch': 'bm-21-grad' },
  },
  {
    seed: 23,
    layout: 'ridge-outpost',
    family: 'strategic',
    equipment: { 'turret-south': 'bm-21-grad', 'turret-watch': '9k37-buk' },
  },
];
const DIFFICULTIES = ['relaxed', 'standard', 'veteran'] as const satisfies readonly Difficulty[];
const FINE_CASES = CORPUS.flatMap((entry) => DIFFICULTIES.map((difficulty) => ({ ...entry, difficulty })));
const EXTRA_FINE_CASES = CORPUS.map((entry, index) => ({
  ...entry,
  difficulty: DIFFICULTIES[index % DIFFICULTIES.length]!,
}));

describe('strategic encounter reference-pilot balance', () => {
  it('pins both encounter families across all layouts and strategic equipment variants', () => {
    expect(new Set(CORPUS.map(({ family }) => family))).toEqual(
      new Set<EncounterFamily>(['ground', 'strategic']),
    );
    expect(new Set(CORPUS.map(({ layout }) => layout))).toEqual(
      new Set<Layout>(['crosswind', 'crescent', 'diagonal', 'ridge-outpost']),
    );
    expect(
      new Set(
        CORPUS.flatMap(({ equipment }) => Object.values(equipment ?? {})).filter(
          (item): item is GroundEquipmentId => item !== undefined,
        ),
      ),
    ).toEqual(new Set(['9k33-osa', '9k37-buk', 's-300ps', 'scud-b', 'bm-21-grad']));
  });

  it.each(FINE_CASES)(
    'completes fine seed $seed ($layout, $family, $difficulty)',
    (entry) => verifyReferenceSortie(entry, STRATEGIC_FINE_GENERATOR_VERSION),
    120_000,
  );

  it.each(EXTRA_FINE_CASES)(
    'completes extra-fine seed $seed ($layout, $family, $difficulty)',
    (entry) => verifyReferenceSortie(entry, STRATEGIC_EXTRA_FINE_GENERATOR_VERSION),
    180_000,
  );
});

function verifyReferenceSortie(
  expected: CorpusEntry & { readonly difficulty: Difficulty },
  generatorVersion: typeof STRATEGIC_FINE_GENERATOR_VERSION | typeof STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
): void {
  const created = createLatestSortieRuntime(expected.seed, expected.difficulty, generatorVersion);
  expect(layoutFromSpawn(created.generated.mission.spawnPosition)).toBe(expected.layout);
  for (const id of GROUND_IDS) {
    const equipment = expected.equipment?.[id];
    if (equipment !== undefined) expect(created.generated.equipment?.[id]).toBe(equipment);
  }
  expectEncounterDefinition(created, expected.family);

  const { runtime, metrics } = flyReferenceSortie(created, { engageOptionalAircraft: true });
  expect(runtime.descriptor).toMatchObject({
    generatorVersion,
    rulesVersion: '1.7.0',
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

  if (expected.family === 'ground') {
    expectGroundFamilyIdentity(runtime, metrics, expected, generatorVersion);
  }
}

function expectEncounterDefinition(runtime: SortieRuntime, family: EncounterFamily): void {
  const definitions = runtime.generated.combat.threats ?? [];
  const defense = definitions.find(({ attackProfile }) => attackProfile === 'strategic-defense');
  const launcher = definitions.find(({ attackProfile }) => attackProfile === 'passive');
  const destroy = runtime.generated.mission.objectives.find(({ type }) => type === 'destroy');
  if (family === 'ground') {
    expect(defense).toBeUndefined();
    expect(launcher).toBeUndefined();
    return;
  }
  expect(defense).toBeDefined();
  expect(launcher).toBeDefined();
  expect(destroy?.type).toBe('destroy');
  if (!defense || !launcher || destroy?.type !== 'destroy') {
    throw new Error('Strategic encounter lacks its defense, launcher or destroy objective.');
  }
  expect(new Set(destroy.targetIds)).toEqual(new Set([defense.id, launcher.id]));
  expect(destroy.requiredCount).toBe(2);
}

function expectGroundFamilyIdentity(
  strategic: SortieRuntime,
  strategicMetrics: ReturnType<typeof flyReferenceSortie>['metrics'],
  expected: CorpusEntry & { readonly difficulty: Difficulty },
  generatorVersion: typeof STRATEGIC_FINE_GENERATOR_VERSION | typeof STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
): void {
  const groundVersion =
    generatorVersion === STRATEGIC_FINE_GENERATOR_VERSION
      ? GROUND_FINE_GENERATOR_VERSION
      : GROUND_EXTRA_FINE_GENERATOR_VERSION;
  const { runtime: ground, metrics: groundMetrics } = flyReferenceSortie(
    createLatestSortieRuntime(expected.seed, expected.difficulty, groundVersion),
    { engageOptionalAircraft: true },
  );
  expect(strategic.generated.combat).toEqual(ground.generated.combat);
  expect(strategic.generated.equipment).toEqual(ground.generated.equipment);
  expect(strategicMetrics).toEqual(groundMetrics);
  expect(strategic.snapshot.combat).toEqual(ground.snapshot.combat);
  expect(strategic.snapshot.objectives).toEqual(ground.snapshot.objectives);
  expect(strategic.snapshot.status).toBe(ground.snapshot.status);
  expect(strategic.removedVoxels).toBe(ground.removedVoxels);
}

function layoutFromSpawn(position: Readonly<{ x: number; z: number }>): Layout {
  if (position.x > 90 && position.z > 80) return 'ridge-outpost';
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
