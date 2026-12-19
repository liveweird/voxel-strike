import { CONTRACT_FORMAT_VERSION, type SortieCommand } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import goldens from './fixtures/v160-v170-detail-replay.json';
import { normalizedSignature, replaySignature } from './replay-signature.test-helper';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

const AIM_POINT = { x: 112.25, y: 11.75, z: 80.75 } as const;
const FIRE_AT_SHELTER_POST: SortieCommand['input'] = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0.22, z: -0.98 },
    hover: false,
    firePrimary: false,
    fireSecondary: true,
    interact: false,
  },
  aimPoint: AIM_POINT,
};
const IDLE: SortieCommand['input'] = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};
const CASES = [
  { version: '1.6.0', voxelSize: 0.5, target: { x: 224, y: 23, z: 161 } },
  { version: '1.7.0', voxelSize: 0.25, target: { x: 449, y: 47, z: 323 } },
] as const;

describe.each(CASES)('detailed replay generator $version', ({ version, voxelSize, target }) => {
  it('replays shelter-detail rocket damage and exact save continuation', () => {
    expect(goldens.provenance).toEqual({
      baselineRelease: 'v0.17.0',
      seed: 43,
      rulesVersion: '1.2.0',
      aimPoint: AIM_POINT,
      atSaveTick: 90,
      continuationTick: 150,
    });
    const expected = goldens.cases.find((entry) => entry.version === version);
    if (expected === undefined) throw new Error(`Missing detailed replay golden for ${version}.`);
    expect(expected.target).toEqual(target);
    expect({
      x: Math.floor(AIM_POINT.x / voxelSize),
      y: Math.floor(AIM_POINT.y / voxelSize),
      z: Math.floor(AIM_POINT.z / voxelSize),
    }).toEqual(target);
    const runtime = createSortieRuntimeFromDescriptor({
      ...latestSortieDescriptor(43, 'standard', version),
      rulesVersion: '1.2.0',
    });
    expect(runtime.generated.world.voxelSize).toBe(voxelSize);
    expect(runtime.generated.world.getVoxel(target.x, target.y, target.z)).toBe(4);

    step(runtime, FIRE_AT_SHELTER_POST);
    for (let tick = 1; tick < 90; tick += 1) step(runtime, IDLE);

    expect(runtime.generated.world.getVoxel(target.x, target.y, target.z)).toBe(0);
    expect(runtime.removedVoxels).toBeGreaterThan(0);
    const save = runtime.getSave('2026-12-19T20:00:00Z');
    const atSave = normalizedSignature(replaySignature(runtime));
    const restored = restoreSortie(save);
    expect(normalizedSignature(replaySignature(restored))).toEqual(atSave);
    expect(restored.getSave(save.savedAt)).toEqual(save);

    for (let tick = 0; tick < 60; tick += 1) {
      step(runtime, IDLE);
      step(restored, IDLE);
    }
    const continued = normalizedSignature(replaySignature(runtime));
    expect(normalizedSignature(replaySignature(restored))).toEqual(continued);
    expect(restored.getSave(save.savedAt)).toEqual(runtime.getSave(save.savedAt));
    expect(atSave).toEqual(expected.atSave);
    expect(continued).toEqual(expected.continued);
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
