import { CONTRACT_FORMAT_VERSION, type SortieCommand, type SortieSave } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import ridgeFixture from './fixtures/v130-ridge-rock-terrain.json';
import goldens from './fixtures/v140-v150-ridge-replay.json';
import { normalizedSignature, replaySignature } from './replay-signature.test-helper';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay';

// The same physical-space ridge-flight and rocket inputs exercised by the published
// 1.3 fixture now run at finer density. Their exact terrain edits are versioned.
const RUNS = ridgeFixture.save.commandRuns as SortieSave['commandRuns'];
const CASES = [
  ['1.4.0', 0.5],
  ['1.5.0', 0.25],
] as const;

describe.each(CASES)('fine replay generator %s', (version, size) => {
  it('restores edited occupancy, snapshot and exact continuation from a portable record', () => {
    const expected = goldens.cases.find((fixture) => fixture.version === version);
    if (!expected) throw new Error(`Missing fine replay golden for ${version}.`);
    const original = createLatestSortieRuntime(43, 'standard', version);
    expect(original.generated.world.voxelSize).toBe(size);
    for (const { count, input } of RUNS) {
      for (let tick = 0; tick < count; tick += 1) step(original, input);
    }
    expect(original.removedVoxels).toBeGreaterThan(0);
    const save = original.getSave('2026-12-19T19:00:00Z');
    const atSave = normalizedSignature(replaySignature(original));
    expect(atSave).toEqual(expected.atSave);
    const restored = restoreSortie(save);
    expect(restored.descriptor).toEqual(original.descriptor);
    expect(normalizedSignature(replaySignature(restored))).toEqual(atSave);
    expect(restored.getSave(save.savedAt)).toEqual(save);
    const continuation = ridgeFixture.continuation.input as SortieCommand['input'];
    for (let tick = 0; tick < 120; tick += 1) {
      step(original, continuation);
      step(restored, continuation);
    }
    const continued = normalizedSignature(replaySignature(original));
    expect(continued).toEqual(expected.continued);
    expect(normalizedSignature(replaySignature(restored))).toEqual(continued);
    expect(restored.getSave(save.savedAt)).toEqual(original.getSave(save.savedAt));
  }, 90_000);
});

function step(runtime: SortieRuntime, input: SortieCommand['input']): void {
  runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}
