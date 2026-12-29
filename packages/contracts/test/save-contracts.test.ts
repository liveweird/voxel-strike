import { describe, expect, it } from 'vitest';

import sortieCommandRun from '../examples/sortie-command-run.json';
import sortieSave from '../examples/sortie-save.json';
import legacySortieSave from '../examples/sortie-save-v1.json';
import { areSortieInputsEqual } from '../src/sortie-input.js';
import { assertContract, validateContract } from '../src/validation.js';

describe('save contract examples', () => {
  it('accepts a compressed sortie command run', () => {
    expect(validateContract('SortieCommandRun', sortieCommandRun)).toBe(true);
  });

  it('accepts a canonical deterministic sortie save', () => {
    expect(validateContract('SortieSave', sortieSave)).toBe(true);
  });

  it('accepts the documented legacy sortie save example', () => {
    expect(validateContract('SortieSave', legacySortieSave)).toBe(true);
  });

  it('accepts an initial save with no commands at tick zero', () => {
    expect(validateContract('SortieSave', { ...sortieSave, lastTick: 0, commandRuns: [] })).toBe(true);
  });

  it('accepts the maximum replay duration in one command run', () => {
    expect(
      validateContract('SortieSave', {
        ...sortieSave,
        lastTick: 72000,
        commandRuns: [{ ...sortieCommandRun, count: 72000 }],
      }),
    ).toBe(true);
  });
});

