import { validateContract } from '@voxel-strike/contracts';
import { STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';
import { selectWaypoint } from './waypoint-presentation.js';

function structureAssignment(runtime: SortieRuntime) {
  const definition = runtime.generated.mission.objectives.find(
    (objective) => objective.type === 'destroy-structure',
  );
  const progress = runtime.snapshot.objectives.find(({ id }) => id === definition?.id);
  if (!definition || !progress) throw new Error('Expected a structure objective and its progress.');
  return { definition, progress };
}

function remainingVoxels(runtime: SortieRuntime, structureId: string): number {
  const { world, structures } = runtime.generated;
  const structure = structures.find(({ id }) => id === structureId);
  if (!structure) throw new Error(`Missing owned target ${structureId}.`);
  return structure.cells.filter(({ x, y, z }) => world.isSolidMaterial(world.getVoxel(x, y, z))).length;
}

describe('seeded structure assignments', () => {
  it.each([
    [16, 'bridge'],
    [17, 'fuel-tank'],
    [18, 'communications-post'],
    [19, 'radar'],
  ] as const)(
    'completes seed %i with its named %s target and extracts through ordinary commands',
    (seed, kind) => {
      const runtime = createLatestSortieRuntime(
        seed,
        'standard',
        STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      );
      const { definition, progress } = structureAssignment(runtime);
      expect(definition.targetKind).toBe(kind);
      expect(progress).toMatchObject({ status: 'pending', completedCount: 0 });
      expect(remainingVoxels(runtime, definition.structureId)).toBe(definition.initialVoxelCount);
      expect(runtime.snapshot.combat.resources.rockets).toBe(kind === 'bridge' ? 6 : 4);

      const { metrics } = flyReferenceSortie(runtime);
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(structureAssignment(runtime).progress).toMatchObject({
        status: 'complete',
        completedCount: definition.requiredRemovedVoxels,
      });
      expect(
        definition.initialVoxelCount - remainingVoxels(runtime, definition.structureId),
      ).toBeGreaterThanOrEqual(definition.requiredRemovedVoxels);
      expect(selectWaypoint(runtime.generated, runtime.snapshot).id).toBe('extraction');
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    120_000,
  );

  it('restores a partially damaged command post and reproduces its subsequent extraction', () => {
    const runtime = createLatestSortieRuntime(
      18,
      'standard',
      STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
    );
    const { definition } = structureAssignment(runtime);

    while (
      runtime.snapshot.status === 'active' &&
      runtime.snapshot.combat.tick < 4_000 &&
      structureAssignment(runtime).progress.completedCount === 0
    ) {
      flyReferenceSortie(runtime, { maximumTicks: runtime.snapshot.combat.tick + 6 });
    }
    const { progress } = structureAssignment(runtime);
    expect(progress.completedCount).toBeGreaterThan(0);
    expect(progress.completedCount).toBeLessThan(definition.requiredRemovedVoxels);
    expect(progress.status).toBe('pending');
    expect(runtime.snapshot.extractionTicks).toBe(0);

    const restored = restoreSortie(JSON.parse(JSON.stringify(runtime.getSave('2026-12-26T22:00:00Z'))));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(remainingVoxels(restored, definition.structureId)).toBe(
      remainingVoxels(runtime, definition.structureId),
    );
    const expected = flyReferenceSortie(runtime);
    const replay = flyReferenceSortie(restored);
    expect(replay.metrics).toEqual(expected.metrics);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.snapshot.status).toBe('succeeded');
  }, 120_000);
});
