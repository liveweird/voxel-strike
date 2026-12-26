import { describe, expect, it } from 'vitest';

import combatSnapshot from '../examples/combat-snapshot.json';
import sortieSnapshot from '../examples/sortie-snapshot.json';
import { EXPLOSIVE_COMBAT_FORMAT_VERSION } from '../src/conventions.js';
import { validateContract } from '../src/validation.js';

const combat = {
  ...combatSnapshot,
  formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
  explosives: [],
  ammoDrop: {
    id: 'ammo-airdrop',
    position: { x: 30, y: 1, z: 32 },
    phase: 'descending',
    deliveriesCollected: 1,
    deliveriesTotal: 3,
    phaseStartedAtTick: 400,
    phaseEndsAtTick: 500,
  },
};

describe('parachute ammo drop snapshots', () => {
  it('accepts a bounded lifecycle on version-3 combat and sortie snapshots', () => {
    expect(validateContract('CombatSnapshot', combat)).toBe(true);
    expect(
      validateContract('SortieSnapshot', {
        ...sortieSnapshot,
        formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
        combat,
      }),
    ).toBe(true);
    expect(validateContract('CombatSnapshot', { ...combatSnapshot, ammoDrop: combat.ammoDrop })).toBe(false);
  });

  it('requires a ready crate and a consistent deadline and reserve', () => {
    const ready = {
      ...combat,
      ammoDrop: { ...combat.ammoDrop, phase: 'ready', phaseEndsAtTick: null },
    };
    const crate = { ...combatSnapshot.supplies[0], id: combat.ammoDrop.id };
    expect(validateContract('CombatSnapshot', ready)).toBe(false);
    expect(validateContract('CombatSnapshot', { ...ready, supplies: [crate] })).toBe(true);
    expect(validateContract('CombatSnapshot', { ...ready, supplies: [crate, crate] })).toBe(false);
    expect(validateContract('CombatSnapshot', { ...combat, supplies: [crate] })).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...combat,
        ammoDrop: { ...combat.ammoDrop, phaseEndsAtTick: combat.tick },
      }),
    ).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...combat,
        ammoDrop: { ...combat.ammoDrop, deliveriesCollected: 3 },
      }),
    ).toBe(false);
  });
});
