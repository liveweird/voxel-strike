import { type SortieCommand, type SortieSave } from '@voxel-strike/contracts';
import { STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

const OBJECTIVE_ID = 'neutralize-missile-site';
const TARGET_IDS = ['large-missile-site-sam', 'large-missile-site-launcher'];

describe('generated Large strategic battery operation', () => {
  it('neutralizes both launchers through ordinary commands and exactly replays a partially completed battery', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(42, 'standard', STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION),
    );
    expect(runtime.descriptor.rulesVersion).toBe('1.21.0');
    expect(runtime.generated.mission.objectives.find(({ id }) => id === OBJECTIVE_ID)).toMatchObject({
      type: 'destroy',
      targetIds: TARGET_IDS,
      requiredCount: 2,
    });
    expect(runtime.generated.installations?.find(({ label }) => label === 'MISSILE SITE')).toBeDefined();
    let midOperationSave: SortieSave | undefined;
    const continuation: SortieCommand[] = [];
    const trackedRuntime: SortieRuntime = {
      descriptor: runtime.descriptor,
      generated: runtime.generated,
      terrain: runtime.terrain,
      get snapshot() {
        return runtime.snapshot;
      },
      get removedVoxels() {
        return runtime.removedVoxels;
      },
      getClearance: () => runtime.getClearance(),
      getAirfieldResponse: () => runtime.getAirfieldResponse(),
      getSave: (savedAt) => runtime.getSave(savedAt),
      step(command) {
        if (midOperationSave) continuation.push(command);
        const frame = runtime.step(command);
        if (!midOperationSave) {
          const disabled = runtime.snapshot.combat.threats.filter(
            ({ id, armor }) => TARGET_IDS.includes(id) && armor === 0,
          );
          if (disabled.length === 1) {
            expect(runtime.snapshot.objectives.find(({ id }) => id === OBJECTIVE_ID)?.status).not.toBe(
              'complete',
            );
            midOperationSave = runtime.getSave('2026-12-22T00:00:00.000Z');
          }
        }
        return frame;
      },
    };
    const { metrics } = flyReferenceSortie(trackedRuntime);
    expect(runtime.snapshot.status).toBe('succeeded');
    expect(runtime.snapshot.objectives).toHaveLength(5);
    expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
    expect(metrics.disabledTargets).toEqual(expect.arrayContaining(TARGET_IDS));
    if (!midOperationSave) throw new Error('Expected a save after disabling exactly one battery target.');
    expect(continuation.length).toBeGreaterThan(0);
    const restored = restoreSortie(midOperationSave);
    expect(
      restored.snapshot.combat.threats.filter(({ id, armor }) => TARGET_IDS.includes(id) && armor === 0),
    ).toHaveLength(1);
    for (const command of continuation) restored.step(command);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 240_000);
});
