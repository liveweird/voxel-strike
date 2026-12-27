import { describe, expect, it } from 'vitest';

import {
  RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  addReconObjective,
  generateSortie,
  isExpandedGenerator,
  isReconObjectivesGenerator,
  type GeneratedSortie,
} from '../src/index.js';

describe('Expanded Desert Fine reconnaissance objectives', () => {
  it('publishes the exact 1.71 profile identity', () => {
    expect(RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION).toBe('1.71.0');
    expect(isReconObjectivesGenerator(RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it('assigns one live authored subject for photo reconnaissance', () => {
    const sortie = generateSortie(0, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const repeated = generateSortie(0, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objectives = scanObjectives(sortie);

    expect(objectives).toHaveLength(1);
    expect(objectives[0]).toMatchObject({
      id: 'recon-photo-subject',
      label: expect.stringMatching(/^Photograph /),
      subjectStructureId: expect.any(String),
      requiredScanTicks: 120,
      maximumRange: 36,
      framingRadius: 2,
    });
    expect(scanObjectives(repeated)).toEqual(objectives);
    expect(sortie.structures.some(({ id }) => id === objectives[0]!.subjectStructureId)).toBe(true);
    expect(
      sortie.mission.objectives.some(
        (objective) =>
          objective.type === 'destroy-structure' &&
          objective.structureId === objectives[0]!.subjectStructureId,
      ),
    ).toBe(false);
    assertSupportedAnchor(sortie, objectives[0]!.targetPosition);
    expect(sortie.mission).toMatchObject({
      id: 'desert-sortie-v171-00000000',
      source: { generatorVersion: RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION },
    });
  }, 120_000);

  it('assigns three separated area observation points', () => {
    const sortie = generateSortie(32, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objectives = scanObjectives(sortie);

    expect(objectives).toHaveLength(3);
    for (const [index, objective] of objectives.entries()) {
      expect(objective).toMatchObject({
        id: `recon-area-point-${index + 1}`,
        label: expect.stringMatching(/^Observe /),
        requiredScanTicks: 120,
        maximumRange: 36,
        framingRadius: 2,
      });
      expect(objective.subjectStructureId).toBeUndefined();
      assertSupportedAnchor(sortie, objective.targetPosition);
      for (const other of objectives.slice(index + 1)) {
        expect(
          Math.hypot(
            objective.targetPosition.x - other.targetPosition.x,
            objective.targetPosition.z - other.targetPosition.z,
          ),
        ).toBeGreaterThanOrEqual(5);
      }
    }
  }, 120_000);

  it.each([0, 32])(
    'keeps installation operations and named recovery for recon seed %i',
    (seed) => {
      const sortie = generateSortie(seed, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      expect(sortie.installations).toHaveLength(2);
      expect(sortie.recoveryScenario).toBeDefined();
      expect(sortie.mission.objectives.some(({ id }) => id.startsWith('field-objective-'))).toBe(false);
      expect(sortie.mission.objectives.some(({ type }) => type === 'destroy-structure')).toBe(false);
    },
    120_000,
  );

  it('retains the preceding actor and structure rotation on non-recon seeds', () => {
    const sortie = generateSortie(17, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const historical = generateSortie(17, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    expect(scanObjectives(sortie)).toHaveLength(0);
    expect(sortie.mission.objectives).toEqual(historical.mission.objectives);
    expect(sortie.combat).toEqual(historical.combat);
    expect(sortie.mission.source).toMatchObject({ generatorVersion: '1.71.0' });
  }, 120_000);

  it('falls back to one photo subject when an area profile lacks three separated anchors', () => {
    const historical = generateSortie(32, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const supported = historical.structures.find(({ id }) => /-(radar|command|hangar|watchtower)-/.test(id));
    if (!supported) throw new Error('Expected one installation observation subject.');

    const sortie = addReconObjective({ ...historical, structures: [supported] });
    expect(scanObjectives(sortie)).toEqual([
      expect.objectContaining({
        id: 'recon-photo-subject',
        type: 'scan',
        subjectStructureId: supported.id,
      }),
    ]);
  }, 120_000);

  it('leaves the published 1.70 profile unchanged', () => {
    const before = generateSortie(32, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    generateSortie(32, RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    expect(generateSortie(32, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toEqual(before);
  }, 120_000);
});

function scanObjectives(sortie: GeneratedSortie) {
  return sortie.mission.objectives.filter((objective) => objective.type === 'scan');
}

function assertSupportedAnchor(
  sortie: GeneratedSortie,
  position: Readonly<{ x: number; y: number; z: number }>,
) {
  const scale = 1 / sortie.world.voxelSize;
  const x = Math.floor(position.x * scale);
  const z = Math.floor(position.z * scale);
  const y = Math.floor((position.y - 0.05) * scale) - 1;
  expect(sortie.world.isSolidMaterial(sortie.world.getVoxel(x, y, z))).toBe(true);
  expect(sortie.world.isSolidMaterial(sortie.world.getVoxel(x, y + 1, z))).toBe(false);
}
