import { describe, expect, it } from 'vitest';

import combatSnapshot from '../examples/combat-snapshot.json';
import sortieSnapshot from '../examples/sortie-snapshot.json';
import { EXPLOSIVE_COMBAT_FORMAT_VERSION } from '../src/conventions.js';
import { validateContract } from '../src/validation.js';

const combat = {
  ...combatSnapshot,
  formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
  explosives: [],
};
const fire = {
  id: 'forest-tree-1',
  kind: 'vegetation',
  position: { x: 30, y: 1, z: 32 },
  ignitedAtTick: combat.tick,
  expiresAtTick: combat.tick + 1,
};

describe('scenery fire snapshot contracts', () => {
  it('accepts optional active scenery fire in version three combat and sortie snapshots', () => {
    const burning = { ...combat, sceneryFires: [fire] };
    expect(validateContract('CombatSnapshot', combat)).toBe(true);
    expect(validateContract('CombatSnapshot', burning)).toBe(true);
    expect(
      validateContract('SortieSnapshot', {
        ...sortieSnapshot,
        formatVersion: combat.formatVersion,
        combat: burning,
      }),
    ).toBe(true);
    expect(validateContract('CombatSnapshot', { ...combatSnapshot, sceneryFires: [fire] })).toBe(false);
  });

  it('rejects duplicate owners, excessive fires, and fires outside their active interval', () => {
    for (const sceneryFires of [
      [fire, { ...fire, kind: 'timber' }],
      Array.from({ length: 13 }, (_, index) => ({ ...fire, id: `tree-${index}` })),
      [{ ...fire, ignitedAtTick: combat.tick + 1 }],
      [{ ...fire, expiresAtTick: combat.tick }],
    ]) {
      expect(validateContract('CombatSnapshot', { ...combat, sceneryFires })).toBe(false);
    }
  });
});
