import { describe, expect, it } from 'vitest';

import combatSnapshot from '../examples/combat-snapshot.json';
import sortieSnapshot from '../examples/sortie-snapshot.json';
import { EXPLOSIVE_COMBAT_FORMAT_VERSION } from '../src/conventions.js';
import { validateContract } from '../src/validation.js';

const explosive = {
  id: 'fuel-tank-one',
  kind: 'fuel-tank',
  position: { x: 12, y: 1, z: 15 },
  initialVoxelCount: 40,
  remainingVoxelCount: 28,
  status: 'burning',
  readyAtTick: 120,
} as const;

describe('versioned explosive infrastructure payloads', () => {
  it('accepts format-3 snapshots and lifecycle events', () => {
    const modernCombat = {
      ...combatSnapshot,
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      explosives: [explosive],
    };
    const modernSortie = {
      ...sortieSnapshot,
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      combat: modernCombat,
    };
    const ignited = {
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      tick: 100,
      sequence: 0,
      eventId: 'infrastructure-ignited-100-0',
      type: 'infrastructure-ignited',
      structureId: explosive.id,
      kind: explosive.kind,
      position: explosive.position,
      readyAtTick: 120,
    };
    const detonated = {
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      tick: 120,
      sequence: 0,
      eventId: 'infrastructure-detonated-120-0',
      type: 'infrastructure-detonated',
      structureId: explosive.id,
      kind: explosive.kind,
      position: explosive.position,
      radius: 8,
    };

    expect(validateContract('CombatSnapshot', modernCombat)).toBe(true);
    expect(validateContract('SortieSnapshot', modernSortie)).toBe(true);
    expect(validateContract('CombatEvent', ignited)).toBe(true);
    expect(validateContract('SortieEvent', detonated)).toBe(true);
  });

  it('enforces lifecycle invariants and cross-format boundaries', () => {
    const modernCombat = {
      ...combatSnapshot,
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      explosives: [explosive],
    };
    expect(validateContract('CombatSnapshot', { ...modernCombat, formatVersion: '2.0.0' })).toBe(false);
    expect(validateContract('CombatSnapshot', { ...combatSnapshot, formatVersion: '3.0.0' })).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...modernCombat,
        explosives: [{ ...explosive, remainingVoxelCount: 41 }],
      }),
    ).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...modernCombat,
        explosives: [{ ...explosive, status: 'intact', readyAtTick: 120 }],
      }),
    ).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...modernCombat,
        explosives: [{ ...explosive, status: 'detonated', readyAtTick: null }],
      }),
    ).toBe(false);
  });

  it('retains the published format-1 and format-2 snapshot identities', () => {
    expect(validateContract('CombatSnapshot', combatSnapshot)).toBe(true);
    const format2 = { ...combatSnapshot, formatVersion: '2.0.0' };
    expect(validateContract('CombatSnapshot', format2)).toBe(true);
    expect(validateContract('SortieSnapshot', sortieSnapshot)).toBe(true);
    expect(
      validateContract('SortieSnapshot', { ...sortieSnapshot, formatVersion: '2.0.0', combat: format2 }),
    ).toBe(true);
  });
});
