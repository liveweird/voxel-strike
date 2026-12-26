import { describe, expect, it } from 'vitest';

import combatSnapshot from '../examples/combat-snapshot.json';
import legacySortieSave from '../examples/sortie-save-v1.json';
import sortieSave from '../examples/sortie-save.json';
import { EXPLOSIVE_COMBAT_FORMAT_VERSION } from '../src/conventions.js';
import { areSortieInputsEqual } from '../src/sortie-input.js';
import type { SortieInput } from '../src/types.generated.js';
import { validateContract } from '../src/validation.js';

const combat = {
  ...combatSnapshot,
  formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
  explosives: [],
  projectiles: [
    {
      id: 'enemy-missile',
      ownerId: 'launcher',
      kind: 'sam',
      position: { x: 24, y: 8, z: 32 },
      velocity: { x: 0.1, y: 0, z: 0.2 },
      ticksRemaining: 64,
    },
  ],
};
const countermeasures = {
  charges: 2,
  maxCharges: 3,
  readyAtTick: combat.tick + 120,
  incoming: 0,
  decoy: {
    position: { x: 23, y: 10, z: 31 },
    deployedAtTick: combat.tick - 1,
    expiresAtTick: combat.tick + 60,
    divertedProjectileIds: ['enemy-missile'],
  },
};

describe('countermeasure contracts', () => {
  it('distinguishes an optional deployment pulse in canonical save runs', () => {
    const idle = sortieSave.commandRuns[0]!.input;
    const pulse: SortieInput = { ...idle, deployCountermeasure: true };
    expect(areSortieInputsEqual(idle, pulse)).toBe(false);
    expect(validateContract('SortieInput', pulse)).toBe(true);
    expect(validateContract('SortieInput', { ...pulse, deployCountermeasure: false })).toBe(false);
    expect(
      validateContract('SortieSave', {
        ...sortieSave,
        commandRuns: [
          { count: 2, input: idle },
          { count: 3, input: pulse },
        ],
      }),
    ).toBe(true);
    expect(
      validateContract('SortieSave', {
        ...legacySortieSave,
        lastTick: 1,
        commandRuns: [{ count: 1, input: pulse }],
      }),
    ).toBe(false);
  });

  it('requires an active version-three decoy and consistent charge and projectile counts', () => {
    expect(validateContract('CombatSnapshot', { ...combat, countermeasures })).toBe(true);
    expect(validateContract('CombatSnapshot', { ...combatSnapshot, countermeasures })).toBe(false);
    for (const invalid of [
      { ...countermeasures, charges: 4 },
      { ...countermeasures, incoming: 1 },
      { ...countermeasures, readyAtTick: combat.tick + 1 },
      { ...countermeasures, decoy: { ...countermeasures.decoy, expiresAtTick: combat.tick } },
      { ...countermeasures, decoy: { ...countermeasures.decoy, divertedProjectileIds: ['missing'] } },
    ]) {
      expect(validateContract('CombatSnapshot', { ...combat, countermeasures: invalid })).toBe(false);
    }
  });
});
