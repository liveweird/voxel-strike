import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  addRecoveryObjective,
  generateSortie,
  createFinalizedSortieReservationCheck,
  isExpandedGenerator,
  isRecoveryObjectivesGenerator,
  type GeneratedSortie,
  type RecoveryScenarioKind,
} from '../src/index.js';

const VARIANTS = [
  [0, 'prisoner-of-war', 'rescue-prisoner-of-war', 'Rescue prisoner of war'],
  [1, 'downed-pilot', 'rescue-downed-pilot', 'Evacuate downed pilot'],
  [2, 'crash-black-box', 'retrieve-crash-black-box', 'Recover crash-site black box'],
] as const;

describe('Expanded Desert Fine recovery objectives', () => {
  it('publishes the exact 1.70 profile identity', () => {
    expect(RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION).toBe('1.70.0');
    expect(isRecoveryObjectivesGenerator(RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each(VARIANTS)(
    'assigns the expected recovery for seed %i',
    (seed, kind, objectiveId, label) => {
      const sortie = generateSortie(seed, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const historical = generateSortie(seed, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const objective = assignedObjective(sortie, kind);
      const replacedId = kind === 'downed-pilot' ? 'rescue-airfield-crew' : 'retrieve-base-intelligence';
      const replaced = historical.mission.objectives.find(({ id }) => id === replacedId);
      if (!replaced || (replaced.type !== 'rescue' && replaced.type !== 'retrieve')) {
        throw new Error(`Missing historical interaction ${replacedId}.`);
      }

      expect(sortie.recoveryScenario).toEqual({ objectiveId, kind });
      expect(objective).toMatchObject({ id: objectiveId, label });
      expect(objective.pickupPosition).toEqual(replaced.pickupPosition);
      expect(objective.prerequisiteIds).toEqual(replaced.prerequisiteIds);
      expect(sortie.mission.objectives).toHaveLength(historical.mission.objectives.length);
      expect(sortie.mission.objectives.some(({ id }) => id === replacedId)).toBe(false);
      expect(sortie.landmarks).toContainEqual(
        expect.objectContaining({
          id:
            kind === 'prisoner-of-war'
              ? 'prisoner-of-war'
              : kind === 'downed-pilot'
                ? 'downed-pilot'
                : 'crash-black-box',
          objectiveId,
          position: objective.pickupPosition,
        }),
      );
      assertFlatSupport(sortie, objective.pickupPosition.x, objective.pickupPosition.z, 4.5);
      expect(sortie.mission).toMatchObject({
        id: `desert-sortie-v170-${seed.toString(16).padStart(8, '0')}`,
        source: { generatorVersion: RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION },
      });
    },
    120_000,
  );

  it.each([2, 5, 8, 11, 17, 20, 23])(
    'authors a supported reservation-safe wreck for black-box seed %i',
    (seed) => {
      const first = generateSortie(seed, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const second = generateSortie(seed, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const objective = assignedObjective(first, 'crash-black-box');
      const wreck = first.structures.find(({ id }) => id === 'recovery-crash-wreck');
      const landmark = first.landmarks.find(({ id }) => id === 'recovery-crash-wreck');

      expect(wreck?.cells.length).toBeGreaterThanOrEqual(20);
      expect(wreck).toEqual(second.structures.find(({ id }) => id === 'recovery-crash-wreck'));
      expect(landmark).toEqual(second.landmarks.find(({ id }) => id === 'recovery-crash-wreck'));
      expect(
        Math.hypot(
          landmark!.position.x - objective.pickupPosition.x,
          landmark!.position.z - objective.pickupPosition.z,
        ),
      ).toBeGreaterThan(6.5);
      for (const cell of wreck!.cells) {
        expect(first.world.isSolidMaterial(first.world.getVoxel(cell.x, cell.y, cell.z))).toBe(true);
      }
      const bounds = {
        minX: Math.min(...wreck!.cells.map(({ x }) => x)) * first.world.voxelSize,
        maxX: (Math.max(...wreck!.cells.map(({ x }) => x)) + 1) * first.world.voxelSize,
        minZ: Math.min(...wreck!.cells.map(({ z }) => z)) * first.world.voxelSize,
        maxZ: (Math.max(...wreck!.cells.map(({ z }) => z)) + 1) * first.world.voxelSize,
      };
      const conflicts = createFinalizedSortieReservationCheck({
        ...first,
        structures: first.structures.filter(({ id }) => id !== 'recovery-crash-wreck'),
      });
      expect(conflicts(bounds)).toBe(false);
    },
    120_000,
  );

  it('leaves the published 1.69 profile unchanged', () => {
    const before = generateSortie(2, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    generateSortie(2, RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);

    expect(generateSortie(2, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toEqual(before);
  }, 120_000);

  it('substitutes a downed-pilot rescue when every bounded wreck site is reserved', () => {
    const historical = generateSortie(2, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const sortie = addRecoveryObjective({
      ...historical,
      structures: [
        ...historical.structures,
        {
          id: 'reserved-recovery-domain',
          cells: [
            { x: 0, y: 0, z: 0 },
            { x: historical.world.dimensions.x - 1, y: 0, z: historical.world.dimensions.z - 1 },
          ],
        },
      ],
    });

    expect(sortie.recoveryScenario).toEqual({
      objectiveId: 'rescue-downed-pilot',
      kind: 'downed-pilot',
    });
    expect(sortie.mission.objectives).toContainEqual(
      expect.objectContaining({
        id: 'rescue-downed-pilot',
        type: 'rescue',
        label: 'Evacuate downed pilot',
        personId: 'downed-pilot',
      }),
    );
    expect(sortie.structures.some(({ id }) => id === 'recovery-crash-wreck')).toBe(false);
    expect(sortie.mission.objectives.some(({ id }) => id === 'retrieve-crash-black-box')).toBe(false);
  }, 120_000);
});

function assignedObjective(sortie: GeneratedSortie, kind: RecoveryScenarioKind) {
  const objective = sortie.mission.objectives.find(({ id }) => id === sortie.recoveryScenario?.objectiveId);
  if (!objective || (objective.type !== 'rescue' && objective.type !== 'retrieve')) {
    throw new Error(`Missing ${kind} recovery objective.`);
  }
  return objective;
}

function assertFlatSupport(sortie: GeneratedSortie, centerX: number, centerZ: number, halfWidth: number) {
  const support = surfaceHeight(sortie.world, centerX, centerZ);
  expect(support).toBeDefined();
  for (let z = centerZ - halfWidth; z < centerZ + halfWidth; z += sortie.world.voxelSize)
    for (let x = centerX - halfWidth; x < centerX + halfWidth; x += sortie.world.voxelSize)
      expect(surfaceHeight(sortie.world, x, z)).toBe(support);
}
