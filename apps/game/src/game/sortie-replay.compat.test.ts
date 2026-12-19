import { CONTRACT_FORMAT_VERSION, type SortieSave } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { restoreSortie } from './sortie-replay';
import {
  replaySignature as signature,
  normalizedSignature as normalized,
  type RuntimeSignature,
} from './replay-signature.test-helper';

interface LegacyFixture {
  save: SortieSave;
  atSave: RuntimeSignature;
  initial?: RuntimeSignature;
  afterIdle60?: RuntimeSignature;
}

const FIXTURES = ['active', 'partial', 'supply', 'terminal', 'failure'] as const;
const records = import.meta.glob<LegacyFixture>('./fixtures/v050-*.json', { eager: true, import: 'default' });

function fixture(name: (typeof FIXTURES)[number]): LegacyFixture {
  const record = records[`./fixtures/v050-${name}.json`];
  if (!record) throw new Error(`Missing v0.5.0 compatibility fixture ${name}`);
  return record;
}

describe('published v0.5.0 replay compatibility', () => {
  it.each(FIXTURES)('reconstructs the %s golden state and preserves its export identity', (name) => {
    const { save, atSave } = fixture(name);
    const runtime = restoreSortie(save);
    expect(normalized(signature(runtime))).toEqual(normalized(atSave));
    expect(runtime.getSave(save.savedAt)).toEqual(save);
  });

  it('reconstructs the initial state and continues an edited sortie under its original rules', () => {
    const { save, initial, afterIdle60 } = fixture('active');
    expect(normalized(signature(restoreSortie({ ...save, lastTick: 0, commandRuns: [] })))).toEqual(
      normalized(initial!),
    );
    const runtime = restoreSortie(save);
    for (let tick = 0; tick < 60; tick += 1) {
      runtime.step({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick: runtime.snapshot.combat.tick + 1,
        playerId: save.playerId,
        input: {
          flight: {
            move: { x: 0, z: 0 },
            aim: { x: 0, z: 0 },
            hover: false,
            firePrimary: false,
            fireSecondary: false,
            interact: false,
          },
          aimPoint: null,
        },
      });
    }
    expect(normalized(signature(runtime))).toEqual(normalized(afterIdle60!));
    expect(runtime.getSave(save.savedAt)).toMatchObject({
      formatVersion: save.formatVersion,
      generatorId: save.generatorId,
      generatorVersion: save.generatorVersion,
      rulesVersion: save.rulesVersion,
      lastTick: save.lastTick + 60,
    });
  });
});
