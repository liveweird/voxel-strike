import { RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';
import { selectWaypoint } from './waypoint-presentation.js';

function recoveryProgress(runtime: SortieRuntime) {
  const recovery = runtime.generated.recoveryScenario;
  const progress = runtime.snapshot.objectives.find(({ id }) => id === recovery?.objectiveId);
  if (!progress || (progress.type !== 'rescue' && progress.type !== 'retrieve')) {
    throw new Error('Expected named recovery progress.');
  }
  return progress;
}

describe('seeded recovery scenarios', () => {
  it.each([
    [42, 'prisoner-of-war', 'rescue'],
    [16, 'downed-pilot', 'rescue'],
    [17, 'crash-black-box', 'retrieve'],
  ] as const)(
    'completes seed %i with its %s pickup and extracts through ordinary commands',
    (seed, kind, type) => {
      const runtime = createLatestSortieRuntime(
        seed,
        'standard',
        RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      );
      expect(runtime.generated.recoveryScenario?.kind).toBe(kind);
      expect(recoveryProgress(runtime)).toMatchObject({ type, status: 'pending', interactionTicks: 0 });
      expect(runtime.snapshot.extractionTicks).toBe(0);

      const { metrics } = flyReferenceSortie(runtime);
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(recoveryProgress(runtime)).toMatchObject({ type, status: 'complete' });
      expect(selectWaypoint(runtime.generated, runtime.snapshot).id).toBe('extraction');
    },
    120_000,
  );

  it('restores a partially completed pilot evacuation and reproduces extraction', () => {
    const runtime = createLatestSortieRuntime(
      16,
      'standard',
      RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
    );
    while (
      runtime.snapshot.status === 'active' &&
      runtime.snapshot.combat.tick < 9_000 &&
      recoveryProgress(runtime).interactionTicks === 0
    ) {
      flyReferenceSortie(runtime, { maximumTicks: runtime.snapshot.combat.tick + 5 });
    }
    const progress = recoveryProgress(runtime);
    expect(progress.interactionTicks).toBeGreaterThan(0);
    expect(progress.interactionTicks).toBeLessThan(progress.requiredInteractionTicks);
    expect(progress.status).toBe('pending');

    const restored = restoreSortie(JSON.parse(JSON.stringify(runtime.getSave('2026-12-27T14:00:00Z'))));
    expect(restored.generated.recoveryScenario).toEqual(runtime.generated.recoveryScenario);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    const expected = flyReferenceSortie(runtime);
    const replay = flyReferenceSortie(restored);
    expect(replay.metrics).toEqual(expected.metrics);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.snapshot.status).toBe('succeeded');
  }, 120_000);
});
