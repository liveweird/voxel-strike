import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type Difficulty,
  type SortieInput,
  type SortieSave,
} from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { restoreSortie, sortieDescriptorFromSave, type SortieRuntime } from './sortie-replay.js';
import type { SortieRuntimeDescriptor } from './sortie-rules.js';
import {
  replaySignature as signature,
  normalizedSignature as normalized,
  type RuntimeSignature,
} from './replay-signature.test-helper';

interface ModernFixture {
  readonly provenance: {
    readonly sourceCommit: string;
    readonly generatorVersion: '1.1.0';
    readonly rulesVersion: '1.1.0';
    readonly saveFormatVersion: '2.0.0';
    readonly scenario: string;
  };
  readonly descriptor: SortieRuntimeDescriptor;
  readonly save: SortieSave;
  readonly atSave: RuntimeSignature;
  readonly continuation: {
    readonly ticks: number;
    readonly input: SortieInput;
    readonly save: SortieSave;
    readonly expected: RuntimeSignature;
  };
}

const DIFFICULTIES = ['relaxed', 'standard', 'veteran'] as const satisfies readonly Difficulty[];
const records = import.meta.glob<ModernFixture>('./fixtures/v110-*.json', {
  eager: true,
  import: 'default',
});

describe('published generator and rules 1.1 replay compatibility', () => {
  it.each(DIFFICULTIES)(
    'reconstructs, re-exports and continues the recorded %s sortie',
    (difficulty) => {
      const fixture = readFixture(difficulty);
      expect(fixture.provenance).toEqual({
        sourceCommit: 'df07cf833f63215cfdba1be6cf7ac83ca0553bf6',
        generatorVersion: '1.1.0',
        rulesVersion: '1.1.0',
        saveFormatVersion: '2.0.0',
        scenario: 'recorded-westbound-flight-and-rocket-terrain-damage',
      });
      expect(validateContract('SortieSave', fixture.save)).toBe(true);
      expect(sortieDescriptorFromSave(fixture.save)).toEqual(fixture.descriptor);
      expect(fixture.save.commandRuns.some(({ input }) => input.flight.fireSecondary)).toBe(true);
      expect(
        fixture.save.commandRuns.some(({ input }) => input.flight.move.x !== 0 || input.flight.move.z !== 0),
      ).toBe(true);

      const runtime = restoreSortie(fixture.save);
      expect(runtime.descriptor).toEqual(fixture.descriptor);
      expect(normalized(signature(runtime))).toEqual(normalized(fixture.atSave));
      expect(runtime.removedVoxels).toBeGreaterThan(0);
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
    30_000,
  );
});

function readFixture(difficulty: Difficulty): ModernFixture {
  const record = records[`./fixtures/v110-${difficulty}.json`];
  if (record === undefined) throw new Error(`Missing 1.1 compatibility fixture for ${difficulty}.`);
  return record;
}

function step(runtime: SortieRuntime, input: SortieInput): void {
  runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}
