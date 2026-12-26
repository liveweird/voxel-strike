import { CONTRACT_FORMAT_VERSION, validateContract, type FlightInput } from '@voxel-strike/contracts';
import { FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';
import { selectWaypoint } from './waypoint-presentation.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function assignmentOf(runtime: SortieRuntime) {
  const field = runtime.generated.fieldObjective;
  const objective = runtime.generated.mission.objectives.find(({ id }) => id === field?.objectiveId);
  const progress = runtime.snapshot.objectives.find(({ id }) => id === field?.objectiveId);
  if (!field || objective?.type !== 'destroy' || !progress) {
    throw new Error('Expected a field assignment and its authoritative progress.');
  }
  return { field, objective, progress };
}

describe('seeded field assignments', () => {
  it.each([
    [8, 'aircraft'],
    [4, 'aircraft'],
    [5, 'ground'],
    [42, 'convoy'],
    [11, 'sector'],
  ] as const)(
    'completes seed %i with its assigned %s roster and normal extraction',
    (seed, kind) => {
      const runtime = createLatestSortieRuntime(
        seed,
        'standard',
        FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      );
      const { field, objective, progress } = assignmentOf(runtime);
      expect(field.kind).toBe(kind);
      expect(progress).toMatchObject({
        status: 'pending',
        completedCount: 0,
        requiredCount: objective.targetIds.length,
      });
      if (kind === 'aircraft') expect(objective.targetIds).toHaveLength(seed === 4 ? 2 : 1);
      if (kind === 'convoy') expect(objective.targetIds.length).toBeGreaterThanOrEqual(2);
      if (kind === 'sector') expect(objective.targetIds).toHaveLength(3);
      expect(Object.isFrozen(field)).toBe(true);

      for (let tick = 1; tick <= 12; tick += 1) {
        runtime.step({
          formatVersion: CONTRACT_FORMAT_VERSION,
          type: 'sortie-input',
          tick,
          playerId: runtime.snapshot.combat.flight.playerId,
          input: { flight: IDLE, aimPoint: null },
        });
      }
      expect(assignmentOf(runtime).progress.completedCount).toBe(0);
      expect(
        runtime.snapshot.combat.threats.filter(
          ({ id, armor }) => armor > 0 && objective.targetIds.includes(id),
        ),
      ).toHaveLength(objective.targetIds.length);

      const { metrics } = flyReferenceSortie(runtime);
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(metrics.disabledTargets).toEqual(expect.arrayContaining([...objective.targetIds]));
      expect(assignmentOf(runtime).progress).toMatchObject({
        status: 'complete',
        completedCount: objective.targetIds.length,
      });
      expect(selectWaypoint(runtime.generated, runtime.snapshot).id).toBe('extraction');
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    120_000,
  );

  it('restores a partly intercepted convoy and follows the original roster through extraction', () => {
    const runtime = createLatestSortieRuntime(42, 'standard', FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const { objective } = assignmentOf(runtime);
    const initial = new Map(
      runtime.snapshot.combat.threats
        .filter(({ id }) => objective.targetIds.includes(id))
        .map(({ id, position }) => [id, position]),
    );
    const before = selectWaypoint(runtime.generated, runtime.snapshot);

    while (
      runtime.snapshot.status === 'active' &&
      assignmentOf(runtime).progress.completedCount === 0 &&
      runtime.snapshot.combat.tick < 2_500
    ) {
      flyReferenceSortie(runtime, { maximumTicks: runtime.snapshot.combat.tick + 18 });
    }
    const partial = assignmentOf(runtime).progress;
    expect(partial.completedCount).toBeGreaterThan(0);
    expect(partial.completedCount).toBeLessThan(objective.targetIds.length);
    const liveWaypoint = selectWaypoint(runtime.generated, runtime.snapshot);
    expect(objective.targetIds).toContain(liveWaypoint.id);
    const threat = runtime.snapshot.combat.threats.find(({ id }) => id === liveWaypoint.id);
    expect(threat?.armor).toBeGreaterThan(0);
    expect(liveWaypoint.position).toEqual(threat?.position);
    expect(liveWaypoint.position).not.toEqual(initial.get(liveWaypoint.id));
    expect(liveWaypoint).not.toEqual(before);

    const restored = restoreSortie(JSON.parse(JSON.stringify(runtime.getSave('2026-12-26T20:00:00Z'))));
    expect(restored.generated.fieldObjective).toEqual(runtime.generated.fieldObjective);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(selectWaypoint(restored.generated, restored.snapshot)).toEqual(liveWaypoint);
    const expected = flyReferenceSortie(runtime);
    const replay = flyReferenceSortie(restored);
    expect(replay.metrics).toEqual(expected.metrics);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.snapshot.status).toBe('succeeded');
  }, 120_000);
});
