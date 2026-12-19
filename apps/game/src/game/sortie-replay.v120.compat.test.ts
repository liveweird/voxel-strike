import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type SortieInput,
  type SortieSave,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { restoreSortie, sortieDescriptorFromSave, type SortieRuntime } from './sortie-replay.js';
import type { SortieRuntimeDescriptor } from './sortie-rules.js';
import {
  replaySignature as signature,
  normalizedSignature as normalized,
  type RuntimeSignature,
} from './replay-signature.test-helper';

interface PatrolReplayFixture {
  readonly provenance: {
    readonly sourceCommit: string;
    readonly generatorVersion: '1.2.0';
    readonly rulesVersion: '1.2.0';
    readonly saveFormatVersion: '2.0.0';
    readonly scenario: string;
  };
  readonly descriptor: SortieRuntimeDescriptor;
  readonly initialPatrolPosition: WorldVector3;
  readonly save: SortieSave;
  readonly atSave: RuntimeSignature;
  readonly continuation: {
    readonly ticks: number;
    readonly input: SortieInput;
    readonly save: SortieSave;
    readonly expected: RuntimeSignature;
  };
}

const records = import.meta.glob<PatrolReplayFixture>('./fixtures/v120-*.json', {
  eager: true,
  import: 'default',
});

const CASES = [
  {
    path: './fixtures/v120-scout-terrain.json',
    scenario: 'recorded-flight-moving-scout-and-rocket-terrain-damage',
    destroyed: false,
  },
  {
    path: './fixtures/v120-scout-destroyed.json',
    scenario: 'recorded-patrol-scout-destruction-and-road-terrain-damage',
    destroyed: true,
  },
] as const;

describe('published generator and rules 1.2 replay compatibility', () => {
  it.each(CASES)(
    'reconstructs $scenario, then re-exports and continues exactly',
    ({ path, scenario, destroyed }) => {
      const fixture = records[path];
      if (fixture === undefined) throw new Error(`Missing 1.2 patrol compatibility fixture ${path}.`);
      expect(fixture.provenance).toEqual({
        sourceCommit: '037760f6a2158b9288f0bce943f17d860a3cd3ae',
        generatorVersion: '1.2.0',
        rulesVersion: '1.2.0',
        saveFormatVersion: '2.0.0',
        scenario,
      });
      expect(validateContract('SortieSave', fixture.save)).toBe(true);
      expect(sortieDescriptorFromSave(fixture.save)).toEqual(fixture.descriptor);
      expect(fixture.save.commandRuns.some(({ input }) => input.flight.fireSecondary)).toBe(true);
      expect(
        fixture.save.commandRuns.some(({ input }) => input.flight.move.x !== 0 || input.flight.move.z !== 0),
      ).toBe(true);

      const runtime = restoreSortie(fixture.save);
      const patrol = runtime.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout');
      expect(runtime.descriptor).toEqual(fixture.descriptor);
      expect(normalized(signature(runtime))).toEqual(normalized(fixture.atSave));
      expect(runtime.removedVoxels).toBeGreaterThan(0);
      if (destroyed) {
        expect(patrol?.armor).toBeLessThanOrEqual(0);
      } else {
        expect(patrol?.armor).toBeGreaterThan(0);
        expect(patrol?.position).not.toEqual(fixture.initialPatrolPosition);
      }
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
    },
  );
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
