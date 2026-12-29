import { describe, expect, it } from 'vitest';

import actorDestroyed from '../examples/combat-event-actor-destroyed.json';
import damageApplied from '../examples/combat-event-damage-applied.json';
import impact from '../examples/combat-event-impact.json';
import sortieFailed from '../examples/combat-event-sortie-failed.json';
import supplyCollected from '../examples/combat-event-supply-collected.json';
import weaponFired from '../examples/combat-event-weapon-fired.json';
import combatSnapshot from '../examples/combat-snapshot.json';
import sortieCommand from '../examples/sortie-command.json';
import { assertContract, validateContract } from '../src/validation.js';

describe('combat contract examples', () => {
  it('accepts a sortie command with independent world aim', () => {
    expect(validateContract('SortieCommand', sortieCommand)).toBe(true);
    expect(
      validateContract('SortieCommand', {
        ...sortieCommand,
        input: { ...sortieCommand.input, aimPoint: null },
      }),
    ).toBe(true);
  });

  it('accepts the combat snapshot including supplies', () => {
    expect(validateContract('CombatSnapshot', combatSnapshot)).toBe(true);
  });

  it('accepts paired guided ammunition counters and rejects partial stocks', () => {
    const resources = combatSnapshot.resources;
    expect(
      validateContract('PlayerResources', { ...resources, airToAirMissiles: 0, airToGroundMissiles: 8 }),
    ).toBe(true);
    expect(validateContract('PlayerResources', { ...resources, airToAirMissiles: 6 })).toBe(false);
    expect(validateContract('PlayerResources', { ...resources, airToGroundMissiles: 8 })).toBe(false);
  });

  it.each([
    ['SortieInput', sortieCommand.input],
    ['PlayerResources', combatSnapshot.resources],
    ['ThreatSnapshot', combatSnapshot.threats[0]],
    ['ProjectileSnapshot', combatSnapshot.projectiles[0]],
    ['SupplySnapshot', combatSnapshot.supplies[0]],
  ] as const)('accepts the independently reusable %s example', (contract, example) => {
    expect(validateContract(contract, example)).toBe(true);
  });

  it.each([weaponFired, impact, damageApplied, actorDestroyed, supplyCollected, sortieFailed])(
    'accepts CombatEvent variant $type',
    (event) => {
      expect(validateContract('CombatEvent', event)).toBe(true);
    },
  );
});

describe('combat boundary validation', () => {
  it('validates stable identifiers independently', () => {
    expect(validateContract('StableId', 'sam-site-one')).toBe(true);
    expect(validateContract('StableId', 'Sam Site 1')).toBe(false);
  });

  it.each(['armor', 'fuelTicks', 'cannonAmmo', 'rockets'] as const)(
    'rejects a negative %s resource',
    (resource) => {
      expect(
        validateContract('PlayerResources', {
          ...combatSnapshot.resources,
          [resource]: -1,
        }),
      ).toBe(false);
    },
  );

  it('rejects unsafe integer resources', () => {
    expect(
      validateContract('PlayerResources', {
        ...combatSnapshot.resources,
        rockets: Number.MAX_SAFE_INTEGER + 1,
      }),
    ).toBe(false);
  });

  it('rejects negative combat countdowns', () => {
    expect(
      validateContract('CombatSnapshot', {
        ...combatSnapshot,
        threats: [{ ...combatSnapshot.threats[0], windupTicksRemaining: -1 }],
      }),
    ).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...combatSnapshot,
        projectiles: [{ ...combatSnapshot.projectiles[0], ticksRemaining: -1 }],
      }),
    ).toBe(false);
    expect(
      validateContract('CombatSnapshot', {
        ...combatSnapshot,
        supplies: [{ ...combatSnapshot.supplies[0], interactionTicks: -1 }],
      }),
    ).toBe(false);
  });

  it('requires active sorties to have no failure reason', () => {
    const invalidSnapshot = {
      ...combatSnapshot,
      status: 'active',
      failureReason: 'armor-depleted',
    };

    expect(validateContract('CombatSnapshot', invalidSnapshot)).toBe(false);
    expect(() => assertContract('CombatSnapshot', invalidSnapshot)).toThrow(/failureReason/);
  });

  it('requires failed sorties to identify the failure reason', () => {
    const invalidSnapshot = { ...combatSnapshot, status: 'failed', failureReason: null };

    expect(validateContract('CombatSnapshot', invalidSnapshot)).toBe(false);
    expect(() => assertContract('CombatSnapshot', invalidSnapshot)).toThrow(/failureReason/);
  });

  it('rejects malformed or unknown combat event payloads', () => {
    expect(validateContract('CombatEvent', { ...damageApplied, amount: -1 })).toBe(false);
    expect(validateContract('CombatEvent', { ...impact, ricochet: true })).toBe(false);
    expect(validateContract('CombatEvent', { ...impact, sequence: -1 })).toBe(false);
    expect(validateContract('CombatEvent', { ...weaponFired, type: 'weapon-reloaded' })).toBe(false);
  });
});
