import type { WorldVector3 } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  addStructureObjective,
  generateSortie,
  isExpandedGenerator,
  isStructureObjectivesGenerator,
  type GeneratedSortie,
  type StructureObjectiveTargetKind,
} from '../src/index.js';

interface StructureObjectiveView {
  readonly id: string;
  readonly type: 'destroy-structure';
  readonly label: string;
  readonly structureId: string;
  readonly targetKind: StructureObjectiveTargetKind;
  readonly targetPosition: Readonly<WorldVector3>;
  readonly initialVoxelCount: number;
  readonly requiredRemovedVoxels: number;
}

const STRUCTURE_VARIANTS = [
  [16, 'bridge', 'water-bridge-01', 'Breach river bridge'],
  [17, 'fuel-tank', 'installation-airfield-fuel-tank-1', 'Destroy fuel tank'],
  [18, 'communications-post', 'installation-base-command-2', 'Destroy communications post'],
  [19, 'radar', 'installation-base-radar-3', 'Destroy radar installation'],
] as const;

describe('Expanded Desert Fine structure objectives', () => {
  it('publishes the exact 1.69 profile identity', () => {
    expect(STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION).toBe('1.69.0');
    expect(isStructureObjectivesGenerator(STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it.each(STRUCTURE_VARIANTS)(
    'assigns one solid authored target for seed %i (%s)',
    (seed, targetKind, structureId, label) => {
      const sortie = generateSortie(seed, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
      const historical = generateSortie(seed, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
      const objective = structureObjective(sortie);
      const structure = sortie.structures.find(({ id }) => id === structureId);
      if (!structure) throw new Error(`Missing expected target structure ${structureId}.`);
      const liveCells = structure.cells.filter((coordinate) =>
        sortie.world.isSolidMaterial(sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)),
      );
      const voxel = {
        x: Math.floor(objective.targetPosition.x / sortie.world.voxelSize),
        y: Math.floor(objective.targetPosition.y / sortie.world.voxelSize),
        z: Math.floor(objective.targetPosition.z / sortie.world.voxelSize),
      };

      expect(objective).toMatchObject({ targetKind, structureId, label });
      expect(sortie.mission.objectives.filter(({ type }) => type === 'destroy-structure')).toHaveLength(1);
      expect(sortie.mission.objectives.slice(0, -1)).toEqual(historical.mission.objectives);
      expect(objective.initialVoxelCount).toBe(liveCells.length);
      expect(objective.requiredRemovedVoxels).toBeGreaterThan(0);
      expect(objective.requiredRemovedVoxels).toBeLessThanOrEqual(objective.initialVoxelCount);
      if (targetKind === 'bridge') expect(objective.requiredRemovedVoxels).toBeLessThanOrEqual(48);
      if (targetKind === 'fuel-tank') {
        expect(objective.requiredRemovedVoxels).toBe(objective.initialVoxelCount);
      }
      expect(liveCells).toContainEqual(voxel);
      expect(sortie.world.isSolidMaterial(sortie.world.getVoxel(voxel.x, voxel.y, voxel.z))).toBe(true);
      expect(sortie.mission).toMatchObject({
        id: `desert-sortie-v169-${seed.toString(16).padStart(8, '0')}`,
        source: { generatorVersion: STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION },
      });
    },
    120_000,
  );

  it('retains the exact 1.68 actor assignment on seeds without bit 16', () => {
    const seed = 42;
    const current = generateSortie(seed, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const actorProfile = generateSortie(seed, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);

    expect(current.fieldObjective).toEqual(actorProfile.fieldObjective);
    expect(current.mission.objectives).toEqual(actorProfile.mission.objectives);
    expect(current.structures).toEqual(actorProfile.structures);
    expect(current.combat).toEqual(actorProfile.combat);
    expect(current.landmarks).toEqual(actorProfile.landmarks);
    expect(current.installations).toEqual(actorProfile.installations);
    expect(current.waterBodies).toEqual(actorProfile.waterBodies);
    expect(current.mission).toEqual({
      ...actorProfile.mission,
      id: 'desert-sortie-v169-0000002a',
      source: {
        ...actorProfile.mission.source,
        generatorVersion: STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      },
    });
  }, 120_000);

  it('falls forward deterministically when the preferred authored kind is unavailable', () => {
    const base = generateSortie(16, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
    const withoutBridges = {
      ...base,
      structures: base.structures.filter(({ id }) => !id.startsWith('water-bridge-')),
    };
    const first = addStructureObjective(withoutBridges);
    const second = addStructureObjective(withoutBridges);

    expect(structureObjective(first)).toMatchObject({
      targetKind: 'fuel-tank',
      structureId: 'installation-airfield-fuel-tank-1',
    });
    expect(first.mission).toEqual(second.mission);
    expect(first.combat).toBe(base.combat);
    expect(first.landmarks).toBe(base.landmarks);
    expect(first.installations).toBe(base.installations);
    expect(first.waterBodies).toBe(base.waterBodies);
  }, 120_000);

  it('leaves the published 1.67 and 1.68 profiles unchanged', () => {
    const countermeasuresBefore = generateSortie(19, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
    const actorsBefore = generateSortie(19, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    generateSortie(19, STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);

    expect(generateSortie(19, COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION)).toEqual(countermeasuresBefore);
    expect(generateSortie(19, FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION)).toEqual(actorsBefore);
  }, 120_000);
});

function structureObjective(sortie: GeneratedSortie): StructureObjectiveView {
  const objective = sortie.mission.objectives.find(({ type }) => type === 'destroy-structure');
  if (!objective || objective.type !== 'destroy-structure') {
    throw new Error('Missing generated destroy-structure objective.');
  }
  return objective;
}
