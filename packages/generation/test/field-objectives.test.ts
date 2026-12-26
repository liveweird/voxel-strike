import { describe, expect, it } from 'vitest';

import {
  COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  addFieldObjective,
  generateSortie,
  isExpandedGenerator,
  isFieldObjectivesGenerator,
  type GeneratedSortie,
} from '../src/index.js';

const EXPECTED_VARIANTS = [
  [0, 'aircraft'],
  [5, 'ground'],
  [8, 'aircraft'],
  [11, 'sector'],
  [42, 'convoy'],
  [43, 'sector'],
  [67, 'sector'],
  [0xffff_ffff, 'sector'],
] as const;

describe('Expanded Desert Fine field objectives', () => {
  it('publishes the exact 1.68 profile identity', () => {
    expect(FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION).toBe('1.68.0');
    expect(isFieldObjectivesGenerator(FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each(EXPECTED_VARIANTS)(
    'assigns the expected immutable roster for seed %i',
    (seed, kind) => {
      const sortie = generateSortie(seed, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const historical = generateSortie(seed, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
      const objective = fieldObjective(sortie);

      expect(sortie.fieldObjective?.kind).toBe(kind);
      expect(sortie.mission.objectives.slice(0, -1)).toEqual(historical.mission.objectives);
      expect(objective.requiredCount).toBe(objective.targetIds.length);
      expect(new Set(objective.targetIds).size).toBe(objective.targetIds.length);
      expect(
        objective.targetIds.every((id) => sortie.combat.threats?.some((threat) => threat.id === id)),
      ).toBe(true);
      expect(sortie.mission).toMatchObject({
        id: `desert-sortie-v168-${seed.toString(16).padStart(8, '0')}`,
        source: { generatorVersion: FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION },
      });
    },
    120_000,
  );

  it('uses the existing named patrol for a single-aircraft assignment', () => {
    const sortie = generateSortie(0, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);

    expect(fieldObjective(sortie).targetIds).toEqual(['helicopter-patrol']);
    expect(sortie.combat.threats?.some(({ id }) => id === 'helicopter-patrol-wingman')).toBe(false);
  }, 120_000);

  it('authors a modest two-member squadron on a reproducible seed and rotates its validated circuit', () => {
    const first = generateSortie(4, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(4, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objective = fieldObjective(first);
    const leader = first.combat.threats?.find(({ id }) => id === 'helicopter-patrol');
    const wingman = first.combat.threats?.find(({ id }) => id === 'helicopter-patrol-wingman');

    expect(objective.targetIds).toEqual(['helicopter-patrol', 'helicopter-patrol-wingman']);
    expect(wingman).toEqual(second.combat.threats?.find(({ id }) => id === 'helicopter-patrol-wingman'));
    expect(wingman).toMatchObject({
      armor: 72,
      protectionClass: 'aircraft',
      hostileWeapon: 'air-to-air-missile',
    });
    expect(wingman?.aerial?.waypoints[0]).toEqual({ x: wingman?.position.x, z: wingman?.position.z });
    expect(wingman?.aerial?.waypoints).toEqual([
      ...leader!.aerial!.waypoints.slice(2),
      ...leader!.aerial!.waypoints.slice(0, 2),
    ]);
  }, 120_000);

  it('targets every actor assigned to the selected safe convoy route', () => {
    const sortie = generateSortie(42, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objective = fieldObjective(sortie);
    const routeId = sortie.combat.roadRoutes?.[0]?.id;
    const convoy = sortie.combat.threats
      ?.filter(({ roadTravel }) => roadTravel?.routeId === routeId)
      .map(({ id }) => id);

    expect(sortie.fieldObjective?.kind).toBe('convoy');
    expect(objective.targetIds).toEqual(convoy);
    expect(convoy?.length).toBeGreaterThanOrEqual(2);
  }, 120_000);

  it('keeps the assigned sector bounded around its explicit personnel roster', () => {
    const sortie = generateSortie(11, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objective = fieldObjective(sortie);
    const assignment = sortie.fieldObjective;

    expect(assignment?.kind).toBe('sector');
    if (assignment?.kind !== 'sector') throw new Error('Expected sector assignment.');
    expect(assignment.radius).toBeGreaterThanOrEqual(10);
    expect(assignment.radius).toBeLessThan(50);
    expect(objective.targetIds).toHaveLength(3);
    for (const id of objective.targetIds) {
      const actor = sortie.combat.threats?.find((threat) => threat.id === id);
      expect(actor).toBeDefined();
      expect(
        Math.hypot(actor!.position.x - assignment.center.x, actor!.position.z - assignment.center.z),
      ).toBeLessThan(assignment.radius);
    }
  }, 120_000);

  it('falls back to a genuine named ground assignment when a complete sector roster cannot be placed', () => {
    const historical = generateSortie(11, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
    const anchor = historical.combat.threats?.find(({ id }) =>
      ['igla', 'strela', 'mortar-team'].includes(historical.equipment?.[id] ?? ''),
    );
    if (!anchor) throw new Error('Expected prepared personnel anchor.');
    const scale = 1 / historical.world.voxelSize;
    const cells = [];
    for (let z = Math.floor((anchor.position.z - 10) * scale); z <= (anchor.position.z + 10) * scale; z += 1)
      for (
        let x = Math.floor((anchor.position.x - 10) * scale);
        x <= (anchor.position.x + 10) * scale;
        x += 1
      )
        cells.push({ x, y: 0, z });

    const sortie = addFieldObjective({
      ...historical,
      structures: [...historical.structures, { id: 'restricted-sector-footprint', cells }],
    });
    const objective = fieldObjective(sortie);

    expect(sortie.fieldObjective?.kind).toBe('ground');
    expect(objective.id).toBe('field-objective-ground');
    expect(objective.targetIds).toHaveLength(1);
    expect(sortie.equipment?.[objective.targetIds[0]!]).not.toBeUndefined();
    expect(sortie.combat.threats?.some(({ id }) => id.startsWith('field-sector-defender-'))).toBe(false);
  }, 120_000);

  it('leaves 1.67 exact scope and operation triggers unchanged', () => {
    const before = generateSortie(8, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
    generateSortie(8, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const after = generateSortie(8, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);

    expect(after).toEqual(before);
    expect(after.combat.airfieldResponse?.triggerTargetIds).toEqual([
      'turret-north',
      'installation-airfield-defender-tunguska',
      'installation-airfield-defender-osa',
    ]);
  }, 120_000);
});

function fieldObjective(sortie: GeneratedSortie) {
  const objective = sortie.mission.objectives.find(({ id }) => id === sortie.fieldObjective?.objectiveId);
  if (!objective || objective.type !== 'destroy') throw new Error('Missing generated destroy objective.');
  return objective;
}