describe('save boundary validation', () => {
  it('compares sortie inputs by value independently of property order', () => {
    const reorderedInput = {
      aimPoint: {
        z: sortieCommandRun.input.aimPoint.z,
        y: sortieCommandRun.input.aimPoint.y,
        x: sortieCommandRun.input.aimPoint.x,
      },
      flight: {
        interact: sortieCommandRun.input.flight.interact,
        fireSecondary: sortieCommandRun.input.flight.fireSecondary,
        firePrimary: sortieCommandRun.input.flight.firePrimary,
        hover: sortieCommandRun.input.flight.hover,
        aim: {
          z: sortieCommandRun.input.flight.aim.z,
          x: sortieCommandRun.input.flight.aim.x,
        },
        move: {
          z: sortieCommandRun.input.flight.move.z,
          x: sortieCommandRun.input.flight.move.x,
        },
      },
    };

    expect(areSortieInputsEqual(sortieCommandRun.input, reorderedInput)).toBe(true);
    expect(
      areSortieInputsEqual(sortieCommandRun.input, {
        ...reorderedInput,
        flight: { ...reorderedInput.flight, hover: !reorderedInput.flight.hover },
      }),
    ).toBe(false);
  });

  it('rejects adjacent identical inputs that should be one canonical run', () => {
    const repeatedInput = {
      aimPoint: {
        z: sortieCommandRun.input.aimPoint.z,
        y: sortieCommandRun.input.aimPoint.y,
        x: sortieCommandRun.input.aimPoint.x,
      },
      flight: {
        interact: sortieCommandRun.input.flight.interact,
        fireSecondary: sortieCommandRun.input.flight.fireSecondary,
        firePrimary: sortieCommandRun.input.flight.firePrimary,
        hover: sortieCommandRun.input.flight.hover,
        aim: {
          z: sortieCommandRun.input.flight.aim.z,
          x: sortieCommandRun.input.flight.aim.x,
        },
        move: {
          z: sortieCommandRun.input.flight.move.z,
          x: sortieCommandRun.input.flight.move.x,
        },
      },
    };
    const invalidSave = {
      ...sortieSave,
      lastTick: 3,
      commandRuns: [sortieCommandRun, { count: 1, input: repeatedInput }],
    };

    expect(validateContract('SortieSave', invalidSave)).toBe(false);
    expect(() => assertContract('SortieSave', invalidSave)).toThrow(/merge with the adjacent command run/);
  });

  it('accepts adjacent runs when their inputs differ', () => {
    expect(validateContract('SortieSave', sortieSave)).toBe(true);
  });

  it('retains mode changes and neutral missile aim as separate replay inputs', () => {
    const base = sortieCommandRun.input;
    const airLock = { ...base, missileMode: 'guided-a2a' as const };
    const groundLock = { ...base, missileMode: 'guided-a2g' as const };
    const neutralAim = { ...groundLock, missileAimPoint: null };
    const explicitAim = { ...groundLock, missileAimPoint: base.aimPoint };
    const commandRuns = [base, airLock, groundLock, neutralAim, explicitAim].map((input) => ({
      count: 1,
      input,
    }));
    expect(
      validateContract('SortieSave', { ...sortieSave, rulesVersion: '1.34.0', lastTick: 5, commandRuns }),
    ).toBe(true);
    expect(validateContract('SortieSave', { ...legacySortieSave, lastTick: 5, commandRuns })).toBe(false);
    expect(areSortieInputsEqual(explicitAim, { ...explicitAim, missileAimPoint: { ...base.aimPoint } })).toBe(
      true,
    );
  });

  it('requires command run counts to sum exactly to lastTick', () => {
    const invalidSave = { ...sortieSave, lastTick: sortieSave.lastTick + 1 };

    expect(validateContract('SortieSave', invalidSave)).toBe(false);
    expect(() => assertContract('SortieSave', invalidSave)).toThrow(/commandRuns/);
  });

  it('allows empty command runs exactly at tick zero', () => {
    expect(validateContract('SortieSave', { ...sortieSave, commandRuns: [] })).toBe(false);
    expect(
      validateContract('SortieSave', {
        ...sortieSave,
        lastTick: 0,
        commandRuns: [sortieCommandRun],
      }),
    ).toBe(false);
  });

  it('rejects replay ticks and run counts beyond the 72000-tick limit', () => {
    expect(validateContract('SortieSave', { ...sortieSave, lastTick: 72001 })).toBe(false);
    expect(validateContract('SortieCommandRun', { ...sortieCommandRun, count: 72001 })).toBe(false);
    expect(
      validateContract('SortieSave', {
        ...sortieSave,
        lastTick: 72000,
        commandRuns: [
          { ...sortieCommandRun, count: 36001 },
          { ...sortieCommandRun, count: 36000 },
        ],
      }),
    ).toBe(false);
  });

  it('rejects more than 72000 compressed command runs', () => {
    expect(
      validateContract('SortieSave', {
        ...sortieSave,
        lastTick: 72000,
        commandRuns: Array.from({ length: 72001 }, () => ({ ...sortieCommandRun, count: 1 })),
      }),
    ).toBe(false);
  });

  it('rejects invalid deterministic reconstruction identities', () => {
    expect(validateContract('SortieSave', { ...sortieSave, generatorId: 'Desert Generator' })).toBe(false);
    expect(validateContract('SortieSave', { ...sortieSave, generatorVersion: 'latest' })).toBe(false);
    expect(validateContract('SortieSave', { ...sortieSave, rulesVersion: '1.0' })).toBe(false);
    expect(validateContract('SortieSave', { ...sortieSave, seed: 4294967296 })).toBe(false);
  });

  it('requires a strict UTC timestamp for save display', () => {
    const saveWithoutTimestamp: Partial<typeof sortieSave> = { ...sortieSave };
    delete saveWithoutTimestamp.savedAt;

    expect(validateContract('SortieSave', saveWithoutTimestamp)).toBe(false);
    expect(validateContract('SortieSave', { ...sortieSave, savedAt: '2026-12-19T02:30:00+01:00' })).toBe(
      false,
    );
    expect(validateContract('SortieSave', { ...sortieSave, savedAt: '2026-02-31T02:30:00Z' })).toBe(false);
  });

  it('rejects unknown fields and malformed nested input', () => {
    expect(validateContract('SortieSave', { ...sortieSave, cosmeticDebris: [] })).toBe(false);
    expect(
      validateContract('SortieCommandRun', {
        ...sortieCommandRun,
        input: {
          ...sortieCommandRun.input,
          flight: { ...sortieCommandRun.input.flight, hover: 'yes' },
        },
      }),
    ).toBe(false);
  });
});
