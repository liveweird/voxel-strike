import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type SortieInput,
  type SortieSave,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { RIDGE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { restoreSortie, sortieDescriptorFromSave, type SortieRuntime } from './sortie-replay.js';
import type { SortieRuntimeDescriptor } from './sortie-rules.js';
import {
  replaySignature as signature,
  normalizedSignature as normalized,
  type RuntimeSignature,
} from './replay-signature.test-helper';

interface RidgeReplayFixture {
  readonly provenance: {
    readonly sourceCommit: string;
    readonly generatorVersion: '1.3.0';
    readonly rulesVersion: '1.2.0';
    readonly saveFormatVersion: '2.0.0';
    readonly scenario: string;
  };
  readonly descriptor: SortieRuntimeDescriptor;
  readonly initialPatrolPosition: WorldVector3;
  readonly damagedRidgeVoxel: {
    readonly coordinate: { readonly x: number; readonly y: number; readonly z: number };
    readonly initialMaterialId: number;
  };
  readonly save: SortieSave;
  readonly atSave: RuntimeSignature;
  readonly continuation: {
    readonly ticks: number;
    readonly input: SortieInput;
    readonly save: SortieSave;
    readonly expected: RuntimeSignature;
  };
}

const records = import.meta.glob<RidgeReplayFixture>('./fixtures/v130-ridge-rock-terrain.json', {
  eager: true,
  import: 'default',
});

describe('published generator 1.3 and rules 1.2 replay compatibility', () => {
  it('reconstructs ordinary ridge-outpost flight and rocket terrain damage exactly', () => {
    const fixture = records['./fixtures/v130-ridge-rock-terrain.json'];
    if (fixture === undefined) throw new Error('Missing 1.3 ridge compatibility fixture.');
    expect(fixture.provenance).toEqual({
      sourceCommit: 'fd876a078a7d4eed815026a8ed5e130652ac5beb',
      generatorVersion: RIDGE_GENERATOR_VERSION,
      rulesVersion: '1.2.0',
      saveFormatVersion: '2.0.0',
      scenario: 'recorded-ridge-outpost-flight-and-rocket-terrain-damage',
    });
    expect(validateContract('SortieSave', fixture.save)).toBe(true);
    expect(sortieDescriptorFromSave(fixture.save)).toEqual(fixture.descriptor);
    expect(fixture.descriptor).toMatchObject({
      seed: 43,
      generatorVersion: RIDGE_GENERATOR_VERSION,
      rulesVersion: '1.2.0',
    });
    expect(fixture.save.commandRuns.some(({ input }) => input.flight.fireSecondary)).toBe(true);
    expect(
      fixture.save.commandRuns.some(({ input }) => input.flight.move.x !== 0 || input.flight.move.z !== 0),
    ).toBe(true);

    const runtime = restoreSortie(fixture.save);
    const spawn = runtime.generated.mission.spawnPosition;
    const patrol = runtime.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout');
    expect(spawn.x).toBeGreaterThan(90);
    expect(spawn.z).toBeGreaterThan(80);
    expect(runtime.descriptor).toEqual(fixture.descriptor);
    expect(normalized(signature(runtime))).toEqual(normalized(fixture.atSave));
    expect(runtime.removedVoxels).toBeGreaterThan(0);
    expect(fixture.damagedRidgeVoxel.initialMaterialId).toBe(2);
    expect(
      runtime.generated.world.getVoxel(
        fixture.damagedRidgeVoxel.coordinate.x,
        fixture.damagedRidgeVoxel.coordinate.y,
        fixture.damagedRidgeVoxel.coordinate.z,
      ),
    ).toBe(0);
    expect(patrol?.armor).toBeGreaterThan(0);
    expect(patrol?.position).not.toEqual(fixture.initialPatrolPosition);
    expect(runtime.getSave(fixture.save.savedAt)).toEqual(fixture.save);

    for (let offset = 0; offset < fixture.continuation.ticks; offset += 1) {
      step(runtime, fixture.continuation.input);
    }
    expect(normalized(signature(runtime))).toEqual(normalized(fixture.continuation.expected));
    const continuedSave = runtime.getSave(fixture.save.savedAt);
    expect(continuedSave).toEqual(fixture.continuation.save);
    expect(sortieDescriptorFromSave(continuedSave)).toEqual(fixture.descriptor);

    const replayed = restoreSortie(continuedSave);
    expect(replayed.descriptor).toEqual(fixture.descriptor);
    expect(normalized(signature(replayed))).toEqual(normalized(fixture.continuation.expected));
  });
});

function step(runtime: SortieRuntime, input: SortieInput): void {
  runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}
