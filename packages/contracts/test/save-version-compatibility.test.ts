import { describe, expect, it } from 'vitest';

import v050Active from '../../../apps/game/src/game/fixtures/v050-active.json';
import sortieCommand from '../examples/sortie-command.json';
import currentSave from '../examples/sortie-save.json';
import { validateContract } from '../src/validation.js';

describe('versioned sortie save compatibility', () => {
  it('accepts an immutable published v0.5 save as legacy format 1.0.0', () => {
    expect(validateContract('SortieSave', v050Active.save)).toBe(true);
  });

  it('accepts a current format 2.0.0 save with an explicit difficulty', () => {
    expect(validateContract('SortieSave', currentSave)).toBe(true);
  });

  it('requires difficulty in current saves', () => {
    const saveWithoutDifficulty: Partial<typeof currentSave> = { ...currentSave };
    delete saveWithoutDifficulty.difficulty;

    expect(validateContract('SortieSave', saveWithoutDifficulty)).toBe(false);
  });

  it('rejects unknown difficulty values', () => {
    expect(validateContract('SortieSave', { ...currentSave, difficulty: 'nightmare' })).toBe(false);
  });

  it('keeps the legacy shape closed to current-only fields', () => {
    expect(validateContract('SortieSave', { ...v050Active.save, difficulty: 'standard' })).toBe(false);
  });

  it('rejects unknown save format versions', () => {
    expect(validateContract('SortieSave', { ...currentSave, formatVersion: '3.0.0' })).toBe(false);
  });

  it('does not change the sortie command format', () => {
    expect(validateContract('SortieCommand', sortieCommand)).toBe(true);
    expect(validateContract('SortieCommand', { ...sortieCommand, formatVersion: '2.0.0' })).toBe(false);
  });
});
